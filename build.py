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
            offers.append(row)
        t = {"e": offers, "n": p.get("note"), "x": p["text"], "pay": p.get("payment_mentioned"), "r": 1}
        texts[group] = {k: v for k, v in t.items() if v or k == "e"}
    return {"posts": posts, "texts": texts}


# ---- put it together


def dump(x):
    text = json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    return text.replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def main():
    a = auctions()
    data = {"auctions": a, "trades": trades(), "threads": threads({x["ch"]: x["n"] for x in a}),
            "pitches": pitches(), "shops": shops()}
    script = lambda name: (SRC / name).read_text(encoding="utf-8")
    page = script("page.html")
    parts = {"DATA": "".join(f'\n<script type="application/json" id="d-{k}">{dump(v)}</script>' for k, v in data.items()),
             "LIB": script("vendor/lightweight-charts.js").replace("</script", "<\\/script"),
             "CHART": script("chart.js"), "TRADES": script("trades.js"), "SHOPS": script("shops.js"),
             "PITCHES": script("pitches.js"), "AUCTIONS": script("auctions.js")}
    for name, text in parts.items():
        assert page.count(f"@@{name}@@") == 1, name
        page = page.replace(f"@@{name}@@", text)
    (ROOT / "index.html").write_text(page, encoding="utf-8")
    print(f"index.html: {len(a)} auctions, {len(data['trades'])} trade reports, "
          f"{len(data['pitches']['posts'])} pitches, {len(data['shops']['offers'])} shop prices")


if __name__ == "__main__":
    main()
