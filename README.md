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

**files:**
 - `index.html` is the whole site with the data inside, so it also works offline
 - `data/raw` is straight from discord
 - `data/analyzed` is what the llm got from it
 - `data/analyzed/rates.json` is rates from chats and shops, added by hand. the other rates are worked out from the auctions, pitches, and shops
 - `data/analyzed/store_prices.json` is what ranks, perks, and minecraft keys cost in usd
 - `data/csv` is the same thing as spreadsheets
 - `src` is the site's code. run `python build.py` after changing it

## updating the data

you need python 3.8+ and nothing else

1. open discord in your browser, paste a script from `tools` into the console with your token at the top, and wait for the download
    - `scrape-trade-reports.js` gets trade reports and checks that each ✅ is really from the bot
    - `scrape-auctions.js` gets auctions and their threads
    - `scrape-trade-pitches.js` gets trade pitches
2. run `python tools/update.py` with the files you downloaded:
    ```
    python tools/update.py trade_reports_checked.json auctions_with_threads.json trade_pitches.json
    ```
    this adds the new messages and rebuilds the site. trade reports are done at this point
3. new auctions and pitches still need an llm. the last step made files in `todo` with the instructions already in them, so give each one to an llm and save its reply as a .json file
4. run `python tools/update.py` again with the replies

the scripts only get what's new. `stopAt` is the id of the message they stop at, and `update.py` moves it forward each time. it goes back 3 days for trade reports and 7 for auctions, to catch late confirmations and auctions that were still open. set it to `""` to get the whole channel.

for shops, use `scrape-trade-pitches.js` with the shop's channel id and `stopAt` set to `""`, put the file in `data/raw/shops`, and edit `data/analyzed/shops.json`. there's no script for that part

**never share your token or commit it, anyone who has it has your account.** using it in a script is also against discord's tos, so do it at your own risk
