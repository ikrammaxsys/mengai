# Farm map and game logic

The farm shares a room's 100 persistent 1 × 1 tiles. Four sections of 5 × 5 leave gaps between individual tiles and walking paths between sections. Existing visitors, animals, avatar models, chat, cameras, touch controls and the island entrance remain in use.

The Farm is a separate, cooperative space connected to the pond island. Players spend the existing game coins on seeds, grow and sell crops, gain farming XP, and eventually raise chickens and cows. Land and animal enclosures are shared by visitors in the same room, while seeds, harvested goods, feed, coins and XP belong to individual players. Preparing land helps everyone; planting a crop or buying an animal establishes ownership. Helping another player can earn XP, but collection rights remain with the owner.

## Map layout

Coordinates below use the farm's horizontal `(x, z)` plane: positive x is east and positive z is south. The island entrance is in a different scene from all other locations in this table.

| Location | Position / size | Purpose |
| --- | --- | --- |
| Island FARM gate | `(-22, 21)`, use radius 3 | Enter from the pond island after finishing the current activity |
| Farm arrival | `(0, 15)`, facing north | Starting position inside the farm |
| TO THE POND gate | `(0, 18)`, use radius 3 | Return to the island entrance |
| Outer fence | Approximately x/z `-20` to `20` | Frames the playable yard; legal player coordinates are `-19` to `19` |
| Main paths | North–south at x `0`; east–west at z `2` | Connect the arrival area, shops, beds and livestock areas |
| Seed Shop | `(-5, 14)` | Buy unlocked crop seeds |
| Produce Market | `(5, 14)` | Sell harvested crops; open Animal Products to sell livestock goods |
| Animal Shop | `(-13, 4)` | Buy baby animals and feed |
| Crop section 0 | Center `(-7, 8)` | 25 shared crop tiles |
| Crop section 1 | Center `(7, 8)` | 25 shared crop tiles |
| Crop section 2 | Center `(7, -6)` | 25 shared crop tiles |
| Crop section 3 | Center `(14, -6)` | 25 shared crop tiles |
| Barn | Center `(-12, -10)` | Scenery with a blocked footprint; no enter-barn gameplay |
| Well | `(0, -7)` | Decorative landmark; no refill requirement |
| Chicken coop | Center `(7, -14)`, 8 × 5 | Shared enclosure for owned chickens |
| Cowshed | Center `(-6, -17)`, 10 × 4 | Shared enclosure for owned cows |

Each section is a 5 × 5 grid of 1-unit tiles with centers spaced 1.12 units apart. Tile IDs are `farm-<section>-<index>`, with sections 0–3 and row-major indices 0–24. Tiles begin as grass when a room has no saved farm. There are no assigned private land parcels: any player can till grass or plant an unoccupied prepared tile, subject to their own active crop limit.

The barn blocks positions strictly inside x `-16.6` to `-7.4` and z `-14.6` to `-5.4`. Paths, beds, stalls and pen scenery do not add separate player collision rules in the shared walkability helper. The enclosure entrances are visually open so players can approach owned animals. Trees outside the fence, flowers, lanterns, sacks, wheelbarrows and hay decorate the yard. Warm lighting, soft shadows, sage grass and cream fencing match the game's low-poly style.

Six decorative chickens and three decorative cows roam independently of owned livestock. The server keeps these roaming animals away from the barn, crop sections, owned-animal pens and arrival/exit lane, including clearance for animal size. They do not block players, produce goods, consume feed or award the pond's chicken-hit score. Purchased livestock instead move within their species' designated enclosure.

## Core gameplay loop

1. Enter the farm, check the wallet and farming level, and buy an affordable unlocked seed.
2. Equip the hoe and till a grass tile. Tilling consumes no seed and does not reserve the tile.
3. Select an owned seed and plant it on empty tilled soil. The server consumes one seed, assigns ownership and counts the crop toward the player's room crop limit.
4. Water the planted seed to start its timer. Without a first watering it remains planted indefinitely. Neighbours may provide the cooperative boosts described below.
5. Wait for maturity, including while offline. Growth passes through seed, sprout, leaf, fruit and mature visuals at progress thresholds of 0%, 20%, 40%, 70% and 100%.
6. Harvest as the owner to receive produce and farming XP. Harvesting pays no coins directly. The tile returns to empty tilled soil and can immediately be planted again by any player.
7. Sell produce at the market for coins, then reinvest in more seeds or unlocked livestock. Removing a crop also releases its tile, but awards no produce, XP or seed refund.

For example, buy one wheat seed for 3 coins, plant it, water it, and wait one minute without helpers. Harvesting gives one wheat and 5 farming XP; selling the wheat gives 5 coins, for a 2-coin margin before any later purchases. No stamina, water supply or crop-withering mechanic is enforced by the current farming rules.

## Livestock gameplay

Livestock uses the same farming level, XP and wallet as crops. At the Animal Shop, each animal purchase buys one baby and each feed purchase buys 1–999 bags. The server checks shop distance, required level, wallet, the owner's species limit in this room and a shared room maximum of 256 owned animals. A new animal has no growth timer until someone feeds it.

| Animal | Unlock | Purchase coins | Time to adult after first feed | Adult production after feeding | Bag coins | Alternative harvested feed | Meat unlock |
| --- | ---: | ---: | --- | --- | ---: | --- | ---: |
| Chicken | 11 | 50 | 15 minutes | 1 egg after 5 minutes | 5 | Wheat or corn | 12 |
| Cow | 15 | 250 | 60 minutes | 1 milk after 15 minutes | 15 | Wheat or cabbage | 18 |

One accepted feeding consumes one matching bag or one item of an allowed harvested crop from the feeder's inventory. Feeding a baby starts uninterrupted maturation; it becomes young halfway through and adult at the full configured duration. Growing animals cannot be fed again during that cycle. Newly adult animals need another feeding to start their first production cycle. Once production starts, another feeding is rejected until the ready product has been collected. Collection clears that cycle; feed again for the next egg or milk. There is no automatic stockpiling of repeated production cycles.

| Owner's farming level | Chicken limit | Cow limit |
| --- | ---: | ---: |
| 1–10 | 0 | 0 |
| 11–12 | 2 | 0 |
| 13–14 | 4 | 0 |
| 15–17 | 6 | 2 |
| 18–19 | 8 | 4 |
| 20+ | 10 | 6 |

| Product | XP on collection/harvest | Coins per item sold |
| --- | ---: | ---: |
| Chicken Egg | 15 | 35 |
| Chicken Meat | 80 | 150 |
| Cow Milk | 45 | 100 |
| Cow Meat (beef) | 250 | 650 |

Only the owner can collect, rename or harvest an animal, and these actions require being within 2.2 units of its current server-calculated position. Renaming accepts a trimmed name of 1–32 characters without control characters. Normal product collection requires adulthood, the species unlock level and a completed production timer. Meat harvesting requires adulthood, the meat unlock level and explicit confirmation; it removes the animal and awards one meat item plus XP. It does not require a ready egg or milk cycle. Sell animal products individually or sell all of one product at the Produce Market; selling grants coins without additional XP or a level lock.

Other players can feed a hungry animal using their own inventory. Each accepted helper feeding grants 3 farming XP, up to a separate livestock helping cap of 60 XP per Malaysia-time day. Feeding still works after that cap and the owner receives a notification. Unlike crop watering, feeding adds no speed reduction and has no lifetime limit of three unique helpers. Anyone nearby may pet an animal, subject to a one-second animation interval; petting awards no goods or XP. The current rules have no breeding, animal death or health-depletion system.

The Livestock hotbar button opens My Livestock, with My Animals, Chickens, Cows, Ready to Collect and Needs Feeding filters. Cards show stage, cycle progress and collected count. Locate Animal closes the sheet and marks the animal with an arrow and distance/direction guidance. Nearby animals expose feed, pet and permitted owner actions; E collects a ready product from a nearby owned animal. Feed and animal products also appear in the Backpack's Farming category. Animal Products is a separate view opened from the Produce Market.

Animal records persist ownership, name, purchase and cycle timestamps, collected count, animation and revision. Growth and production therefore advance by elapsed server time while the owner is offline; players must return to the same room to interact with those animals. The server samples enclosure movement and clients interpolate it; displayed movement never determines rewards.

## Play and controls

Enter at the island gate `(-22, 21)`. Inside the farm, approach the seed shop `(-5, 14)` or produce market `(5, 14)` and use E/the contextual touch button. The well is decorative and watering cans have unlimited water in this version.

| Key | Tool/action |
| --- | --- |
| 1 | Hoe: change unused grass to tilled soil |
| 2 | Open/close the owned-seed picker and equip the Seeds tool |
| 3 | Water: start growth or help another player's growing crop |
| 4 | Harvest basket: collect your mature crop |
| 5 | Open the existing Backpack on its Farming category |
| E | Act on the selected tile, open a nearby stall, or exit at the gate |
| W/S, arrows | Walk forward/backward |
| A/D, arrows | Turn |
| [ / ], backslash | Orbit/reset follow camera |
| + / −, wheel | Zoom |
| V | First/third person, or existing push-to-talk behavior |
| Enter / Escape | Chat / close farming dialogs and restore game focus |

Mouse clicks and mobile taps select tiles. Walking near and facing a tile selects it automatically. Explicit selections last eight seconds. The tile outline indicates availability; actions outside the interaction distance are rejected by the server. The selected crop card shows owner, stage, growth, remaining duration and helper names; owners may confirm removal without a seed refund.

The Seed Shop and Produce Market use a shared cream-and-sage card window with a fixed header, wallet, farming level/XP, quantity controls, filters and footer. Only the product grid scrolls. The responsive grid shows five columns on large desktops, four on standard desktops, three on tablets/landscape phones, and two on narrow screens. The Seed Shop displays locked seeds and supports 1/5/10/custom purchases (whole quantities from 1 to 999). Invalid quantities and insufficient funds disable buying and show the reason. The market accepts positive whole quantities up to the safe integer limit, constrained by owned stock, matching the existing server rules. Seed filters are All Seeds/Available/Locked/Owned; market filters are All Crops/In Stock/Out of Stock. Both support crop-name search and level/price/growth/owned sorting. The global quantity applies to all cards; Sell All remains available when selected quantity exceeds stock, and selling has no farming-level lock. Large balances and totals use thousands separators. Escape and the circular close button close the modal; keyboard Tab stays within it and focus is restored when possible. The market supports 1/5/10/custom sales, all of one crop, and all produce, with the total displayed before confirmation. Seeds and produce are stacks in the Farming tab of the existing Backpack. Selecting an owned seed equips the Seeds tool. Press 2 or tap the Seeds hotbar button to open the seed picker from anywhere in the farm. It shows owned seeds with previews, bold counts and the selected seed. Left/Right arrows move keyboard focus between owned seeds, wrapping at either end and scrolling the focused card into view. Enter confirms the focused seed and closes the picker; native button Space/click/tap selection also remains available. E/the Plant seed button then plants it on prepared soil. Picker arrow keys are consumed so they do not steer the player. Press 2 again or Escape to cancel; switching tools also closes the picker. The compact hotbar shows the selected crop icon, count and dropdown arrow. The bottom keyboard-controls hint strip is removed. Tools are provided to every player. The catalog supports All Crops, My Crops, Ready and Needs Water views and becomes a central expandable sheet on small landscape screens. Farm dialogs pause local movement; chat and touch controls remain available.

## Configuration and progression

Harvesting awards produce and farming XP; coins are paid only when the produce is sold at the market. Each crop uses its own configured sale price. For example, one wheat seed costs 3 coins and its harvested wheat sells for 5 coins: 2 coins profit per default-yield crop.

- `shared/cropConfig.ts`: the ten crops, price, level, duration, yield bounds, harvest XP, icon, model, stage thresholds, helper boost and farming rules.
- `shared/farmingConfig.ts`: grid section locations/size/spacing, station coordinates and backward-compatible defaults.
- `shared/farmingProgression.ts`: levels, crop limits, growth fraction and stage calculations. Level thresholds start at 0/50/150/350/650/1100/1800/2800/4200/6000 XP; further levels use the configurable step.
- `shared/farmingTypes.ts`: plot, inventory/progression, action and request contracts.
- `shared/farmConfig.ts`: map bounds, entry/exit, movement, decorative animals and visitor snapshots.
- `shared/livestockConfig.ts` and `shared/livestockTypes.ts`: owned-animal prices, unlocks, pens, timers, limits, products, inventory and action contracts.

| Crop | Level | Minutes | Seed coins | Produce coins | Harvest XP |
| --- | ---: | ---: | ---: | ---: | ---: |
| Wheat | 1 | 1 | 3 | 5 | 5 |
| Carrot | 1 | 2 | 5 | 12 | 8 |
| Corn | 2 | 5 | 8 | 20 | 15 |
| Strawberry | 3 | 8 | 12 | 32 | 22 |
| Cabbage | 4 | 12 | 18 | 45 | 30 |
| Tomato | 5 | 15 | 22 | 58 | 40 |
| Eggplant | 6 | 20 | 30 | 80 | 55 |
| Chili | 7 | 30 | 40 | 110 | 75 |
| Pumpkin | 8 | 45 | 60 | 170 | 100 |
| Watermelon | 10 | 60 | 85 | 250 | 150 |

Each seed yields one item by default. Active crop limits are 5/10/15/20/25 for level bands 1–2/3–4/5–6/7–8/9+. Tilling does not claim tiles. Harvest/removal releases ownership. The first watering starts the timestamp; before that a crop stays at its seed stage. Up to three unique other players can each remove 10% of the crop's original configured duration, capped at 30% total. This also applies when another player performs the first watering: growth starts with that 10% reduction already applied. Owner watering starts normal growth and never grants a helper reduction. The reduction uses the full original duration, not the remaining countdown (for example, a 2-minute carrot loses 12 seconds per helper). Existing saved finish times are preserved until new help is accepted; each new helper subtracts 10% of the original duration from the saved finish time, respecting the 30% cap. The first waterer cannot repeatedly water for XP. Cooperative XP is capped at 100 per Malaysia-time day; accepted help still benefits the crop after the cap. Mature crops never wither and cannot be watered.

## Authority, transactions and persistence

`server/src/farming.ts` validates membership, online farm presence, tile/stall distance, action eligibility, levels, seeds, active limit, ownership, maturity, helper eligibility, quantities and wallet balance. Browser clocks never award rewards. Players are identified by normalized names within the existing room system, with its existing name-based identity limitations.

Farming uses `JsonGameDataStore.farmingTransaction` on the existing serialized save queue. It clones the affected farm/player, validates and mutates drafts, writes through the existing paired pond/shop revision commit, and publishes changes only after saving succeeds. Seeds, produce and farming XP are stored on players; plot state and watering history are stored on rooms. Missing farming fields default lazily, preserving existing fish, equipment, coins, transport and arcade records. `firstWateredAt` is also the growth start timestamp; `harvestReadyAt` persists the boosted finish time. Countdown ticks never write files. Windows file replacement retries transient lock errors without deleting a committed file.

Seed purchases and produce sales use the existing wallet and transaction ledger (`purchase` with `seed:<crop>` and `crop-sale` with `produce:<crop>`). Farming action requests require a bounded request ID; the last 512 accepted IDs per player are persisted. A 180 ms player cooldown limits messages, and serialization prevents competing plants or harvests from awarding twice. Sales use the inventory available when the transaction executes, so replayed sales cannot duplicate items or coins. Development coin overrides continue following the existing shop behavior.

## WebSocket additions

| Direction | Message | Payload |
| --- | --- | --- |
| Client → server | `farmTill`, `farmWater`, `farmHarvest`, `farmRemoveCrop` | `requestId`, `plotId` |
| Client → server | `farmPlant` | `requestId`, `plotId`, `cropId` |
| Client → server | `farmBuySeed` | `requestId`, `cropId`, integer `quantity` (1–999) |
| Client → server | `farmSellCrop` | `requestId`, `cropId` or `all`, positive integer `quantity` or `all` |
| Server → entrant | `farmPlotSnapshot` | Full `plots`, private `player`, `playerKey`, `coins`, `serverTime` |
| Server → actor/joining player | `farmPlayerProgress` | Private inventory/stats/XP in `player`, `playerKey`, `coins`, `serverTime` |
| Server → actor | `farmActionResult` | `requestId`, `ok`, `message`, optional changed `plot` and earned `xp` |
| Server → room farm visitors | `farmPlotUpdate` | Changed `plots` and `serverTime`; each plot includes a `revision` |
| Server → room farm visitors | `farmActionAnimation` | Accepted `playerId`, `action`, `plotId`, `serverTime` |
| Server → owner | `farmNotification` | Cooperative watering `message` |

Existing `shop_equip` refreshes the private wallet after accepted actions. `farmMove` and farm player snapshots additionally accept/display a validated cosmetic `tool` (`hoe`, `seeds`, `water`, `harvest`). Full crop grids are sent on entry, never at the existing 20 Hz visitor/animal snapshot rate. Clients calculate visual stages/countdowns from server time and replace models only when crop type or stage changes. A full snapshot replaces older room revisions when switching rooms.

Owned livestock actions use the same request-ID validation, cooldown and serialized farming transaction as crop actions:

| Client → server message | Fields in addition to `requestId` |
| --- | --- |
| `farmBuyAnimal` | `kind`: `chicken` or `cow` |
| `farmBuyFeed` | `kind`, integer `quantity` (1–999) |
| `farmFeedAnimal` | `animalId`, `feedId` (matching feed bag or permitted crop ID) |
| `farmPetAnimal`, `farmCollectEgg`, `farmCollectMilk` | `animalId` |
| `farmRenameAnimal` | `animalId`, `name` |
| `farmHarvestAnimal` | `animalId`, `confirmed: true` |
| `farmSellAnimalProduct` | `productId`, positive integer `quantity` or `all` |

The server returns `farmActionResult` and refreshes the actor's private progress and wallet after successful actions. `farmPlotSnapshot` includes owned `animals` on entry. Accepted livestock changes broadcast a full `farmLivestockSnapshot` to this room's farm visitors, with `farmLivestockAnimation` carrying the affected animal, actor and action when applicable. The ordinary `farmState` snapshot carries owned-animal movement in `livestock`, separately from decorative `animals`. Feeding someone else's animal also sends the owner `farmNotification`. Animal-product sales use ledger type `animal-sale`; animal/feed purchases use `purchase`.

Map entry and exit use `farmEnter` and `farmExit`. Entry requires island-gate proximity and no conflicting activity, then moves the visitor to the farm spawn. Exit requires farm-gate proximity and restores the island gate position. The server validates finite positions, map bounds, barn collision and movement distance; a rejected `farmMove` receives `farmState` with `correction: true`. Farm visitors may continue room chat and speaking updates, while pond activity messages are blocked. Visitor and animal movement snapshots run every 50 ms, independently of persistent economy actions.

## Rendering and feedback

Planted tiles display a small overhead crop icon, owner name and countdown (`minutes:seconds`) within 14 world units. Newly planted seeds show **💧** until the first watering starts growth; mature crops show **🧺** in a green label. These statuses use icons instead of visible wording, with descriptive accessibility labels. Countdown values follow authoritative finish timestamps, including cooperative boosts and offline growth. Empty/harvested tiles have no label, off-screen labels are hidden, and labels do not intercept clicks or taps.

`farmView.ts` orchestrates scene, animals, characters, selection and accepted action animations. `farmPlots.ts` renders tiles, instanced soil ridges, outlines and bounded pooled particles. `cropModels.ts` shares geometries/materials while constructing different seed/sprout/leaf/fruit/mature stages. Mature crops sparkle; nearby crops sway. `farmingUi.ts` owns the farming HUD, catalog and stalls, and supplies content to the existing Backpack. `farmShopPreviews.ts` renders the ten existing mature crop models into cached PNG previews on the first stall opening. A single temporary WebGL renderer uses consistent lighting, framing and scale, then releases its context. Seed previews composite a cloth bag, crop mark and crop; market previews omit the bag. Cards reuse ordinary images without animation loops or per-card renderers. If WebGL is unavailable, a vector sprout fallback keeps transactions usable. The modal uses vector icons and honors reduced-motion settings. `farmingTools.ts` renders held tools and synthesizes short sounds using the existing music volume preference. Farm quality follows the existing graphics preference and auto-quality governor. The farm scene/renderer is retained for reuse, with avatars and transient action state removed on exit; crop models are bounded by the fixed grid.

## Validation

Run `npx tsx scripts/test-farming.ts` for lifecycle, economy, level/quantity/range checks, helper rules and daily cap, ownership, crop limits, concurrent planting/harvesting, room isolation, reconnect identity, restart persistence and offline growth. `node scripts/test-farming.mjs` starts an isolated real server, uses two WebSocket clients plus a separate-room observer, purchases wheat, tills/plants/waters, accepts a helper boost, checks private XP/shared animation events, disconnects the owner, waits for real offline growth, reconnects, harvests and sells. It uses temporary game files and disables local coin overrides; it takes roughly two minutes.

Map checks are available through `npx tsx scripts/test-farm.ts` and `node scripts/test-farm.mjs`. Owned-livestock checks are available through `npx tsx scripts/test-livestock.ts` and `npx tsx scripts/test-livestock.mjs`. These commands are also included in `npm test`. This description documents the current source; the historical validation reports below are separate from validation of documentation edits.

Run `npm run build` and `npm test` for production compilation and the complete existing regression suite, including both farming checks. Browser inspection used a temporary rendering fixture for desktop and an 844 × 390 landscape layout; this verifies scene/UI appearance, not a full two-browser gameplay run. Two-player gameplay is covered by the real WebSocket test. Real touch hardware, 60 FPS performance, and the complete gameplay loop in two browser sessions still need manual acceptance testing. The shop presentation follows the supplied Seed Shop/Produce Market reference; scenery retains the existing farm art direction. Level-up feedback uses floating leaves/stars, an unlock toast and a synthesized sound; reduced-motion settings suppress the floating animation.

## Shop UI validation (December 9, 2026)

A temporary browser fixture exercised the actual `FarmingUi` with controlled snapshots and captured requests. Headless Edge checks covered all ten cached previews, level locks, preset totals, invalid/empty/fractional/out-of-range quantities, insufficient funds, owned/in-stock filters, crop search, price sorting, buy/sell/all-produce payloads, selling above the player level, Escape close, fixed-header grid scrolling and emulated touch quantity selection. Layout checks used 1440 × 1000, 1280 × 800, 844 × 390, 390 × 844 and 320 × 568 viewports. This isolates presentation and client requests; real server gameplay remains covered separately by the existing two-client WebSocket integration test. Real touch hardware and the complete flow through the game scene in two browsers remain manual acceptance checks.

Final checks for this revamp: `npx tsc --noEmit`, `npm run build`, and `npm test` passed. Vite reported its existing large-chunk advisory. The temporary browser check ran with `node "$env:TEMP\mengai-shop-check.cjs"`; its fixture was removed afterward. A repository-wide `git diff --check` reported whitespace in generated `dist/index.html`; the scoped `git diff --check -- client/src/style.css` passed.

The owned-seed picker was also exercised in a temporary headless Edge fixture with `node "$env:TEMP\mengai-picker-check.cjs"`: keyboard 2 open/toggle, owned-only choices, selection without planting, subsequent plant request for the chosen crop, switching tools, refreshed/depleted inventory, focus fallback, empty state and Escape close passed. Desktop/landscape/portrait bounds checks and emulated touch selection passed at 1280 × 800, 844 × 390, 390 × 844 and 320 × 568. The bottom hint is no longer created by `farmView.ts`.

Arrow navigation checks ran with `node "$env:TEMP\mengai-picker-arrows-check.cjs"` against the actual UI in headless Edge: Left/Right movement and wraparound, Enter selection without planting, consumed picker keys, preserved arrows outside the picker, planting the chosen crop, scrolling through ten owned seeds on a phone viewport, single-seed/empty states and Escape passed. The ten-seed check caught compressed grid rows; the picker now uses content-sized rows so focused cards scroll fully into view.

Cooperative watering checks now assert a 10% original-duration reduction per unique helper, a 30% cap, no repeated-helper bonus, first watering by another player, help after the daily XP cap, late watering and preservation of previously saved bonuses. The two-client WebSocket test asserts a 54-second wheat duration after helping, then checks offline growth, reconnect, harvest and sale.


## Animal farming implementation

Existing crop unlocks and XP thresholds remain unchanged: level 11 is 8,500 XP, then each level costs another 2,500 XP, including level 20 at 31,000 XP. Livestock uses the same XP total and wallet.

- `shared/livestockConfig.ts`: animal levels, costs, maturity/production durations, crop alternatives, products, XP, helper rewards, pen/shop coordinates and configurable level limits.
- `shared/livestockTypes.ts`: persistent animal/inventory contracts and action names. Growth stage, hunger and production status derive from saved timestamps rather than persisted flags.
- `server/src/livestock.ts`: authoritative actions invoked by `applyFarmAction` inside `farmingTransaction`. Farm presence, session, request and distance checks apply; inventory and farm drafts commit together only after saving succeeds.
- `server/src/index.ts`: room-scoped metadata/animation notifications and lightweight movement samples in the existing 50ms snapshot. Metadata is cached between accepted changes; countdown ticks neither write files nor resend whole animal records.
- `client/src/livestockUi.ts`, `livestockModels.ts`: responsive shared shop cards, management/context/backpack UI, cached illustrated previews using one thumbnail renderer, distinct baby/young/adult models, shared geometry/materials, interpolated positions, hunger/ready indicators and reduced distant animations. `farmView.ts` adds pens/the Animal Shop and synchronizes actor/tool animations, including a milk bucket.

Room farming adds optional `animals`; player farming adds optional `livestock` (feed/product stacks, collected/harvested/help statistics and helper-day XP accounting). Missing fields default lazily, preserving existing crops, XP, fish, coins and equipment. UUID, room/name ownership, animal name, purchase/growth/feed/production timestamps, collected count, revision and last animation persist together. Movement is deterministically sampled on the server from UUID/time within the pen and resumes after restart without per-tick writes. Growth and a started production cycle continue offline. Existing normalized room/player-name identity limitations apply to livestock.

Farm request history retains the existing last-512-accepted-request replay window. Serialized state validation also prevents duplicate collection or harvesting with a new request ID. Ready goods wait indefinitely; there is no unattended repetition or spoilage. Confirmed meat harvesting can remove an adult with an active egg/milk cycle; it releases capacity and awards only the meat item/XP. The removal uses a gentle shrink/lift effect, without violent animation.

### Livestock validation

`npx tsx scripts/test-livestock.ts` covers progression through level 20, limits, prices, feed validation, stages and model geometry, cooperative feeding and daily cap, early/duplicate collection, owner/distance/room restrictions, renaming, meat locks/confirmation/XP, sales, restart/offline timers, transaction rollback and concurrent collection. Roaming checks cover continuity across idle transitions and pen bounds.

`npx tsx scripts/test-livestock.mjs` runs an isolated server with temporary fixtures, two farm clients and another-room observer. It checks purchases, shared metadata/animations, cooperative feeding and owner notification, egg/milk collection, meat harvesting, sales and room isolation. Both checks are included in `npm test`.

The livestock browser visual check used a temporary fixture at desktop size and 390×844 portrait size. Shop/management/market cards, stage models, care prompts, filters and disabled remote actions were inspected; the temporary fixture was removed afterward. This is separate from real-server WebSocket gameplay checks. Physical mobile/touch gameplay, sustained populated-room performance and a complete live browser/server playthrough remain manual acceptance checks.

## Cozy village presentation (December 9, 2026)

`farmEnvironment.ts` builds a separate static village layer around the unchanged shared map: a plank barn with gabled roof, framed doors/windows, wooden signs, lanterns, hay and cartwheel; three striped market stalls with decorative displays; rear-rim chicken/cow shelters, nesting crates, troughs and hay; and a stone well with a roof, rope, bucket and moving water. Border trees, instanced vegetation, flowers, pots, stones, clouds and distant hills frame the existing paths. These decorations do not add gameplay collision, inventory items or harvesting targets. The barn footprint, all plot IDs/dimensions/positions, pen bounds, stations, entrance and exit still come from existing configuration.

Scenery shares geometry/materials and batches repeated static meshes into `InstancedMesh` groups. Six canopy groups animate gently; the remaining trees are batched. Low quality removes half the trees and disables shadows; the existing quality preference and governor still own the farm setting. There are no new point lights or extra card renderers. Terrain uses one small procedural repeating texture. Crop models retain five stages and shared GPU resources; mature corn has kernels and the crop palette is richer. Cows/livestock have clearer coats, eyes and muzzles. The avatar and decorative chicken model are retained. The following camera starts farther away, with all existing orbit, zoom and first-person controls preserved.

The HUD uses centralized cream/wood/sage tokens, three authoritative resource cards, an animated XP track, one Seeds/Backpack/Livestock hotbar, a collapsible controls panel and the existing catalog/shop/inventory architecture. Context cards show eligible actions using `farmPresentation.ts`; own growing crops have no enabled watering button. A clamped selected-crop popup contains level, owner, progress, remaining duration, helpers and effective duration reduction. Mobile integrates this into the action card with crop options. Overhead labels prioritize selection, reduce distant crops to icons and suppress overlapping/offscreen labels; they do not perform geometry-occlusion raycasts. Reduced-motion settings suppress HUD transitions, plant sway, selection pulses and scenery animation. Touch stick hit areas reserve the center shortcuts; farm dialogs suspend touch controls.

### Harvest pause correction

Accepted farm actions were rebuilding the Backpack through `shop_equip` and farming messages even while it was closed. Its first inventory build synchronously rendered livestock thumbnails. `main.ts` now skips hidden inventory contents, refreshes on opening, and limits farming refreshes to inventory/progress snapshots while visible. Farm audio is initialized on map entry, avoiding a cold `AudioContext` constructor during the first harvest animation. Rewards, persistence and server validation are unchanged.

### Current validation and limits

- `npx tsx scripts/test-farm-presentation.ts`: passed action eligibility, ownership, helper limits, label overlap bounds and all 50 crop/stage tile bounds. Included in `npm test`.
- `npx tsx scripts/test-backpack-refresh.ts`: exercises the actual application functions with DOM stand-ins. Passed 100 hidden refreshes with zero inventory builds, visible refresh and fresh inventory on open. Included in `npm test`.
- `node "$env:TEMP\mengai-harvest-profile.cjs"`: controlled browser fixture measured the first inventory build at 288.2 ms and a cached build at 0.8 ms. The hidden-path regression measured 100 refreshes in 0.86 ms.
- `node "$env:TEMP\mengai-cozy-check.cjs"`: actual Three.js/FarmingUi fixture in headless Edge. Passed 100 raycast tiles, exactly three shortcuts, own-growing disabled action, picker selection, livestock opening, zero screen-space label intersections, viewport bounds, and emulated touch shortcut selection at 1440×900, 844×390, 667×375 and 390×844. Low quality disabled shadows. No browser exceptions occurred. The fixture uses synthetic state, not real player data.
- The browser test initially caught a 134.4 ms cold-audio harvest handler. After warming audio on entry, 20 simulated accepted harvest response sequences had a maximum handler time of 5.4 ms, maximum frame interval of 16.8 ms, and zero intervals over 100 ms. A 120-frame Low-quality sample measured median 16.7 ms, p95 16.8 ms, maximum 71.2 ms, 200 draw calls and 260,762 triangles at the selected-bed viewpoint. These short desktop browser measurements do not establish sustained mobile or populated-room performance.

Before/after fixture screenshots and raw measurements are in `artifacts/cozy-farm/`. Camera viewpoints and synthetic crop state differ across screenshots; the village overview deliberately uses a distant inspection camera. Physical touch hardware, a complete two-browser gameplay playthrough and the reported pause on the user's own device remain acceptance checks. Scenery follows the supplied reference's palette and motifs while retaining the actual map layout; it is procedural low-poly artwork, not an exact reproduction of the reference image.


The latest broad checks passed: `npx tsc --noEmit`, `npm run build`, and `npm test` (including the complete real WebSocket smoke test and farming/livestock multiplayer checks). Vite retains its large-chunk advisory. Final focused checks also passed `npx tsx scripts/test-farm-audio.ts`, `npx tsx scripts/test-backpack-refresh.ts` and `npx tsx scripts/test-farm-presentation.ts`. The audio regression confirms muted entry does not allocate audio and 20 harvest sounds reuse the context prepared on entry. `git diff --check -- client/src/main.ts client/src/style.css package.json README.md` passed. No commit or deployment was performed.

Files changed for this request: `client/src/farmEnvironment.ts` (new), `farmPresentation.ts` (new), `farmView.ts`, `farmCamera.ts`, `farmPlots.ts`, `farmPlotLabels.ts`, `cropModels.ts`, `farmAnimals.ts`, `livestockModels.ts`, `farmingUi.ts`, `farmingTools.ts`, `main.ts`, `style.css`; `scripts/test-farm-presentation.ts`, `test-backpack-refresh.ts`, `test-farm-audio.ts` (new); `package.json`, `README.md`, and this document. Screenshots and raw measurements are in `artifacts/cozy-farm/`. Pre-existing repository changes were preserved; generated build output was not committed.
