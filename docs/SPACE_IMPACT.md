# Space Impact 3

Levels rise every 100 points (ten kills). Each level increases enemy speed and spawn frequency. Speed caps at 6 units per tick and spawn spacing at 25 ticks. The current level appears with score and lives. The server computes the same level from the verified score; level changes do not award extra coins by themselves.

The game opens in a monitor frame over the dimmed office, with a proportional play area, visible controls, and an expandable leaderboard on phones.

This original side-scrolling spaceship minigame runs at the bottom computer of the upper west workstation row in Center Hall (chair -6.05, -5.55). Its monitor reads SPACE IMPACT 3. Press E nearby or use the touch Arcade action. Enter starts or replays; Escape closes.

Move vertically with Up/Down or W/S, and hold Space to fire. On touch, hold the Up, Down, and Fire buttons. You have three lives. Destroying an enemy earns 10 points. Collisions and enemies that escape cost a life, with one second of protection after damage. Enemies arrive faster as the run continues. Zero lives ends the game.

Records use the existing room and case-insensitive player name. A new personal best earns 30 coins; beating the Space Impact global record adds 50 coins (80 total). The first positive score qualifies. Ties do not pay for the tied category. Flappy Bird records and rewards remain separate. Scores are recorded at game over; closing or disconnecting cancels unfinished runs.

`shared/spaceImpact.ts` defines deterministic rules and the `SpaceRequest`/`SpaceResponse` protocol. The server issues the seed and run ID, verifies every ordered input tick and elapsed time, and derives the score itself. Records, wallet changes, and reward history use the same serialized save operation. The top ten scores include saved players across all rooms, even offline rooms.

The existing arcade screen provides Enter/Escape, result feedback, leaderboard refresh, and keyboard/touch controls. Space uses a dark space background, bright ship, and amber enemies to make hazards and shots clear. Movement is confined to gameplay; the office avatar remains still.

Checks: `npx tsx scripts/test-flappy.ts` now includes both arcade games, scoring, collisions, separate rewards, and save recovery. Also run `npm run build` and `npm test`. Full office navigation and two-browser gameplay require manual verification.
