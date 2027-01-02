// the menu behind the gear: theme, where the data comes from, downloads
{
    const menu = document.getElementById("menu"), gear = document.getElementById("gear")
    const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e }
    const pick = (accept, then) => { const input = el("input", {type: "file", accept}); input.onchange = () => input.files[0] && then(input.files[0]); input.click() }
    const message = el("p", {role: "status"})
    let own = new Map()

    // is this the right file for this part of the page
    const fits = {
        auctions: d => d[0]?.thread_id && "item" in d[0], pitches: d => d[0]?.message_id && Array.isArray(d[0].offers), reports: d => d[0]?.author && d.some(m => "legitReaction" in m),
        shops: d => Array.isArray(d.shops) && Array.isArray(d.prices) && d.items, rates: d => Array.isArray(d) && d.every(r => r.said && r.date), store: d => d.ranks && d.perks,
        members: d => Array.isArray(d.members) && d.members.every(m => m.name && "trades" in m),
        threads: d => d[0]?.author && d.some(m => "threadMessages" in m),
    }
    const choose = name => pick(".json,application/json", async file => {
        try {
            const text = await file.text()
            if (!fits[name](JSON.parse(text))) throw new Error()
            await storage("readwrite", s => s.put({text, file: file.name}, name))
            location.reload()
        } catch { message.textContent = `${file.name} isn't a ${FILES[name][0].toLowerCase()} file. It should look like data/${FILES[name][1]}.` }
    })

    // the same files as in data/csv, made from whatever data is loaded
    const save = names => {
        const all = makeSpreadsheets(DATA)
        for (const name of names) el("a", {href: URL.createObjectURL(new Blob([toCsv(...all[name].slice(1))], {type: "text/csv"})), download: name}).click()
    }

    const draw = () => {
        let theme = "system"
        try { theme = localStorage.getItem("thub-theme") || theme } catch {}
        const url = el("input", {type: "url", placeholder: "Link to another data folder", value: setting("data")})
        url.setAttribute("aria-label", "Link to another data folder")
        const use = () => {
            const v = url.value.trim()
            if (v && !/^https?:\/\//.test(v)) return message.textContent = "The link has to start with https://"
            setting("data", v && v.replace(/\/*$/, "/"))
            location.reload()
        }
        url.onkeydown = e => e.key === "Enter" && use()
        const custom = own.size || setting("data")
        menu.replaceChildren(
            el("div", {}, el("h2", {textContent: "Theme"}), el("div", {className: "seg"}, ...["System", "Light", "Dark"].map(name => {
                const b = el("button", {textContent: name, onclick() { setTheme(name.toLowerCase()); draw() }})
                b.setAttribute("aria-pressed", name.toLowerCase() === theme)
                return b
            }))),
            el("div", {}, el("h2", {textContent: "Data"}), el("p", {textContent: "Uses the files on GitHub unless you pick your own. Your files stay in this browser."}),
                ...Object.entries(FILES).map(([name, [label]]) => el("div", {className: "fr"}, el("span", {}, label, el("small", {className: own.has(name) ? "own" : "", textContent: own.get(name) || "default"})),
                    ...(own.has(name) ? [el("button", {textContent: "Reset", onclick: () => storage("readwrite", s => s.delete(name)).then(() => location.reload())})] : []),
                    el("button", {textContent: "Choose file", onclick: () => choose(name)}))),
                el("div", {className: "fr"}, url, el("button", {textContent: "Use", onclick: use})), message,
                ...(custom ? [el("button", {textContent: "Reset everything to default", onclick: () => { setting("data", ""); storage("readwrite", s => s.clear()).finally(() => location.reload()) }})] : [])),
            el("div", {}, el("h2", {textContent: "Download as a spreadsheet"}), el("div", {className: "dl"}, ...(DATA ? [el("button", {textContent: "All", onclick: () => save(Object.keys(makeSpreadsheets(DATA)))}),
                ...Object.entries(makeSpreadsheets(DATA)).map(([name, [label]]) => el("button", {textContent: label, onclick: () => save([name])}))] : []))),
            el("div", {}, el("a", {href: GITHUB, target: "_blank", rel: "noopener", textContent: "GitHub"})))
    }
    const toggle = open => { menu.hidden = !open; gear.setAttribute("aria-expanded", open); if (open) { message.textContent = ""; draw() } }
    gear.onclick = () => toggle(menu.hidden)
    document.addEventListener("pointerdown", e => { if (!menu.hidden && !e.composedPath().includes(menu) && !e.composedPath().includes(gear)) toggle(false) })
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !menu.hidden) { toggle(false); gear.focus() } })
    // which parts use the visitor's own file
    Promise.all(Object.keys(FILES).map(async name => [name, (await storage("readonly", s => s.get(name)).catch(() => null))?.file])).then(list => { own = new Map(list.filter(x => x[1])); if (!menu.hidden) draw() })
}
