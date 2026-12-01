# Project context

Mengai is a room-based Three.js game on an authoritative Node.js WebSocket server. Vite builds the native DOM client, and the server persists fishing, economy, and painting data in JSON. Shared modules define movement, weather, fishing and shop contracts. LiveKit handles proximity voice.

The feature branch starts at `f71ac2a` from `main` and incorporates the shop changes at `dadeb64` from `coinshop`. Painting snapshots, holding, persistence and Backpack browsing coexist with equipment snapshots and the economy. The local package lockfile already had changes before integration.

## Visual direction

The world is a calm tropical gathering space for fishing and social play. Energy is calm, layout rhythm is balanced, and motion is gentle. Rounded foliage and the teal stall make the pond area easy to recognize from the follow camera. Warm wood and sage grounds complement the blue water. The restrained shop palette lets prices, trade confirmations, and applied equipment stand out.

`shared/visualTheme.ts` holds core palette and daylight settings. `GameScene` uses deterministic geometry placement and instancing for trees and small pond decorations. Weather still follows the room snapshot and synchronizes visual time from the server clock. The wardrobe renders a second scene on demand with avatar parts reused from the world model.

## Economy and saves

See [Economy and migration](ECONOMY.md) for the shop configuration, WebSocket messages, wallet rules, and legacy save-key provisioning.
