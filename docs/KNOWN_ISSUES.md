# Known issues

- Saves are recovered by room and display name, which are not authenticated. Anyone who knows a player's room and name can load or change that save.
- The previous landscape requirement for touch gameplay still applies.
- The main JavaScript bundle exceeds Vite's size advisory. A long-duration memory and GPU profile is still pending.
- The jukebox requires `yt-dlp` and `ffmpeg`. LiveKit voice requires an accessible LiveKit deployment.
- Some original world models and dialog styles still predate the new art direction. The wardrobe has no outfit presets or colour editor.
