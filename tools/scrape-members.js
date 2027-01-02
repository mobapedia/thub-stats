// gets every member's roles, and works out their total trades, dollars and ingots from them
// open the member list on the right side of discord, paste this into the console, and choose what to do in the box at the top of the page:
//  - update: pick your current data/raw/member_roles.json. looks up everyone in it and new members, and people who left keep their totals
//  - scrape everyone: starts from nothing, only finds who is in the member list
// the member list only shows people who can see the channel you have open, so someone with Auction Ban can be missing from it
// (and that role has no name color). scrape-all.js also looks up everyone who ever wrote something, so run that first and update
// from its member_roles.json. "scrape everyone" misses them. open the member list in a channel everyone can see
// downloads a zip like scrape-all.js does, and all_roles.json in it has every role of every member
// keep the tab open and visible. if it gets interrupted, paste it again to continue
{
    const token = "" // your discord token, never share or upload it
    const server = "1510397209072373881"
    const delay = 3000 // between profiles
    const listDelay = 500 // between scrolls of the member list

    if (!token) throw new Error("put your token at the top of the script first")

    const log = (...args) => console.log(`[${new Date().toLocaleTimeString()}]`, ...args)
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
    const time = ms => {
        const s = Math.round(ms / 1000)
        return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m`
    }
    let stopped = false
    window.stopScript = () => { stopped = true; log("stopping, paste the script again to continue") }

    // one request at a time
    let nextAt = 0
    const get = async url => {
        for (let failures = 0; ;) {
            if (stopped) throw new Error("stopped by you")
            await sleep(Math.max(0, nextAt - Date.now()))
            nextAt = Date.now() + delay
            let res, data
            try {
                res = await fetch("https://discord.com/api/v9" + url, {headers: {"authorization": token}})
                data = await res.json()
                if (res.status >= 500) throw new Error(`discord said ${res.status}`)
            } catch (err) {
                failures++
                log(`request failed (${err.message}), try ${failures}/10`)
                if (failures >= 10) throw new Error("too many failures in a row")
                nextAt = Date.now() + failures * 2000
                continue
            }
            if (res.status === 429) {
                const wait = (data.retry_after || 3) * 1000 + 1000 // 1 extra second, waiting the exact time gets limited again
                nextAt = Date.now() + wait
                log(`rate limited, waiting ${time(wait)}`)
                continue
            }
            if (res.status === 401) throw new Error("wrong token")
            if (res.headers.get("x-ratelimit-remaining") === "0") nextAt = Math.max(nextAt, Date.now() + res.headers.get("x-ratelimit-reset-after") * 1000 + 1000)
            return data // can be an error like {code: 10013, message: "Unknown User"}
        }
    }

    // progress is kept in the browser's storage until the file is downloaded
    let db
    const openDb = () => new Promise((resolve, reject) => {
        const request = indexedDB.open("thub-roles", 1)
        request.onupgradeneeded = () => request.result.createObjectStore("progress")
        request.onsuccess = () => resolve(db = request.result)
        request.onerror = () => reject(request.error)
    })
    const storage = (mode, action) => new Promise((resolve, reject) => {
        const request = action(db.transaction("progress", mode).objectStore("progress"))
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
    })
    const load = key => storage("readonly", s => s.get(key))
    const save = (key, value) => storage("readwrite", s => s.put(value, key))

    // the trade bot gives a role for each digit: 300 + 50 + 1 = 351 trades, $1000 + $300 = $1300, i 10 + i 5 = 15 ingots
    const total = (names, pattern) => Math.round(names.reduce((sum, name) => sum + +(name.match(pattern)?.[1] || 0), 0) * 100) / 100
    const ranks = ["Bedrock", "Amethyst", "Netherite", "Diamond", "Emerald", "Lapis", "Gold", "Iron", "Copper"]
    const flags = ["Scammer", "Blackmailer", "Time Waster", "Purity Banned", "Server Mute", "Auction Ban", "Trade Pitch Mute", "Reformed Scammer"]
    const readRoles = names => ({rank: ranks.find(r => names.includes(r + " Trader")) || null, trades: total(names, /^(\d+)$/), dollars: total(names, /^\$([\d.]+)$/), ingots: total(names, /^i ([\d.]+)$/), ...(flags.some(f => names.includes(f)) && {flags: flags.filter(f => names.includes(f))})})

    // ---- the member list on the right side of discord, read by scrolling through it

    // the headings read like "Gold Trader, 7 members" for screen readers, and "Gold Trader — 7" on screen
    const heading = el => {
        const m = el.textContent.match(/^(.+?), ([\d,.]+) members?/) || el.textContent.match(/^(.+?)\s*—\s*([\d,.]+)/)
        if (!m) return null
        const name = m[1].trim(), half = name.length / 2 // the text can be in there twice
        return {name: name.slice(0, half) === name.slice(half) ? name.slice(half) : name, count: +m[2].replace(/\D/g, "")}
    }
    const findList = () => {
        const list = document.querySelector('[data-list-id^="members-"]') || document.querySelector('aside [class*="members_"], [class*="membersWrap"] [class*="members_"]')
        if (!list) return null
        // the part that scrolls is the list itself or something around it
        for (let el = list; el; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 5 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return {list, scroller: el}
        return {list, scroller: list}
    }
    // discord keeps who a row is about in the page's react data: id, username and name color
    const readRow = (row, list) => {
        const key = Object.keys(row).find(k => k.startsWith("__reactFiber$")), found = {}
        for (let fiber = key && row[key], i = 0; fiber && i < 20 && fiber.stateNode !== list; fiber = fiber.return, i++) {
            const props = fiber.memoizedProps
            if (!props || typeof props !== "object") continue
            if (!found.user && props.user?.id && props.user.username) found.user = props.user
            if (!found.color && typeof props.colorString === "string") found.color = props.colorString
        }
        const picture = row.querySelector('img[src*="/avatars/"], img[src*="/users/"]')?.src.match(/\/(?:avatars|users)\/(\d+)\//)
        const id = found.user?.id || picture?.[1]
        if (!id) return null
        return {id, username: found.user?.username || null, color: found.color || null, bot: Boolean(found.user?.bot)}
    }

    const scanMembers = async () => {
        const place = findList()
        if (!place) throw new Error("can't find the member list, open it with the button at the top right of the channel first")
        const {list, scroller} = place, groups = new Map(), people = new Map()
        const member = '[data-list-item-id^="members-"], [class*="member_"]'
        const visible = () => ({
            headings: [...list.querySelectorAll('h2, h3, [class*="membersGroup"]')].filter(el => heading(el) && heading(el).name !== "Activity"),
            rows: [...list.querySelectorAll(member)].filter(el => !el.parentElement.closest(member) && !el.querySelector('h2, h3, [class*="membersGroup"]') && !/^H[23]$/.test(el.tagName)),
        })
        const short = () => [...groups].filter(([name, count]) => [...people.values()].filter(p => p.group === name).length < count)
        // goes over it again if someone is missing, people can move around while it scrolls
        for (let pass = 1; pass <= 3 && !stopped; pass++) {
            let carried = null, bottom = 0
            scroller.scrollTop = 0
            await sleep(listDelay * 2)
            while (!stopped) {
                // empty rows are still loading. discord can redraw them, so look again every time
                let now = visible(), missing = 1
                for (let tries = 0; tries < 8; tries++) {
                    missing = now.rows.filter(row => !readRow(row, list)).length
                    if (!missing && now.rows.length) break
                    await sleep(listDelay)
                    now = visible()
                }
                let group = null
                for (const el of [...now.headings, ...now.rows].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)) {
                    const h = now.headings.includes(el) && heading(el)
                    if (h) { group = h.name; groups.set(h.name, h.count) }
                    else {
                        const person = readRow(el, list)
                        if (!person) continue
                        group ??= people.get(person.id)?.group ?? carried
                        people.set(person.id, {...person, group})
                    }
                    carried = group
                }
                if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 3) { if (++bottom > 1) break }
                else bottom = 0
                scroller.scrollTop += scroller.clientHeight * .6
                await sleep(listDelay)
            }
            if (!short().length) break
            log(`member list, pass ${pass}: ${people.size} people, still missing some in ${short().map(x => x[0]).join(", ")}`)
        }
        scroller.scrollTop = 0
        if (stopped) throw new Error("stopped by you")
        for (const [name, count] of groups) log(`member list: ${name}, ${[...people.values()].filter(p => p.group === name).length} of ${count}`)
        return [...people.values()]
    }

    // totals get reset with an auction ban, so the highest ones someone had are kept in "was"
    const keepHighest = (now, before) => {
        const was = before?.was?.trades > (before?.trades || 0) ? before.was : before
        if (was?.trades > now.trades) now.was = {trades: was.trades, dollars: was.dollars, ingots: was.ingots}
        return now
    }

    // ---- zip file, done by hand since nothing can be imported here

    const crcTable = Array.from({length: 256}, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n >>> 0 })
    const crc32 = bytes => { let c = 0xffffffff; for (const b of bytes) c = crcTable[(c ^ b) & 255] ^ c >>> 8; return (c ^ 0xffffffff) >>> 0 }
    const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer())
    const makeZip = async files => {
        const out = [], list = []
        let offset = 0
        for (const [name, text] of Object.entries(files)) {
            const path = new TextEncoder().encode(name), bytes = new TextEncoder().encode(text), packed = await pipe(bytes, new CompressionStream("deflate-raw"))
            const now = new Date(), stamp = [now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate()]
            const header = (size, parts) => { const view = new DataView(new ArrayBuffer(size)); let at = 0; for (const [n, v] of parts) { n === 4 ? view.setUint32(at, v, true) : view.setUint16(at, v, true); at += n } return new Uint8Array(view.buffer) }
            const info = [[2, 20], [2, 0x800], [2, 8], [2, stamp[0]], [2, stamp[1]], [4, crc32(bytes)], [4, packed.length], [4, bytes.length], [2, path.length], [2, 0]]
            out.push(header(30, [[4, 0x04034b50], ...info]), path, packed)
            list.push(header(46, [[4, 0x02014b50], [2, 20], ...info, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), path)
            offset += 30 + path.length + packed.length
        }
        const size = list.reduce((n, x) => n + x.length, 0), end = new DataView(new ArrayBuffer(22)), n = Object.keys(files).length
        end.setUint32(0, 0x06054b50, true); end.setUint16(8, n, true); end.setUint16(10, n, true); end.setUint32(12, size, true); end.setUint32(16, offset, true)
        return new Blob([...out, ...list, new Uint8Array(end.buffer)], {type: "application/zip"})
    }

    const run = async () => {
        const started = Date.now()
        try {
            const people = await load("people")
            let roles = await load("roles")
            if (!roles) {
                roles = await get(`/guilds/${server}/roles`)
                if (!Array.isArray(roles)) throw new Error(`couldn't get the server's roles, discord said "${roles.message}"`)
                roles = roles.sort((a, b) => b.position - a.position).map(({id, name, position}) => ({id, name, position}))
                await save("roles", roles)
            }
            log(`${roles.length} roles, ${people.length} members, about ${time(people.length * delay)}`)

            const done = new Map()
            for (const p of people) { const before = await load("member " + p.id); if (before) done.set(p.id, before) }
            if (done.size) log(`${done.size} done earlier`)
            const todo = people.filter(p => !done.has(p.id)), failed = [], from = Date.now()
            for (let i = 0; i < todo.length; i++) {
                const {id, username} = todo[i], data = await get(`/users/${id}/profile?with_mutual_guilds=false&with_mutual_friends=false&guild_id=${server}`)
                if (Array.isArray(data.guild_member?.roles)) {
                    const member = {id, username: data.user?.username || username, joined: data.guild_member.joined_at || null, roles: data.guild_member.roles}
                    done.set(id, member)
                    await save("member " + id, member)
                } else if (data.user || [10007, 10013, 50001].includes(data.code)) {
                    done.set(id, {id, username, left: true})
                    await save("member " + id, {id, username, left: true})
                } else {
                    failed.push({id, username, error: data.message || "unknown"})
                    log(`${username}: discord said "${data.message}"`)
                    if (failed.length >= 10 && failed.length === i + 1) throw new Error("the first 10 profiles all failed")
                }
                if ((i + 1) % 25 === 0 || i + 1 === todo.length) log(`${i + 1}/${todo.length} (${((i + 1) / todo.length * 100).toFixed(1)}%), ~${time((Date.now() - from) / (i + 1) * (todo.length - i - 1))} left`)
            }

            const names = new Map(roles.map(r => [r.id, r.name])), order = new Map(roles.map((r, i) => [r.id, i]))
            const members = [...done.values()].filter(m => !m.left).map(({id, username, joined, roles}) => {
                const list = roles.filter(r => names.has(r)).sort((a, b) => order.get(a) - order.get(b)).map(r => names.get(r))
                return {id, username, joined, ...readRoles(list), roles: list}
            }).sort((a, b) => b.trades - a.trades)
            // people who left keep the totals from the file that was picked, like in scrape-all.js
            const counts = m => m.trades || m.dollars || m.ingots || m.flags || m.was
            const earlier = new Map((await load("before") || []).map(m => [m.id, m])), before = [...earlier.values()].filter(m => !members.some(x => x.id === m.id))
            const everyone = [...members.map(m => keepHighest({...m}, earlier.get(m.id))), ...before].map(({id, username, rank, trades, dollars, ingots, flags, was}) => ({id, username, rank, trades, dollars, ingots, ...(flags && {flags}), ...(was && {was})})).sort((a, b) => b.trades - a.trades)
            const date = new Date().toISOString(), zip = await makeZip(Object.fromEntries(Object.entries({
                "raw/member_roles.json": {date, members: everyone.filter(counts), none: everyone.filter(m => !counts(m)).map(m => m.id).sort(), left: [...done.values()].filter(m => m.left).map(m => m.id).sort()},
                "analyzed/members.json": {date: date.slice(0, 10), members: everyone.map(({id, username, ...rest}) => ({name: username, ...rest}))},
                "all_roles.json": {date, roles, members, left: [...done.values()].filter(m => m.left).map(({id, username}) => ({id, username})), failed},
            }).map(([name, data]) => [name, JSON.stringify(data)])))
            const a = document.createElement("a")
            a.href = URL.createObjectURL(zip)
            a.download = `thub-members-${date.slice(0, 10)}.zip`
            a.click()
            db.close()
            indexedDB.deleteDatabase("thub-roles") // nothing stays in the browser once the file is downloaded
            console.table(members.slice(0, 20).map(({username, rank, trades, dollars, ingots}) => ({username, rank, trades, dollars, ingots})))
            log(`all done in ${time(Date.now() - started)}: ${members.length} members, ${members.filter(m => m.trades).length} with trades, ${done.size - members.length} left the server, ${failed.length} failed. downloaded ${a.download}`)
        } catch (err) {
            log(`STOPPED: ${err.message}. paste the script again to continue where it left off`)
        }
    }

    openDb().then(async () => {
        const box = document.createElement("div"), note = document.createElement("span"), unfinished = await load("people")
        box.style.cssText = "position:fixed;top:20px;left:50%;transform:translateX(-50%);z-index:99999;background:#111;color:#eee;padding:16px;border-radius:6px;font:14px sans-serif;display:flex;gap:8px;align-items:center"
        const button = (text, click) => { const b = document.createElement("button"); b.textContent = text; b.style.cssText = "padding:6px 10px;cursor:pointer"; b.onclick = click; box.append(b) }
        if (unfinished) button("Continue the unfinished run", () => { box.remove(); run() })
        const begin = async (list, before = []) => {
            await storage("readwrite", s => s.clear())
            await save("before", before)
            await save("people", [...new Map(list.filter(m => !m.bot).map(({id, username}) => [id, {id, username}])).values()])
            box.remove()
            run()
        }
        button("Update from member_roles.json", () => {
            const input = document.createElement("input")
            input.type = "file"
            input.accept = ".json"
            input.onchange = async () => {
                try {
                    const data = JSON.parse(await input.files[0].text()), list = [...(data.members || []), ...[...(data.none || []), ...(data.left || [])].map(id => ({id, username: null}))].filter(m => /^\d{15,}$/.test(m.id))
                    if (!list.length) return note.textContent = "that file has no user ids in it"
                    note.textContent = "reading the member list, don't scroll it"
                    const found = await scanMembers().catch(err => { log(`member list skipped: ${err.message}`); return [] }) // for new members
                    await begin([...list, ...found], list.filter(m => m.username && "trades" in m))
                } catch (err) { note.textContent = err.message }
            }
            input.click()
        })
        button("Scrape everyone", async () => {
            note.textContent = "reading the member list, don't scroll it"
            try { await begin(await scanMembers()) } catch (err) { note.textContent = err.message }
        })
        button("Cancel", () => { box.remove(); db.close() })
        box.append(note)
        document.body.append(box)
        log("choose what to do in the box at the top of the page")
    }).catch(err => log(`STOPPED: the browser's storage isn't available (${err.message})`))
}
