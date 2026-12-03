# Office computer Flappy Bird

Levels rise every five pipes (level 2 at score 5, level 3 at score 10). Pipe speed increases and newly spawned gaps narrow at each level; existing gaps retain their size. Speed caps at 5 units per tick and half-gap size at 46 units so higher levels stay playable. The current level appears next to the score. The server and browser use the same difficulty rules.

All office arcade games open inside a monitor frame over the dimmed office, following the drawing viewer's framed presentation. The dark bezel and desktop stand distinguish the device from the world; the inset screen contains the game, controls, and leaderboard. The play area scales without changing its proportions. On phones the frame becomes compact and the leaderboard can be expanded. Escape or Close returns to the office.

Use the marked computer at the upper west workstation bank in the Center Hall (chair position -6.05, -10.85). Press E nearby, or use the touch Arcade action. With the computer screen open, Enter starts or replays the game. Space, click, or tap flaps; Escape or Close returns to the office. Enter does nothing while a run is starting, playing, or saving. Each player plays independently.

A completed run earns 30 coins when it strictly beats the saved personal best in that room. Beating the global record adds 50 coins, for 80 total. Records begin at zero. Tying the global record can still earn 30 for a personal improvement. Zero scores and repeated personal scores earn nothing. Separate room records mean a fresh room can earn its own first personal-best reward.

The leaderboard compares saved records across all rooms, including offline rooms, and displays player name, room, and score. Player names retain the existing case-insensitive, unauthenticated save identity. The computer shows the ten highest records.

The shared `FlappyRequest` and `FlappyResponse` contracts live in `shared/flappyBird.ts`. Start requires indoor proximity. The server issues a run ID and seed, simulates each ordered input tick, and enforces elapsed-time bounds. It ignores claimed client scores. The first saved result at a new global score receives the global bonus; equal later results do not.

Record and wallet changes share the existing serialized persistence operation. Finished runs are consumed before payment and personal bests prevent repeat payments. A failed save does not confirm a reward. Closing, hiding the tab, leaving the office, or losing the session cancels unfinished play; committed rewards remain saved.

Run `npx tsx scripts/test-flappy.ts`, `npm run build`, and `npm test`. Manual checks should cover two players, touch/keyboard play, simultaneous results, closing/reopening, and restored office controls.

The screen uses the office's warm background and green arcade accent to distinguish play from world controls. The canvas remains the focal point; motion is limited to gameplay. Design dials: energy 2, rhythm 1, motion 2.
