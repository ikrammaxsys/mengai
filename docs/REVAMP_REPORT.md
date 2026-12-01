# Soft low-poly revamp implementation report

## Summary

The `feature/soft-low-poly-revamp` branch combines the painting-enabled `main` with the existing `coinshop` implementation. The changes cover the pond area, physical store, wardrobe, and server-side economy. Original game systems and their existing procedural assets remain in use.

## World and interfaces

- The pond area uses a pastel palette, softened canopies, rocks and shore geometry, darker water in the centre, and lightweight vegetation and paths. Weather still follows room state. Daylight and foliage motion use the synchronized server clock.
- The original Pondside Shop kiosk is now a timber stall with a striped awning, sign and lanterns. The stall, map marker and interaction radius use the server's configured position.
- The world avatar has smoother proportions, hands, shoes, two eyes and subtle idle movement. A rotatable preview uses the avatar's existing geometry and accessories. The wardrobe is available at the shop and from the Backpack.
- The wallet sits beneath the room HUD. The shop shows selectable catches, favourites, quotes, purchase requirements and private history. Shop actions support a touch prompt, visible focus and Escape dismissal.
- The initial accessory additions are the Fisherman Tide Bucket Hat, Casual Coral Beanie, and Buaya Hunter Cap. The original shop items retain their identifiers.

## Economy and multiplayer

- Purchases, sales, unlocks and equipment ownership are validated by the server. Every fish species and the last catch of each species can be sold. Favourite catches stay locked until unlocked. Sale quotes show the wallet after the sale and use current server prices.
- Economy operations commit wallet and inventory together. Sale retries cannot remove an already sold catch, and the same trophy encounter cannot be credited twice to the same player. The shop keeps the most recent 100 transaction entries.
- Equipment and chair state synchronize through public player snapshots. Wallet, ownership, save keys, trophies, and transaction history stay private.
- The shop has a committed, validated fallback configuration. Players in active instances or private islands cannot use the shared-world stall remotely.
- The save-key migration is additive. Operators provision existing saves only after verifying the owner, and the provisioning command backs up the existing file. No live player store was migrated during development. See [Economy and migration](ECONOMY.md).

## Validation and performance

| Check | Result |
| --- | --- |
| `npm run build` | TypeScript and Vite build passed. Vite reports a main bundle above 500 kB. |
| `npm test` | Unit and WebSocket checks passed, including painting persistence and holding, existing gameplay, reconnect, restart with a save key, and shop proximity rejection. |
| Economy persistence | Verified exact and bulk quotes, locked and protected catches, scrap, tiers, purchases, equipment, trophy deduplication, and a write failure that left existing state intact. |
| Legacy provisioning | Verified on an isolated legacy JSON file. The balance survived, a key hash was written, and a backup was created. |
| Desktop Chromium | Verified room join, movement to the stall, opening the shop, purchase, equip, history, and avatar rotation. |
| Touch emulation | Verified opening the Backpack and wardrobe, rotating the equipped avatar, and closing the dialog with touch events at 844 × 390. Checked horizontal overflow and separation between the wallet and menu button. |
| Software rendering comparison | At 1440 × 900 in headless Chrome using SwiftShader, a short idle sample measured 1.9 FPS before and 2.1 FPS after. Runs were only about three seconds and frame counts were small. The result does not establish hardware performance. |

The report's browser captures use temporary test rooms and wallets. [Known issues](KNOWN_ISSUES.md) and [pending tasks](../PENDING_TASKS.md) cover the remaining live-service checks, physical-device profiling, and art and catalogue work.

## Files

Modified the client entry page, `main.ts`, `scene.ts`, `network.ts`, `style.css`, `minimap.ts`, and `weatherEffects.ts`. Server changes are in `arenas.ts`, `index.ts`, `persistence.ts`, `rooms.ts`, and `types.ts`. Updated the shared fish and weather definitions, persistence tests, WebSocket smoke suite, `.env.example` and `README.md`.

Added `client/src/accessoryModels.ts`, `client/src/wardrobePreview.ts`, `shared/shop.ts`, `shared/visualTheme.ts`, `server/src/shop.ts`, `server/config/shop-config.json`, and `scripts/provision-save-key.ts`. Added the changelog, pending tasks, project context, economy documentation, known issues, and this report.
