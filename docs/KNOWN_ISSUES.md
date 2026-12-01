# Known issues

- Existing saves without a verified save key require operator provisioning before the owner can sign in. Display names alone cannot establish ownership of the historical data.
- A lost save key requires operator recovery. The previous landscape requirement for touch gameplay still applies.
- The name-based leaderboard and painting authorship remain display labels. Save keys protect the room and name pair, and keys must travel over HTTPS on public deployments.
- The main JavaScript bundle exceeds Vite's size advisory. A long-duration memory and GPU profile is still pending.
- The jukebox requires `yt-dlp` and `ffmpeg`. LiveKit voice requires an accessible LiveKit deployment.
- Some original world models and dialog styles still predate the new art direction. The wardrobe has no outfit presets or colour editor.
