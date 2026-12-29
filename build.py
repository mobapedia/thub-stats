"""Builds index.html from the files in data/ and src/.

    python build.py

Needs Python 3.8 or newer and nothing else.
"""
import datetime
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
SRC = ROOT / "src"


def load(path):
    return json.loads((DATA / path).read_text(encoding="utf-8"))


def ms(iso):
    """ISO date -> milliseconds, which is what the page works with."""
    date = datetime.datetime.strptime(iso.replace("Z", "+0000").replace("+00:00", "+0000"),
                                      "%Y-%m-%dT%H:%M:%S.%f%z" if "." in iso else "%Y-%m-%dT%H:%M:%S%z")
    epoch = datetime.datetime(1970, 1, 1, tzinfo=datetime.timezone.utc)
    return (date - epoch) // datetime.timedelta(milliseconds=1)


# ---- auctions: the analysis, plus each thread's chat from the raw scrape

CONFIDENCE = {"unsure": 0, "fairly sure": 1, "sure": 2}
CONFIRMED = {"trade report": "report", "several auctions add up to a trade report": "sum", "seller": "seller", None: ""}


def auctions():
    return [{
        "n": a["number"], "t": ms(a["posted"]), "item": a["item"], "q": a["amount"], "u": a["unit"],
        "b": a["price_each_unit"], "s": a["status"], "a": a["seller"], "w": a["winner"], "p": a["price"],
        "c": a["currency"], "e": a["price_each"], "k": CONFIDENCE[a["confidence"]], "note": a["note"],
        "v": CONFIRMED[a["confirmed_by"]], "f": int(a["fixed_price"]), "ch": a["thread_id"],
        "bids": a["bids"], "ppl": a["bidders"],
    } for a in load("analyzed/auctions.json")]


def clean(text, message):
    text = re.sub(r"<a?:(\w+):\d+>", lambda m: ":ingot:" if "ingot" in m[1].lower() else f":{m[1]}:", text)
    for user in message["mentions"]:
        text = text.replace(f"<@{user['id']}>", "@" + user["username"])
    return text


def threads(numbers):
    """auction number -> [post, [time, name, text, what it replies to], ...]"""
    out = {}
    for post in load("raw/auctions_with_threads.json"):
        number = numbers.get((post.get("thread") or {}).get("id"))
        if number is None:
            continue
        chat = [m for m in post["threadMessages"] if m["type"] not in (4, 21)]  # 4 = renamed, 21 = thread start
        by_id = {m["id"]: m for m in chat}
        rows = []
        for m in chat:
            row = [m["timestamp"][5:16].replace("T", " "), m["author"]["username"],
                   clean(m["content"], m) + (" [image]" if m["attachments"] else "")]
            target = by_id.get((m.get("message_reference") or {}).get("message_id"))
            if target:
                row.append(f"{target['author']['username']}: {clean(target['content'], target)[:60]}")
            rows.append(row)
        out[str(number)] = [clean(post["content"], post)] + rows
    return dict(sorted(out.items(), key=lambda x: int(x[0])))


# ---- trade reports: "traded with @someone 5 ingots"

NUM = r"(\d+(?:\.\d+)?|\.\d+)"


def value(text):
    s = re.sub(r"<@!?\d+>", " @ ", text)
    s = re.sub(r"<a?:(\w+):\d+>", lambda m: " INGOT " if "ingot" in m[1].lower() else f" [{m[1]}] ", s)
    s = re.sub(r"\bone (?=INGOT| INGOT)", "1 ", s, count=1, flags=re.I)
    s = re.sub(r"(\d),(\d{3})(?!\d)", r"\1\2", s)
    s = re.sub(r"(\d),(\d{1,2})(?!\d)", r"\1.\2", s)

    def first(*patterns):
        for p in patterns:
            m = re.search(p, s, re.I | re.A)
            if m:
                return float(m[1])
        return None

    usd = first(rf"(?<![\d.])\$ *{NUM}", rf"{NUM}\s*(?:\$|💵|usd\b)")
    ingots = first(rf"{NUM}\s*:?(?:INGOT|ings?\b|ingots?\b)", rf"INGOT\s*{NUM}")
    if ingots is None and usd is None:
        ingots = first(rf"@\s*{NUM}\s*$")  # a number with no unit is read as ingots
    tidy = lambda x: int(x) if x is not None and x == int(x) else x
    return tidy(ingots), tidy(usd)


def trades(with_text=False):
    messages = load("raw/trade_reports_checked.json")
    names, by_id = {}, {}
    for m in messages:
        by_id[m["id"]] = m
        for user in [*m.get("mentions", []), m["author"]]:
            names[user["id"]] = user["username"]
    # when the tagged person's reply was confirmed by the bot
    confirmed_at = {}
    for m in messages:
        target = m["type"] == 19 and by_id.get((m.get("message_reference") or {}).get("message_id"))
        if target and m["legitReaction"] and any(u["id"] == m["author"]["id"] for u in target["mentions"]):
            confirmed_at.setdefault(target["id"], ms(m["timestamp"]))
    rows = []
    for m in messages:
        text = m["content"]
        if re.match(r"\W*\w{0,2}con", text, re.I | re.A) or not re.search(r"<@!?\d+>", text) \
                or not re.search(r"(^|[^a-z])t+ra(de|ed|di)[a-z]*", text, re.I | re.A):
            continue
        lines = [l for l in text.split("\n") if re.search(r"<@!?\d+>", l)]
        for part in lines if len(lines) > 1 else [text]:  # one message can hold several reports
            to = re.search(r"<@!?(\d+)>", part)[1]
            ingots, usd = value(part)
            at, ok = ms(m["timestamp"]), m["legitReaction"] is True
            rows.append({"t": at, "a": names[m["author"]["id"]], "b": names.get(to, to), "i": ingots, "u": usd,
                         **({"text": text} if with_text else {}), "c": int(ok), "d": confirmed_at[m["id"]] - at if ok and m["id"] in confirmed_at else None})
    # a report that expired and was posted again is the same trade, not a failed one
    pairs = {}
    for r in rows:
        pairs.setdefault(tuple(sorted((r["a"], r["b"]))), []).append(r)
    for same in pairs.values():
        for r in same:
            r["r"] = int(not r["c"] and any(o is not r and o["c"] and abs(o["t"] - r["t"]) < 3 * 864e5
                                            and (o["i"], o["u"]) == (r["i"], r["u"]) for o in same))
    return rows


# ---- shops and pitches: the analysis, with the short names the page uses


def shops():
    d = load("analyzed/shops.json")
    keys = [("shop", "s"), ("item", "i"), ("amount", "q"), ("unit", "u"), ("price", "p"), ("price_usd", "d"),
            ("note", "n"), ("assumed", "k"), ("bundle_only", "x"), ("listed", "t")]
    offers = []
    for o in d["prices"]:
        row = {b: int(o[a]) if isinstance(o[a], bool) else o[a] for a, b in keys if a in o}
        if o["type"] == "buys":
            row["b"] = 1
        offers.append(row)
    return {"shops": [{"s": s["name"], "o": s["run_by"], "ch": s["channel_id"], "up": s["updated"], "n": s["note"],
                       "closed": int(s["closed"])} for s in d["shops"]],
            "items": {k: [v["category"], v["stack_size"]] for k, v in d["items"].items()}, "offers": offers}


def pitches():
    keys = [("item", "i"), ("amount", "q"), ("unit", "u"), ("price", "p"), ("currency", "c"), ("note", "n"),
            ("price_each", "e"), ("price_each_unit", "b")]
    posts, texts = [], {}
    for p in load("analyzed/trade_pitches.json"):
        group = p["same_as"]
        posts.append([p["number"], ms(p["posted"]), p["trader"], p["message_id"], group])
        if group in texts:
            texts[group]["r"] += 1
            continue
        offers = []
        for o in p["offers"]:
            row = {"s": "S" if o["side"] == "selling" else "B", **{b: o[a] for a, b in keys if a in o}}
            if o.get("unsure"):
                row["k"] = 1
            if o.get("paid_in"):
                row["w"] = o["paid_in"]
            offers.append(row)
        t = {"cx": sorted({x for o in p["offers"] for x in currency_pairs(o)}), "e": offers, "n": p.get("note"), "x": p["text"], "pay": p.get("payment_mentioned"), "r": 1}
        texts[group] = {k: v for k, v in t.items() if v or k == "e"}
    return {"posts": posts, "texts": texts}


# ---- conversion rates between ingots, usd, sand and diamonds

RATES = {"usd": "u", "ranks": "r", "keys": "m", "sand": "s", "diamonds": "d"}


def currency_of(item):
    if item in ("Netherite Ingot", "Netherite Block"): return "i"
    if item == "Sand": return "s"
    if item in ("Diamond", "Diamond Block"): return "d"
    if item.startswith("Purity rank"): return "r"
    if item == "Minecraft key": return "m"
    return "u" if re.match(r"USD$|Gift card", item) else None


def store_price(item):
    """what a rank, perk or minecraft key costs in usd. an upgrade costs the difference between the two ranks"""
    store = load("analyzed/store_prices.json")
    if item == "Minecraft key": return store["minecraft_key"]
    name = re.sub(r"^Purity (rank|perk): ", "", item)
    m = re.match(r"(\w+) to (\w+) upgrade$", name)
    if m and m[1] in store["ranks"] and m[2] in store["ranks"]: return round(store["ranks"][m[2]] - store["ranks"][m[1]], 2)
    return {**store["ranks"], **store["perks"]}.get(name) if name != item else None


def currency_pairs(offer):
    """which currencies an offer trades between, like "iu" for ingots and usd"""
    a = currency_of(offer["item"])
    pays = {{"ingot": "i", "usd": "u", "rank": "r", "sand": "s", "diamond": "d"}[c] for c in [*offer.get("paid_in", []), *([offer["currency"]] if "price" in offer else [])]}
    return {"".join(sorted(a + b)) for b in pays if a and a != b}


def offer_rate(o):
    """(pair, lowest, highest, does this person give ingots) or None. usd: ingots per $1, sand: per shulker, diamonds: per 64 blocks"""
    price, n, selling = o.get("price"), o.get("amount"), o["side"] == "selling"
    if not price or not n or re.search(r"auction|plus a|^plus |Vanilla\+", o.get("note", "")): return None
    item, cur, pcs = o["item"], o["currency"], {"item": 1, "stack": 64, "shulker": 1728}.get(o["unit"])
    if item in ("Netherite Ingot", "Netherite Block") and cur == "usd":
        k = (9 if item == "Netherite Block" else 1) * pcs
        return "usd", n * k / price, o.get("amount_max", n) * k / price, selling
    if cur != "ingot": return None
    if item == "Minecraft key": return "keys", *[price / (n * store_price(item))] * 2, not selling
    if item.startswith("Purity rank"):
        usd = store_price(item) or o.get("usd_value")
        return ("ranks", *[price / (n * usd)] * 2, not selling) if usd else None
    if item == "Sand": return "sand", *[price / (n * pcs / 1728)] * 2, not selling
    if item in ("Diamond", "Diamond Block"): return "diamonds", *[price / (n * pcs / (576 if item == "Diamond" else 64))] * 2, not selling
    return None


def rates():
    med = lambda v: (sorted(v)[(len(v) - 1) // 2] + sorted(v)[len(v) // 2]) / 2
    num, s = lambda x: f"{round(x, 2):,g}", lambda n: "" if n == 1 else "s"
    out = []

    def add(t, pair, low, high, value, source, side, who, said, link):
        # side: i = bid (gives ingots for the other currency), o = ask (takes ingots for it), empty = a sale or neither
        out.append({"t": t, "p": RATES[pair], "v": round(value, 3), "lo": round(low, 3), "hi": round(high, 3), "s": source, "g": side, "a": who, "x": said, "l": link})

    # auctions that sold, by the winning bid
    for a in load("analyzed/auctions.json"):
        n, price = a["amount"], a["price"]
        if a["status"] != "sold" or a["fixed_price"] or not price: continue
        pcs = {"item": 1, "stack": 64, "shulker": 1728}.get(a["unit"])
        if a["item"] == "Netherite Block" and a["currency"] in ("usd", "dollars"): pair, v, what = "usd", n * pcs * 9 / price, f"{num(n * pcs)} netherite blocks for ${num(price)}"
        elif a["currency"] != "ingot": continue
        elif a["item"] == "Sand": pair, v, what = "sand", price / (n * pcs / 1728), f"{num(n * pcs / 1728)} shulkers for {num(price)} ingots"
        elif a["item"] == "Diamond Block": pair, v, what = "diamonds", price / (n * pcs / 64), f"{num(n * pcs)} diamond blocks for {num(price)} ingots"
        else: continue
        add(ms(a["posted"]), pair, v, v, v, "auction", "", a["seller"], what, a["number"])

    # pitches. several prices in one pitch count once, and so does the same person repeating a rate within a month
    seen, first = set(), {}
    for p in load("analyzed/trade_pitches.json"):
        offers = first.setdefault(p["same_as"], p)["offers"]
        found = {}
        for o in offers:
            r = offer_rate(o)
            if r: found.setdefault(r[0], []).append((r, o))
        for pair, rows in found.items():
            v = med([(r[1] + r[2]) / 2 for r, _ in rows])
            key = (p["trader"], pair, round(v, 3), p["posted"][:7])
            if key in seen: continue
            seen.add(key)
            o, more = rows[0][1], len(rows) - 1
            unit = {"item": "", "stack": " stack" + s(o["amount"]), "shulker": " shulker" + s(o["amount"])}[o["unit"]]
            amount = num(o["amount"]) + (f"–{num(o['amount_max'])}" if o.get("amount_max") else "")
            price = "$" + num(o["price"]) if o["currency"] == "usd" else f"{num(o['price'])} ingot" + s(o["price"])
            item = o["item"]
            if item.startswith("Purity rank"): item = f"{item} (${num(store_price(item) or o['usd_value'])})"
            item = re.sub(r" worth [\d.]+ USD", "", item)
            item = {"Netherite Ingot": "ingot" + s(o["amount"]), "Netherite Block": "netherite block" + s(o["amount"]), "Sand": "sand", "Diamond Block": "diamond blocks", "Diamond": "diamonds"}.get(item, item)
            if unit: item = "of " + item
            said = f"{'Selling' if o['side'] == 'selling' else 'Buying'} {amount}{unit} {item} for {price}" + (f", and {more} more price{s(more)}" if more else "")
            if "up to" in o.get("note", ""): said += ", in bulk"
            add(ms(p["posted"]), pair, min(r[1] for r, _ in rows), max(r[2] for r, _ in rows), v, "pitch", "i" if rows[0][0][3] else "o", p["trader"], said, p["number"])

    # shops: sand and diamond prices, and shops that list everything in both ingots and usd
    shop, day = load("analyzed/shops.json"), lambda d: ms(d + "T12:00:00.000Z")
    channel = {x["name"]: "https://discord.com/channels/1510397209072373881/" + x["channel_id"] for x in shop["shops"]}
    both = {}
    for o in shop["prices"]:
        if o.get("price_usd") and o["price"]: both.setdefault(o["shop"], []).append(o)
        r = offer_rate({"side": "buying" if o["type"] == "buys" else "selling", "currency": "ingot", **o, "note": ""})
        if r:
            what = f"{'Buys' if o['type'] == 'buys' else 'Sells'} {o['item'].lower()} at {num(o['price'])} ingot{s(o['price'])} per {o['unit']}"
            add(day(o["listed"]), r[0], r[1], r[2], r[1], "shop", "i" if r[3] else "o", o["shop"], what, channel[o["shop"]])
    for name, rows in both.items():
        v = med([o["price"] / o["price_usd"] for o in rows])
        add(day(max(o["listed"] for o in rows)), "usd", v, v, v, "shop", "i", name, f"Lists {len(rows)} prices in both ingots and USD", channel[name])

    # rates people stated somewhere else
    for r in load("analyzed/rates.json"):
        if "item" in r: continue  # a purchase with no rate, see purchases()
        high = r.get("rate_max", r["rate"])
        add(day(r["date"]), r["pair"], r["rate"], high, (r["rate"] + high) / 2, r["where"], {"gives": "i", "takes": "o"}.get(r.get("ingots"), ""), r["trader"], r["said"], r["link"])
    return sorted(out, key=lambda r: r["t"])


# ---- things that cost real money, sold for ingots: ranks, badges, minecraft keys and the rest


def purchase_kind(item):
    if re.match(r"Purity (rank|perk)", item): return "rank"
    if re.match(r"Badge", item) or re.search(r"snowball", item, re.I): return "badge"
    if item == "Minecraft key": return "key"
    if re.search(r"Minecraft account|Nitro|Cape Code|cape codes|Robux|Hypixel|battle pass|Skyblock coins|Gift card", item): return "other"
    return None


def purchases():
    out, seen, first = [], set(), {}

    def add(t, item, price, usd, status, who, link, note=""):
        kind = purchase_kind(item)
        name = re.sub(r"^(Purity rank: |Badge: |Not an item: |Cape Code: (?=.))", "", item) + (" cape code" if item.startswith("Cape Code") else "")
        if re.search("snowball", item, re.I): name = "Tree badge (snowball relic)"
        name = re.sub(r"^(Purity rank upgrade|Purity rank|Badge) worth [\d.]+ USD$", r"\1, not named", name).replace("Purity rank", "Rank")
        out.append({"t": t, "c": kind, "i": name[0].upper() + name[1:], "p": price, **({"d": usd, "v": round(price / usd, 3)} if usd else {}),
                    "s": status, "a": who, "l": link, **({"n": note} if note else {})})

    for a in load("analyzed/auctions.json"):
        if a["status"] == "sold" and a["price"] and a["currency"] == "ingot" and purchase_kind(a["item"]):
            add(ms(a["posted"]), a["item"], a["price"], None, "sold", a["seller"], a["number"])
    for p in load("analyzed/trade_pitches.json"):
        for o in first.setdefault(p["same_as"], p)["offers"]:
            if not o.get("price") or o["currency"] != "ingot" or not purchase_kind(o["item"]) or re.search(r"auction|^from$", o.get("note", "")): continue
            price, note = o["price"] / (o.get("amount") or 1), o.get("note", "")
            key = (p["trader"], o["item"], price, p["posted"][:7])
            if key in seen: continue
            seen.add(key)
            extra = re.search(r"plus a.*", note)  # paid with something on top, so there's no exact rate
            usd = None if extra else store_price(o["item"]) or o.get("usd_value")
            add(ms(p["posted"]), o["item"], price, usd, "asked" if o["side"] == "selling" else "offered", p["trader"], p["number"], extra[0] if extra else "")
    for r in load("analyzed/rates.json"):
        if "item" in r: add(ms(r["date"] + "T12:00:00.000Z"), r["item"], r["price"], None, "sold", r["trader"], r["link"], r["said"])
    return sorted(out, key=lambda r: r["t"])


# ---- put it together


def dump(x):
    text = json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    return text.replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def main():
    a = auctions()
    data = {"auctions": a, "trades": trades(), "threads": threads({x["ch"]: x["n"] for x in a}),
            "pitches": pitches(), "shops": shops(), "rates": rates(), "purchases": purchases(), "store": load("analyzed/store_prices.json")}
    script = lambda name: (SRC / name).read_text(encoding="utf-8")
    page = script("page.html")
    parts = {"DATA": "".join(f'\n<script type="application/json" id="d-{k}">{dump(v)}</script>' for k, v in data.items()),
             "LIB": script("vendor/lightweight-charts.js").replace("</script", "<\\/script"),
             "CHART": script("chart.js"), "TRADES": script("trades.js"), "SHOPS": script("shops.js"),
             "PITCHES": script("pitches.js"), "RATES": script("rates.js"), "AUCTIONS": script("auctions.js")}
    for name, text in parts.items():
        assert page.count(f"@@{name}@@") == 1, name
        page = page.replace(f"@@{name}@@", text)
    (ROOT / "index.html").write_text(page, encoding="utf-8")
    print(f"index.html: {len(a)} auctions, {len(data['trades'])} trade reports, "
          f"{len(data['pitches']['posts'])} pitches, {len(data['shops']['offers'])} shop prices")


if __name__ == "__main__":
    main()
