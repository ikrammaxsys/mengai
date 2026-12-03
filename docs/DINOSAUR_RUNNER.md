# Dinosaur Runner

A Chrome-style dinosaur runner is available at the computer opposite Flappy Bird, at the top of the east workstation row in Center Hall (chair -2.95, -10.85). Look for DINO RUNNER. Press E nearby or use the touch Arcade action. Each player plays independently in the full-screen arcade interface.

Enter starts or replays. Space, Up, W, tapping the play area, or the Jump button jumps. Hold Down, S, or Duck to crouch. Holding jump does not repeatedly jump; release before jumping again. Ducking in the air brings the dinosaur down faster. Escape or Close returns to the office.

The dinosaur runs automatically. Avoid cacti by jumping; low flying birds can be ducked under, while high birds can be passed on the ground. Birds appear from level 3. A collision ends the run. Score increases by one every six simulation ticks (ten points per second). Every 100 points raises the level, increasing speed and reducing obstacle spacing. Speed caps at 14 units per tick; base spacing caps at 48 ticks, with deterministic extra spacing.

The first positive personal best earns 30 coins. Beating the dinosaur global best adds 50 coins, for 80 total. Personal records remain separate by room and case-insensitive player name, and the leaderboard compares saved records across all rooms. Other arcade games keep their own records. Ties do not pay for the tied record category. Rewards are saved at game over; closing or losing the session cancels an unfinished run.

`shared/dinosaur.ts` owns deterministic physics, seeded obstacles, collision bounds, scoring, levels, and the DinosaurRequest/DinosaurResponse protocol. Messages use the `dino:` prefix. The server checks computer proximity, issues a run ID and seed, validates ordered jump/duck inputs and elapsed time, and computes the score itself. Record and coin changes share the existing serialized save operation.

Validation commands: `npx tsx scripts/test-flappy.ts`, `npm run build`, and `npm test`. Arcade checks cover jump/release, cactus collisions, ducking under birds, deterministic runs, level thresholds, separate game records, saved scores, and reward ties. Browser gameplay and two-player office interaction should also be checked when practical.

The runner uses original pixel-style canvas shapes and a neutral desert palette. The landscape play area preserves its proportions inside a monitor frame over the dimmed office, following the drawing viewer's framed presentation. Controls and leaderboard remain inside the inset screen. The desktop bezel and stand give the device its shape, while phones use a compact frame without the stand.
