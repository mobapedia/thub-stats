# Thub Stats

Prices and trading activity from Purity Trade Hub (Thub), the trading Discord for the Minecraft server Purity Vanilla. One page covers auctions, shops, trade pitches and trade reports.

## Run it

Open `index.html` in a browser. All the data is inside it, so there is nothing to install.

To serve it on your own machine:

```bash
python -m http.server 8000
```

Then go to http://localhost:8000.

To host it on GitHub Pages: repository **Settings**, **Pages**, **Deploy from a branch**, then your main branch and `/ (root)`.

## Change something

`index.html` is generated. Edit the files in `src/` or `data/`, then run:

```bash
python build.py
```

It needs Python 3.8 or newer and no packages.

| Path | What it is |
|---|---|
| `src/page.html` | Layout and styles |
| `src/auctions.js` | Prices, Market and Auctions tabs |
| `src/shops.js`, `src/pitches.js`, `src/trades.js` | One tab each |
| `src/chart.js` | Draws the graphs |
| `src/vendor/` | TradingView Lightweight Charts 5.3.0 (Apache 2.0) |

## Data

Data runs from June 6 to December 28, 2026. The auctions and trade reports end December 24.

| File | What it is |
|---|---|
| `data/raw/trade_reports.json` | Every message in the trade reports channel |
| `data/raw/trade_reports_checked.json` | The same messages plus `legitReaction`: `true` if the ✅ came from the bot, `false` if it came from someone else, `null` if there is none |
| `data/raw/auctions_with_threads.json` | Every auction post, with its thread in `threadMessages` (oldest first) |
| `data/raw/trade_pitches.json` | Every message in the trade pitches channel |
| `data/raw/shops/` | Messages from 13 shop channels |
| `data/analyzed/auctions.json` | What each auction sold, for how much and to whom |
| `data/analyzed/trade_pitches.json` | Every item offered or wanted in each pitch, with prices |
| `data/analyzed/shops.json` | Every price listed by each shop |
| `data/csv/` | The analyzed data as spreadsheets |

The page is built from `trade_reports_checked.json`, `auctions_with_threads.json` and the three analyzed files. The other files are there for reference.

The raw files are Discord API output. The only edit is that `"me": true` on reactions was set to `false`, because it shows which account did the scraping.

### Auctions

- `status`: `sold`, `unconfirmed` (highest bid, but the seller never confirmed), `unsold`, `open`, `cancelled`, `fell through` or `unclear`
- `price` is the winning or highest bid for the whole lot. `price_each` is per `price_each_unit`.
- `confirmed_by`: `trade report`, `several auctions add up to a trade report`, `seller`, or empty
- `confidence`: `sure`, `fairly sure` or `unsure`
- `fixed_price`: a fixed low price rather than real bidding, left out of average prices

### Trade pitches

- `offers` has one entry per item, with `side` (`selling` or `buying`), `amount`, `unit` and `price` where given. `unsure` marks unclear ones.
- `same_as` is the number of the first pitch with the same text, so reposts can be grouped.
- Replies and chatter are left out, and so is one callout attached to a pitch.
- These are asking prices. Nothing in the channel shows whether a trade happened.

### Units

A stack is 64 for most items and 16 for ender pearls. A shulker is 27 stacks, so 27 for elytra, tools and totems. Prices are in netherite ingots unless `currency` says otherwise. Netherite scrap and ancient debris count as 0.25.

### How it was read

The auctions, pitches and shops were read by an AI model and spot-checked, so expect some mistakes. Auctions were checked against trade reports where one matched. Trade reports are parsed by the code in `build.py`.
