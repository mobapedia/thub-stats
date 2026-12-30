**https://mobapedia.github.io/thub-stats**

data from auctions, trade-reports, trade-pitches, and shops in pvtradehub as of dec 24, 2026. auctions, trade pitches, and shops were run through an llm for analysis, so expect some mistakes.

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
1. open discord in your browser and paste a script from `tools` into the console with your token at the top
    - `scrape-trade-reports.js` gets trade reports and checks that each ✅ is really from the bot
    - `scrape-auctions.js` gets auctions and their threads
    - `scrape-trade-pitches.js` gets trade pitches, and also works for shops (run for each shop channel)
2. choose the current file from `data/raw` when it asks. it scrapes until the last message in that file, adds the new ones, and downloads the full updated file
3. replace the old file with it. trade reports are done at this point
4. new auctions and pitches still have to be read by an llm. open `tools/llm.html` on the site (or your own copy), give the files it makes to an llm, add the replies, and put what it downloads in `data/analyzed`
5. for the spreadsheets, open the site with the new data, click "All" under spreadsheets in the settings, and replace the files in `data/csv`
