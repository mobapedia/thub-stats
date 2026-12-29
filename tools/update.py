"""Adds new data and rebuilds the page.

    python tools/update.py file.json [more files]

Takes what the scrapers download and what the llm replies, in any order. With no files it just
rebuilds everything. Needs Python 3.8 or newer and nothing else.
"""
import csv
import datetime
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import build  # noqa: E402
from build import DATA, clean, load, ms  # noqa: E402

TODO, TOOLS = ROOT / "todo", ROOT / "tools"
DAY = 864e5
RAW = {"reports": "raw/trade_reports_checked.json", "auctions": "raw/auctions_with_threads.json", "pitches": "raw/trade_pitches.json"}
# how many days before the newest message to start next time, so late confirmations and open auctions get updated
OVERLAP = {"reports": ("scrape-trade-reports.js", 3), "auctions": ("scrape-auctions.js", 7), "pitches": ("scrape-trade-pitches.js", 0)}
PITCH_CHANNEL = "1510397210620330222"
STATUS = {"sold", "open", "unsold", "cancelled", "fell through", "unclear"}
UNITS = {"item", "stack", "shulker", "set", "lot"}


def save(path, data):
    (DATA / path).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="")


def save_lines(path, rows):
    (DATA / path).write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n]\n", encoding="utf-8", newline="\n")


def read(path):
    text = Path(path).read_text(encoding="utf-8-sig").strip()
    text = re.sub(r"^```\w*\s*|\s*```$", "", text)  # llms like to wrap their answer
    return json.loads(text)


def kind(rows):
    first = rows[0] if isinstance(rows, list) and rows else {}
    if "legitReaction" in first: return "reports"
    if "threadMessages" in first: return "auctions"
    if first.get("channel_id") == PITCH_CHANNEL: return "pitches"
    if "thread_id" in first and "item" in first: return "auction answers"
    if "message_id" in first and ("offers" in first or "skip" in first): return "pitch answers"
    return None


def merge(name, new):
    old = {m["id"]: m for m in load(RAW[name])}
    before = len(old)
    for m in new:
        for holder in [m, *(m.get("threadMessages") or [])]:
            for r in holder.get("reactions") or []:
                r["me"] = False
        if name == "auctions" and m.get("threadMessages") is None and (old.get(m["id"]) or {}).get("threadMessages"):
            continue  # the thread was deleted since, keep what we have
        old[m["id"]] = m
    rows = sorted(old.values(), key=lambda m: int(m["id"]))
    save(RAW[name], rows)
    if name == "reports":
        save("raw/trade_reports.json", [{k: v for k, v in m.items() if k != "legitReaction"} for m in rows])
    print(f"{name}: {len(rows) - before} new messages, {len(new) - len(rows) + before} updated")


def set_stop_points():
    for name, (script, days) in OVERLAP.items():
        rows = load(RAW[name])
        cutoff = ms(rows[-1]["timestamp"]) - days * DAY
        stop = [m["id"] for m in rows if ms(m["timestamp"]) <= cutoff][-1]
        path = TOOLS / script
        text = path.read_text(encoding="utf-8")
        path.write_text(re.sub(r'const stopAt = "\d*"', f'const stopAt = "{stop}"', text, count=1), encoding="utf-8", newline="\n")


# ---- auctions

GEAR = re.compile(r"^(Elytra|Trident|Turtle Helmet|God (Sword|Pickaxe|Shovel|Bow))")


def chat_of(post):
    return [m for m in post["threadMessages"] if m["type"] not in (4, 21)]


def is_bid(message):
    m = re.match(r"\W*?(\d+(?:[.,]\d+)?|[.,]\d+)", re.sub(r"<[^>]+>", "", message["content"]).strip())
    rest = message["content"][message["content"].find(m[1]) + len(m[1]):] if m else ""
    return bool(m) and not re.match(r"\s*(h\b|hr|hour|min|day|shulk|more|sec|k\b|%|x\b|<a?:sh)", rest, re.I)


def per_unit(item, amount, unit, known):
    """what one price is per, and how many of those the lot has"""
    if unit == "item" and GEAR.match(item): return "shulker", amount / 27
    if unit == "item" and (known.get(item) == "stack of 64" or (amount >= 64 and item not in known)): return "stack of 64", amount / 64
    return unit, 1 if unit == "lot" else amount


def add_auctions(answers):
    done = {a["thread_id"]: a for a in load("analyzed/auctions.json")}
    posts = {(p.get("thread") or {}).get("id"): p for p in load(RAW["auctions"]) if p.get("threadMessages") is not None}
    trades = [t for t in build.trades() if t["c"] and t["i"] is not None]
    known = {a["item"]: a["price_each_unit"] for a in done.values() if a["unit"] == "item"}
    number, added = max(a["number"] for a in done.values()), 0
    for x in sorted(answers, key=lambda x: int(x["thread_id"])):
        tid, post = x["thread_id"], posts.get(x["thread_id"])
        problem = "no such thread" if post is None else "bad status" if x.get("status") not in STATUS \
            else "bad unit" if x.get("unit") not in UNITS else "bad amount" if not isinstance(x.get("amount"), (int, float)) \
            else "bad price" if x.get("price") is not None and not isinstance(x["price"], (int, float)) else None
        chat = chat_of(post) if post else []
        names = {m["author"]["username"] for m in chat}
        if not problem and x.get("winner") and x["winner"] not in names: problem = f"{x['winner']} isn't in the thread"
        if not problem and x["status"] == "sold" and (x.get("winner") is None or x.get("price") is None): problem = "sold without a winner or price"
        if problem:
            print(f"  skipped {tid}: {problem}")
            continue
        seller, posted, price, winner = post["author"]["username"], ms(post["timestamp"]), x.get("price"), x.get("winner")
        status, note, confidence, by = x["status"], x.get("note") or "", x.get("confidence", "unsure"), None
        if status == "sold":
            # a confirmed trade report between the two for the same price, that isn't already used by another auction
            near = lambda t: posted - DAY < t < posted + 14 * DAY
            same = [t for t in trades if {t["a"], t["b"]} == {seller, winner} and t["i"] == price and near(t["t"])]
            used = [a for a in done.values() if a["thread_id"] != tid and a["confirmed_by"] == "trade report"
                    and (a["seller"], a["winner"], a["price"]) == (seller, winner, price) and near(ms(a["posted"]))]
            if x.get("currency") == "ingot" and "Deleted User" not in (seller, winner) and len(same) > len(used): by = "trade report"
            elif x.get("seller_confirmed"): by = "seller"
            else:
                status, confidence = "unconfirmed", "unsure"
                note = (note + " Highest bid, but the seller never confirmed it and no trade report matches.").strip()
        basis, count = per_unit(x["item"], x["amount"], x["unit"], known)
        each = round(price / count, 4) if price is not None and x.get("currency") == "ingot" and x["unit"] != "lot" else None
        bids = [m for m in chat if m["author"]["id"] != post["author"]["id"] and is_bid(m)]
        old = done.get(tid)
        number += not old
        done[tid] = {"number": old["number"] if old else number, "posted": iso(posted), "item": x["item"], "amount": x["amount"],
                     "unit": x["unit"], "status": status, "seller": seller, "winner": winner, "price": price, "currency": x.get("currency"),
                     "price_each": each, "price_each_unit": basis, "confidence": confidence, "confirmed_by": by, "fixed_price": bool(x.get("fixed_price")),
                     "note": note, "bids": len(bids), "bidders": len({m["author"]["id"] for m in bids}), "thread_id": tid}
        added += 1
    save_lines("analyzed/auctions.json", sorted(done.values(), key=lambda a: a["number"]))
    print(f"auctions: added or updated {added}")


def todo_auctions(fresh):
    done = {a["thread_id"]: a for a in load("analyzed/auctions.json")}
    out = []
    for p in load(RAW["auctions"]):
        tid = (p.get("thread") or {}).get("id")
        if p.get("threadMessages") is None or tid is None: continue
        if tid in done and not (done[tid]["status"] == "open" and p["id"] in fresh): continue
        chat, lines = chat_of(p), []
        text = {m["id"]: m for m in chat}
        for m in chat:
            to = text.get((m.get("message_reference") or {}).get("message_id"))
            lines.append(f"{m['timestamp'][5:16].replace('T', ' ')} {m['author']['username']}: {clean(m['content'], m)}"
                         + (" [image]" if m["attachments"] else "") + (f" (replying to {to['author']['username']}: {clean(to['content'], to)[:60]})" if to else ""))
        out.append(f"## {tid}\nseller: {p['author']['username']}, posted {p['timestamp'][5:16].replace('T', ' ')}\n{clean(p['content'], p)}\n---\n" + "\n".join(lines))
    names = sorted({a["item"] for a in done.values() if not re.match(r"Mixed lot|Not an item|Reverse|Novelty|Heads?:", a["item"])})
    write_todo("auctions", out, names)


# ---- pitches

PAY = [("PayPal", r"paypal|:pp:"), ("Cash App", r"cash ?app"), ("Venmo", r"venmo"), ("Crypto", r"crypto|bitcoin|\beth\b|solana"),
       ("Gift cards", r"gift ?card|\bgcs\b"), ("Purity ranks", r":PV:|:purity:|PlatinumRank|for ranks|ranks all accepted|ranks, account"),
       ("USD", r"💵|💸|\$|\birl\b|\busd\b|:dollar:")]
SINGLE = re.compile(r"^(Book: |God |Netherite God|Diamond (Horse|Nautilus)|Potion|Powder Snow|Bucket|Music|Goat Horn|Totem|Elytra|Mace|Trident|Turtle Helmet"
                    r"|Enchanted Book|Shulker Box|Shears|Shield|Flint|Fishing|Bow|Diamond armor)")
EACH = re.compile(r"^(Book|Heavy Core|Head|Relic|Diamond Horse|Starter|PvP|Purity rank|Netherite Ingot|Enchanted Golden Apple|Badge)")


def pitch_text(m, names):
    t = "\n".join([m["content"], *(s["message"]["content"] for s in m.get("message_snapshots", []))])
    t = re.sub(r"<a?:(\w+):\d+>", r":\1:", t)
    t = re.sub(r"<@!?(\d+)>", lambda x: "@" + names.get(x[1], "user"), t).replace("\u200e", "").strip()
    raw = t
    t = re.sub(r"https?://\S*discord\S*/channels/\S+|<https?://\S*discord\S*/channels/\S+>", "[link]", t)
    t = re.sub(r"<#(\d+)>", "#channel", t)
    t = re.sub(r"<t:\d+(:\w)?>", "[time]", t)
    t = re.sub("[\u2800\u200d\u200b]+", "", t)
    t = re.sub(r"^(#+ |-# |> )", "", t, flags=re.M)
    t = re.sub(r"\*\*|__|~~|`", "", t)
    return re.sub(r"\n\s*\n+", "\n", t).strip(), raw


def pitch_messages():
    rows, names = load(RAW["pitches"]), {}
    for m in rows:
        for u in [m["author"], *m.get("mentions", [])]: names[u["id"]] = u["username"]
    return rows, names


def same_pitch(trader, text):
    return trader, re.sub(r"[\s*#_>-]+", "", text).lower()


def price_each(o, items):
    if not o.get("price") or not o.get("amount"): return
    size, info = {"item": 1, "set": 1}, items.get(o["item"], {})
    stack = info.get("stack_size") or (1 if SINGLE.match(o["item"]) else 64)
    stack = 1 if stack == "set" else stack
    size.update(stack=stack, shulker=27 * stack)
    if info.get("category") == "Gear" or EACH.match(o["item"]): n, name = 1, "set" if o["unit"] == "set" else "item"
    elif o["unit"] == "shulker": n, name = 27 * stack, "shulker"
    elif stack > 1 and (o["unit"] == "stack" or o["amount"] >= 16): n, name = stack, "stack"
    else: n, name = 1, "item"
    o["price_each"] = float(f"{o['price'] / (o['amount'] * size[o['unit']]) * n:.4g}")
    o["price_each_unit"] = name


def add_pitches(answers):
    done = load("analyzed/trade_pitches.json")
    rows, names = pitch_messages()
    have, items = {p["message_id"] for p in done}, load("analyzed/shops.json")["items"]
    said = {x["message_id"]: x for x in answers if not x.get("skip")}
    groups = {same_pitch(p["trader"], p["text"]): p for p in reversed(done)}
    number, added = max(p["number"] for p in done), 0
    for m in rows:
        text, raw = pitch_text(m, names)
        key = same_pitch(m["author"]["username"], text)
        x, first = said.get(m["id"]), groups.get(key) if text else None
        if m["id"] in have or not (x or (first and int(m["id"]) > max(int(i) for i in have))): continue
        number += 1
        p = {"number": number, "posted": iso(ms(m["timestamp"])), "trader": m["author"]["username"], "same_as": first["same_as"] if first else number}
        if first:
            p.update({k: first[k] for k in ("offers", "note", "payment_mentioned") if k in first})
        else:
            offers = []
            for o in x["offers"]:
                if o.get("side") not in ("selling", "buying") or not o.get("item") or o.get("unit") not in (None, "item", "stack", "shulker", "set"):
                    print(f"  skipped an offer in {m['id']}: {o}")
                    continue
                o = {k: o[k] for k in ("side", "item", "amount", "unit", "price", "currency", "note", "unsure", "paid_in", "usd_value", "amount_max") if o.get(k) not in (None, "", False)}
                if "price" in o: o.setdefault("currency", "ingot"); o.setdefault("amount", 1); o.setdefault("unit", "item")
                price_each(o, items)
                offers.append(o)
            p["offers"] = offers
            if x.get("note"): p["note"] = x["note"]
            pay = [n for n, r in PAY if re.search(r, raw, re.I)]
            if pay: p["payment_mentioned"] = pay
            groups[key] = p
        p.update(text=text, message_id=m["id"])
        done.append(p)
        added += 1
    save_lines("analyzed/trade_pitches.json", done)
    print(f"pitches: added {added}")


def todo_pitches():
    done = load("analyzed/trade_pitches.json")
    rows, names = pitch_messages()
    newest, seen, out = max(int(p["message_id"]) for p in done), {same_pitch(p["trader"], p["text"]) for p in done}, []
    for m in rows:
        text, _ = pitch_text(m, names)
        key = same_pitch(m["author"]["username"], text)
        if int(m["id"]) <= newest or not text or key in seen: continue
        seen.add(key)  # reposts are copied, not read again
        reply = m.get("referenced_message")
        out.append(f"## {m['id']}\n{m['author']['username']}" + (f" (replying to: {pitch_text(reply, names)[0][:100]})" if reply else "") + f"\n{text}")
    write_todo("pitches", out, sorted({o["item"] for p in done for o in p["offers"]}))


# ---- shared


def iso(t):
    return datetime.datetime.fromtimestamp(t / 1000, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + f"{t % 1000:03d}Z"


def write_todo(name, rows, items, size=40):
    TODO.mkdir(exist_ok=True)
    for f in TODO.glob(f"{name}-*.txt"): f.unlink()
    prompt = (TOOLS / f"prompt-{name}.md").read_text(encoding="utf-8") + "\nKnown items: " + ", ".join(items) + "\n"
    for i in range(0, len(rows), size):
        (TODO / f"{name}-{i // size + 1}.txt").write_text(prompt + "\n" + "\n\n".join(rows[i:i + size]) + "\n", encoding="utf-8")
    if rows: print(f"{len(rows)} {name} need an llm: give it todo/{name}-1.txt" + (f" to {name}-{(len(rows) - 1) // size + 1}.txt" if len(rows) > size else ""))


def write_csv(name, head, rows):
    safe = lambda v: "" if v is None else "'" + v if isinstance(v, str) and v[:1] in tuple("=+@-") and v else v  # so excel doesn't run it
    with open(DATA / "csv" / name, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(head)
        w.writerows([safe(v) for v in r] for r in rows)


def spreadsheets():
    when = lambda s: s[:16].replace("T", " ")
    write_csv("auctions.csv", ["auction", "date (UTC)", "item", "amount", "unit", "status", "seller", "winner or top bidder", "price", "currency", "price each", "per",
                               "confidence", "confirmed by", "fixed price", "note", "thread"],
              [[a["number"], when(a["posted"]), a["item"], a["amount"], a["unit"], a["status"], a["seller"], a["winner"], a["price"], a["currency"], a["price_each"],
                a["price_each_unit"], a["confidence"], a["confirmed_by"], "yes" if a["fixed_price"] else "", a["note"],
                "https://discord.com/channels/1510397209072373881/" + a["thread_id"]] for a in load("analyzed/auctions.json")])
    pitches = load("analyzed/trade_pitches.json")
    last = {p["same_as"]: p["number"] for p in pitches}
    write_csv("trade_pitches.csv", ["pitch", "date (UTC)", "trader", "side", "item", "amount", "unit", "price", "currency", "price each", "per", "note", "unsure",
                                    "newest repost", "payment mentioned", "text"],
              [[p["number"], when(p["posted"]), p["trader"], *(o.get(k) for k in ("side", "item", "amount", "unit", "price", "currency", "price_each", "price_each_unit", "note")),
                "yes" if o.get("unsure") else "", "yes" if last[p["same_as"]] == p["number"] else "", ", ".join(p.get("payment_mentioned", [])), p["text"]]
               for p in pitches for o in p["offers"]])
    write_csv("trades.csv", ["date (UTC)", "reported by", "traded with", "ingots", "usd", "confirmed", "minutes to confirm", "reposted later", "message"],
              [[when(iso(t["t"])), t["a"], t["b"], t["i"], t["u"], "yes" if t["c"] else "no", None if t["d"] is None else round(t["d"] / 6e4, 1), "yes" if t["r"] else "", t["text"]]
               for t in build.trades(with_text=True)])
    names = {"u": "ingots per 1 USD", "r": "ingots per 1 USD of ranks", "m": "ingots per 1 USD of minecraft keys", "s": "ingots per sand shulker", "d": "ingots per 64 diamond blocks"}
    write_csv("rates.csv", ["date (UTC)", "rate", "value", "lowest", "highest", "source", "side", "who", "what was said", "link or number"],
              [[when(iso(r["t"])), names[r["p"]], r["v"], r["lo"], r["hi"], r["s"], {"i": "bid", "o": "ask"}.get(r["g"], ""), r["a"], r["x"], r["l"]] for r in build.rates()])
    write_csv("ranks_badges_keys.csv", ["date (UTC)", "item", "type", "ingots", "store price (USD)", "ingots per 1 USD", "status", "who", "note", "link or number"],
              [[when(iso(r["t"])), r["i"], r["c"], r["p"], r.get("d"), r.get("v"), r["s"], r["a"], r.get("n"), r["l"]] for r in build.purchases()])
    shops = load("analyzed/shops.json")

    def unit_prices(o):
        stack = shops["items"][o["item"]]["stack_size"]
        stack = 1 if stack == "set" else stack
        one = o["price"] / o["amount"] / {"item": 1, "set": 1, "stack": stack, "shulker": 27 * stack}[o["unit"]]
        return round(one, 5), round(one * stack, 4), round(one * 27 * stack, 3)

    write_csv("shops.csv", ["shop", "type", "item", "amount", "unit", "price (ingots)", "price (USD)", "per item", "per stack", "per shulker", "note", "assumed", "bundle only", "date"],
              [[o["shop"], o["type"], o["item"], o["amount"], o["unit"], o["price"], o.get("price_usd"), *unit_prices(o), o.get("note"), "yes" if o.get("assumed") else "",
                "yes" if o.get("bundle_only") else "", o["listed"]] for o in shops["prices"]])


def main():
    fresh = set()
    given = []
    for path in sys.argv[1:]:
        rows = read(path)
        k = kind(rows)
        if k is None: sys.exit(f"{path}: not a file from the scrapers or an llm answer")
        given.append((k, rows))
    # scrapes first, answers can depend on them
    for k, rows in given:
        if k in RAW:
            merge(k, rows)
            if k == "auctions": fresh |= {m["id"] for m in rows}
    for k, rows in given:
        if k == "auction answers": add_auctions(rows)
        if k == "pitch answers": add_pitches(rows)
    if any(k in RAW for k, _ in given): set_stop_points()
    todo_auctions(fresh)
    todo_pitches()
    spreadsheets()
    build.main()


if __name__ == "__main__":
    main()
