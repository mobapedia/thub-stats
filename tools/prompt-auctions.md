You are reading auctions from a Minecraft trading Discord (Purity Trade Hub, for the server Purity Vanilla). For each auction, work out what was sold, to whom, and for how much.

Reply with only a JSON array, one object per auction:

{"thread_id": "the number after ##", "item": "Emerald Block", "amount": 9, "unit": "shulker", "status": "sold", "winner": "username", "price": 16, "currency": "ingot", "seller_confirmed": true, "confidence": "sure", "note": ""}

- unit: item, stack, shulker, set, or lot (a mix of different things, amount 1, item starts with "Mixed lot: ")
- status: sold, open (still running), unsold (no bids), cancelled, fell through, unclear
- winner: the exact username, or null
- price: total for the whole lot. currency is ingot, or for example usd
- seller_confirmed: true only if the seller said so in the thread (named, tagged or replied to the winner)
- fixed_price: add "fixed_price": true only if the post sells at a set low price instead of real bidding
- open only if the end time hasn't passed yet. compare it with the current time below
- if the auction ended on a normal bid, it's sold even if the seller never replied. use seller_confirmed false for that
- a bid below the starting price that the seller never accepted is unsold
- confidence: sure, fairly sure (likely right, say what's uncertain in note) or unsure (only when the price, item or winner really can't be told, like joke bids or a missing amount)
- left_out: add "left_out": true for real sales where the price says nothing about the item, like a buyer who misread the lot or a giveaway

Rules:
- the winning bid is usually the one the seller replied to. watch for joke bids, retracted bids and late bids
- a row = 9 shulkers, a barrel or chest = 27, a dub = 54
- gset = God Armor Set, unit set. 1 shulker of gsets = 27 sets
- EM / GB / IB / RSB = emerald / gold / iron / redstone block. bulk ores are blocks unless it says raw
- gp = Gunpowder. capital GP = God Pickaxe. ely = Elytra. EP = Ender Pearl. xp = XP Bottle. gcarrot = Golden Carrot
- write elytra and tridents as "Elytra (unenchanted)", "Elytra (enchanted)" or "Elytra (enchants not stated)"
- items that aren't in vanilla are usually relics, sold one at a time: "Relic: name"
- use a name from the list below when one fits
