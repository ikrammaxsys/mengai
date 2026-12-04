# Underwater Diner

The fourth arcade computer is at the bottom of the east workstation row in Center Hall, opposite Space Impact 3 (chair -2.95, -5.55). Its monitor reads UNDERWATER DINER. Press E nearby or use the touch Arcade action. Enter starts/replays a shift; Escape or Close returns to the office. Each player cooks independently inside the established monitor frame.

## Cooking and serving

Each shift lasts 60 seconds. Click/tap a station to cook one portion. Click it again when ready to collect food to the tray. Collecting a patty adds its bun automatically. The tray holds up to two burgers, two fries, and two drinks. Click a customer to serve the complete matching order; an incomplete order consumes no food and earns no points.

| Station | Cooking time | Ready state |
|---|---:|---|
| Grill | 4 seconds | Burger burns after 6 more seconds on the station |
| Fryer | 3 seconds | Fries burn after 6 more seconds on the station |
| Drinks | 1.5 seconds | Ready drinks do not burn |

Tap burnt food to discard it before restarting that station. Collected food never burns. A full tray prevents collection without discarding the station's food. Keyboard shortcuts 1/2/3 operate grill/fryer/drinks; Q/W/E serve customers in the three visible slots. All actions are also native focusable buttons for keyboard and touch use.

Up to three original sea-creature customers wait with order pictures and patience bars. Level 1 lasts 0–20 seconds, level 2 lasts 20–40, and level 3 lasts 40–60. Later levels shorten arrival spacing/patience and allow larger orders. Existing customers keep the patience they arrived with.

## Points and coins

A completed order earns 10 points per item. Serving with more than half the customer's original patience remaining adds 5 points. A customer leaving costs 5 points, with a minimum score of zero. Burnt food has no extra score penalty. The exact 60-second cutoff stops service and records the final score; customers still waiting do not get an extra penalty merely because time ran out.

Cooking has separate personal records by room and case-insensitive name, and a global top-ten board across saved rooms. A strictly higher positive personal best earns 30 coins; a strictly higher cooking global best adds 50 coins. Ties do not reward the tied category. The first positive score qualifies. The final score, rather than an earlier peak, determines rewards. Record, wallet, and reward history are committed together.

## Server contract

`shared/cooking.ts` defines state, action validation, seeded orders, cooking/patience transitions, and request/response types. `server/src/cookingSession.ts` advances rules from server time, and `server/src/cookingArcade.ts` owns independent runs and results.

- Client: `cooking:open`, `cooking:start`, `cooking:cancel`, or `cooking:action` with a run ID, increasing sequence, and a station/serve action.
- Server: `cooking:board`, `cooking:state`, `cooking:result`, or `cooking:error`.
- The server checks indoor computer proximity and never accepts claimed scores or client timestamps. State advances and the shift finishes even when the client sends no actions.
- Duplicate/out-of-order actions, expired customer IDs, premature collections, and actions after the cutoff cannot earn points. Completed runs are retired before the serialized record/reward operation.
- Closing/hiding the monitor, losing the session, or leaving the computer cancels unfinished shifts. A shift already ended at the server clock is saved once. Save failures report that no reward was confirmed.

## Validation

Run `npx tsx scripts/test-cooking.ts`, `npm run build`, and `npm test`. Cooking checks cover station transitions, burn/discard, tray capacity, order matching, score and bonus boundaries, deterministic catch-up, 20/40/60-second boundaries, repeated requests, server-owned time, cancellation, independent players, saved records, concurrent global bonuses, failed saves, and reload recovery.

Browser preview checks cover desktop/phone layouts, station actions, a completed order and points, burning/discard, result feedback, replay, and Escape with no console errors. The preview uses the production UI and rules with an isolated local session; a full walk-up/two-browser office integration remains a separate manual check.

## Visual direction

The original sea-creature customers and illustrated food identify orders without relying solely on text. Teal surfaces establish the underwater setting; coral marks the counter; neutral plates keep food readable. Labels, countdowns, and progress bars distinguish cooking, ready, burnt, and urgent states. The layout keeps customers, the tray, and stations in that order, within the existing monitor frame. Dials: energy 2, rhythm 1, motion 1; time changes convey gameplay, with no decorative animation.
