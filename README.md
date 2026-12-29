data from auctions, trade-reports, trade-pitches, and shops in purity trade hub (the trading discord for the minecraft server purity vanilla) as of dec 24, 2026. auctions, trade pitches, and shops were run through an llm for analysis, so expect some mistakes.

**https://mobapedia.github.io/thub-stats**

**tabs:**
 - prices: auction price history for each item
 - market: every item at once, top gainers/losers, top buyers/sellers
 - auctions: every auction and its thread
 - shops: shop prices compared to each other and to auctions
 - pitches: everything people offered to buy or sell. asking prices only, there's no way to tell if a trade went through
 - rates: what ingots, usd, sand, and diamonds are worth in each other over time, with a converter. bid and ask are separate, ranks and minecraft keys are counted separately from plain usd, and shop rates are off by default. mostly asking prices, since few of these trades say what was paid
 - trades: trade reports by time, trader, and size

**good to know:**
 - prices are in netherite ingots, and are per shulker for most items
 - items that get cheaper in bulk are adjusted for lot size by default, you can turn this off
 - averages leave out mixed lots, fixed price auctions, and anything unconfirmed

**links:** the address bar always has what you're looking at, so just copy it. examples: `#prices/xp-bottle`, `#auctions/1362`, `#shops/shop/dung-deals`, `#rates/sand`, `#trades/lukkez22`

**settings (top right):** theme, use your own data files instead of the ones here, download the spreadsheets

**files:**
 - `index.html` and `src` are the site. there's nothing to build, it reads the files in `data` when it opens
 - `data/raw` is straight from discord
 - `data/analyzed` is what the llm got from it
 - `data/csv` is everything as spreadsheets
 - `data/analyzed/rates.json` is rates from chats and shops, added by hand. the other rates are worked out from the auctions, pitches, and shops
 - `data/analyzed/store_prices.json` is what ranks, perks, and minecraft keys cost in usd

to run it yourself, open `index.html` (loads the data from this repo) or run `python -m http.server` in the folder and go to http://localhost:8000 (uses your copy of the data)

## updating the data

1. open discord in your browser and paste a script from `tools` into the console with your token at the top
    - `scrape-trade-reports.js` gets trade reports and checks that each ✅ is really from the bot
    - `scrape-auctions.js` gets auctions and their threads
    - `scrape-trade-pitches.js` gets trade pitches, and also works for shops
2. choose the current file from `data/raw` when it asks. it scrapes until the last message in that file, adds the new ones, and downloads the full updated file
3. replace the old file with it. trade reports are done at this point
4. new auctions and pitches still have to be read by an llm. open `tools/llm.html` on the site (or your own copy), give the files it makes to an llm, add the replies, and put what it downloads in `data/analyzed`
5. for the spreadsheets, open the site with the new data, click "All" under spreadsheets in the settings, and replace the files in `data/csv`

trade reports from the last 3 days and auctions from the last 7 are checked again, to catch late confirmations and auctions that were still going. change `recheckDays` to 0 to only get new messages.

shops: choose "scrape everything" for a new shop (and change `channel`), since shops edit their old messages. prices go in `data/analyzed/shops.json` by hand

`auctions_with_threads.json` is too big for github's website, so use git or github desktop

**never share your token or commit it, anyone who has it has your account.** using it in a script is also against discord's tos, so do it at your own risk
