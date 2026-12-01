# Pondside Shop and save keys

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
- Public player snapshots contain equipment and seating state. Save keys, wallets, favourites, trophy receipts, and the most recent 100 transaction records travel only to the owning connection.
- `server/data/shop-data.json` stores each player's shop data, including balances, purchase and sale history, owned items, equipment, and transportation preferences. `server/data/pond-data.json` stores player saves, fishing inventory and history, and room state. A custom `GAME_DATA_FILE` such as `economy.json` uses an adjacent `economy.shop.json`.
- Economy changes serialize through the JSON write queue. The `shopRevision` in the pond file selects the committed snapshot in the shop file. The server writes the shop file first and retains the previous snapshot so an interrupted pond write leaves the previous save readable. Back up and restore the two files together.

## Ownership and migration

New players receive a high-entropy save key. The server persists its SHA-256 hash. The browser remembers the key for that room and name. **Settings → Copy save key** transfers it to a password manager. On another browser, enter it under **Restore a save**. The separate resume token still handles the short in-room reconnect window.

Version 1 saves remain supported. On load, the server moves embedded shop data into the adjacent shop file while keeping it under the same room and player name. Older data receives empty history, favourite and trophy collections. Historical kill totals do not create trophies.

Before upgrading a deployment, stop the game server and back up its game and painting JSON files. Verify each legacy player's identity independently. Using the same `GAME_DATA_FILE` as the server, provide a fresh base64url key derived from 32 random bytes through the `MENGAI_MIGRATION_SAVE_KEY` environment variable and run:

```sh
npx tsx scripts/provision-save-key.ts ROOM PLAYER_NAME
```

The command makes timestamped backups of the existing pond and shop files. Deliver the key privately and clear the key environment variable. The same command can rotate a lost key after ownership is verified. Start the server after provisioning.
