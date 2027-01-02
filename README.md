**https://mobapedia.github.io/thub-stats**

data from auctions, trade-reports, trade-pitches, shops, and member roles in pvtradehub as of jan 2, 2027. auctions, trade pitches, and shops were run through an llm for analysis, so expect mistakes

**files:**
 - `index.html` and `src` are the site, reads from this github (`data`)
 - `data/raw` is the data from discord
 - `data/analyzed` is the llm analysis
 - `data/csv` is everything as spreadsheets
 - `data/analyzed/rates.json` is rates from chats and shops; the other rates are worked out from the auctions, pitches, and shops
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

keep the discord tab open and visible while it runs. if it gets interrupted, paste it again and it continues. i am very aware how inelegant the member list scrape is but i don't have infinite time to work on this project

**what an update checks:**
 - auctions: every auction is listed again, and its chat is read again if anyone said something since last time. so auctions that were still going get finished, no matter how old they are. `llm.html` also gives you those again if there was no proof of a sale yet
 - trade pitches and shops: every message again, so edits are included. new shops are found automatically
 - trade reports: new ones, and the last 3 days again for late confirmations. tick "all trade reports" to also get edits to older ones (about 6 minutes longer)
 - not noticed: edits inside an auction's chat if nobody said anything after, unless you tick "all auction chats" (about 40 minutes)
 - members: everyone's total trades, ingots, and dollars, which the trade bot shows as roles. only looks up people with new confirmed trades, new members, anyone whose rank changed, and anyone with a role like scammer, time waster, or a ban or mute (3 seconds each). new members are found by scrolling through the member list, so have it open when you start. tick "all members" to look up everyone (about 40 minutes)
 - deleted messages stay in the data

to only do one thing, remove the rest from `parts` at the top, or use `scrape-members.js` (looks up everyone every time and also saves all of their roles), `scrape-trade-reports.js`, `scrape-auctions.js`, or `scrape-trade-pitches.js` (also works for a single shop). those ask for one file instead of a zip

<br>

---

# SLOP VVV

everything above is the short version. this is every step of an update in detail, and how the files work.

**contents:** [1. scrape](#1-scrape) · [2. put the files in](#2-put-the-files-in) · [3. llm](#3-auctions-and-pitches-llm) · [4. by hand](#4-shops-and-rates-by-hand) · [5. check](#5-check-it) · [6. spreadsheets and upload](#6-spreadsheets-and-upload) · [scrapers](#the-scrapers) · [files](#the-files) · [problems](#problems)

| data | after scraping |
|---|---|
| trade reports | done |
| members (leaderboard) | done |
| auctions | new ones need an llm |
| trade pitches | new ones need an llm |
| shops | price changes are put in by hand |
| rates from chats and shops | put in by hand |

## 1. scrape
1. open discord in your browser, go to a channel in pvtradehub that everyone can see (not auctions), and open the member list on the right side
2. put your token between the quotes in `const token = ""` at the top of `tools/scrape-all.js`
3. open the console (F12), paste the whole script, and press enter. some browsers make you type `allow pasting` first
4. a box opens at the top of the page. do step 5 first, then click "Update from the data/raw folder" and pick `data/raw` from your copy of this repo. "Update from a zip" works too, with a zip that has all the current raw files in it
5. tick anything you want it to go through completely again (see below). it's fine to leave them all off most of the time
6. don't touch the member list for the first minute or two, it scrolls through it to find new members
7. keep the tab open and visible. the console shows what it's doing and how long is left
8. it downloads `thub-data-DATE.zip` at the end

type `stopScript()` in the console to stop it. paste the script again and click "Continue the unfinished run" to keep going. progress is kept in the browser until the zip is downloaded, then it's deleted.

**what an update can miss:** tick these in the box every once in a while, or if something looks off.

| tick | what it catches | extra time |
|---|---|---|
| all members | totals that changed without a trade report, like trades transferred from another hub. a changed rank is usually noticed without it | about 40 minutes |
| all trade reports | reports that were edited, or confirmed more than 3 days later | about 6 minutes |
| all auction chats | edits inside a chat that nobody replied to after. the console links the auctions that had any, check those by hand since `llm.html` doesn't give them again | about 40 minutes |

settings at the top of the script:

| setting | what it does |
|---|---|
| `parts` | what to get. remove what you don't need |
| `recheckDays` | how many days of trade reports are checked again for late confirmations |
| `pageDelay`, `quickDelay`, `profileDelay` | time between requests in ms. raise them if you get rate limited a lot |

## 2. put the files in
unzip it and copy the files over the old ones in `data`. merge the folders, don't replace them: the zip has no `auctions.json`, `trade_pitches.json`, `shops.json`, or rates in `analyzed`, so replacing the whole folder deletes those.

run `python -m http.server` in the repo folder and go to http://localhost:8000. trades and the leaderboard are already up to date there.

## 3. auctions and pitches (llm)
open http://localhost:8000/tools/llm.html. it compares `data/raw` with `data/analyzed` and finds what hasn't been read yet.

1. if you use the one on the site instead of your own copy, click "Choose files" and pick the new `auctions_with_threads.json`, `trade_reports_checked.json`, and `trade_pitches.json`. skip this on localhost
2. download every file under "Give these to an LLM". each has up to 40 auctions or pitches, with the instructions and the known item names already in it
3. give each file to an llm in a new chat and save the reply as a `.json` file. it has to be the whole list. if it got cut off, ask again or split the file
4. click "Choose replies" and pick all of them at once
5. read the log under the button (see below)
6. download `auctions.json` and `trade_pitches.json` and put them in `data/analyzed`

**do it all in one go.** nothing is saved until you download, so closing or reloading the page loses the replies you added. this matters most for pitches: it only looks for pitches newer than the newest one in `trade_pitches.json`, so if you download before every pitch reply is in, the missing ones won't be offered again.

**what the llm does:** reads the chat and says what was sold, how much of it, who won, the price, and how sure it is. the instructions are in `tools/prompt-auctions.md` and `tools/prompt-pitches.md`. if it keeps getting something wrong, add a rule there.

**what `llm.html` does by itself:**
 - checks each reply. bad ones are skipped and the log says why, like `skipped auction ...: NAME isn't in the thread`. skipped auctions stay in the list, so you can give them to an llm again
 - looks for a confirmed trade report between the seller and winner for the same price. if there is one, the auction is confirmed by it
 - if there's no report and the seller never confirmed, it adds a note and lowers the confidence. if the llm was unsure too, the status becomes `unconfirmed`
 - works out the price per item, stack, or shulker, counts bids, and numbers everything
 - copies the offers for reposted pitches, so those aren't read twice

**which auctions it gives you:** new ones, old ones without a confirmed sale that got new messages, and open ones where nobody said anything for a day. so an auction that was still open last time comes back once it's over, and keeps its number.

**not read again:** pitches that were edited after they were read, and auctions that already have a confirmed sale.

**fixing a mistake:** edit the entry in `data/analyzed/auctions.json` or `trade_pitches.json`. auctions are found by `number`, the same one as on the site. search for `unsure` to find the ones worth checking.

## 4. shops and rates (by hand)
**shops:** compare the new messages in `data/raw/shops` with `data/analyzed/shops.json`, or give both to an llm and check what it changes. there are three lists in it:
 - `shops`: name, owner, channel id, when it was last updated, and if it's closed. new shops are scraped automatically but have to be added here
 - `items`: category and stack size of each item. add new items here, pitches use the stack size too
 - `prices`: one entry per price
```json
{"shop": "KHF Emporium", "type": "sells", "item": "Nether Star", "amount": 1, "unit": "stack", "price": 7, "listed": "2026-12-29"}
```
`type` is `sells` or `buys` from the shop's side. `price` is in ingots for the whole amount, `price_usd` is for dollars. `listed` is the date of the message. `"assumed": true` means something wasn't stated and had to be guessed.

**rates:** most come from auctions, pitches, and shops automatically. only add ones to `data/analyzed/rates.json` that someone said in a chat or shop, with the quote and a link to the message.

**store prices:** only change `data/analyzed/store_prices.json` if the store does.

## 5. check it
reload http://localhost:8000 and look at:
 - the date at the top
 - the newest auctions, pitches, and trades
 - new item names on prices. the same item under two names is the most common llm mistake
 - prices far away from the rest. usually a wrong amount or unit, like a stack read as a shulker

## 6. spreadsheets and upload
1. on your localhost copy, click the gear, then "All" under "Download as a spreadsheet"
2. replace the files in `data/csv`
3. change the date at the top of this readme
4. take your token out of the script
5. commit and push. the site updates by itself in a minute or two

## the scrapers
all of them go in the console on discord, need your token at the top, and download the updated file at the end.

| script | asks for | gives |
|---|---|---|
| `scrape-all.js` | `data/raw` or a zip | zip with everything |
| `scrape-members.js` | `member_roles.json` | zip with members and `all_roles.json` |
| `scrape-auctions.js` | `auctions_with_threads.json` | the same file, updated |
| `scrape-trade-reports.js` | `trade_reports_checked.json` | the same file, updated, and `trade_reports.json` |
| `scrape-trade-pitches.js` | `trade_pitches.json` or a file from `raw/shops` | the same file, updated |

**members:** the trade bot gives a role for each digit of someone's totals, so they get added up: `300` + `50` + `1` = 351 trades, `$1000` + `$300` = $1,300, `i 10` + `i 5` = 15 ingots. both member scrapers work the same way, but:
 - `scrape-all.js` only looks up people with new trades, new members, people whose rank changed, people missing from the member list, and people with a role like scammer, time waster, or a ban or mute
 - `scrape-members.js` looks up everyone (3 seconds each, about 40 minutes). use it when totals could be off, or if you want all roles of everyone. those are in `all_roles.json`, which the site doesn't use
 - people who left keep their last totals
 - an auction ban resets someone's totals. the highest ones are kept in `was`, and the leaderboard shows both

**auction bans and the member list:** discord's member list only shows people who can see the channel you have open. someone with Auction Ban can be missing from it, and the role has no name color, so they don't stand out either. because of that, `scrape-all.js` also looks up:
 - everyone who ever wrote or was mentioned in the data and isn't known yet
 - everyone who was known before and is suddenly gone from the member list

what can still be missed:
 - an auction ban on someone who is still in the list you have open. tick "all members" to catch those
 - someone who was never in the member list and never wrote anything
 - "scrape everyone" in `scrape-members.js` only finds who is in the member list. update from a `member_roles.json` that `scrape-all.js` made instead

`left` in `member_roles.json` is who wasn't in the server when looked up. they're only looked up again if they come back to the list, have a new trade, or you tick "all members".

**discord ids:** the server, channels, and trade bot are at the top of the scripts. change them if a channel gets remade.

## the files
| file | what's in it | made by |
|---|---|---|
| `raw/auctions_with_threads.json` | every auction post and its chat | scraper |
| `raw/trade_pitches.json` | every trade pitch | scraper |
| `raw/trade_reports.json` | every trade report | scraper |
| `raw/trade_reports_checked.json` | the same, and if the ✅ is really from the bot (`legitReaction`) | scraper |
| `raw/shops/*.json` | every message in each shop | scraper |
| `raw/member_roles.json` | ids, totals, and ranks. `none` is people without trades, `left` is people who left | scraper |
| `analyzed/members.json` | the same by username, for the leaderboard | scraper |
| `analyzed/auctions.json` | item, amount, winner, and price of each auction | llm |
| `analyzed/trade_pitches.json` | the offers in each pitch | llm |
| `analyzed/shops.json` | shops, items, and prices | by hand |
| `analyzed/rates.json` | rates people said | by hand |
| `analyzed/store_prices.json` | store prices in usd | by hand |
| `csv/*.csv` | everything as spreadsheets | the site |

## problems
| what it says | what to do |
|---|---|
| `wrong token` | copy your token again, it changes when you change your password |
| `rate limited, waiting` | nothing, it continues by itself |
| `STOPPED: ...` | paste the script again and continue |
| `member list skipped` | the member list wasn't open. everything else still works, but new members are only found if they traded |
| `missing trade_pitches.json` or similar | the folder or zip you picked doesn't have all the raw files |
| `discord said "Missing Access"` | you can't see that channel or chat. it's skipped and the old data is kept |
| `llm.html` says a file isn't valid | the reply isn't only json, or got cut off |
| the site shows old data | reload it. if you picked your own files in the settings before, click "Reset everything to default" there |
