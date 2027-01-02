{
// everyone's totals from the trade bot's roles on discord, next to the trades that were logged here
const $ = id => document.getElementById("l-" + id)
// name, trades it needs, color
const RANKS = [["Bedrock", 2000, "#6f6f6f"], ["Amethyst", 1000, "#9a6bd6"], ["Netherite", 500, "#5a4f52"], ["Diamond", 200, "#4fd0cf"], ["Emerald", 100, "#2fb866"], ["Lapis", 50, "#3c62c9"], ["Gold", 25, "#eec03c"], ["Iron", 10, "#d0d0d0"], ["Copper", 5, "#c6795a"]]
const FLAGS = {"Scammer": "#e5484d", "Blackmailer": "#e5734c", "Time Waster": "#e58f91", "Purity Banned": "#b8652f", "Server Mute": "#d0559b", "Auction Ban": "#8c8c8c", "Trade Pitch Mute": "#9a86c9", "Reformed Scammer": "#d9924a"}
const S = {rank: "all", flag: "", q: "", sort: "trades", dir: -1, n: 50}
const nf = (x, d = 0) => x.toLocaleString("en-US", {maximumFractionDigits: d})

const people = new Map(), last = new Map()
const person = name => { if (!people.has(name)) people.set(name, {name, logged: 0, ingots: 0, usd: 0, partners: new Set(), t: 0, bot: null}); return people.get(name) }
for (const r of DATA.trades.slice().sort((a, b) => a.t - b.t)) {
    if (!r.c || r.a === r.b) continue
    // both sides can report the same trade
    const pair = [r.a, r.b].sort().join("\n"), before = last.get(pair)
    last.set(pair, r)
    if (before && r.t - before.t < 12 * 36e5 && before.i === r.i && before.u === r.u) continue
    for (const [name, other] of [[r.a, r.b], [r.b, r.a]]) {
        const p = person(name)
        p.logged++
        p.ingots += r.i || 0
        p.usd += r.u || 0
        p.partners.add(other)
        p.t = Math.max(p.t, r.t)
    }
}
for (const m of DATA.members?.members || []) person(m.name).bot = m
people.delete("Deleted User")
const ALL = [...people.values()].map(p => {
    const b = p.bot, most = Math.max(b?.was?.trades || 0, p.logged), gap = b ? most - b.trades : 0
    // an auction ban resets someone's totals. small differences are just reports the bot didn't count
    const reset = b && b.trades < most / 2 && gap >= (b.flags?.includes("Auction Ban") ? 3 : 10), high = (now, was, logged) => reset ? Math.max(now, was || 0, logged) : now
    const trades = b ? high(b.trades, b.was?.trades, p.logged) : p.logged
    return {...p, reset, trades, allIngots: b ? high(b.ingots, b.was?.ingots, p.ingots) : p.ingots, allUsd: b ? high(b.dollars, b.was?.dollars, p.usd) : p.usd, rank: p.bot?.rank || RANKS.find(r => (b?.trades ?? p.logged) >= r[1])?.[0] || "", before: p.bot ? Math.max(0, trades - p.logged) : 0, partners: p.partners.size}
}).filter(p => p.trades || p.bot?.flags)
for (const p of ALL) p.each = p.allIngots && p.trades ? p.allIngots / p.trades : 0
// place by trades, not by what the table is sorted by right now
ALL.sort((a, b) => b.trades - a.trades || b.allIngots - a.allIngots || a.name.localeCompare(b.name)).forEach((p, i) => p.place = i + 1)

const draw = () => {
    const {el, day, inf} = window.U, q = S.q.trim().toLowerCase()
    const rows = ALL.filter(p => (S.rank === "all" || p.rank === S.rank) && (!S.flag || p.bot?.flags?.includes(S.flag)) && p.name.toLowerCase().includes(q)).sort((a, b) => {
        const order = S.sort === "name" ? a.name.localeCompare(b.name) : S.sort === "rank" ? RANKS.findIndex(r => r[0] === b.rank) - RANKS.findIndex(r => r[0] === a.rank) : a[S.sort] - b[S.sort]
        return order * S.dir || a.place - b.place
    })
    $("rank").replaceChildren(...[["all", "All", ALL.length], ...RANKS.map(r => [r[0], r[0], ALL.filter(p => p.rank === r[0]).length])].filter(r => r[2]).map(([value, text, n]) => {
        const b = el("button", {textContent: `${text} (${n})`, onclick() { S.rank = value; S.n = 50; draw() }})
        b.setAttribute("aria-pressed", S.rank === value)
        return b
    }))
    const tags = Object.keys(FLAGS).map(f => [f, ALL.filter(p => p.bot?.flags?.includes(f)).length]).filter(f => f[1])
    $("flag").hidden = !tags.length
    $("flag").replaceChildren(...tags.map(([name, n]) => {
        const b = el("button", {textContent: `${name} (${n})`, onclick() { S.flag = S.flag === name ? "" : name; S.n = 50; draw() }})
        b.setAttribute("aria-pressed", S.flag === name)
        return b
    }))
    const tag = name => { const t = el("span", {className: "fl", textContent: name, "data-tip": `Has this role on Discord, as of ${day(Date.parse(DATA.members.date))}`}); t.style.setProperty("--c", FLAGS[name]); return t }
    const now = (p, text) => p.reset ? [el("small", {className: "now", textContent: text + " now", "data-tip": "Their total was reset, which happens with an auction ban. The big number is the most that's known from before."})] : []
    const columns = [["place", "#"], ["name", "Trader"], ["rank", "Rank"], ["trades", "Trades"], ["allIngots", "Ingots"], ["each", "Ingots per trade"], ["allUsd", "Dollars"], ["partners", "Partners"], ["logged", "Logged here"], ["before", "Not logged here"], ["t", "Last logged"]]
    $("tbl").replaceChildren(el("thead", {}, el("tr", {}, ...columns.map(([key, text]) => {
        const th = el("th", {}, el("button", {textContent: text + (S.sort === key ? S.dir < 0 ? " ↓" : " ↑" : ""), onclick() { S.dir = S.sort === key ? -S.dir : ["name", "place"].includes(key) ? 1 : -1; S.sort = key; draw() }}))
        if (S.sort === key) th.setAttribute("aria-sort", S.dir < 0 ? "descending" : "ascending")
        return th
    }))), el("tbody", {}, ...rows.slice(0, S.n).map(p => {
        const rank = el("span", {className: "rk", textContent: p.rank})
        if (p.rank) rank.style.setProperty("--c", RANKS.find(r => r[0] === p.rank)[2])
        return el("tr", {}, el("td", {textContent: p.place}), el("td", {}, p.logged ? el("button", {className: "lk", textContent: p.name, onclick() { location.hash = "trades/" + encodeURIComponent(p.name) }}) : p.name, ...(p.bot?.flags || []).map(tag)),
            el("td", {}, p.rank ? rank : "–"),
            el("td", {}, ...now(p, nf(p.bot?.trades || 0)), nf(p.trades), ...(p.bot ? [] : [inf("Their roles aren't known, so this only counts trades logged here.")])),
            el("td", {}, ...now(p, nf(p.bot?.ingots || 0, 1)), p.allIngots ? nf(p.allIngots, 1) : "–"),
            ...[p.each ? nf(p.each, 1) : "–", p.allUsd ? "$" + nf(p.allUsd, 2) : "–", p.partners || "–", nf(p.logged), p.before ? nf(p.before) : "–", p.t ? day(p.t) : "–"].map(text => el("td", {textContent: text})))
    })))
    $("cnt").textContent = `${nf(rows.length)} ${rows.length === 1 ? "trader" : "traders"}`
    $("more").hidden = rows.length <= S.n
    setPath("leaderboard", searchPath(S.q), true)
}
$("more").onclick = () => { S.n += 100; draw() }
window.leaderFind = q => { S.q = q; S.n = 50; draw() }
window.leaderQ = () => S.q
ROUTES.leaderboard = q => { if (q) { S.q = q; document.getElementById("find").value = q } draw() }
}
