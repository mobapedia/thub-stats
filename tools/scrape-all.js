// gets everything (trade reports, auctions, trade pitches, shops, members' total trades) and downloads it as one zip
// paste into the browser console on discord.com, then choose what to do in the box at the top of the page:
//  - update: pick your current data (the zip from last time, or the data/raw folder) and it only gets what's new or changed.
//    tick what it should go through completely again, for the few changes an update can't notice
//  - scrape everything: starts from nothing, takes a few hours
// open the member list on the right side first and leave it alone for the first minute or two, new members are found in it.
// the member list only shows people who can see the channel you have open, so someone with Auction Ban can be missing from it
// (and that role has no name color). that's why everyone who ever wrote something, and everyone who is suddenly gone from the list,
// gets looked up too. open the list in a channel everyone can see, not auctions.
// an auction ban on someone who is still in the list isn't noticed, tick "all members" to catch those
// keep the tab open and visible, browsers slow down tabs in the background. if it gets interrupted, paste it again to continue
{
    const token = "" // your discord token, never share or upload it
    const parts = ["members", "shops", "pitches", "auctions", "reports"] // remove what you don't need
    const recheckDays = 3 // trade reports from the last few days are checked again, for ones that got confirmed later

    const server = "1510397209072373881", botId = "1121272356476833793"
    const channels = {reports: "1510397210620330223", auctions: "1510397210813272104", pitches: "1510397210620330222"}
    const shopCategory = "1510397210813272107" // new shops in here are found automatically
    const shops = {
        "af-shop": "1511803706323112099", "da-plug": "1512751535539617863", "dungdeals": "1518625835752620184", "spawng00ds": "1512516374751219762",
        "alts-block-market": "1579213189512433694", "purity-shop": "1578410093752614944", "egerd-factory": "1568424773032222790",
        "albert-fish-enterprises": "1552961537768030278", "the-grocery-store": "1512735740717568010", "larp-shop": "1577207090412265472",
        "owos-mapart-market": "1550651243334995998", "sillyteam-incorporated": "1580226698023276664", "diamond-deals": "1579907695538872502",
        "khf-emporium": "1586771575321919519",
    }
    const pageDelay = 5000 // between pages of messages
    const quickDelay = 1500 // between threads and reactions
    const profileDelay = 3000 // between profiles
    const listDelay = 500 // between scrolls of the member list
    let again = {} // what to go through completely again, chosen in the box
    const FILES = {reports: "trade_reports_checked.json", auctions: "auctions_with_threads.json", pitches: "trade_pitches.json"}

    if (!token) throw new Error("put your token at the top of the script first")

    const log = (...args) => console.log(`[${new Date().toLocaleTimeString()}]`, ...args)
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
    const time = ms => {
        const s = Math.round(ms / 1000)
        return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m`
    }
    const byId = (a, b) => BigInt(a.id) < BigInt(b.id) ? -1 : 1 // ids are too big for normal numbers so they need BigInt
    // discord marks reactions you made yourself, this hides that
    const hideMe = m => { for (const r of m.reactions || []) r.me = r.me_burst = r.burst_me = false; return m }
    let stopped = false
    window.stopScript = () => { stopped = true; log("stopping after this request, paste the script again to continue") }

    // ---- requests, one at a time

    let nextAt = 0
    const get = async (url, delay) => {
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
            if (res.status === 429 || res.status === 202) {
                const wait = (data.retry_after || 3) * 1000 + 1000 // 1 extra second, waiting the exact time gets limited again
                nextAt = Date.now() + wait
                log(`rate limited, waiting ${time(wait)}`)
                continue
            }
            if (res.status === 401) throw new Error("wrong token")
            if (res.headers.get("x-ratelimit-remaining") === "0") nextAt = Math.max(nextAt, Date.now() + res.headers.get("x-ratelimit-reset-after") * 1000 + 1000)
            return data // can be an error like {code: 10003, message: "Unknown Channel"}
        }
    }

    // ---- progress is kept in the browser's storage, so an unfinished run survives closing the tab

    let db
    const openDb = () => new Promise((resolve, reject) => {
        const request = indexedDB.open("thub-scrape", 1)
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
    // does something once, and after an interruption gives back what it was
    const once = async (key, action) => {
        const before = await load(key)
        if (before !== undefined) return before
        const value = await action()
        await save(key, value)
        return value
    }

    // ---- zip files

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
    const readZip = async file => {
        const bytes = new Uint8Array(await file.arrayBuffer()), view = new DataView(bytes.buffer), files = []
        let end = bytes.length - 22
        while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
        if (end < 0) throw new Error("not a zip file")
        for (let i = 0, at = view.getUint32(end + 16, true); i < view.getUint16(end + 10, true); i++) {
            const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true), nameLength = view.getUint16(at + 28, true), start = view.getUint32(at + 42, true)
            const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)), from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true)
            const data = bytes.subarray(from, from + size)
            if (name.endsWith(".json")) files.push({name, text: new TextDecoder().decode(method ? await pipe(data, new DecompressionStream("deflate-raw")) : data)})
            at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
        }
        return files
    }

    // ---- scraping

    // every message in a channel, or only the ones after stopAt. oldest first
    const getMessages = async (channel, name, stopAt) => {
        const found = new Map()
        for (let page = 1, before = ""; ; page++) {
            const data = await get(`/channels/${channel}/messages?limit=100${before && "&before=" + before}`, pageDelay)
            if (!Array.isArray(data)) throw new Error(`${name}: discord said ${data.message}`)
            const fresh = data.filter(m => !stopAt || BigInt(m.id) > BigInt(stopAt))
            for (const m of fresh) found.set(m.id, hideMe(m))
            if (data.length) log(`${name}, page ${page}: ${found.size} messages, back to ${new Date(data.at(-1).timestamp).toLocaleDateString()}`)
            if (data.length < 100 || fresh.length < data.length) return [...found.values()].sort(byId)
            before = data.at(-1).id
        }
    }
    // adds new messages and replaces edited ones. deleted ones are kept
    const addTo = (known, fresh, name) => {
        const all = new Map(known.map(m => [m.id, m])), edited = fresh.filter(m => all.has(m.id) && all.get(m.id).content !== m.content).length
        for (const m of fresh) all.set(m.id, m)
        log(`${name}: ${all.size - known.length} new, ${edited} edited, ${all.size} in total`)
        return [...all.values()].sort(byId)
    }
    const progress = (name, i, total, started) => {
        if (i % 25 === 0 || i === total) log(`${name}: ${i}/${total} (${(i / total * 100).toFixed(1)}%), ~${time((Date.now() - started) / i * (total - i))} left`)
    }

    const scrapeShops = async known => {
        const list = new Map(Object.entries(shops).map(([name, id]) => [id, name]))
        for (const [name, messages] of Object.entries(known.shops)) if (messages[0]) list.set(messages[0].channel_id, name)
        const all = await once("channels", () => get(`/guilds/${server}/channels`, pageDelay))
        if (Array.isArray(all)) for (const c of all) if (c.parent_id === shopCategory && [0, 5].includes(c.type) && !list.has(c.id)) {
            list.set(c.id, c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || c.id)
            log(`found a new shop: ${list.get(c.id)}`)
        }
        const files = {}
        for (const [id, name] of list) {
            const before = known.shops[name] || []
            try {
                const fresh = await once("shop " + id, () => getMessages(id, name))
                files[`shops/${name}.json`] = addTo(before, fresh, name)
            } catch (err) {
                if (!err.message.startsWith(name + ":")) throw err
                log(`${err.message}, skipped`)
                if (before.length) files[`shops/${name}.json`] = before
            }
        }
        return files
    }

    const scrapePitches = async known => ({[FILES.pitches]: addTo(known.pitches, await once("pitches", () => getMessages(channels.pitches, "trade pitches")), "trade pitches")})

    const scrapeAuctions = async known => {
        const posts = await once("auctions", () => getMessages(channels.auctions, "auctions")), old = new Map(known.auctions.map(m => [m.id, m]))
        // thread id -> the auction message it belongs to
        const owner = new Map()
        for (const m of posts) if (m.thread) owner.set(m.thread.id, m)
        // type 18 = "started a thread". only needed if the auction message itself was deleted
        for (const m of posts) {
            const id = m.type === 18 && m.message_reference?.channel_id
            if (id && id !== channels.auctions && !owner.has(id)) owner.set(id, m)
        }
        // discord says what the last message in each thread is, so a chat is only read again if that changed
        const upToDate = m => {
            const before = old.get(m.id)
            if (!before?.threadMessages || again.auctions) return null
            const last = m.thread?.last_message_id, newest = before.threadMessages.reduce((max, x) => BigInt(x.id) > max ? BigInt(x.id) : max, 0n)
            return !last || BigInt(last) <= newest || last === before.thread?.last_message_id ? before.threadMessages : null
        }
        const chats = new Map(), todo = []
        for (const [id, m] of owner) { const messages = upToDate(m); messages ? chats.set(id, {messages}) : todo.push(id) }
        log(`auction chats: ${chats.size} unchanged, ${todo.length} to read, about ${time(todo.length * quickDelay)}`)
        const started = Date.now()
        for (let i = 0; i < todo.length; i++) {
            const id = todo[i]
            chats.set(id, await once("thread " + id, async () => {
                const messages = []
                for (;;) {
                    const data = await get(`/channels/${id}/messages?limit=100${messages.length ? "&before=" + messages.at(-1).id : ""}`, quickDelay)
                    if (!Array.isArray(data)) { log(`thread ${id}: ${data.message}, skipped`); return {error: data.message} }
                    messages.push(...data.map(hideMe))
                    if (data.length < 100) return {messages: messages.sort(byId)}
                }
            }))
            progress("auction chats", i + 1, todo.length, started)
        }
        // threadMessages: every message in the thread, oldest first. null = no thread (or see threadError)
        const edited = []
        const full = posts.map(m => {
            const id = m.thread?.id || (m.type === 18 && m.message_reference?.channel_id), chat = owner.get(id) === m ? chats.get(id) : undefined
            const before = old.get(m.id)?.threadMessages, now = new Map((before || []).map(x => [x.id, x])) // deleted messages stay
            if (chat?.messages?.some(x => now.has(x.id) && now.get(x.id).content !== x.content)) edited.push(id)
            for (const x of chat?.messages || []) now.set(x.id, x)
            return {...m, threadMessages: chat?.messages || before ? [...now.values()].sort(byId) : null, ...(chat?.error && {threadError: chat.error})}
        })
        if (edited.length) log(`auctions with edited messages: ${edited.map(id => `https://discord.com/channels/${server}/${id}`).join(" ")}`)
        return {[FILES.auctions]: addTo(known.auctions, full, "auctions")}
    }

    const scrapeReports = async known => {
        const before = known.reports, cutoff = before.length ? Date.parse(before.at(-1).timestamp) - recheckDays * 864e5 : 0
        const stopAt = again.reports ? "" : before.filter(m => Date.parse(m.timestamp) <= cutoff).at(-1)?.id || ""
        const messages = await once("reports", () => getMessages(channels.reports, "trade reports", stopAt))
        const confirmed = new Set(before.filter(m => m.legitReaction).map(m => m.id)), hasCheck = m => Boolean(m.reactions?.some(r => r.emoji.name === "✅"))
        const todo = messages.filter(m => hasCheck(m) && !confirmed.has(m.id)), results = new Map(), started = Date.now()
        log(`trade reports: checking who reacted to ${todo.length}, about ${time(todo.length * quickDelay)}`)
        for (let i = 0; i < todo.length; i++) {
            const id = todo[i].id
            // true = ✅ from the bot, false = ✅ but not from the bot, null = deleted before it could be checked
            results.set(id, await once("reaction " + id, async () => {
                for (let after = ""; ;) {
                    const users = await get(`/channels/${channels.reports}/messages/${id}/reactions/%E2%9C%85?limit=100&type=0${after}`, quickDelay)
                    if (users.code === 10008) return null
                    if (!Array.isArray(users)) return false // the ✅ was removed in the meantime
                    if (users.some(u => u.id === botId)) return true
                    if (users.length < 100) return false
                    after = "&after=" + users.at(-1).id
                }
            }))
            progress("reactions", i + 1, todo.length, started)
        }
        const all = addTo(before, messages.map(m => ({...m, legitReaction: !hasCheck(m) ? null : confirmed.has(m.id) ? true : results.get(m.id)})), "trade reports")
        return {[FILES.reports]: all, "trade_reports.json": all.map(({legitReaction, ...m}) => m)}
    }

    // ---- members: who is in the server comes from the member list on the right side of discord, by scrolling through it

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

    // the trade bot gives a role for each digit: 300 + 50 + 1 = 351 trades, $1000 + $300 = $1300, i 10 + i 5 = 15 ingots
    const total = (names, pattern) => Math.round(names.reduce((sum, name) => sum + +(name.match(pattern)?.[1] || 0), 0) * 100) / 100
    const ranks = ["Bedrock", "Amethyst", "Netherite", "Diamond", "Emerald", "Lapis", "Gold", "Iron", "Copper"]
    const flags = ["Scammer", "Blackmailer", "Time Waster", "Purity Banned", "Server Mute", "Auction Ban", "Trade Pitch Mute", "Reformed Scammer"]
    const readRoles = names => ({rank: ranks.find(r => names.includes(r + " Trader")) || null, trades: total(names, /^(\d+)$/), dollars: total(names, /^\$([\d.]+)$/), ingots: total(names, /^i ([\d.]+)$/), ...(flags.some(f => names.includes(f)) && {flags: flags.filter(f => names.includes(f))})})

    // everyone's totals. they only change with a confirmed trade, so an update only looks up people with new trades and new members
    const counts = m => m.trades || m.dollars || m.ingots || m.flags || m.was
    // totals get reset with an auction ban, so the highest ones someone had are kept in "was"
    const keepHighest = (now, before) => {
        const was = before?.was?.trades > (before?.trades || 0) ? before.was : before
        if (was?.trades > now.trades) now.was = {trades: was.trades, dollars: was.dollars, ingots: was.ingots}
        return now
    }
    // name colors of the roles in flags, to notice when someone got one
    const flagColors = ["#ff0000", "#fc0000", "#e74c3c", "#ff8183", "#a84300", "#e67e22"]
    // offline people aren't listed under their rank, but their name has its color
    const rankColors = {"#433d40": "Netherite", "#4cadd0": "Diamond", "#369876": "Emerald", "#2d36ad": "Lapis", "#f1c40f": "Gold", "#8799ae": "Iron", "#aa3b3b": "Copper"}
    const scrapeMembers = async (before, list, reports, others) => {
        const roles = await once("roles", () => get(`/guilds/${server}/roles`, quickDelay))
        if (!Array.isArray(roles)) throw new Error(`couldn't get the roles, discord said "${roles.message}"`)
        const names = new Map(roles.map(r => [r.id, r.name])), known = new Map((before?.members || []).filter(counts).map(m => [m.id, m])), none = new Set(before?.none || []), left = new Set(before?.left || [])
        const usernames = {}, traded = new Set(), bots = new Set(), todo = new Set(), since = before ? Date.parse(before.date) - recheckDays * 864e5 : 0
        for (const m of reports) for (const user of [m.author, ...(m.mentions || [])]) {
            usernames[user.id] = user.username
            traded.add(user.id)
            if (user.bot) bots.add(user.id)
            if (!user.bot && m.legitReaction && Date.parse(m.timestamp) > since) todo.add(user.id)
        }
        for (const p of list || []) { usernames[p.id] ??= p.username; if (!p.bot && (!known.has(p.id) && !none.has(p.id) || flagColors.includes(p.color) || flags.includes(p.group))) todo.add(p.id) }
        // a different rank than last time
        for (const p of list || []) {
            const rank = p.group?.match(/^(\w+) Trader$/)?.[1] || rankColors[p.color]
            if (!p.bot && ranks.includes(rank) && rank !== known.get(p.id)?.rank) todo.add(p.id)
        }
        for (const m of known.values()) if (m.flags && !left.has(m.id)) todo.add(m.id) // these can be taken away again
        // people the member list doesn't show: the ones who wrote or were mentioned somewhere, and the ones who were known before.
        // they either left or can't see the channel, like with Auction Ban
        const inList = new Set((list || []).map(p => p.id)), isNew = id => !known.has(id) && !none.has(id) && !left.has(id)
        for (const m of others) for (const user of [m.author, ...(m.mentions || [])]) {
            usernames[user.id] ??= user.username
            if (!user.bot && isNew(user.id)) todo.add(user.id)
        }
        for (const id of traded) if (isNew(id) && !bots.has(id)) todo.add(id)
        if (inList.size > (known.size + none.size) / 2) for (const id of [...known.keys(), ...none]) if (!inList.has(id) && !left.has(id)) todo.add(id)
        for (const id of left) if (inList.has(id)) todo.add(id) // came back
        if (again.members) for (const id of [...known.keys(), ...none, ...left]) todo.add(id)
        log(`members: looking up ${todo.size}, about ${time(todo.size * profileDelay)}`)
        const started = Date.now(), ids = [...todo]
        for (let i = 0; i < ids.length; i++) {
            const id = ids[i]
            const found = await once("member " + id, async () => {
                const data = await get(`/users/${id}/profile?with_mutual_guilds=false&with_mutual_friends=false&guild_id=${server}`, profileDelay)
                if (Array.isArray(data.guild_member?.roles)) return {username: data.user?.username, roles: data.guild_member.roles}
                if (data.user || [10007, 10013, 50001].includes(data.code)) return {left: true} // the totals from before are kept
                log(`members: ${usernames[id] || id}: discord said "${data.message}"`)
                return {}
            })
            if (found.left) { left.add(id); none.delete(id) }
            if (found.roles) {
                left.delete(id)
                const member = keepHighest({id, username: found.username || usernames[id] || null, ...readRoles(found.roles.map(r => names.get(r) || ""))}, known.get(id))
                known.delete(id)
                none.delete(id)
                counts(member) ? known.set(id, member) : none.add(id)
            }
            progress("members", i + 1, ids.length, started)
        }
        const members = [...known.values()].map(({id, username, rank, trades, dollars, ingots, flags, was}) => ({id, username, rank, trades, dollars, ingots, ...(flags && {flags}), ...(was && {was})})).sort((a, b) => b.trades - a.trades)
        log(`members: ${members.length} with trades, ${left.size} left the server, ${members.filter(m => m.flags?.includes("Auction Ban")).length} with Auction Ban`)
        return {
            "raw/member_roles.json": {date: new Date().toISOString(), members, none: [...none].sort(), left: [...left].sort()},
            "analyzed/members.json": {date: new Date().toISOString().slice(0, 10), members: [...members.map(({id, username, ...rest}) => ({name: usernames[id] || username, ...rest})), ...[...none].filter(id => traded.has(id)).map(id => ({name: usernames[id], rank: null, trades: 0, dollars: 0, ingots: 0}))]},
        }
    }

    // ---- start

    // what an update can miss, ticked in the box
    const AGAIN = {
        members: "all members (totals changed without a trade report), about 40 minutes",
        reports: "all trade reports (edited or confirmed after more than " + recheckDays + " days), about 6 minutes",
        auctions: "all auction chats (edits nobody replied to), about 40 minutes",
    }

    const empty = () => ({reports: [], auctions: [], pitches: [], shops: {}, members: null})
    // sorts files by what's in them, so names and folders don't matter
    const readKnown = files => {
        const known = empty()
        for (const {name, text} of files) {
            let data
            try { data = JSON.parse(text) } catch { continue }
            if (Array.isArray(data.members) && data.members.some(m => m.id && "trades" in m)) known.members = {none: data.members.filter(m => !counts(m)).map(m => m.id), ...data}
            const first = Array.isArray(data) && data[0]
            if (!first?.id || !first.channel_id) continue
            data.sort(byId)
            if (first.channel_id === channels.reports) { if ("legitReaction" in first) known.reports = data }
            else if (first.channel_id === channels.auctions) { if ("threadMessages" in first) known.auctions = data }
            else if (first.channel_id === channels.pitches) known.pitches = data
            else known.shops[name.split("/").at(-1).replace(/\.json$/, "")] = data
        }
        return known
    }
    const run = async () => {
        const started = Date.now()
        try {
            again = await load("again") || {}
            const known = readKnown(await load("known")), files = {}
            const steps = {shops: scrapeShops, pitches: scrapePitches, auctions: scrapeAuctions, reports: scrapeReports}
            const people = parts.includes("members") && await once("member list", () => scanMembers()).catch(err => { if (stopped) throw err; log(`member list skipped: ${err.message}`); return null })
            for (const part of ["shops", "pitches", "auctions", "reports"]) if (parts.includes(part)) Object.assign(files, await steps[part](known))
            const members = parts.includes("members") ? await scrapeMembers(known.members, people, files[FILES.reports] || known.reports, [files[FILES.auctions] || known.auctions, files[FILES.pitches] || known.pitches, ...Object.values(known.shops), ...Object.entries(files).filter(([name]) => name.startsWith("shops/")).map(x => x[1])].flat().flatMap(m => [m, ...(m.threadMessages || [])])).catch(err => { if (stopped || /too many|wrong token/.test(err.message)) throw err; log(`members skipped: ${err.message}`); return {} }) : {}
            log("making the zip")
            const zip = await makeZip(Object.fromEntries([...Object.entries(files).map(([name, data]) => ["raw/" + name, data]), ...Object.entries(members)].map(([name, data]) => [name, JSON.stringify(data)])))
            const a = document.createElement("a")
            a.href = URL.createObjectURL(zip)
            a.download = `thub-data-${new Date().toISOString().slice(0, 10)}.zip`
            a.click()
            db.close()
            indexedDB.deleteDatabase("thub-scrape") // nothing stays in the browser once the file is downloaded
            log(`all done in ${time(Date.now() - started)}, downloaded ${a.download} (${(zip.size / 1e6).toFixed(1)} MB)`)
        } catch (err) {
            log(`STOPPED: ${err.message}. paste the script again to continue where it left off`)
        }
    }
    openDb().then(async () => {
        const box = document.createElement("div"), note = document.createElement("span"), unfinished = await load("known")
        box.style.cssText = "position:fixed;top:20px;left:50%;transform:translateX(-50%);z-index:99999;background:#111;color:#eee;padding:16px;border-radius:6px;font:14px sans-serif;display:flex;flex-wrap:wrap;gap:8px;align-items:center;width:max-content;max-width:min(90vw,620px)"
        const button = (text, click) => { const b = document.createElement("button"); b.textContent = text; b.style.cssText = "padding:6px 10px;cursor:pointer"; b.onclick = click; box.append(b) }
        const ticks = Object.entries(AGAIN).filter(([part]) => parts.includes(part)).map(([part, text]) => {
            const label = document.createElement("label"), input = document.createElement("input")
            input.type = "checkbox"
            label.style.cssText = "display:flex;gap:6px;align-items:center;cursor:pointer"
            label.append(input, text)
            return {part, input, label}
        })
        const begin = async (files, update) => {
            await storage("readwrite", s => s.clear())
            await save("again", Object.fromEntries(ticks.map(({part, input}) => [part, Boolean(update && input.checked)])))
            await save("known", files)
            box.remove()
            run()
        }
        const choose = folder => {
            const input = document.createElement("input")
            input.type = "file"
            if (folder) input.webkitdirectory = true
            else input.accept = ".zip"
            input.onchange = async () => {
                note.textContent = "reading"
                try {
                    const files = folder ? await Promise.all([...input.files].filter(f => f.name.endsWith(".json")).map(async f => ({name: f.name, text: await f.text()}))) : await readZip(input.files[0]), known = readKnown(files)
                    const missing = ["reports", "auctions", "pitches"].filter(part => parts.includes(part) && !known[part].length)
                    if (missing.length) return note.textContent = "missing " + missing.map(part => FILES[part]).join(", ")
                    log(`found ${known.reports.length} trade reports, ${known.auctions.length} auction messages, ${known.pitches.length} pitches, ${Object.keys(known.shops).length} shops`)
                    begin(files, true)
                } catch (err) { note.textContent = err.message }
            }
            input.click()
        }
        if (unfinished) button("Continue the unfinished run", () => { box.remove(); run() })
        button("Update from a zip", () => choose(false))
        button("Update from the data/raw folder", () => choose(true))
        button("Scrape everything", () => begin([]))
        button("Cancel", () => box.remove())
        box.append(note)
        if (ticks.length) {
            const list = document.createElement("div")
            list.style.cssText = "flex-basis:100%;display:grid;gap:6px;margin-top:6px"
            list.append("when updating, also go through these again:", ...ticks.map(t => t.label))
            box.append(list)
        }
        document.body.append(box)
        log("choose what to do in the box at the top of the page")
    }).catch(err => log(`STOPPED: the browser's storage isn't available (${err.message})`))
}
