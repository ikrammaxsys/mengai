# PostgreSQL persistence API

The game uses this separate Node.js service for PostgreSQL-backed gameplay, paintings, and downloaded music. API mode is the default. The game fails clearly if its API URL is missing or initial progress cannot be loaded; it does not silently fall back to JSON. Explicit `PERSISTENCE_MODE=json` remains available for development and the legacy tests.

The deployed API is `https://mengaiapi.pinangemas.com.my`. The game server proxies authenticated media requests, so the browser continues using its existing same-origin painting and music URLs. Service credentials stay on the backend.

For local development, `npm run dev:persistence` also loads the gitignored `.env.persistence.local` file. Set `PERSISTENCE_ENV_FILE` to use another private file. Existing process environment values take precedence. Never commit connection credentials or service tokens.

Run `npx tsx server/src/database/api.ts` with `DATABASE_URL` and a dedicated `PERSISTENCE_API_TOKEN` of at least 32 bytes supplied by the environment. The API binds to loopback port 4100 by default. Put it behind an HTTPS reverse proxy on Linux; keep PostgreSQL and the service credential off the public browser interface. Override the listener with `PERSISTENCE_API_HOST` and `PERSISTENCE_API_PORT` when needed for a private container network.

`PERSISTENCE_MUSIC_DIR` selects durable audio storage, separate from the existing disposable music cache. Only completed nonempty MP3 files named by their eleven-character YouTube ID may be registered. All endpoints require the backend bearer credential.

- `GET /health` checks database availability.
- `POST /v1/music` accepts `videoId`, `title`, and `durationSeconds` after the completed audio file is present on the Linux server. Registration is repeatable by video ID.
- `GET /v1/music` lists registered tracks whose files still exist. PostgreSQL retains their source URLs and stable game-facing playback URLs for reopening from in-app music.

Back up the database and durable media together. The current API startup installs the initial music schema; subsequent schema changes need numbered migrations before deployment.

The implementation retains one game-server owner for live room state. API processes serialize persistent gameplay operations with a PostgreSQL advisory lock and transaction. Durable records are split across rooms, players, economy, inventory, and catch-history tables; flexible record attributes use JSONB. Current reads assemble a complete cached snapshot and writes reconcile it within the transaction, which favors correctness for this small game over large-world throughput. Multiple independent game servers sharing live rooms require additional coordination.

## Game connection and outage behavior

Set `PERSISTENCE_API_URL` and `PERSISTENCE_API_TOKEN` in the game's private environment. Local development also reads `.env.persistence.local`. Run `npm run dev` for the game and client against the configured API. `npm run dev:full` additionally starts a local API; set the URL to `http://127.0.0.1:4100` when using that mode.

The game logs `Using PostgreSQL persistence API`. Movement, physics, and chat use live state and continue during API outages. New saving actions and joins are rejected clearly when persistence is unavailable. Operations already submitted retain the same ID and retry until their commit outcome is known. Success and rewards are confirmed after the API commits. If the game process itself is forcibly terminated during an unresolved operation, PostgreSQL remains authoritative and a fresh join reloads committed progress.

## Gameplay, painting, and media endpoints

All paths below are relative to the API base URL and require the service bearer token.

| Method and path | Purpose |
| --- | --- |
| `GET /v1/game` | Consistent gameplay snapshot and catalog version |
| `POST /v1/game/commands` | Server-validated gameplay commands with operation ID, arguments, and matching catalog version |
| `GET /v1/paintings` | Saved painting metadata indexed by room and player |
| `PUT /v1/paintings/{uuid}` | Save PNG data and metadata using a stable painting ID |
| `GET /v1/paintings/{uuid}` | Stream stored PNG bytes |
| `PUT /v1/music/files/{videoId}?title=...&duration=...` | Upload a completed MP3 and register its durable playback URL |
| `GET /v1/music/files/{videoId}` | Stream audio, including single HTTP byte-range requests |
| `POST /v1/music/unavailable` | Preserve legacy ID/title metadata when the original audio is missing |
| `GET /v1/music/catalog` | All saved ID/title records, including unavailable legacy tracks |
| `POST /v1/import/game` | Guarded, repeatable initial import into empty game tables |

Gameplay commands cover catches, inventory release, cooking, purchases, sales, equipment, favorites, transport preferences, trophies, bowling, and arcade records. The API applies the shared economy rules and atomically records the result with its operation ID. Reusing an ID with different arguments returns `409`.

Painting JSON requests are limited to 6 MiB, decoded PNGs to 4 MiB, audio uploads to 32 MiB, game commands to 128 KiB, and initial imports to 64 MiB. The import endpoint returns `409` when tables already contain progress under another import ID. Painting images use immutable content-derived filenames; metadata appears only after the file write succeeds. Unreferenced files from interrupted saves can be retained safely and reviewed during maintenance.

Downloaded YouTube tracks appear in the in-app music library alongside existing local library files. Completed downloads are uploaded before playback is confirmed. PostgreSQL stores the source URL and stable playback URL; retained audio lives outside the disposable cache. Files with missing metadata or missing audio are not advertised as playable.

## Import existing saves

Stop game writers and downloads, and back up `server/data` and `cache/music` first. The importer reads originals without rewriting them and selects the shop revision matched by the pond save.

```powershell
npm run import:postgres
npm run import:postgres -- --apply
```

The first command is a dry run. `--apply` imports game records, reconciles their contents, extracts and verifies paintings, and uploads available downloaded music. Repeating the same game import is safe; a different import cannot overwrite existing gameplay. Missing legacy audio retains database metadata and is reported for restoration. `IMPORT_DATA_DIR` and `IMPORT_MUSIC_DIR` select alternate backup directories.

The completed local import reconciled 2 rooms, 10 players, 90 catches, and 47 inventory entries. No paintings or downloaded audio were present in these local source files. Import saves from another game host separately during that host's maintenance window; these local counts do not prove another deployment's data was imported.

## Linux deployment and backups

The deployment lives at `/opt/mengai-persistence` on Pinang Emas. `deploy/persistence.compose.yml` runs the API on loopback port 4100 and the existing private PostgreSQL Docker network. `deploy/mengaiapi.nginx.conf` provides the dedicated `mengaiapi.pinangemas.com.my` HTTPS host and redirects HTTP to HTTPS. Its Let's Encrypt certificate uses the webroot `/var/www/mengaiapi-acme`. `deploy/install-domain.sh` backs up the existing vhost, installs and validates the configuration, reloads nginx, and installs a certificate renewal reload hook. A new host needs an HTTP challenge vhost and certificate issued with `certbot certonly --webroot -w /var/www/mengaiapi-acme -d mengaiapi.pinangemas.com.my` before installing the HTTPS configuration. The earlier `expand.azhamrosli.com/mengai-persistence` route is retained for compatibility.

```sh
cd /opt/mengai-persistence
docker compose -f deploy/persistence.compose.yml up -d --build
sh deploy/backup.sh
sh deploy/verify-backup.sh /opt/mengai-persistence/backups/BACKUP_TIMESTAMP
```

Backup briefly stops the API, dumps PostgreSQL, archives media, validates both archives, and restarts the API. Verification restores the dump into a disposable database and removes that test database afterward. Restore production only during maintenance, with the database and media from the same backup. After PostgreSQL has accepted writes, returning to stale JSON requires reconciling those newer records first.

`npm run test:postgres` uses an isolated temporary schema and API/media directory. It tests import protection, retry IDs, concurrency, rejected writes, painting isolation, durable music, ranges, restart, two actual WebSocket clients, and outage behavior. It never uses production game rows as fixtures.

## Start and test locally

Open PowerShell and start the API from the repository root:

```powershell
cd C:\Project\GitHub\mengai
npm install
npm run dev:persistence
```

Leave that terminal open. The default URL is `http://127.0.0.1:4100`. Startup connects to PostgreSQL and installs the initial schema before opening its port. It currently prints no ready message.

Open a second PowerShell terminal to test:

```powershell
cd C:\Project\GitHub\mengai
$token = node -e "require('dotenv').config({quiet:true});require('dotenv').config({path:process.env.PERSISTENCE_ENV_FILE||'.env.persistence.local',quiet:true});process.stdout.write(process.env.PERSISTENCE_API_TOKEN||'')"
$headers = @{ Authorization = "Bearer $token" }
Invoke-RestMethod http://127.0.0.1:4100/health -Headers $headers
Invoke-RestMethod http://127.0.0.1:4100/v1/music -Headers $headers
```

Expect `ready = True` and a `tracks` list, which can be empty. Adjust the address if the listener configuration differs.

## Environment variables

| Variable | Required | Default or meaning |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection URI |
| `PERSISTENCE_API_URL` | Game only | API base URL; HTTPS required except localhost |
| `PERSISTENCE_MODE` | No | `api`; use `json` explicitly for development/tests |
| `PERSISTENCE_API_TOKEN` | Yes | Backend bearer credential of at least 32 bytes |
| `PERSISTENCE_ENV_FILE` | No | `.env.persistence.local` |
| `PERSISTENCE_API_HOST` | No | `127.0.0.1` |
| `PERSISTENCE_API_PORT` | No | `4100` |
| `PERSISTENCE_MUSIC_DIR` | No | `server/media/music`, relative to the working directory |
| `PERSISTENCE_MEDIA_DIR` | No | `server/media`, containing painting files |

Configuration loads from the process environment, then `.env`, then the selected persistence environment file. Earlier values win. The private configuration file uses this shape; replace the placeholders:

```dotenv
DATABASE_URL="postgresql://USERNAME:URL_ENCODED_PASSWORD@HOST:PORT/DATABASE"
PERSISTENCE_API_TOKEN="REPLACE_WITH_A_RANDOM_BACKEND_TOKEN"
```

Percent-encode special characters in URI credentials. The API does not accept semicolon-separated `Host=...;Port=...` strings directly. Keep actual credentials and tokens out of source control and browser code.

## API reference

Every route requires `Authorization: Bearer YOUR_SERVICE_TOKEN`, including health. Authentication happens before route matching. Responses are JSON with `Cache-Control: no-store`. No anonymous browser or CORS integration is provided.

### GET /health

Executes a database query. Success returns `200` with `{"ready":true}`. A failed query returns `503`.

### GET /v1/music

Lists registered tracks, sorted by title and then video ID. Only tracks with a nonempty regular file in the configured music directory are returned. Missing files are omitted without deleting database rows.

```json
{"tracks":[{"id":"abcdefghijk","title":"Example track","durationSeconds":120,"playbackUrl":"/api/jukebox/stream/abcdefghijk.mp3"}]}
```

The example ID is illustrative. An empty catalog returns `{"tracks":[]}`. `playbackUrl` is relative to the game server, which proxies it to the authenticated API audio endpoint.

### POST /v1/music

Registers an existing completed file on the API machine. It does not upload or download audio.

```json
{"videoId":"abcdefghijk","title":"Example track","durationSeconds":120}
```

| Field | Validation |
| --- | --- |
| `videoId` | Exactly 11 ASCII letters, digits, underscores, or hyphens |
| `title` | Nonempty after trimming; at most 500 JavaScript string characters |
| `durationSeconds` | Integer from 1 through 360 |

The file must be named `<videoId>.mp3` directly inside `PERSISTENCE_MUSIC_DIR`. The current implementation checks existence, regular-file status, and nonzero size; it does not decode MP3 contents or measure duration.

Success returns `200` with `{"id":"abcdefghijk"}`. PostgreSQL stores the title, source URL, game playback URL, storage filename, duration, file size, and creation time. Re-registering an ID updates its title, duration, and file size instead of creating another row; creation time remains unchanged.

To register a real completed file, replace the example fields below. The file must be in the API's music directory, not merely the game's cache. This request writes a database record.

```powershell
$track = @{ videoId = 'abcdefghijk'; title = 'Example track'; durationSeconds = 120 } | ConvertTo-Json
Invoke-RestMethod http://127.0.0.1:4100/v1/music -Method Post -Headers $headers -ContentType 'application/json' -Body $track
Invoke-RestMethod http://127.0.0.1:4100/v1/music -Headers $headers
```

Restart the API and repeat the listing to check persistence. Open the game's in-app music tab to select the saved track. Listing and streaming can be tested without a YouTube search key; searching for new YouTube tracks still requires the existing YouTube Data API configuration and downloading requires yt-dlp and ffmpeg on the game server.

### Errors

| Status | Error message and cause |
| --- | --- |
| `400` | `Invalid music registration.`: malformed JSON or invalid fields |
| `401` | `Unauthorized.`: missing or wrong bearer credential |
| `404` | `Not found.`: unknown route or unsupported HTTP method |
| `413` | `Request too large.`: registration body exceeds 8,192 bytes |
| `503` | `Persistent storage is unavailable.`: database error, missing registration file, or another handler error |

Error bodies use the shape `{"error":"message"}`.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Unable to connect to `127.0.0.1:4100` | Start `npm run dev:persistence` in another terminal and leave it open. Check startup errors and overridden host or port values. |
| API exits before opening its port | Check token length, database connectivity, and schema permissions in its terminal. |
| `401 Unauthorized` | Reload the token with the same configuration as the API and keep the `Bearer ` prefix. Restart the API after changing its environment file. |
| Health returns `503` | Check database availability and network access from the API machine. |
| Music registration returns `503` | Check the expected MP3 exists, is nonempty, and is readable in the API's music directory; also check database access. |
| Rows exist but the catalog is empty | Check media directory and file access. Missing, unreadable, and empty files are omitted. |
| Track appears in API but not in-game | Confirm the game's API URL and token match, reopen the in-app music tab, and check game-server errors. |

## Schema and operational limits

`catch_history.caught_at` is a stored, timezone-aware PostgreSQL timestamp generated from the catch's original millisecond `data.timestamp`. Schema version 4 populates existing catches automatically and keeps new rows synchronized. To display Malaysia time:

```sql
SELECT room_id, catch_id,
       caught_at AT TIME ZONE 'Asia/Kuala_Lumpur' AS caught_at_malaysia
FROM catch_history
ORDER BY caught_at DESC;
```

Startup runs `server/src/database/schema.sql` and installs schema versions 1–4: music catalog, gameplay tables, idempotent operation records, painting metadata, unavailable legacy music, and catch date/time. The database user currently needs permission to create/update these tables and read/write them. Back up before future schema changes; this bootstrap does not perform arbitrary upgrades of incompatible external schemas.

The pool allows 10 connections, with a 5-second connection timeout and 10-second statement timeout. HTTP request and header timeouts are 15 and 10 seconds respectively.

`server/media/` is gitignored. Deploy and back up media separately, together with PostgreSQL; a database backup alone cannot restore audio.

Run `npm run test:music-catalog` for input validation checks. These do not test PostgreSQL connectivity or playback.
