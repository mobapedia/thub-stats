// trade pitches: gets every message. also works for shops, just change the channel id and set stopAt to ""
// paste into the browser console on discord.com. downloads trade_pitches.json
{
    const token = "" // your discord token, never share or upload it
    const channel = "1510397210620330222"
    const stopAt = "1586914344484999271" // id of a message you already have, only gets newer ones. "" = everything. update.py keeps this up to date
    const delay = 5000

    if (!token) throw new Error("put your token at the top of the script first")

    // discord marks reactions you made yourself, this hides that
    const hideMe = m => { for (const r of m.reactions || []) r.me = r.me_burst = r.burst_me = false; return m }
    let int, offset, page = 0, busy = false, waitUntil = 0, failures = 0
    const found = new Map()
    const log = (...args) => console.log(`[${new Date().toLocaleTimeString()}]`, ...args)
    const save = () => {
        const messages = [...found.values()].sort((a, b) => BigInt(a.id) < BigInt(b.id) ? -1 : 1)
        const a = document.createElement("a")
        a.href = URL.createObjectURL(new Blob([JSON.stringify(messages)], {type: "application/json"}))
        a.download = "trade_pitches.json"
        a.click()
        log(`downloaded trade_pitches.json with ${messages.length} messages`)
    }
    const stop = reason => { clearInterval(int); log("STOPPED: " + reason); if (found.size) save() }
    window.stopScript = () => stop("by you, the file only has the newest messages")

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
                if (!found.size) return log("STOPPED: nothing new")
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
