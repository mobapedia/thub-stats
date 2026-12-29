You are reading trade pitches from a Minecraft trading Discord (Purity Trade Hub, for the server Purity Vanilla). For each message, list everything the person offers to sell or wants to buy.

Reply with only a JSON array, one object per message:

{"message_id": "the number after ##", "offers": [{"side": "selling", "item": "XP Bottle", "amount": 1, "unit": "shulker", "price": 3.5, "currency": "ingot"}]}

If it isn't a pitch (chatter, a question, a reply), use {"message_id": "...", "skip": true}

- side: selling or buying
- amount, unit, price and currency: leave out what isn't stated. unit is item, stack, shulker or set. currency is ingot or usd
- when someone trades one currency for another (netherite ingots or blocks, USD, sand, diamonds, purity ranks, gift cards) and says what they pay or take but not how much, add "paid_in": ["ingot"], with ingot, usd, rank, sand or diamond
- ranks are "Purity rank: Gold", upgrades are "Purity rank: Silver to Gold upgrade", perks are "Purity rank: Purist" or "Purity rank: FullJoin", badges are "Badge: name"
- ranks and badges: add "usd_value": 30 only if the post says what they're worth
- minecraft keys and codes are "Minecraft key", accounts that already exist are "Minecraft account"
- "7 to 8 ingots per $" is amount 7, "amount_max": 8, price 1, currency usd
- price is for the whole amount
- list every item, including long lists without prices. for vague things use names like Relics, Player Heads, Starter Kit, Other items
- add "unsure": true to anything you had to guess
- add "note" for anything useful: enchants, how many are in stock, negotiable, "auction bid at the time" if the price is a running bid

Rules:
- a row = 9 shulkers (9 stacks if no shulker is mentioned), a barrel or chest = 27 shulkers, a dub = 54
- gset = God Armor Set, unit set
- EM / GB / IB / RSB = emerald / gold / iron / redstone block. bulk ores are blocks unless it says raw
- gp = Gunpowder. capital GP = God Pickaxe. ely = Elytra. EP = Ender Pearl. xp = XP Bottle. gcarrot = Golden Carrot
- 1 ancient debris or netherite scrap = 0.25 ingots
- use a name from the list below when one fits
