// trade reports: gets every message, then checks that each ✅ is really from the bot
// paste into the browser console on discord.com. downloads trade_reports_checked.json
{
    const token = "" // your discord token, never share or upload it
    const channel = "1510397210620330223"
    const botId = "1121272356476833793"
    const stopAt = "1584410695867441337" // id of a message you already have, only gets newer ones. "" = everything. update.py keeps this up to date
    const messageDelay = 5000
    const reactionDelay = 1500
    // only to continue after the tab was closed: paste the file contents in place of the []
    const savedMessages = [] // messages.json
    const savedResults = [] // reactions.json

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
            if (res.status === 401 || res.status === 403) {
                clearInterval(int)
                log(`STOPPED: discord said ${res.status} ${data.message} (wrong token or no access)`)
                return null
            }
            if (!res.ok && data.code !== 10008 && data.code !== 10014) throw new Error(`${res.status} ${data.message}`)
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
    const hasCheck = m => Boolean(m.reactions?.some(r => r.emoji.name === "✅"))

    // part 1: get every message
    const scrape = () => {
        let currentOffset = undefined, page = 0, duplicates = 0
        const found = new Map()
        startedAt = Date.now()
        log("PART 1: messages, " + (stopAt ? "back to " + new Date(idToTime(stopAt)).toLocaleString() : "the whole channel"))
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
                    download("messages.json", messages)
                    checkReactions(messages, [])
                    return
                }
                currentOffset = data[data.length-1].id
                log(`page ${++page}: +${data.length}, back to ${new Date(data[data.length-1].timestamp).toLocaleString()} | ${found.size} total, ${time(Date.now() - startedAt)} elapsed`)
            })
        }, messageDelay)
    }

    // part 2: check who reacted, only for messages with a ✅
    const checkReactions = (messages, previous) => {
        const results = new Map(previous.filter(r => r.botId === botId).map(r => [r.id, r]))
        const alreadyDone = results.size
        const todo = []
        let noReaction = 0
        for (const m of messages) {
            if (results.has(m.id)) continue
            if (hasCheck(m)) todo.push(m.id)
            else {
                noReaction++
                results.set(m.id, {id: m.id, botId, confirmed: false, reactors: 0})
            }
        }
        const save = () => download("reactions.json", [...results.values()].sort(byId))

        let i = 0, after = "", reactors = 0, byBot = 0, notByBot = 0, deleted = 0
        startedAt = Date.now()
        log(`PART 2: reactions, ${messages.length} messages: ${alreadyDone} done earlier, ${noReaction} have no ✅, ${todo.length} to check = ~${time(todo.length * reactionDelay)}`)
        window.unfinishedRun = {messages, results}
        window.stopScript = () => { clearInterval(int); log("stopped, paste the script again in this tab to continue"); save() }

        const next = (id, confirmed, extra) => {
            results.set(id, {id, botId, confirmed, reactors, ...extra})
            i++
            after = ""
            reactors = 0
            if (i % 25 === 0) log(`${progress(i, todo.length)} | ${byBot} by the bot, ${notByBot} not by the bot`)
            if (i % 1000 === 0 && i < todo.length) save() // backup in case the tab closes
        }

        int = setInterval(()=>{
            if (busy || Date.now() < waitUntil) return
            if (i >= todo.length) {
                clearInterval(int)
                // legitReaction: true = ✅ from the bot, false = ✅ but not from the bot, null = no ✅ (or deleted before it could be checked)
                const checked = messages.map(m => {
                    const result = results.get(m.id)
                    return {...m, legitReaction: hasCheck(m) && !result.deleted ? result.confirmed : null}
                })
                const count = value => checked.filter(m => m.legitReaction === value).length
                log(`PART 2 done in ${time(Date.now() - startedAt)}: ${count(true)}/${messages.length} confirmed by the bot (${(count(true) / messages.length * 100).toFixed(1)}%)`)
                log(`${count(false)} have a ✅ that isn't from the bot, ${count(null)} have no ✅ or were deleted (${deleted} deleted this run)`)
                save()
                download("trade_reports_checked.json", checked)
                delete window.unfinishedRun
                log("all done")
                return
            }
            const id = todo[i]
            get(`/channels/${channel}/messages/${id}/reactions/%E2%9C%85?limit=100&type=0${after}`).then(data=>{
                if (!data) return
                if (data.code === 10008) {
                    deleted++
                    log(`${id}: message was deleted`)
                    return next(id, false, {deleted: true})
                }
                if (data.code === 10014) data = [] // the ✅ was removed since part 1
                reactors += data.length
                if (data.some(user => user.id === botId)) {
                    byBot++
                    return next(id, true)
                }
                if (data.length === 100) { // more people reacted, get the next 100
                    after = "&after=" + data[data.length-1].id
                    return
                }
                notByBot++
                log(`${id}: ${reactors > 0 ? `✅ from ${reactors} user(s) but NOT the bot` : "✅ was removed since part 1"}`)
                next(id, false)
            })
        }, reactionDelay)
    }

    if (savedMessages.length) checkReactions(savedMessages, savedResults)
    else if (window.unfinishedRun) checkReactions(unfinishedRun.messages, [...unfinishedRun.results.values()])
    else scrape()
}
