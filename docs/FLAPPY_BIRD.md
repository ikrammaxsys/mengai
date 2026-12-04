# Office computer Flappy Bird

Levels rise every five pipes (level 2 at score 5, level 3 at score 10). Pipe speed increases and newly spawned gaps narrow at each level; existing gaps retain their size. Speed caps at 5 units per tick and half-gap size at 46 units so higher levels stay playable. The current level appears next to the score. The server and browser use the same difficulty rules.

The office arcade camera eases toward the in-world monitor. A landscape canvas texture fills only the projected screen area; the bezel, stand and surrounding office remain visible. The screen occupies roughly 70–80% of viewport width, with compact glass HUD/leaderboard panels contained inside it. The local avatar and name tag are hidden while playing. On phones the leaderboard starts collapsed.

Use the marked computer at the upper west workstation bank in the Center Hall (chair position -6.05, -10.85). Press E or Enter nearby, click its screen, or use the touch Arcade action. The camera takes about 0.75 seconds to move to the monitor. Enter, Space, click, or tap starts/retries; Space, click, or tap flaps during play. Escape or the circular close button eases back to the exact saved office camera pose and restores controls. The game pauses when the tab loses focus. Each player plays independently.

A completed run earns 30 coins when it strictly beats the saved personal best in that room. Beating the global record adds 50 coins, for 80 total. Records begin at zero. Tying the global record can still earn 30 for a personal improvement. Zero scores and repeated personal scores earn nothing. Separate room records mean a fresh room can earn its own first personal-best reward.

The leaderboard compares saved records across all rooms, including offline rooms, and displays rank, player name, room, and score. Player names retain the existing case-insensitive, unauthenticated save identity. The computer shows the ten highest records. The monitor model includes an enlarged screen, stand, keyboard, small desk accessories, and a soft desk light.

The shared `FlappyRequest` and `FlappyResponse` contracts live in `shared/flappyBird.ts`. Start requires indoor proximity. The server issues a run ID and seed, simulates each ordered input tick, and enforces elapsed-time bounds. It ignores claimed client scores. The first saved result at a new global score receives the global bonus; equal later results do not.

Record and wallet changes share the existing serialized persistence operation. Finished runs are consumed before payment and personal bests prevent repeat payments. A failed save does not confirm a reward. Closing, leaving the office, or losing the session cancels unfinished play; blur pauses an active run and committed rewards remain saved.

Run `npx tsx scripts/test-flappy.ts`, `npm run build`, and `npm test`. Manual checks should cover two players, touch/keyboard play, simultaneous results, closing/reopening, and restored office controls.

The screen uses the office's warm background and green arcade accent to distinguish play from world controls. The canvas remains the focal point; motion is limited to gameplay. Design dials: energy 2, rhythm 1, motion 2.
