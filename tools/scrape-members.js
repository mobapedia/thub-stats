// TEST: reads the member list on the right side of discord, by scrolling through it
// open the server in your browser with the member list showing, then paste this into the console. no token needed
// it remembers everyone it has seen, so running it again at another time adds people who were offline before
{
    const repeatMinutes = 0 // for example 15 = scans again every 15 minutes while the tab is open. 0 = once
    const startOver = false // true = forget everyone from earlier runs
    const wait = 500 // after each scroll, so discord can load the next people

    const log = (...args) => console.log(`[${new Date().toLocaleTimeString()}]`, ...args)
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
    let stopped = false
    window.stopScript = () => { stopped = true; log("stopping") }

    // ---- everyone seen so far is kept in the browser's storage

    const storage = (mode, action) => new Promise((resolve, reject) => {
        const open = indexedDB.open("thub-members", 1)
        open.onupgradeneeded = () => open.result.createObjectStore("seen")
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
            const request = action(open.result.transaction("seen", mode).objectStore("seen"))
            request.onsuccess = () => resolve(request.result)
            request.onerror = () => reject(request.error)
        }
    })

    // ---- reading the page

    // the headings look like "Gold Trader — 7"
    const heading = el => {
        const m = el.textContent.match(/^(.+?)\s*[—–-]\s*([\d,.]+)/)
        return m && {name: m[1].trim(), count: +m[2].replace(/\D/g, "")}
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
            if (!found.nick && typeof props.nick === "string") found.nick = props.nick
        }
        const name = row.querySelector('[class*="username"]'), picture = row.querySelector('img[src*="/avatars/"], img[src*="/users/"]')?.src.match(/\/(?:avatars|users)\/(\d+)\//)
        const id = found.user?.id || picture?.[1]
        if (!id) return null
        return {id, username: found.user?.username || null, display: found.nick || name?.textContent.trim() || found.user?.globalName || null, color: found.color || (name && getComputedStyle(name).color) || null, bot: Boolean(found.user?.bot)}
    }

    const scan = async () => {
        const place = findList()
        if (!place) throw new Error("can't find the member list, open it with the button at the top right of the channel first")
        const {list, scroller} = place, groups = new Map(), people = new Map()
        const member = '[data-list-item-id^="members-"], [class*="member_"]'
        const visible = () => ({
            headings: [...list.querySelectorAll('h2, h3, [class*="membersGroup"]')].filter(el => heading(el)),
            rows: [...list.querySelectorAll(member)].filter(el => !el.parentElement.closest(member) && !el.querySelector('h2, h3, [class*="membersGroup"]') && !/^H[23]$/.test(el.tagName)),
        })
        const short = () => [...groups].filter(([name, count]) => [...people.values()].filter(p => p.group === name).length < count)
        let unreadable = 0
        // goes over it again if someone is missing, people can move around while it scrolls
        for (let pass = 1; pass <= 3 && !stopped; pass++) {
            let carried = null, bottom = 0
            scroller.scrollTop = 0
            await sleep(wait * 2)
            while (!stopped) {
                // empty rows are still loading. discord can redraw them, so look again every time
                let now = visible(), missing = 1
                for (let tries = 0; tries < 8; tries++) {
                    missing = now.rows.filter(row => !readRow(row, list)).length
                    if (!missing && now.rows.length) break
                    await sleep(wait)
                    now = visible()
                }
                if (pass > 1) unreadable = Math.max(unreadable, missing)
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
                await sleep(wait)
            }
            if (!short().length) break
            log(`pass ${pass}: ${people.size} people, still missing some in ${short().map(x => x[0]).join(", ")}`)
        }
        scroller.scrollTop = 0
        return {groups, people, unreadable}
    }

    const run = async () => {
        if (startOver) await storage("readwrite", s => s.clear())
        do {
            log("scanning, keep this tab open and don't scroll the member list")
            const {groups, people, unreadable} = await scan()
            if (!people.size) throw new Error("found the list but couldn't read anyone from it")
            // name color -> group, to tell what role someone who is offline has
            const colors = {}
            for (const p of people.values()) if (p.group && !/^(online|offline)$/i.test(p.group) && p.color) ((colors[p.color] ??= {})[p.group] ??= 0, colors[p.color][p.group]++)
            const now = new Date().toISOString(), seen = new Map(Object.entries(await storage("readonly", s => s.get("people")) || {})), before = seen.size
            for (const p of people.values()) {
                const offline = /^(online|offline)$/i.test(p.group || ""), guess = offline && p.color && colors[p.color] ? Object.entries(colors[p.color]).sort((a, b) => b[1] - a[1])[0][0] : null
                const old = seen.get(p.id)
                seen.set(p.id, {...p, role: !offline ? p.group : guess || old?.role || null, fromColor: Boolean(offline && guess), seen: now})
            }
            await storage("readwrite", s => s.put(Object.fromEntries(seen), "people"))
            console.table([...groups].map(([name, count]) => ({group: name, "discord says": count, found: [...people.values()].filter(p => p.group === name).length})))
            log(`${people.size} people in the list now, ${seen.size - before} new, ${seen.size} in total${unreadable ? `, up to ${unreadable} rows couldn't be read` : ""}`)
            const a = document.createElement("a")
            a.href = URL.createObjectURL(new Blob([JSON.stringify({date: now, groups: [...groups].map(([name, count]) => ({name, count})), members: [...seen.values()]})], {type: "application/json"}))
            a.download = "members.json"
            if (!repeatMinutes || stopped) a.click()
            else {
                log(`next scan in ${repeatMinutes} minutes. run stopScript() to stop and download`)
                for (let i = 0; i < repeatMinutes * 60 && !stopped; i++) await sleep(1000)
                if (stopped) a.click()
            }
        } while (repeatMinutes && !stopped)
        log("all done, downloaded members.json")
    }
    run().catch(err => {
        log("STOPPED: " + err.message)
        // helps to fix it if discord changed the page
        const list = document.querySelector('[data-list-id^="members-"]') || document.querySelector('aside')
        log("for debugging:", {list: list?.outerHTML.slice(0, 300), ids: [...document.querySelectorAll("[data-list-id]")].map(el => el.dataset.listId.replace(/\d{5,}/g, "…")), row: list?.querySelector('[data-list-item-id], [class*="member"]')?.outerHTML.slice(0, 500)})
    })
}
