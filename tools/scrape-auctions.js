// auctions: gets every post, then every message inside each auction's thread
// paste into the browser console on discord.com. downloads auctions_with_threads.json
{
    const token = "" // your discord token, never share or upload it
    const channel = "1510397210813272104"
    const stopAt = "1582984118206074911" // id of a message you already have, only gets newer ones. "" = everything. update.py keeps this up to date
    const messageDelay = 5000
    const threadDelay = 1500
    const startOver = false // true = forget an unfinished run and start from the beginning

    if (!token) throw new Error("put your token at the top of the script first")

    let int, startedAt, busy = false, waitUntil = 0, failures = 0
    const log = (...args) => console.log(`[${new Date().toLocaleTimeString()}]`, ...args)
    const time = ms => {
        const s = Math.round(ms / 1000)
        return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m`
    }
    const progress = (done, total) => {
        const elapsed = Date.now() - startedAt
        return `${done}/${total} (${Math.min(100, done / total * 100).toFixed(1)}%) | ${time(elapsed)} elapsed | ~${time(Math.max(0, elapsed / done * (total - done)))} left`
    }
    const download = (name, data) => {
        const a = document.createElement("a")
        a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], {type: "application/json"}))
        a.download = name
        a.click()
        log("downloaded " + name)
    }
    // gives back the data, or null if it failed (the same request is then tried again on the next tick)
    const get = url => {
        busy = true
        return fetch("https://discord.com/api/v9" + url, {
            headers: {"authorization": token}
        }).then(res=>res.json().then(data=>{
            if (res.status === 429 || res.status === 202) {
                const wait = (data.retry_after || 3) * 1000 + 1000 // 1 extra second, waiting the exact time gets limited again
                waitUntil = Date.now() + wait
                log(`${res.status === 429 ? "rate limited" : "search not ready"}, waiting ${time(wait)}`)
                return null
            }
            // a single thread that was deleted or is private shouldn't stop everything
            if ([10003, 50001].includes(data.code) && !url.startsWith(`/channels/${channel}/`)) return data
            if (res.status === 401 || res.status === 403) {
                clearInterval(int)
                log(`STOPPED: discord said ${res.status} ${data.message} (wrong token or no access)`)
                return null
            }
            if (!res.ok) throw new Error(`${res.status} ${data.message}`)
            if (res.headers.get("x-ratelimit-remaining") === "0") waitUntil = Date.now() + res.headers.get("x-ratelimit-reset-after") * 1000 + 1000
            failures = 0
            return data
        })).catch(err=>{
            failures++
            log(`request failed (${err.message}), try ${failures}/10`)
            waitUntil = Date.now() + failures * 2000
            if (failures >= 10) {
                clearInterval(int)
                log("STOPPED: too many failures in a row")
            }
            return null
        }).finally(()=>{ busy = false })
    }

    // discord marks reactions you made yourself, this hides that
    const hideMe = m => { for (const r of m.reactions || []) r.me = r.me_burst = r.burst_me = false; return m }
    const byId = (a, b) => BigInt(a.id) < BigInt(b.id) ? -1 : 1 // ids are too big for normal numbers so they need BigInt
    const idToTime = id => Number(BigInt(id) >> 22n) + 1420070400000

    // progress is kept in the browser's storage, so an unfinished run survives closing the tab
    let db
    const storage = (mode, action) => new Promise((resolve, reject) => {
        const request = action(db.transaction("progress", mode).objectStore("progress"))
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
    })
    const remember = (key, value) => storage("readwrite", s => s.put(value, key)).catch(err => log(`couldn't save progress: ${err.message}`))

    // part 1: every message in the auctions channel
    const scrape = () => {
        let currentOffset = undefined, page = 0, duplicates = 0
        const found = new Map()
        const created = idToTime(stopAt || channel)
        startedAt = Date.now()
        log("PART 1: auction messages (total isn't known yet, so the estimate goes by date)")
        window.stopScript = () => { clearInterval(int); log("stopped, pasting the script again starts over") }

        int = setInterval(()=>{
            if (busy || Date.now() < waitUntil) return // never start a request before the last one is finished
            get(`/channels/${channel}/messages?limit=100` + (currentOffset ? "&before=" + currentOffset : "")).then(data=>{
                if (!data) return
                const fresh = data.filter(m => !stopAt || BigInt(m.id) > BigInt(stopAt))
                for (const m of fresh) {
                    if (found.has(m.id)) duplicates++
                    found.set(m.id, hideMe(m))
                }
                if (fresh.length === 0 || fresh.length < data.length) {
                    clearInterval(int)
                    if (found.size === 0) return log("STOPPED: nothing new")
                    const messages = [...found.values()].sort(byId) // oldest first
                    log(`PART 1 done in ${time(Date.now() - startedAt)}: ${messages.length} messages, ${duplicates} duplicates removed`)
                    log(`first: ${new Date(messages[0].timestamp).toLocaleString()}, last: ${new Date(messages.at(-1).timestamp).toLocaleString()}`)
                    remember("messages", messages).then(() => scrapeThreads(messages, new Map()))
                    return
                }
                currentOffset = data[data.length-1].id
                const part = Math.min(1, (startedAt - idToTime(currentOffset)) / (startedAt - created))
                const elapsed = Date.now() - startedAt
                log(`page ${++page}: +${data.length}, ${found.size} total, back to ${new Date(data[data.length-1].timestamp).toLocaleString()} | ${(part * 100).toFixed(1)}% | ${time(elapsed)} elapsed | ~${time(elapsed / part * (1 - part))} left`)
            })
        }, messageDelay)
    }

    // part 2: open each thread and read it 100 messages at a time
    const scrapeThreads = (messages, threads) => {
        // thread id -> the auction message it belongs to
        const owner = new Map()
        for (const m of messages) if (m.thread) owner.set(m.thread.id, m)
        // type 18 = "started a thread". only needed if the auction message itself was deleted
        for (const m of messages) {
            const id = m.type === 18 && m.message_reference?.channel_id
            if (id && id !== channel && !owner.has(id)) owner.set(id, m)
        }

        const todo = [...owner.keys()].filter(id => !threads.has(id))
        const pages = todo.reduce((n, id) => n + Math.ceil(((owner.get(id).thread?.message_count || 0) + 1) / 100), 0)
        let i = 0, current = [], total = 0, failed = 0, short = 0
        startedAt = Date.now()
        log(`PART 2: ${owner.size} threads in ${messages.length} messages, ${threads.size} done earlier, ${todo.length} to go = about ${pages} requests, ~${time(pages * threadDelay)}`)
        window.stopScript = () => { clearInterval(int); log("stopped, paste the script again to continue") }

        const next = result => {
            threads.set(todo[i], result)
            remember("thread " + todo[i], result)
            i++
            current = []
            if (i % 25 === 0) log(`${progress(i, todo.length)} | ${total} thread messages`)
        }

        int = setInterval(()=>{
            if (busy || Date.now() < waitUntil) return
            if (i >= todo.length) {
                clearInterval(int)
                // threadMessages: every message in the thread, oldest first. null = no thread (or see threadError)
                const full = messages.map(m => {
                    const id = m.thread?.id || (m.type === 18 && m.message_reference?.channel_id)
                    const result = owner.get(id) === m ? threads.get(id) : undefined
                    return {...m, threadMessages: result?.messages || null, ...(result?.error && {threadError: result.error})}
                })
                log(`PART 2 done in ${time(Date.now() - startedAt)}: ${full.filter(m => m.threadMessages).length} threads with ${full.reduce((n, m) => n + (m.threadMessages?.length || 0), 0)} messages`)
                log(`this run: ${failed} threads couldn't be opened, ${short} had fewer messages than discord's own count`)
                download("auctions_with_threads.json", full)
                storage("readwrite", s => s.clear()).catch(() => {})
                log("all done")
                return
            }
            const id = todo[i]
            get(`/channels/${id}/messages?limit=100` + (current.length ? "&before=" + current[current.length-1].id : "")).then(data=>{
                if (!data) return
                if (data.code) {
                    failed++
                    log(`thread ${id}: ${data.message}, skipped`)
                    return next({error: data.message})
                }
                current.push(...data.map(hideMe))
                // discord's count leaves out the automatic first message (type 21)
                const missing = (owner.get(id).thread?.message_count || 0) - current.filter(m => m.type !== 21).length
                if (data.length === 100 || (data.length > 0 && missing > 0)) return // there may be more, get the next page
                if (missing > 0) short++
                total += current.length
                next({messages: current.sort(byId)})
            })
        }, threadDelay)
    }

    const opening = indexedDB.open("auction-scrape", 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore("progress")
    opening.onerror = () => log(`STOPPED: the browser's storage isn't available (${opening.error.message})`)
    opening.onsuccess = async () => {
        db = opening.result
        if (startOver) await storage("readwrite", s => s.clear())
        const messages = await storage("readonly", s => s.get("messages"))
        if (!messages) {
            await storage("readwrite", s => s.clear())
            return scrape()
        }
        const keys = (await storage("readonly", s => s.getAllKeys())).filter(key => key.startsWith("thread "))
        const threads = new Map()
        for (const key of keys) threads.set(key.slice(7), await storage("readonly", s => s.get(key)))
        log(`continuing the unfinished run, its newest message is from ${new Date(messages.at(-1).timestamp).toLocaleString()} (set startOver to true to start from scratch)`)
        scrapeThreads(messages, threads)
    }
}
