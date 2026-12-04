# Pondside Shop and persistence

Open Pondside Shop near the stall with **E** or the contextual touch action. The Backpack also opens your wardrobe. Only the physical shop can buy catches and trophies or sell equipment to a player.

In the Sell tab, select your catches and use **Review sale** to get a server quote. Use **Confirm sale** to complete the sale. The daily summary uses the server’s configured payout tiers. Selling a favourite requires removing its protection first.

**Buy** shows equipment with search, category, ownership, and price controls. Select a product to inspect its 3D preview and purchase requirements. On phones this opens a dedicated detail view. **Rides** has its own catalog. **Wardrobe** shows your equipped avatar and owned items, with controls for each owned equipment slot. **History** shows your recent transactions with filters and loads 25 entries at a time.

Shop thumbnails are generated lazily from gameplay models and cached for the browser session. The preview tools share one renderer and draw on interaction.

## Configuration

The server validates `server/config/shop-config.json` on startup. Set `SHOP_CONFIG_FILE` to select an external configuration. An existing `server/data/shop-config.json` remains the fallback for older deployments with that file. Review it before rolling out the new catalogue. `ECONOMY_TIME_ZONE` defaults to `Asia/Kuala_Lumpur`. The committed tiers pay 100% for the first 20 fish, 50% for the next 20, and 25% thereafter. The default Buaya Trophy payout is 500 coins. A sold trophy still counts toward the Buaya Cap unlock.

The coin, scrap, and Koi testing overrides require `NODE_ENV=development` or `NODE_ENV=test`. The Koi override cannot substitute for actual inventory or bypass catch protection.

## Protocol and persistence

- `shop_open` requires a player near the configured stall in the shared world. The response includes that player's wallet, configuration, and active inventory.
- `quote_sale` accepts up to 500 distinct catch IDs. Every species and its last fish can be sold. Favourites stay locked until you unlock them. **Select all fish** queues fish from every species, up to 500 per sale. Select junk separately to recycle it. `sell_selected` rechecks the catch IDs and quote before saving. Older clients can still sell by species with `sell_fish`.
- `favourite_catch` locks or unlocks a catch for sale, release and cooking. `buy_item` validates availability, ownership, and requirements. `equip` accepts only items owned in the matching slot.
- `sell_trophy` identifies the trophy by encounter. The server records victory statistics and trophies together, and retains sold encounter receipts to prevent duplicate rewards after reconnect or restart.
- Public player snapshots contain equipment and seating state. Wallets, favourites, trophy receipts, and the most recent 100 transaction records travel only to the owning connection.
- Economy changes serialize through the persistence API and commit in a PostgreSQL transaction together with a retry-safe operation receipt. The game publishes confirmed changes after commit. Explicit JSON development mode retains the original write queue and file replacement behavior. See [PostgreSQL API](POSTGRESQL_API.md) for setup and migration.

## Office arcade rewards

Underwater Diner uses separate cooking records and awards the same 30-coin personal best reward plus 50 extra for a global record. Its 60-second server-timed shift records the final score after patience penalties; unfinished shifts cancelled before the cutoff earn nothing. See [Underwater Diner](COOKING_GAME.md).

Dinosaur Runner also has independent personal/global records with the same 30-coin personal reward and additional 50-coin global bonus. See [Dinosaur Runner](DINOSAUR_RUNNER.md).

Space Impact 3 uses the same 30-coin personal / 50-coin additional global reward rule, with its own saved scores and global leaderboard. See [Space Impact 3](SPACE_IMPACT.md).

Flappy Bird awards 30 coins for a strictly higher personal score in the current room, plus 50 coins for a strictly higher global score across saved rooms. The first positive score qualifies; ties receive no reward for the tied record category. Record and wallet updates share the serialized save queue. See [arcade rules and protocol](FLAPPY_BIRD.md).

## Save recovery

Saved progress is associated with a room and a case-insensitive player name. To restore it, join the same room using the same name; no save key or operator migration is required. The resume token remains only for reconnecting to the same live session.

Names are not authenticated: another person who knows the room and name can load or change that save. Use this only in rooms where players trust each other.
