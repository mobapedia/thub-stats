**https://mobapedia.github.io/thub-stats**

data from auctions, trade-reports, trade-pitches, and shops in pvtradehub as of jan 1, 2027. auctions, trade pitches, and shops were run through an llm for analysis, so expect some mistakes.

**files:**
 - `index.html` and `src` are the site. there's nothing to build, it reads the files in `data` when it opens
 - `data/raw` is straight from discord
 - `data/analyzed` is what the llm got from it
 - `data/csv` is everything as spreadsheets
 - `data/analyzed/rates.json` is rates from chats and shops, added by hand. the other rates are worked out from the auctions, pitches, and shops
 - `data/analyzed/store_prices.json` is what ranks, perks, and minecraft keys cost in usd

to run it yourself, open `index.html` (loads the data from this repo) or run `python -m http.server` in the folder and go to http://localhost:8000 (uses your copy of the data)

## updating data
i had to scrape and analyze this data myself. because of this, updating official data is kinda a pain and will likely be done rarely. this project could be massively improved with data from the bot but we all know that's never happening.. if you want to scrape the data yourself:
1. open discord in your browser with the member list showing, put your token at the top of `tools/scrape-all.js`, and paste it into the console
2. choose what to do in the box at the top of the page
    - update from a zip or your `data/raw` folder: only gets what's new or changed
    - scrape everything: starts from nothing, takes a few hours
3. unzip what it downloads into `data` and replace the old files. trade reports are done at this point
4. new auctions and pitches still have to be read by an llm. open `tools/llm.html` on the site (or your own copy), give the files it makes to an llm, add the replies, and put what it downloads in `data/analyzed`
5. shop prices go in `data/analyzed/shops.json` by hand
6. for the spreadsheets, open the site with the new data, click "All" under spreadsheets in the settings, and replace the files in `data/csv`

keep the discord tab open and visible while it runs. if it gets interrupted, paste it again and it continues

**what an update checks:**
 - auctions: every auction is listed again, and its chat is read again if anyone said something since last time. so auctions that were still going get finished, no matter how old they are. `llm.html` also gives you those again if there was no proof of a sale yet
 - trade pitches and shops: every message again, so edits are included. new shops are found automatically
 - trade reports: new ones, and the last 3 days again for late confirmations. set `checkEdits` to true to also get edits to older ones (about 6 minutes longer)
 - not noticed: edits inside an auction's chat if nobody said anything after
 - members: everyone's total trades, ingots, and dollars, which the trade bot shows as roles. only looks up people with new confirmed trades, new members, and anyone with a role like scammer or time waster (3 seconds each). new members are found by scrolling through the member list, so have it open when you start. set `checkAllMembers` to true to look up everyone (about 40 minutes)
 - deleted messages stay in the data

to only do one thing, remove the rest from `parts` at the top, or use `scrape-members.js` (also saves all of everyone's roles), `scrape-trade-reports.js`, `scrape-auctions.js`, or `scrape-trade-pitches.js` (also works for a single shop). those ask for one file instead of a zip
