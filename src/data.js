// loads the files in data/ and turns them into what the tabs use
const GITHUB = "https://github.com/mobapedia/thub-stats"
const FILES = {
    auctions: ["Auctions", "analyzed/auctions.json"],
    pitches: ["Trade pitches", "analyzed/trade_pitches.json"],
    reports: ["Trade reports", "raw/trade_reports_checked.json"],
    shops: ["Shops", "analyzed/shops.json"],
    rates: ["Rates from chats and shops", "analyzed/rates.json"],
    store: ["Store prices", "analyzed/store_prices.json"],
    members: ["Trader totals", "analyzed/members.json"],
    threads: ["Auction chats", "raw/auctions_with_threads.json"],
}

// files picked in the settings are kept in the browser's storage until they're reset
const storage = (mode, action) => new Promise((resolve, reject) => {
    const open = indexedDB.open("thub-stats", 1)
    open.onupgradeneeded = () => open.result.createObjectStore("files")
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
        const request = action(open.result.transaction("files", mode).objectStore("files"))
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
    }
})
const setting = (key, value) => {
    try {
        if (value === undefined) return localStorage.getItem("thub-" + key) || ""
        value ? localStorage.setItem("thub-" + key, value) : localStorage.removeItem("thub-" + key)
    } catch {}
    return ""
}
// opened as a file there's no data/ folder to read from, so it comes from github
const dataUrl = () => setting("data") || (location.protocol === "file:" ? GITHUB.replace("github.com", "raw.githubusercontent.com") + "/main/data/" : new URL((window.DATA_FROM || "") + "data/", location.href).href)
const getFile = async name => {
    const own = await storage("readonly", s => s.get(name)).catch(() => null)
    if (own) return JSON.parse(own.text)
    const response = await fetch(dataUrl() + FILES[name][1], {cache: "no-cache"}).catch(() => null)
    if (!response?.ok) throw new Error(`couldn't load ${FILES[name][1]}${response ? ` (${response.status})` : ""}`)
    return response.json()
}

const median = v => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
const round = (x, d) => +x.toFixed(d)
const groupBy = (map, key, value) => { if (!map.has(key)) map.set(key, []); map.get(key).push(value) }

// ---- auctions

const CONFIDENCE = {"unsure": 0, "fairly sure": 1, "sure": 2}
const CONFIRMED = {"trade report": "report", "several auctions add up to a trade report": "sum", "seller": "seller"}
const makeAuctions = list => list.map(a => ({
    n: a.number, t: Date.parse(a.posted), item: a.item, q: a.amount, u: a.unit, b: a.price_each_unit, s: a.status, a: a.seller, w: a.winner,
    p: a.price, c: a.currency, e: a.price_each, k: CONFIDENCE[a.confidence], note: a.note, v: CONFIRMED[a.confirmed_by] || "", f: +a.fixed_price, ...(a.left_out && {x: 1}),
    ch: a.thread_id, bids: a.bids, ppl: a.bidders,
}))

const clean = (text, message) => {
    text = text.replace(/<a?:(\w+):\d+>/g, (_, name) => name.toLowerCase().includes("ingot") ? ":ingot:" : `:${name}:`)
    for (const user of message.mentions) text = text.replaceAll(`<@${user.id}>`, "@" + user.username)
    return text
}
const chatOf = post => post.threadMessages.filter(m => m.type !== 4 && m.type !== 21) // 4 = renamed, 21 = thread start

// thread id -> [post, [time, name, text, what it replies to], ...]
const makeThread = post => {
    const chat = chatOf(post), byId = new Map(chat.map(m => [m.id, m]))
    return [clean(post.content, post), ...chat.map(m => {
        const row = [m.timestamp.slice(5, 16).replace("T", " "), m.author.username, clean(m.content, m) + (m.attachments.length ? " [image]" : "")]
        const target = byId.get(m.message_reference?.message_id)
        if (target) row.push(`${target.author.username}: ${[...clean(target.content, target)].slice(0, 60).join("")}`)
        return row
    })]
}
let posts
const getThread = async id => {
    posts ??= getFile("threads").then(list => new Map(list.filter(p => p.thread && p.threadMessages).map(p => [p.thread.id, p]))).catch(e => { posts = null; throw e })
    const post = (await posts).get(id)
    return post && makeThread(post)
}

// ---- trade reports: "traded with @someone 5 ingots"

const reportValue = text => {
    const s = text.replace(/<@!?\d+>/g, " @ ")
        .replace(/<a?:(\w+):\d+>/g, (_, name) => name.toLowerCase().includes("ingot") ? " INGOT " : ` [${name}] `)
        .replace(/\bone (?=INGOT| INGOT)/i, "1 ")
        .replace(/(\d),(\d{3})(?!\d)/g, "$1$2")
        .replace(/(\d),(\d{1,2})(?!\d)/g, "$1.$2")
    const first = (...patterns) => { for (const p of patterns) { const m = s.match(p); if (m) return +m[1] } return null }
    const usd = first(/(?<![\d.])\$ *(\d+(?:\.\d+)?|\.\d+)/, /(\d+(?:\.\d+)?|\.\d+)\s*(?:\$|💵|usd\b)/iu)
    let ingots = first(/(\d+(?:\.\d+)?|\.\d+)\s*:?(?:INGOT|ings?\b|ingots?\b)/i, /INGOT\s*(\d+(?:\.\d+)?|\.\d+)/i)
    if (ingots === null && usd === null) ingots = first(/@\s*(\d+(?:\.\d+)?|\.\d+)\s*$/) // a number with no unit is read as ingots
    return [ingots, usd]
}

const makeTrades = messages => {
    const names = {}, byId = new Map(), confirmedAt = new Map(), rows = [], pairs = new Map()
    for (const m of messages) {
        byId.set(m.id, m)
        for (const user of [...(m.mentions || []), m.author]) names[user.id] = user.username
    }
    // when the tagged person's reply was confirmed by the bot
    for (const m of messages) {
        const target = m.type === 19 && byId.get(m.message_reference?.message_id)
        if (target && m.legitReaction && target.mentions.some(u => u.id === m.author.id) && !confirmedAt.has(target.id)) confirmedAt.set(target.id, Date.parse(m.timestamp))
    }
    for (const m of messages) {
        const text = m.content
        if (/^\W*\w{0,2}con/i.test(text) || !/<@!?\d+>/.test(text) || !/(^|[^a-z])t+ra(de|ed|di)[a-z]*/i.test(text)) continue
        const lines = text.split("\n").filter(l => /<@!?\d+>/.test(l))
        for (const part of lines.length > 1 ? lines : [text]) { // one message can hold several reports
            const to = part.match(/<@!?(\d+)>/)[1], [i, u] = reportValue(part), t = Date.parse(m.timestamp), ok = m.legitReaction === true
            rows.push({t, a: names[m.author.id], b: names[to] || to, i, u, c: +ok, d: ok && confirmedAt.has(m.id) ? confirmedAt.get(m.id) - t : null, text})
        }
    }
    // a report that expired and was posted again is the same trade, not a failed one
    for (const r of rows) groupBy(pairs, [r.a, r.b].sort().join("\n"), r)
    for (const same of pairs.values()) for (const r of same)
        r.r = +(!r.c && same.some(o => o !== r && o.c && Math.abs(o.t - r.t) < 3 * 864e5 && o.i === r.i && o.u === r.u))
    return rows
}

// ---- shops

const makeShops = d => ({
    shops: d.shops.map(s => ({s: s.name, o: s.run_by, ch: s.channel_id, up: s.updated, n: s.note, closed: +s.closed})),
    items: Object.fromEntries(Object.entries(d.items).map(([k, v]) => [k, [v.category, v.stack_size]])),
    offers: d.prices.map(o => {
        const row = {}
        for (const [a, b] of [["shop", "s"], ["item", "i"], ["amount", "q"], ["unit", "u"], ["price", "p"], ["price_usd", "d"], ["note", "n"], ["assumed", "k"], ["bundle_only", "x"], ["listed", "t"]])
            if (a in o) row[b] = typeof o[a] === "boolean" ? +o[a] : o[a]
        if (o.type === "buys") row.b = 1
        return row
    }),
})

// ---- pitches

const makePitches = list => {
    const posts = [], texts = {}
    for (const p of list) {
        const group = p.same_as
        posts.push([p.number, Date.parse(p.posted), p.trader, p.message_id, group])
        if (texts[group]) { texts[group].r++; continue }
        const e = p.offers.map(o => {
            const row = {s: o.side === "selling" ? "S" : "B"}
            for (const [a, b] of [["item", "i"], ["amount", "q"], ["unit", "u"], ["price", "p"], ["currency", "c"], ["note", "n"], ["price_each", "e"], ["price_each_unit", "b"]]) if (a in o) row[b] = o[a]
            if (o.unsure) row.k = 1
            if (o.paid_in?.length) row.w = o.paid_in
            return row
        })
        const t = {cx: [...new Set(p.offers.flatMap(currencyPairs))].sort(), e, n: p.note, x: p.text, pay: p.payment_mentioned, r: 1}
        texts[group] = Object.fromEntries(Object.entries(t).filter(([k, v]) => k === "e" || (Array.isArray(v) ? v.length : v)))
    }
    return {posts, texts}
}

// ---- conversion rates between ingots, usd, ranks, minecraft keys, sand and diamonds

const RATES = {usd: "u", ranks: "r", keys: "m", sand: "s", diamonds: "d"}
const currencyOf = item => /^Netherite (Ingot|Block)$/.test(item) ? "i" : item === "Sand" ? "s" : /^Diamond( Block)?$/.test(item) ? "d" : item.startsWith("Purity rank") ? "r"
    : item === "Minecraft key" ? "m" : /^(USD$|Gift card)/.test(item) ? "u" : null

// which currencies an offer trades between, like "iu" for ingots and usd
const currencyPairs = o => {
    const a = currencyOf(o.item), pays = [...(o.paid_in || []), ...("price" in o ? [o.currency] : [])].map(c => ({ingot: "i", usd: "u", rank: "r", sand: "s", diamond: "d"})[c])
    return a ? [...new Set(pays)].filter(b => b && b !== a).map(b => [a, b].sort().join("")) : []
}

// what a rank, perk or minecraft key costs in usd. an upgrade costs the difference between the two ranks
const storePrice = (item, store) => {
    if (item === "Minecraft key") return store.minecraft_key
    const name = item.replace(/^Purity (rank|perk): /, ""), m = name.match(/^(\w+) to (\w+) upgrade$/)
    if (m && store.ranks[m[1]] && store.ranks[m[2]]) return round(store.ranks[m[2]] - store.ranks[m[1]], 2)
    return name !== item ? store.ranks[name] ?? store.perks[name] ?? null : null
}

const PIECES = {item: 1, stack: 64, shulker: 1728}
// [currency, lowest, highest, is it a bid] or null. usd: ingots per $1, sand: per shulker, diamonds: per 64 blocks
const offerRate = (o, store) => {
    const {price, amount: n, item, currency} = o, selling = o.side === "selling", pcs = PIECES[o.unit]
    if (!price || !n || /auction|plus a|^plus |Vanilla\+/.test(o.note || "")) return null
    const one = (pair, v) => [pair, v, v, !selling]
    if (/^Netherite (Ingot|Block)$/.test(item) && currency === "usd") {
        const k = (item === "Netherite Block" ? 9 : 1) * pcs
        return ["usd", n * k / price, (o.amount_max ?? n) * k / price, selling]
    }
    if (currency !== "ingot") return null
    if (item === "Minecraft key") return one("keys", price / (n * storePrice(item, store)))
    if (item.startsWith("Purity rank")) { const usd = storePrice(item, store) || o.usd_value; return usd ? one("ranks", price / (n * usd)) : null }
    if (item === "Sand") return one("sand", price / (n * pcs / 1728))
    if (/^Diamond( Block)?$/.test(item)) return one("diamonds", price / (n * pcs / (item === "Diamond" ? 576 : 64)))
    return null
}

const discord = path => "https://discord.com/channels/1510397209072373881/" + path
const num = x => round(x, 2).toLocaleString("en-US", {maximumFractionDigits: 2}), plural = n => n === 1 ? "" : "s"

const makeRates = ({auctions, pitches, shops, rates, store}) => {
    const out = [], seen = new Set(), first = {}, both = new Map(), noon = date => Date.parse(date + "T12:00:00Z")
    // side: i = bid (gives ingots for the other currency), o = ask (takes ingots for it), empty = a sale or neither
    const add = (t, pair, low, high, v, s, g, a, x, l) => out.push({t, p: RATES[pair], v: round(v, 3), lo: round(low, 3), hi: round(high, 3), s, g, a, x, l})

    // auctions that sold, by the winning bid
    for (const a of auctions) {
        const {amount: n, price, item} = a, pcs = PIECES[a.unit]
        if (a.status !== "sold" || a.fixed_price || !price) continue
        const sold = (pair, v, what) => add(Date.parse(a.posted), pair, v, v, v, "auction", "", a.seller, what, a.number)
        if (item === "Netherite Block" && ["usd", "dollars"].includes(a.currency)) sold("usd", n * pcs * 9 / price, `${num(n * pcs)} netherite blocks for $${num(price)}`)
        else if (a.currency !== "ingot") continue
        else if (item === "Sand") sold("sand", price / (n * pcs / 1728), `${num(n * pcs / 1728)} shulkers for ${num(price)} ingots`)
        else if (item === "Diamond Block") sold("diamonds", price / (n * pcs / 64), `${num(n * pcs)} diamond blocks for ${num(price)} ingots`)
    }

    // pitches. several prices in one pitch count once, and so does the same person repeating a rate within a month
    for (const p of pitches) {
        const found = new Map()
        for (const o of (first[p.same_as] ??= p).offers) { const r = offerRate(o, store); if (r) groupBy(found, r[0], [r, o]) }
        for (const [pair, rows] of found) {
            const v = median(rows.map(([r]) => (r[1] + r[2]) / 2)), key = [p.trader, pair, round(v, 3), p.posted.slice(0, 7)].join("\n")
            if (seen.has(key)) continue
            seen.add(key)
            const o = rows[0][1], more = rows.length - 1, s = plural(o.amount), unit = o.unit === "item" ? "" : ` ${o.unit}${s}`
            let item = o.item
            if (item.startsWith("Purity rank")) item += ` ($${num(storePrice(item, store) || o.usd_value)})`
            item = item.replace(/ worth [\d.]+ USD/, "")
            item = {"Netherite Ingot": "ingot" + s, "Netherite Block": "netherite block" + s, Sand: "sand", "Diamond Block": "diamond blocks", Diamond: "diamonds"}[item] || item
            const said = `${o.side === "selling" ? "Selling" : "Buying"} ${num(o.amount)}${o.amount_max ? "–" + num(o.amount_max) : ""}${unit} ${unit && "of "}${item} for `
                + (o.currency === "usd" ? "$" + num(o.price) : `${num(o.price)} ingot${plural(o.price)}`) + (more ? `, and ${more} more price${plural(more)}` : "") + (/up to/.test(o.note || "") ? ", in bulk" : "")
            add(Date.parse(p.posted), pair, Math.min(...rows.map(([r]) => r[1])), Math.max(...rows.map(([r]) => r[2])), v, "pitch", rows[0][0][3] ? "i" : "o", p.trader, said, p.number)
        }
    }

    // shops: sand and diamond prices, and shops that list everything in both ingots and usd
    const channel = Object.fromEntries(shops.shops.map(s => [s.name, discord(s.channel_id)]))
    for (const o of shops.prices) {
        if (o.price_usd && o.price) groupBy(both, o.shop, o)
        const buys = o.type === "buys", r = offerRate({...o, currency: "ingot", side: buys ? "buying" : "selling", note: ""}, store)
        if (r) add(noon(o.listed), r[0], r[1], r[2], r[1], "shop", r[3] ? "i" : "o", o.shop, `${buys ? "Buys" : "Sells"} ${o.item.toLowerCase()} at ${num(o.price)} ingot${plural(o.price)} per ${o.unit}`, channel[o.shop])
    }
    for (const [name, rows] of both) {
        const v = median(rows.map(o => o.price / o.price_usd))
        add(noon(rows.map(o => o.listed).sort().at(-1)), "usd", v, v, v, "shop", "i", name, `Lists ${rows.length} prices in both ingots and USD`, channel[name])
    }

    // rates people stated somewhere else
    for (const r of rates) {
        if (r.item) continue // a purchase with no rate, see makePurchases
        const high = r.rate_max ?? r.rate
        add(noon(r.date), r.pair, r.rate, high, (r.rate + high) / 2, r.where, {gives: "i", takes: "o"}[r.ingots] || "", r.trader, r.said, r.link)
    }
    return out.sort((a, b) => a.t - b.t)
}

// ---- things that cost real money, sold for ingots: ranks, badges, minecraft keys and the rest

const purchaseKind = item => /^Purity (rank|perk)/.test(item) ? "rank" : /^Badge/.test(item) || /snowball/i.test(item) ? "badge" : item === "Minecraft key" ? "key"
    : /Minecraft account|Nitro|Cape Code|cape codes|Robux|Hypixel|battle pass|Skyblock coins|Gift card/.test(item) ? "other" : null

const makePurchases = ({auctions, pitches, rates, store}) => {
    const out = [], seen = new Set(), first = {}
    const add = (t, item, p, usd, s, a, l, n) => {
        let name = item.replace(/^(Purity rank: |Badge: |Not an item: |Cape Code: (?=.))/, "") + (item.startsWith("Cape Code") ? " cape code" : "")
        if (/snowball/i.test(item)) name = "Tree badge (snowball relic)"
        name = name.replace(/^(Purity rank upgrade|Purity rank|Badge) worth [\d.]+ USD$/, "$1, not named").replace("Purity rank", "Rank")
        out.push({t, c: purchaseKind(item), i: name[0].toUpperCase() + name.slice(1), p, ...(usd && {d: usd, v: round(p / usd, 3)}), s, a, l, ...(n && {n})})
    }
    for (const a of auctions) if (a.status === "sold" && a.price && a.currency === "ingot" && purchaseKind(a.item)) add(Date.parse(a.posted), a.item, a.price, null, "sold", a.seller, a.number)
    for (const p of pitches) for (const o of (first[p.same_as] ??= p).offers) {
        const note = o.note || ""
        if (!o.price || o.currency !== "ingot" || !purchaseKind(o.item) || /auction|^from$/.test(note)) continue
        const price = o.price / (o.amount || 1), key = [p.trader, o.item, price, p.posted.slice(0, 7)].join("\n")
        if (seen.has(key)) continue
        seen.add(key)
        const extra = note.match(/plus a.*/)?.[0] // paid with something on top, so there's no exact rate
        add(Date.parse(p.posted), o.item, price, extra ? null : storePrice(o.item, store) || o.usd_value, o.side === "selling" ? "asked" : "offered", p.trader, p.number, extra)
    }
    for (const r of rates) if (r.item) add(Date.parse(r.date + "T12:00:00Z"), r.item, r.price, null, "sold", r.trader, r.link, r.said)
    return out.sort((a, b) => a.t - b.t)
}

// ---- the files in data/csv: name -> [button text, columns, rows]

const makeSpreadsheets = d => {
    const when = t => new Date(t).toISOString().slice(0, 16).replace("T", " "), yes = x => x ? "yes" : "", key = (o, v) => Object.keys(o).find(k => o[k] === v) || ""
    const last = new Map(d.pitches.posts.map(([n, , , , group]) => [group, n]))
    const each = o => {
        const size = d.shops.items[o.i][1], stack = size === "set" ? 1 : size, one = o.p / o.q / {item: 1, set: 1, stack, shulker: 27 * stack}[o.u]
        return [round(one, 5), round(one * stack, 4), round(one * 27 * stack, 3)]
    }
    return {
        "auctions.csv": ["Auctions", ["auction", "date (UTC)", "item", "amount", "unit", "status", "seller", "winner or top bidder", "price", "currency", "price each", "per", "confidence", "confirmed by", "fixed price", "note", "thread"],
            d.auctions.map(a => [a.n, when(a.t), a.item, a.q, a.u, a.s, a.a, a.w, a.p, a.c, a.e, a.b, key(CONFIDENCE, a.k), key(CONFIRMED, a.v), yes(a.f), a.note, discord(a.ch)])],
        "trade_pitches.csv": ["Pitches", ["pitch", "date (UTC)", "trader", "side", "item", "amount", "unit", "price", "currency", "price each", "per", "note", "unsure", "newest repost", "payment mentioned", "text"],
            d.pitches.posts.flatMap(([n, t, who, , group]) => {
                const p = d.pitches.texts[group]
                return p.e.map(o => [n, when(t), who, o.s === "S" ? "selling" : "buying", o.i, o.q, o.u, o.p, o.c, o.e, o.b, o.n, yes(o.k), yes(last.get(group) === n), (p.pay || []).join(", "), p.x])
            })],
        "trades.csv": ["Trades", ["date (UTC)", "reported by", "traded with", "ingots", "usd", "confirmed", "minutes to confirm", "reposted later", "message"],
            d.trades.map(r => [when(r.t), r.a, r.b, r.i, r.u, r.c ? "yes" : "no", r.d === null ? null : round(r.d / 6e4, 1), yes(r.r), r.text])],
        "shops.csv": ["Shops", ["shop", "type", "item", "amount", "unit", "price (ingots)", "price (USD)", "per item", "per stack", "per shulker", "note", "assumed", "bundle only", "date"],
            d.shops.offers.map(o => [o.s, o.b ? "buys" : "sells", o.i, o.q, o.u, o.p, o.d, ...each(o), o.n, yes(o.k), yes(o.x), o.t])],
        "rates.csv": ["Rates", ["date (UTC)", "rate", "value", "lowest", "highest", "source", "side", "who", "what was said", "link or number"],
            d.rates.map(r => [when(r.t), {u: "ingots per 1 USD", r: "ingots per 1 USD of ranks", m: "ingots per 1 USD of minecraft keys", s: "ingots per sand shulker", d: "ingots per 64 diamond blocks"}[r.p], r.v, r.lo, r.hi, r.s, {i: "bid", o: "ask"}[r.g], r.a, r.x, r.l])],
        "ranks_badges_keys.csv": ["Ranks, badges and keys", ["date (UTC)", "item", "type", "ingots", "store price (USD)", "ingots per 1 USD", "status", "who", "note", "link or number"],
            d.purchases.map(r => [when(r.t), r.i, r.c, r.p, r.d, r.v, r.s, r.a, r.n, r.l])],
    }
}
const toCsv = (head, rows) => "\ufeff" + [head, ...rows].map(row => row.map(v => {
    if (v == null) return ""
    if (typeof v === "string" && /^[=+@-]/.test(v)) v = "'" + v // so excel doesn't run it
    return /[",\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v
}).join(",") + "\n").join("")

const makeAll = raw => ({
    auctions: makeAuctions(raw.auctions), trades: makeTrades(raw.reports), shops: makeShops(raw.shops), pitches: makePitches(raw.pitches),
    rates: makeRates(raw), purchases: makePurchases(raw), store: raw.store, members: raw.members,
})
const loadAll = async () => {
    const names = Object.keys(FILES).filter(n => n !== "threads"), files = await Promise.all(names.map(n => n === "members" ? getFile(n).catch(() => null) : getFile(n))) // the site works without the ranks
    return makeAll(Object.fromEntries(names.map((n, i) => [n, files[i]])))
}
