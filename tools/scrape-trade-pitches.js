// trade pitches and shops: gets every message
// paste into the browser console on discord.com and choose the current file (trade_pitches.json or one from data/raw/shops).
// stops at the last message in it and downloads the updated file. it uses the channel the file is from
{
    const token = "" // your discord token, never share or upload it
    let channel = "1510397210620330222"
    const recheckDays = 0 // 0 = only new messages
    const fileName = "trade_pitches.json"
    const delay = 5000

    if (!token) throw new Error("put your token at the top of the script first")

    // discord marks reactions you made yourself, this hides that
    const hideMe = m => { for (const r of m.reactions || []) r.me = r.me_burst = r.burst_me = false; return m }
    const byId = (a, b) => BigInt(a.id) < BigInt(b.id) ? -1 : 1 // ids are too big for normal numbers so they need BigInt
    let int, offset, page = 0, busy = false, waitUntil = 0, failures = 0, known = [], stopAt = "", saveAs = fileName
    const found = new Map()
    const log = (...args) => console.log(`[${new Date().toLocaleTimeString()}]`, ...args)
    // asks for the file you already have, so only newer messages are scraped and then added to it
    const start = then => {
        const box = document.createElement("div")
        box.style.cssText = "position:fixed;top:20px;left:50%;transform:translateX(-50%);z-index:99999;background:#111;color:#eee;padding:16px;border-radius:6px;font:14px sans-serif;display:flex;gap:8px;align-items:center"
        const button = (text, click) => { const b = document.createElement("button"); b.textContent = text; b.style.cssText = "padding:6px 10px;cursor:pointer"; b.onclick = click; box.append(b) }
        box.append(fileName)
        button("Choose the current file", () => {
            const input = document.createElement("input")
            input.type = "file"
            input.accept = ".json"
            input.onchange = async () => {
                const file = input.files[0]
                let known
                try { known = JSON.parse(await file.text()) } catch {}
                if (!Array.isArray(known) || !known.length || !known.every(m => m.id && m.channel_id)) return log(`${file.name} isn't the right file`)
                box.remove()
                known.sort(byId)
                then(known, file.name)
            }
            input.click()
        })
        button("Scrape everything", () => { box.remove(); then([], fileName) })
        button("Cancel", () => box.remove())
        document.body.append(box)
        log("choose the current " + fileName + " in the box at the top of the page")
    }
    // the last message to go back to. messages from the last few days before it are checked again
    const lastKnown = known => {
        if (!known.length) return ""
        const cutoff = Date.parse(known.at(-1).timestamp) - recheckDays * 864e5
        return known.filter(m => Date.parse(m.timestamp) <= cutoff).at(-1)?.id || ""
    }
    const addTo = (known, fresh) => {
        const all = new Map(known.map(m => [m.id, m]))
        for (const m of fresh) all.set(m.id, m)
        log(`${all.size - known.length} new messages, ${fresh.length - all.size + known.length} checked again, ${all.size} in total`)
        return [...all.values()].sort(byId)
    }

    const save = () => {
        const a = document.createElement("a")
        a.href = URL.createObjectURL(new Blob([JSON.stringify(addTo(known, [...found.values()]))], {type: "application/json"}))
        a.download = saveAs
        a.click()
        log("downloaded " + saveAs)
    }
    const stop = reason => {
        clearInterval(int)
        log("STOPPED: " + reason)
        if (found.size && !known.length) save()
        else log("nothing saved, there would be a gap between your file and the new messages")
    }
    window.stopScript = () => stop("by you")

    const scrape = () => {
        log("started, run stopScript() to stop early")
        int = setInterval(()=>{
            if (busy || Date.now() < waitUntil) return // never start a request before the last one is finished
            busy = true
            fetch(`https://discord.com/api/v9/channels/${channel}/messages?limit=100` + (offset ? "&before=" + offset : ""), {
                headers: {"authorization": token}
            }).then(res=>res.json().then(data=>{
                if (res.status === 429) {
                    const wait = data.retry_after + 1 // 1 extra second
                    waitUntil = Date.now() + wait * 1000
                    return log(`rate limited, waiting ${wait.toFixed(1)}s`)
                }
                if ([400, 401, 403, 404].includes(res.status)) return stop(`discord said ${res.status} ${data.message}`)
                if (!res.ok) throw new Error(`${res.status} ${data.message}`)
                failures = 0
                const fresh = data.filter(m => !stopAt || BigInt(m.id) > BigInt(stopAt))
                for (const m of fresh) found.set(m.id, hideMe(m))
                if (fresh.length === 0 || fresh.length < data.length) {
                    clearInterval(int)
                    if (!found.size) return log("nothing new, your file is up to date")
                    save()
                    return log("all done")
                }
                offset = data[data.length-1].id
                log(`page ${++page}: ${found.size} messages, back to ${new Date(data[data.length-1].timestamp).toLocaleString()}`)
            })).catch(err=>{
                failures++
                waitUntil = Date.now() + failures * 2000
                log(`request failed (${err.message}), try ${failures}/10`)
                if (failures >= 10) stop("too many failures in a row")
            }).finally(()=>{ busy = false })
        }, delay)
    }
    start((list, name) => {
        known = list
        if (known.length) [channel, saveAs] = [known[0].channel_id, name.replace(/ \(\d+\)(?=\.json$)/, "")]
        stopAt = lastKnown(known)
        scrape()
    })
}
