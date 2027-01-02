{
// traders by rank: the role they have on discord, next to the trades that were actually logged here
const $ = id => document.getElementById("l-" + id)
// name, trades it needs, color
const RANKS = [["Bedrock", 2000, "#6f6f6f"], ["Amethyst", 1000, "#9a6bd6"], ["Netherite", 500, "#5a4f52"], ["Diamond", 200, "#4fd0cf"], ["Emerald", 100, "#2fb866"], ["Lapis", 50, "#3c62c9"], ["Gold", 25, "#eec03c"], ["Iron", 10, "#d0d0d0"], ["Copper", 5, "#c6795a"]]
const S = {rank: "all", q: "", sort: "total", dir: -1, n: 50}
const nf = (x, d = 0) => x.toLocaleString("en-US", {maximumFractionDigits: d})

const people = new Map(), last = new Map()
const person = name => { if (!people.has(name)) people.set(name, {name, logged: 0, ingots: 0, usd: 0, partners: new Set(), t: 0, role: null}); return people.get(name) }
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
const inServer = new Set()
for (const m of DATA.members?.members || []) { inServer.add(m.name); person(m.name).role = m.rank }
people.delete("Deleted User")
const ALL = [...people.values()].map(p => {
    const need = RANKS.find(r => r[0] === p.role)?.[1] || 0
    return {...p, rank: p.role || RANKS.find(r => p.logged >= r[1])?.[0] || "", other: Math.max(0, need - p.logged), total: Math.max(need, p.logged), partners: p.partners.size}
}).filter(p => p.rank)
// place by trades, not by what the table is sorted by right now
ALL.sort((a, b) => b.total - a.total || b.logged - a.logged || a.name.localeCompare(b.name)).forEach((p, i) => p.place = i + 1)

const draw = () => {
    const {el, day, inf} = window.U, q = S.q.trim().toLowerCase()
    const rows = ALL.filter(p => (S.rank === "all" || p.rank === S.rank) && p.name.toLowerCase().includes(q)).sort((a, b) => {
        const order = S.sort === "name" ? a.name.localeCompare(b.name) : S.sort === "rank" ? RANKS.findIndex(r => r[0] === b.rank) - RANKS.findIndex(r => r[0] === a.rank) : a[S.sort] - b[S.sort]
        return order * S.dir || a.place - b.place
    })
    $("rank").replaceChildren(...[["all", "All", ALL.length], ...RANKS.map(r => [r[0], r[0], ALL.filter(p => p.rank === r[0]).length])].filter(r => r[2]).map(([value, text, n]) => {
        const b = el("button", {textContent: `${text} (${n})`, onclick() { S.rank = value; S.n = 50; draw() }})
        b.setAttribute("aria-pressed", S.rank === value)
        return b
    }))
    const columns = [["place", "#"], ["name", "Trader"], ["rank", "Rank"], ["total", "Trades, at least"], ["logged", "Logged"], ["other", "Not logged, at least"], ["ingots", "Ingots logged"], ["usd", "Dollars logged"], ["partners", "Partners"], ["t", "Last logged"]]
    $("tbl").replaceChildren(el("thead", {}, el("tr", {}, ...columns.map(([key, text]) => {
        const th = el("th", {}, el("button", {textContent: text + (S.sort === key ? S.dir < 0 ? " ↓" : " ↑" : ""), onclick() { S.dir = S.sort === key ? -S.dir : ["name", "place"].includes(key) ? 1 : -1; S.sort = key; draw() }}))
        if (S.sort === key) th.setAttribute("aria-sort", S.dir < 0 ? "descending" : "ascending")
        return th
    }))), el("tbody", {}, ...rows.slice(0, S.n).map(p => {
        const rank = el("span", {className: "rk", textContent: p.rank})
        rank.style.setProperty("--c", RANKS.find(r => r[0] === p.rank)[2])
        return el("tr", {}, el("td", {textContent: p.place}), el("td", {}, p.logged ? el("button", {className: "lk", textContent: p.name, onclick() { location.hash = "trades/" + encodeURIComponent(p.name) }}) : p.name),
            el("td", {}, rank, ...(p.role ? [] : [inf((inServer.has(p.name) ? "Another role hides their rank" : DATA.members ? "They aren't in the server anymore" : "Their role isn't known") + ", so this is from logged trades only. It could be higher.")])),
            ...[nf(p.total), nf(p.logged), p.other ? nf(p.other) : "–", p.ingots ? nf(p.ingots, 1) : "–", p.usd ? "$" + nf(p.usd, 2) : "–", p.partners || "–", p.t ? day(p.t) : "–"].map(text => el("td", {textContent: text})))
    })))
    const missing = rows.reduce((n, p) => n + p.other, 0)
    $("cnt").textContent = `${nf(rows.length)} ${rows.length === 1 ? "trader" : "traders"}${missing ? `, at least ${nf(missing)} trades not logged` : ""}`
    $("more").hidden = rows.length <= S.n
    setPath("leaderboard", searchPath(S.q), true)
}
$("more").onclick = () => { S.n += 100; draw() }
window.leaderFind = q => { S.q = q; S.n = 50; draw() }
window.leaderQ = () => S.q
ROUTES.leaderboard = q => { if (q) { S.q = q; document.getElementById("find").value = q } draw() }
}
