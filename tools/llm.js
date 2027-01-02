// finds auctions and pitches that haven't been read yet, makes files for an llm, and adds its replies to data/analyzed
const $ = id => document.getElementById(id)
const PER_FILE = 40
const STATUS = ["sold", "open", "unsold", "cancelled", "fell through", "unclear"], UNITS = ["item", "stack", "shulker", "set", "lot"]
const byId = (a, b) => BigInt(a) < BigInt(b) ? -1 : 1
const log = text => $("log").textContent += text + "\n"
const lines = rows => "[\n" + rows.map(r => JSON.stringify(r)).join(",\n") + "\n]\n"
const button = (text, onclick) => Object.assign(document.createElement("button"), {textContent: text, onclick})
const download = (name, text) => Object.assign(document.createElement("a"), {href: URL.createObjectURL(new Blob([text])), download: name}).click()
const pick = then => Object.assign(document.createElement("input"), {type: "file", multiple: true, accept: ".json,.txt", async onchange() {
    for (const file of this.files) {
        try { then(JSON.parse((await file.text()).trim().replace(/^```\w*\s*|\s*```$/g, "")), file.name) } // llms like to wrap their answer
        catch (e) { log(`${file.name}: ${e.message}`) }
    }
    show()
}}).click()

let raw, changed = new Set(), justRead = new Set()

// ---- auctions

const isBid = m => {
    const text = m.content.replace(/<[^>]+>/g, "").trim(), n = text.match(/^\W*?(\d+(?:[.,]\d+)?|[.,]\d+)/)
    return Boolean(n) && !/^\s*(h\b|hr|hour|min|day|shulk|more|sec|k\b|%|x\b|<a?:sh)/i.test(m.content.slice(m.content.indexOf(n[1]) + n[1].length))
}
// what one price is per, and how many of those the lot has
const perUnit = (item, amount, unit, known) => {
    if (unit === "item" && /^(Elytra|Trident|Turtle Helmet|God (Sword|Pickaxe|Shovel|Bow))/.test(item)) return ["shulker", amount / 27]
    if (unit === "item" && (known.get(item) === "stack of 64" || amount >= 64 && !known.has(item))) return ["stack of 64", amount / 64]
    return [unit, unit === "lot" ? 1 : amount]
}
const addAuctions = answers => {
    const done = new Map(raw.auctions.map(a => [a.thread_id, a])), posts = new Map(raw.threads.filter(p => p.thread && p.threadMessages).map(p => [p.thread.id, p]))
    const trades = makeTrades(raw.reports).filter(t => t.c && t.i !== null), known = new Map(raw.auctions.filter(a => a.unit === "item").map(a => [a.item, a.price_each_unit]))
    let number = Math.max(...raw.auctions.map(a => a.number)), added = 0
    for (const x of answers.sort((a, b) => byId(a.thread_id, b.thread_id))) {
        const post = posts.get(x.thread_id), chat = post ? chatOf(post) : [], {winner = null, currency = null} = x, price = x.price ?? null
        const problem = !post ? "no such thread" : !STATUS.includes(x.status) ? "bad status" : !UNITS.includes(x.unit) ? "bad unit" : typeof x.amount !== "number" ? "bad amount"
            : price !== null && typeof price !== "number" ? "bad price" : winner && !chat.some(m => m.author.username === winner) ? `${winner} isn't in the thread`
            : x.status === "sold" && (!winner || price === null) ? "sold without a winner or price" : null
        if (problem) { log(`skipped auction ${x.thread_id}: ${problem}`); continue }
        const seller = post.author.username, posted = Date.parse(post.timestamp), near = t => t > posted - 864e5 && t < posted + 14 * 864e5
        let {status, note = "", confidence = "unsure"} = x, by = null
        if (status === "sold") {
            // a confirmed trade report between the two for the same price, that isn't already used by another auction
            const same = trades.filter(t => [t.a, t.b].includes(seller) && [t.a, t.b].includes(winner) && t.i === price && near(t.t)).length
            const used = [...done.values()].filter(a => a.thread_id !== x.thread_id && a.confirmed_by === "trade report" && a.seller === seller && a.winner === winner && a.price === price && near(Date.parse(a.posted))).length
            if (currency === "ingot" && seller !== "Deleted User" && winner !== "Deleted User" && same > used) by = "trade report"
            else if (x.seller_confirmed) by = "seller"
            else {
                if (confidence === "unsure") status = "unconfirmed"
                else confidence = "fairly sure"
                note = (note + " The auction ended on this bid, but the seller never confirmed it.").trim()
            }
        }
        const [basis, count] = perUnit(x.item, x.amount, x.unit, known), bids = chat.filter(m => m.author.id !== post.author.id && isBid(m)), old = done.get(x.thread_id)
        if (!old) number++
        done.set(x.thread_id, {number: old?.number ?? number, posted: new Date(posted).toISOString(), item: x.item, amount: x.amount, unit: x.unit, status, seller, winner, price, currency,
            price_each: price !== null && currency === "ingot" && x.unit !== "lot" ? round(price / count, 4) : null, price_each_unit: basis, confidence, confirmed_by: by, fixed_price: Boolean(x.fixed_price),
            note, bids: bids.length, bidders: new Set(bids.map(m => m.author.id)).size, thread_id: x.thread_id, ...(x.left_out && {left_out: true}), messages_read: chat.length})
        justRead.add(x.thread_id)
        added++
    }
    raw.auctions = [...done.values()].sort((a, b) => a.number - b.number)
    changed.add("auctions")
    log(`${added} auctions added`)
}
// when the data is from
const newest = () => Math.max(...[raw.threads, raw.reports, raw.messages].map(l => Date.parse(l.at(-1).timestamp)))
const auctionsToRead = () => {
    const done = new Map(raw.auctions.map(a => [a.thread_id, a])), out = []
    for (const p of raw.threads) {
        const id = p.thread?.id, old = done.get(id)
        // new ones, and ones without proof of a sale that have new messages since they were read (still open back then, or the seller answered late)
        // and open ones where nobody said anything for a day, most end 24 hours after the last bid
        const quiet = old?.status === "open" && newest() - Date.parse((p.threadMessages.at(-1) || p).timestamp) > 864e5
        if (!id || !p.threadMessages || justRead.has(id) || old && !quiet && (old.confirmed_by || chatOf(p).length <= (old.messages_read ?? 0))) continue
        const chat = chatOf(p), messages = new Map(chat.map(m => [m.id, m])), when = m => m.timestamp.slice(5, 16).replace("T", " ")
        out.push(`## ${id}\nseller: ${p.author.username}, posted ${when(p)}\n${clean(p.content, p)}\n---\n` + chat.map(m => {
            const to = messages.get(m.message_reference?.message_id)
            return `${when(m)} ${m.author.username}: ${clean(m.content, m)}${m.attachments.length ? " [image]" : ""}${to ? ` (replying to ${to.author.username}: ${clean(to.content, to).slice(0, 60)})` : ""}`
        }).join("\n"))
    }
    return out
}

// ---- pitches

const PAY = [["PayPal", /paypal|:pp:/i], ["Cash App", /cash ?app/i], ["Venmo", /venmo/i], ["Crypto", /crypto|bitcoin|\beth\b|solana/i], ["Gift cards", /gift ?card|\bgcs\b/i],
    ["Purity ranks", /:PV:|:purity:|PlatinumRank|for ranks|ranks all accepted|ranks, account/i], ["USD", /💵|💸|\$|\birl\b|\busd\b|:dollar:/iu]]
const SINGLE = /^(Book: |God |Netherite God|Diamond (Horse|Nautilus)|Potion|Powder Snow|Bucket|Music|Goat Horn|Totem|Elytra|Mace|Trident|Turtle Helmet|Enchanted Book|Shulker Box|Shears|Shield|Flint|Fishing|Bow|Diamond armor)/
const EACH = /^(Book|Heavy Core|Head|Relic|Diamond Horse|Starter|PvP|Purity rank|Netherite Ingot|Enchanted Golden Apple|Badge)/
const KEYS = ["side", "item", "amount", "unit", "price", "currency", "note", "unsure", "paid_in", "usd_value", "amount_max"]

const usernames = () => { const names = {}; for (const m of raw.messages) for (const u of [m.author, ...(m.mentions || [])]) names[u.id] = u.username; return names }
const pitchText = (m, names) => {
    const full = [m.content, ...(m.message_snapshots || []).map(s => s.message.content)].join("\n").replace(/<a?:(\w+):\d+>/g, ":$1:").replace(/<@!?(\d+)>/g, (_, id) => "@" + (names[id] || "user")).replaceAll("\u200e", "").trim()
    return [full.replace(/<?https?:\/\/\S*discord\S*\/channels\/[^\s>]+>?/g, "[link]").replace(/<#\d+>/g, "#channel").replace(/<t:\d+(:\w)?>/g, "[time]").replace(/[\u2800\u200d\u200b]+/g, "")
        .replace(/^(#+ |-# |> )/gm, "").replace(/\*\*|__|~~|`/g, "").replace(/\n\s*\n+/g, "\n").trim(), full]
}
const samePitch = (trader, text) => trader + "\n" + text.replace(/[\s*#_>-]+/g, "").toLowerCase()
const priceEach = o => {
    if (!o.price || !o.amount) return
    const info = raw.shops.items[o.item] || {}, stack = info.stack_size === "set" ? 1 : info.stack_size || (SINGLE.test(o.item) ? 1 : 64), size = {item: 1, set: 1, stack, shulker: 27 * stack}
    const [n, name] = info.category === "Gear" || EACH.test(o.item) ? [1, o.unit === "set" ? "set" : "item"] : o.unit === "shulker" ? [27 * stack, "shulker"]
        : stack > 1 && (o.unit === "stack" || o.amount >= 16) ? [stack, "stack"] : [1, "item"]
    o.price_each = +(o.price / (o.amount * size[o.unit]) * n).toPrecision(4)
    o.price_each_unit = name
}
const addPitches = answers => {
    const names = usernames(), have = new Set(raw.pitches.map(p => p.message_id)), newest = [...have].sort(byId).at(-1), said = new Map(answers.filter(x => !x.skip).map(x => [x.message_id, x]))
    const groups = new Map([...raw.pitches].reverse().map(p => [samePitch(p.trader, p.text), p]))
    let number = Math.max(...raw.pitches.map(p => p.number)), added = 0
    for (const m of raw.messages) {
        const [text, full] = pitchText(m, names), key = samePitch(m.author.username, text), x = said.get(m.id), first = text ? groups.get(key) : null
        if (have.has(m.id) || !x && !(first && byId(newest, m.id) < 0)) continue
        number++
        const p = {number, posted: new Date(m.timestamp).toISOString(), trader: m.author.username, same_as: first?.same_as ?? number}
        if (first) { for (const k of ["offers", "note", "payment_mentioned"]) if (k in first) p[k] = first[k] } // reposts are copied, not read again
        else {
            p.offers = x.offers.flatMap(o => {
                if (!["selling", "buying"].includes(o.side) || !o.item || ![undefined, null, "item", "stack", "shulker", "set"].includes(o.unit)) { log(`skipped an offer in ${m.id}: ${JSON.stringify(o)}`); return [] }
                o = Object.fromEntries(KEYS.filter(k => ![undefined, null, "", false].includes(o[k])).map(k => [k, o[k]]))
                if ("price" in o) { o.currency ??= "ingot"; o.amount ??= 1; o.unit ??= "item" }
                priceEach(o)
                return [o]
            })
            if (x.note) p.note = x.note
            const pay = PAY.filter(([, r]) => r.test(full)).map(([n]) => n)
            if (pay.length) p.payment_mentioned = pay
            groups.set(key, p)
        }
        raw.pitches.push({...p, text, message_id: m.id})
        added++
    }
    changed.add("pitches")
    log(`${added} pitches added`)
}
const pitchesToRead = () => {
    const names = usernames(), newest = raw.pitches.map(p => p.message_id).sort(byId).at(-1), seen = new Set(raw.pitches.map(p => samePitch(p.trader, p.text))), out = []
    for (const m of raw.messages) {
        const [text] = pitchText(m, names), key = samePitch(m.author.username, text)
        if (byId(m.id, newest) < 0 || m.id === newest || !text || seen.has(key)) continue
        seen.add(key)
        const reply = m.referenced_message
        out.push(`## ${m.id}\n${m.author.username}${reply ? ` (replying to: ${pitchText(reply, names)[0].slice(0, 100)})` : ""}\n${text}`)
    }
    return out
}

// ---- page

const todoButtons = (name, rows, items) => {
    const out = []
    for (let i = 0; i < rows.length; i += PER_FILE) {
        const file = `${name}-${i / PER_FILE + 1}.txt`
        out.push(button(`${file} (${Math.min(PER_FILE, rows.length - i)})`, async () => {
            const prompt = await (await fetch(location.protocol === "file:" ? `${dataUrl().replace(/data\/$/, "")}tools/prompt-${name}.md` : `prompt-${name}.md`)).text()
            download(file, `${prompt}\nIt is now ${new Date(newest()).toISOString().slice(0, 16).replace("T", " ")}, in the same time zone as the messages.\nKnown items: ${[...new Set(items)].sort().join(", ")}\n\n${rows.slice(i, i + PER_FILE).join("\n\n")}\n`)
        }))
    }
    return out
}
const show = () => {
    const a = auctionsToRead(), p = pitchesToRead(), last = m => new Date(m.at(-1).timestamp).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"})
    $("state").textContent = `auctions until ${last(raw.threads)}, pitches until ${last(raw.messages)}, trade reports until ${last(raw.reports)}`
    $("todo").replaceChildren(...todoButtons("auctions", a, raw.auctions.map(x => x.item).filter(i => !/^(Mixed lot|Not an item|Reverse|Novelty|Heads?:)/.test(i))),
        ...todoButtons("pitches", p, raw.pitches.flatMap(x => x.offers.map(o => o.item))))
    if (!a.length && !p.length) $("todo").textContent = "Everything has been read."
    $("out").replaceChildren(...[["auctions", "auctions.json"], ["pitches", "trade_pitches.json"]].filter(([k]) => changed.has(k)).map(([k, file]) => button(file, () => download(file, lines(raw[k])))))
    if (!changed.size) $("out").textContent = "Nothing has changed yet."
}
$("raw").onclick = () => pick((data, name) => {
    const kind = "threadMessages" in (data[0] || {}) ? "threads" : "legitReaction" in (data[0] || {}) ? "reports" : data[0]?.channel_id === raw.messages[0].channel_id ? "messages" : null
    if (!kind) throw new Error("not auctions_with_threads.json, trade_reports_checked.json or trade_pitches.json")
    raw[kind] = data
})
$("replies").onclick = () => pick(data => {
    if (data[0]?.thread_id && "item" in data[0]) addAuctions(data)
    else if (data[0]?.message_id && ("offers" in data[0] || "skip" in data[0])) addPitches(data)
    else throw new Error("not a reply to one of the files above")
})
;(async () => {
    try {
        FILES.messages = ["Trade pitches", "raw/trade_pitches.json"]
        const names = ["auctions", "pitches", "reports", "shops", "threads", "messages"], files = await Promise.all(names.map(getFile))
        raw = Object.fromEntries(names.map((n, i) => [n, files[i]]))
        show()
    } catch (e) { $("state").textContent = e.message }
})()
