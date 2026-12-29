You are reading auctions from a Minecraft trading Discord (Purity Trade Hub, for the server Purity Vanilla). For each auction, work out what was sold, to whom, and for how much.

Reply with only a JSON array, one object per auction:

{"thread_id": "the number after ##", "item": "Emerald Block", "amount": 9, "unit": "shulker", "status": "sold", "winner": "username", "price": 16, "currency": "ingot", "seller_confirmed": true, "confidence": "sure", "note": ""}

- unit: item, stack, shulker, set, or lot (a mix of different things, amount 1, item starts with "Mixed lot: ")
- status: sold, open (still running), unsold (no bids), cancelled, fell through, unclear
- winner: the exact username, or null
- price: total for the whole lot. currency is ingot, or for example usd
- seller_confirmed: true only if the seller said so in the thread (named, tagged or replied to the winner)
- fixed_price: add "fixed_price": true only if the post sells at a set low price instead of real bidding
- confidence: sure, fairly sure or unsure. mark everything you had to guess as unsure and say why in note. never state a guess as fact

Rules:
- the winning bid is usually the one the seller replied to. watch for joke bids, retracted bids and late bids
- a row = 9 shulkers, a barrel or chest = 27, a dub = 54
- gset = God Armor Set, unit set. 1 shulker of gsets = 27 sets
- EM / GB / IB / RSB = emerald / gold / iron / redstone block. bulk ores are blocks unless it says raw
- gp = Gunpowder. capital GP = God Pickaxe. ely = Elytra. EP = Ender Pearl. xp = XP Bottle. gcarrot = Golden Carrot
- write elytra and tridents as "Elytra (unenchanted)", "Elytra (enchanted)" or "Elytra (enchants not stated)"
- items that aren't in vanilla are usually relics, sold one at a time: "Relic: name"
- use a name from the list below when one fits
