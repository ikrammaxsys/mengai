import 'dotenv/config';
import { createDinosaur, stepDinosaur, DINO_COMPUTER, type DinosaurState } from '../../shared/dinosaur.js';
import { createSpaceState, stepSpace, SPACE_COMPUTER, type SpaceState } from '../../shared/spaceImpact.js';
import { createFlappyState, stepFlappy, FLAPPY_COMPUTER, type FlappyState } from '../../shared/flappyBird.js';
const flappyRuns = new WeakMap<WebSocket, { id: string; state: FlappyState | SpaceState | DinosaurState; started: number; room: string; game: 'flappy' | 'space' | 'dino' }>();
import { createServer } from 'node:http';
import type { Socket as NetSocket } from 'node:net';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { basename, extname, join, resolve } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { AccessToken } from 'livekit-server-sdk';
import { BROADCAST_SCOPE, calculateReelParameters, FISH_CONFIG } from '../../shared/fishConfig.js';
import { isSafeMovementPosition, movementViolation, MOVEMENT_RULES, normalizeRotation, shortestAngleDelta } from '../../shared/movement.js';
import { RESUME_GRACE_MS, Rooms } from './rooms.js';
import { rollSpecies, rollWeight } from './fishing.js';
import type { CatchEntry, FastestSlayerRecord, JukeboxTrack, Player, PlayerSnapshot, Room } from './types.js';
import { InMemoryInventoryStore, type CatchRecord, type InventoryStore } from './inventory.js';
import { JsonPaintingStore } from './paintingPersistence.js';
import { awardChickenScore, chickenSnapshots, hitChickenAt, updateChickenFlock } from './chickens.js';
import { CHICKEN_CONFIG } from '../../shared/chickenConfig.js';
import { JsonGameDataStore, type PersistentGameDataStore } from './persistence.js';
import { WORLD_CONFIG } from '../../shared/worldConfig.js';
import { THEATER_SEATS, THEATER_SEAT_INTERACTION_RADIUS } from '../../shared/theaterSeats.js';
import { createWeatherSnapshot, isWeatherType, WEATHER_CONFIG } from '../../shared/weatherConfig.js';
import { ARENA_CONFIG } from '../../shared/arenaConfig.js';
import { addArenaPlayer, arenaSnapshot, arenaStoneAction, createCrocodileArena, moveArenaPlayer, removeArenaPlayer, restartCrocodileArena, updateArena, type ArenaEvent, type ArenaInstance } from './arenas.js';
import { SHOP_CONFIG } from './shop.js';
import { updateHouseGhost } from './houseGhost.js';
import { BOWLING_CONFIG, type BowlingSnapshot } from '../../shared/bowlingConfig.js';
import { BowlingGame, type BowlingEvent } from './bowling.js';
import { getHouseDoorWorldPosition, getHouseSeat, HOUSE_CONFIG, HOUSE_SEAT_USE_RADIUS, isInsideHouseBounds, isNearAccessCardSpot, isNearHouseJukebox, isNearMiddlePartition, isNearToiletDoor, type HouseSnapshot } from '../../shared/houseConfig.js';
import { GARAGE_CAR_COLORS, GARAGE_CONFIG, getGarageDoorWorldPosition, isInsideGarageWorld, isNearGarageRaceRegister, SEPANG_CAR_BODIES, type GarageSnapshot } from '../../shared/garageConfig.js';
import { advanceSepangProgress, getDistanceToSepangTrack, getSepangBoostPads, getSepangGridSlotPose, getSepangItemBoxPositions, getSepangTrackTangent, isInsideSepangBounds, isInsideSepangStadiumBounds, isSepangForwardDirection, SEPANG_CONFIG, SEPANG_TRACK_POINTS, type SepangItemType, type SepangRaceSnapshot, type SepangRacerSnapshot } from '../../shared/sepangConfig.js';
import { initializeFileLogging } from './logger.js';
import { isPlayerEmoji } from '../../shared/emojiReactions.js';
import { SHOP_SLOTS } from '../../shared/shop.js';
import { changeTransport, stepTransport } from './transport.js';

const TRANSPORT_ACTIONS = new Set(['transport_summon', 'transport_mount', 'transport_dismount', 'transport_recall']);
const RIDING_MESSAGES = new Set(['chat', 'speaking', 'player_emoji']);

await initializeFileLogging();

const PORT = Number(process.env.PORT ?? 3002);
const execFileAsync = promisify(execFile);
const JUKEBOX_CACHE_DIR = resolve(process.cwd(), 'cache');
const THEATER_DIR = join(JUKEBOX_CACHE_DIR, 'theater');
const THEATER_MAX_FILE_BYTES = 20 * 1024 * 1024;
const JUKEBOX_MUSIC_DIR = join(JUKEBOX_CACHE_DIR, 'music');
const JUKEBOX_SONG_MAP_FILE = join(JUKEBOX_MUSIC_DIR, 'song-map.json');
const JUKEBOX_LIBRARY_DIR = resolve(process.cwd(), 'server', 'data', 'music');
const JUKEBOX_THUMB_DIR = join(JUKEBOX_CACHE_DIR, 'thumb');
const configuredCacheLimit = Number(process.env.JUKEBOX_CACHE_MAX_BYTES);
const JUKEBOX_CACHE_MAX_BYTES = Number.isFinite(configuredCacheLimit) && configuredCacheLimit > 0
  ? Math.floor(configuredCacheLimit)
  : 1024 * 1024 * 1024;
const JUKEBOX_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const YT_DLP = process.env.YT_DLP_PATH || 'yt-dlp';
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const YT_DLP_JS_RUNTIME = process.env.YT_DLP_JS_RUNTIME?.trim() || 'deno:/home/ec2-user/.deno/bin/deno';
const YT_DLP_COOKIES_PATH = process.env.YT_DLP_COOKIES_PATH?.trim() || '/opt/mengai-dev/secrets/youtube-cookies.txt';
const PAINTING_MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const PAINTING_MAX_UPLOAD_BYTES = 6 * 1024 * 1024;
const BROADCAST_WEBHOOK_URL = process.env.MENGAI_BROADCAST_WEBHOOK_URL?.trim()
  || 'https://n8n.azhamrosli.com/webhook/e4b5cd63-1583-4926-93d2-3874fabea2bd';
let audioToolsAvailable = false;
const jukeboxDownloads = new Map<string, Promise<void>>();
const server = createServer((request, response) => {
  const requestUrl = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
  const pathname = requestUrl.pathname;
  if (request.method === 'GET' && pathname === '/api/rooms') {
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({ rooms: rooms.list() }));
    return;
  }
  if (request.method === 'POST' && pathname === '/api/theater/upload') {
    void uploadTheaterPdf(request, response, requestUrl);
    return;
  }
  if (request.method === 'GET' && pathname === '/api/paintings') {
    void listPlayerPaintings(request, response, requestUrl);
    return;
  }
  if (request.method === 'POST' && pathname === '/api/paintings') {
    void uploadPainting(request, response, requestUrl);
    return;
  }
  const paintingImageMatch = /^\/api\/paintings\/([0-9a-f-]{36})\.png$/i.exec(pathname);
  if (request.method === 'GET' && paintingImageMatch) {
    void servePaintingImage(response, paintingImageMatch[1]);
    return;
  }
  const theaterFileMatch = /^\/api\/theater\/files\/([0-9a-f-]{36})\.pdf$/i.exec(pathname);
  if (request.method === 'GET' && theaterFileMatch) {
    void serveTheaterPdf(response, theaterFileMatch[1]);
    return;
  }
  if (request.method === 'GET' && pathname === '/api/jukebox/search') {
    void searchYouTube(request, response, requestUrl);
    return;
  }
  if (request.method === 'GET' && pathname === '/api/jukebox/library') {
    void serveJukeboxLibrary(response);
    return;
  }
  if (request.method === 'GET' && pathname === '/api/jukebox/song-map') {
    void serveJukeboxSongMap(response);
    return;
  }
  const libraryStreamMatch = /^\/api\/jukebox\/library\/([A-Za-z0-9_-]+)\.mp3$/.exec(pathname);
  if (request.method === 'GET' && libraryStreamMatch) {
    void streamJukeboxLibraryAudio(request, response, libraryStreamMatch[1]);
    return;
  }
  const streamMatch = /^\/api\/jukebox\/stream\/([A-Za-z0-9_-]{11})\.mp3$/.exec(pathname);
  if (request.method === 'GET' && streamMatch) {
    void streamJukeboxAudio(request, response, streamMatch[1]);
    return;
  }
  const thumbMatch = /^\/api\/jukebox\/thumb\/([A-Za-z0-9_-]{11})$/.exec(pathname);
  if (request.method === 'GET' && thumbMatch) {
    void serveJukeboxThumbnail(response, thumbMatch[1]);
    return;
  }
  if (request.method === 'GET' && pathname === '/voice-token') {
    void issueVoiceToken(request, response, requestUrl);
    return;
  }
  response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  response.end('Not found');
});
const wss = new WebSocketServer({ server, maxPayload: 16 * 1024, perMessageDeflate: false });
const rooms = new Rooms();
const arenaInstances = new Map<string, { roomId: string; arena: ArenaInstance }>();
interface ArenaParty {
  id: string;
  roomId: string;
  leaderId: string;
  memberIds: string[];
  invitedIds: Set<string>;
}
const arenaParties = new Map<string, ArenaParty>();
const playerArenaParties = new Map<string, string>();
const bowlingGames = new Map<string, { roomId: string; game: BowlingGame }>();
interface BowlingParty {
  id: string;
  roomId: string;
  leaderId: string;
  memberIds: string[];
  invitedIds: Set<string>;
}
const bowlingParties = new Map<string, BowlingParty>();
const playerBowlingParties = new Map<string, string>();
const dragonCatchCooldowns = new Map<string, number>();
const inventoryStore: InventoryStore = new InMemoryInventoryStore();
const persistentData: PersistentGameDataStore = new JsonGameDataStore();
const paintingStore = new JsonPaintingStore();
const memberships = new Map<WebSocket, { roomId: string; playerId: string }>();
const aliveSockets = new WeakSet<WebSocket>();
const missedHeartbeats = new WeakMap<WebSocket, number>();
const isDev = process.env.NODE_ENV !== 'production' && process.env.FISH_ROLL_LOG !== '0';
const YOUTUBE_CACHE_MS = 2 * 60_000;
const YOUTUBE_RATE_WINDOW_MS = 60_000;
const YOUTUBE_RATE_LIMIT = 20;
const JUKEBOX_MAX_DURATION_SECONDS = 6 * 60;
const JUKEBOX_MAX_QUEUE_LENGTH = 10;
const youtubeSearchCache = new Map<string, { expiresAt: number; results: YouTubeSearchResult[] }>();
const youtubeVideoCache = new Map<string, { expiresAt: number; result: YouTubeSearchResult }>();
const youtubeRequests = new Map<string, number[]>();

function jsonResponse(response: import('node:http').ServerResponse, status: number, body: object): void {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

function escapeWebhookHtml(value: string | number): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function boldWebhookText(value: string | number): string {
  return `<b>${escapeWebhookHtml(value)}</b>`;
}

async function sendBroadcastWebhook(playerName: string, message: string, extras: Record<string, unknown>): Promise<void> {
  try {
    const response = await fetch(BROADCAST_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerName,
        action: 'mengai',
        message,
        extras: JSON.stringify(extras),
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) console.warn(`[broadcast] Webhook returned HTTP ${response.status}.`);
  } catch (error) {
    console.warn('[broadcast] Webhook request failed:', error instanceof Error ? error.message : error);
  }
}

function authorizedPaintingPlayer(request: import('node:http').IncomingMessage, requestUrl: URL) {
  const roomId = requestUrl.searchParams.get('room')?.trim() ?? '';
  const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1];
  const room = rooms.getRoom(roomId);
  const player = token ? rooms.findPlayerByResumeToken(roomId, token) : undefined;
  return room && player?.disconnectedAt === null ? { room, player } : null;
}

function listPlayerPaintings(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse, requestUrl: URL): void {
  const authorized = authorizedPaintingPlayer(request, requestUrl);
  if (!authorized) {
    jsonResponse(response, 403, { error: 'Join the game room before viewing saved paintings.' });
    return;
  }
  jsonResponse(response, 200, { items: paintingStore.list(authorized.room.id, authorized.player.name) });
}

async function uploadPainting(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse, requestUrl: URL): Promise<void> {
  const authorized = authorizedPaintingPlayer(request, requestUrl);
  if (!authorized) {
    request.resume();
    jsonResponse(response, 403, { error: 'Join the game room before saving a painting.' });
    return;
  }
  if ((request.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== 'application/json') {
    request.resume();
    jsonResponse(response, 415, { error: 'Painting uploads must be JSON.' });
    return;
  }
  const contentLength = Number(request.headers['content-length']);
  if (Number.isFinite(contentLength) && contentLength > PAINTING_MAX_UPLOAD_BYTES) {
    request.resume();
    jsonResponse(response, 413, { error: 'Painting images are limited to 4 MB.' });
    return;
  }

  const chunks: Buffer[] = [];
  let byteLength = 0;
  try {
    for await (const chunk of request) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      byteLength += buffer.length;
      if (byteLength > PAINTING_MAX_UPLOAD_BYTES) {
        request.resume();
        jsonResponse(response, 413, { error: 'Painting images are limited to 4 MB.' });
        return;
      }
      chunks.push(buffer);
    }

    let payload: unknown;
    try {
      payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      jsonResponse(response, 400, { error: 'The painting upload is not valid JSON.' });
      return;
    }
    if (!payload || typeof payload !== 'object') {
      jsonResponse(response, 400, { error: 'The painting upload is missing its data.' });
      return;
    }
    const body = payload as { title?: unknown; imageData?: unknown };
    if (typeof body.title !== 'string' || body.title.length > 50) {
      jsonResponse(response, 400, { error: 'Painting titles must be 50 characters or fewer.' });
      return;
    }
    if (typeof body.imageData !== 'string') {
      jsonResponse(response, 400, { error: 'The painting image is missing.' });
      return;
    }
    const imageMatch = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(body.imageData);
    if (!imageMatch || imageMatch[1].length % 4 !== 0) {
      jsonResponse(response, 400, { error: 'The painting image must be a PNG.' });
      return;
    }
    const imageBytes = Buffer.from(imageMatch[1], 'base64');
    if (imageBytes.length > PAINTING_MAX_IMAGE_BYTES) {
      jsonResponse(response, 413, { error: 'Painting images are limited to 4 MB.' });
      return;
    }
    if (imageBytes.length < 8 || !imageBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
      jsonResponse(response, 400, { error: 'The painting image is not a valid PNG.' });
      return;
    }

    const current = authorizedPaintingPlayer(request, requestUrl);
    if (!current || current.player.id !== authorized.player.id) {
      jsonResponse(response, 403, { error: 'Your game session ended before the painting was saved.' });
      return;
    }
    const painting = await paintingStore.save(current.room.id, current.player.name, body.title, body.imageData);
    jsonResponse(response, 201, { painting });
  } catch (error) {
    if (!response.headersSent) jsonResponse(response, 500, { error: 'The painting could not be saved. Please try again.' });
    console.error('[paintings] Save failed:', error);
  }
}

function servePaintingImage(response: import('node:http').ServerResponse, paintingId: string): void {
  const imageData = paintingStore.getImageData(paintingId);
  if (!imageData) {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end('Painting not found');
    return;
  }
  const base64 = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(imageData)?.[1];
  if (!base64) {
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end('Painting image is invalid');
    return;
  }
  const image = Buffer.from(base64, 'base64');
  response.writeHead(200, {
    'Content-Type': 'image/png',
    'Content-Length': image.length,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(image);
}

async function uploadTheaterPdf(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse, requestUrl: URL): Promise<void> {
  const roomId = requestUrl.searchParams.get('room') ?? '';
  const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1];
  const room = rooms.getRoom(roomId);
  const player = token ? rooms.findPlayerByResumeToken(roomId, token) : undefined;
  if (!room || !player || player.disconnectedAt !== null || room.theater.currentPresenterId !== player.id || room.theater.mode !== 'pdf') {
    request.resume();
    jsonResponse(response, 403, { error: 'Only the active PDF presenter can upload a file.' });
    return;
  }
  if ((request.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== 'application/pdf') {
    request.resume();
    jsonResponse(response, 415, { error: 'Upload a PDF file.' });
    return;
  }
  const contentLength = Number(request.headers['content-length']);
  if (Number.isFinite(contentLength) && contentLength > THEATER_MAX_FILE_BYTES) {
    request.resume();
    jsonResponse(response, 413, { error: 'PDF files are limited to 20 MB.' });
    return;
  }
  const chunks: Buffer[] = [];
  let byteLength = 0;
  try {
    for await (const chunk of request) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      byteLength += buffer.length;
      if (byteLength > THEATER_MAX_FILE_BYTES) {
        jsonResponse(response, 413, { error: 'PDF files are limited to 20 MB.' });
        request.resume();
        return;
      }
      chunks.push(buffer);
    }
    const bytes = Buffer.concat(chunks);
    if (bytes.length < 5 || bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
      jsonResponse(response, 415, { error: 'The selected file is not a valid PDF.' });
      return;
    }
    const currentRoom = rooms.getRoom(roomId);
    const currentPlayer = rooms.findPlayerByResumeToken(roomId, token!);
    if (!currentRoom || !currentPlayer || currentPlayer.disconnectedAt !== null || currentRoom.theater.currentPresenterId !== currentPlayer.id || currentRoom.theater.mode !== 'pdf') {
      jsonResponse(response, 403, { error: 'The PDF presentation ended before the upload finished.' });
      return;
    }
    const fileId = randomUUID();
    await mkdir(THEATER_DIR, { recursive: true });
    await writeFile(join(THEATER_DIR, `${fileId}.pdf`), bytes, { flag: 'wx' });
    jsonResponse(response, 201, { url: `/api/theater/files/${fileId}.pdf` });
  } catch (error) {
    if (!response.headersSent) jsonResponse(response, 500, { error: 'The PDF could not be saved.' });
    console.error('[theater] PDF upload failed:', error);
  }
}

async function serveTheaterPdf(response: import('node:http').ServerResponse, fileId: string): Promise<void> {
  try {
    const path = join(THEATER_DIR, `${fileId}.pdf`);
    const file = await stat(path);
    response.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': file.size, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
    const stream = createReadStream(path);
    stream.on('error', () => response.destroy());
    stream.pipe(response);
  } catch {
    jsonResponse(response, 404, { error: 'This shared PDF is no longer available.' });
  }
}

function clearTheater(room: Room): void {
  const pdfUrl = room.theater.pdfUrl;
  room.theater = { currentPresenterId: null, presenterName: null, mode: 'none', pdfUrl: null, currentPage: 1, freeBrowse: false };
  if (pdfUrl) {
    const fileId = /\/api\/theater\/files\/([0-9a-f-]{36})\.pdf$/i.exec(pdfUrl)?.[1];
    if (fileId) void rm(join(THEATER_DIR, `${fileId}.pdf`), { force: true });
  }
  broadcast(room, { type: 'theater:state', state: { ...room.theater } });
}

interface YouTubeSearchResult {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  durationSeconds: number;
}

function jukeboxFile(videoId: string): string {
  return join(JUKEBOX_MUSIC_DIR, `${videoId}.mp3`);
}

interface JukeboxSongMapEntry {
  id: string;
  title: string;
}

async function readJukeboxSongMap(): Promise<JukeboxSongMapEntry[]> {
  try {
    const parsed = JSON.parse(await readFile(JUKEBOX_SONG_MAP_FILE, 'utf8')) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is JukeboxSongMapEntry =>
      typeof entry === 'object' && entry !== null &&
      typeof (entry as { id?: unknown }).id === 'string' &&
      typeof (entry as { title?: unknown }).title === 'string',
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

let jukeboxSongMapWrite: Promise<void> = Promise.resolve();

function recordJukeboxSong(videoId: string, title: string): Promise<void> {
  jukeboxSongMapWrite = jukeboxSongMapWrite.catch(() => undefined).then(async () => {
    const entries = await readJukeboxSongMap();
    const next = [...entries.filter((entry) => entry.id !== videoId), { id: videoId, title }];
    next.sort((a, b) => a.title.localeCompare(b.title));
    await mkdir(JUKEBOX_MUSIC_DIR, { recursive: true });
    const temporaryPath = `${JUKEBOX_SONG_MAP_FILE}.${randomUUID()}.tmp`;
    await writeFile(temporaryPath, `${JSON.stringify(next, null, 2)}\n`, { flag: 'wx' });
    await rename(temporaryPath, JUKEBOX_SONG_MAP_FILE);
  });
  return jukeboxSongMapWrite;
}

function libraryFileName(libraryId: string): string | null {
  try {
    const fileName = Buffer.from(libraryId, 'base64url').toString('utf8');
    if (!fileName || Buffer.from(fileName).toString('base64url') !== libraryId || basename(fileName) !== fileName || extname(fileName).toLowerCase() !== '.mp3') return null;
    return fileName;
  } catch {
    return null;
  }
}

async function jukeboxLibraryTrack(libraryId: string): Promise<{ id: string; title: string; durationSeconds: number; filePath: string } | null> {
  const fileName = libraryFileName(libraryId);
  if (!fileName) return null;
  const filePath = join(JUKEBOX_LIBRARY_DIR, fileName);
  try {
    const file = await stat(filePath);
    if (!file.isFile()) return null;
    const baseTitle = fileName.slice(0, -extname(fileName).length).replace(/[_-]+/g, ' ').trim();
    const title = baseTitle.replace(/\b\w/g, (letter) => letter.toUpperCase()) || 'Untitled track';
    return { id: libraryId, title, durationSeconds: Math.max(1, Math.round(file.size * 8 / 128_000)), filePath };
  } catch {
    return null;
  }
}

async function serveJukeboxLibrary(response: import('node:http').ServerResponse): Promise<void> {
  try {
    const entries = await readdir(JUKEBOX_LIBRARY_DIR, { withFileTypes: true });
    const tracks = await Promise.all(entries
      .filter((entry) => entry.isFile() && extname(entry.name).toLowerCase() === '.mp3')
      .map((entry) => jukeboxLibraryTrack(Buffer.from(entry.name).toString('base64url'))));
    jsonResponse(response, 200, { tracks: tracks.filter((track) => track !== null).map(({ id, title, durationSeconds }) => ({ id, title, durationSeconds })) });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      jsonResponse(response, 200, { tracks: [] });
      return;
    }

    async function serveJukeboxSongMap(response: import('node:http').ServerResponse): Promise<void> {
      try {
        jsonResponse(response, 200, { tracks: await readJukeboxSongMap() });
      } catch (error) {
        console.error('[jukebox] song map could not be loaded:', error);
        jsonResponse(response, 500, { error: 'The downloaded song map could not be loaded.' });
      }
    }
    jsonResponse(response, 500, { error: 'The music library could not be loaded.' });
  }
}

async function serveJukeboxSongMap(response: import('node:http').ServerResponse): Promise<void> {
  try {
    jsonResponse(response, 200, { tracks: await readJukeboxSongMap() });
  } catch (error) {
    console.error('[jukebox] song map could not be loaded:', error);
    jsonResponse(response, 500, { error: 'The downloaded song map could not be loaded.' });
  }
}

async function streamJukeboxLibraryAudio(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse, libraryId: string): Promise<void> {
  const track = await jukeboxLibraryTrack(libraryId);
  if (!track) {
    jsonResponse(response, 404, { error: 'That music file is not available.' });
    return;
  }
  await streamAudioFile(request, response, track.filePath);
}

async function streamJukeboxAudio(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse, videoId: string): Promise<void> {
  await streamAudioFile(request, response, jukeboxFile(videoId));
}

async function streamAudioFile(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse, filePath: string): Promise<void> {
  try {
    const file = await stat(filePath);
    const range = request.headers.range;
    const commonHeaders = {
      'Content-Type': 'audio/mpeg',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=86400',
    };
    if (!range) {
      response.writeHead(200, { ...commonHeaders, 'Content-Length': file.size });
      createReadStream(filePath).pipe(response);
      return;
    }
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) {
      response.writeHead(416, { ...commonHeaders, 'Content-Range': `bytes */${file.size}` });
      response.end();
      return;
    }
    let start = match[1] ? Number(match[1]) : Math.max(0, file.size - Number(match[2]));
    let end = match[2] && match[1] ? Number(match[2]) : file.size - 1;
    if (!match[1]) end = file.size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= file.size || end < start) {
      response.writeHead(416, { ...commonHeaders, 'Content-Range': `bytes */${file.size}` });
      response.end();
      return;
    }
    end = Math.min(end, file.size - 1);
    response.writeHead(206, {
      ...commonHeaders,
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${file.size}`,
    });
    createReadStream(filePath, { start, end }).pipe(response);
  } catch {
    if (!response.headersSent) {
      response.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify({ error: 'Audio is not ready.' }));
    } else response.destroy();
  }
}

async function serveJukeboxThumbnail(response: import('node:http').ServerResponse, videoId: string): Promise<void> {
  const extensions = ['jpg', 'png', 'webp'] as const;
  try {
    await mkdir(JUKEBOX_THUMB_DIR, { recursive: true });
    let cachedPath = '';
    for (const extension of extensions) {
      const candidate = join(JUKEBOX_THUMB_DIR, `${videoId}.${extension}`);
      try { await stat(candidate); cachedPath = candidate; break; } catch { /* try the next cached representation */ }
    }
    if (!cachedPath) {
      const upstream = await fetch(`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, {
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      if (!upstream.ok) throw new Error(`thumbnail status ${upstream.status}`);
      const mimeType = (upstream.headers.get('content-type') ?? '').split(';')[0].toLowerCase();
      const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : mimeType === 'image/jpeg' ? 'jpg' : '';
      if (!extension) throw new Error('unsupported thumbnail content type');
      const bytes = Buffer.from(await upstream.arrayBuffer());
      if (!bytes.length || bytes.length > 5 * 1024 * 1024) throw new Error('thumbnail size is invalid');
      cachedPath = join(JUKEBOX_THUMB_DIR, `${videoId}.${extension}`);
      const temporaryPath = `${cachedPath}.${randomUUID()}.tmp`;
      await writeFile(temporaryPath, bytes, { flag: 'wx' });
      await rename(temporaryPath, cachedPath);
    }
    const file = await stat(cachedPath);
    const mimeType = cachedPath.endsWith('.png') ? 'image/png' : cachedPath.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    response.writeHead(200, { 'Content-Type': mimeType, 'Content-Length': file.size, 'Cache-Control': 'public, max-age=86400' });
    createReadStream(cachedPath).pipe(response);
  } catch (error) {
    console.warn(`[jukebox] thumbnail unavailable for ${videoId}:`, error instanceof Error ? error.message : error);
    if (!response.headersSent) {
      response.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end('Thumbnail unavailable');
    } else response.destroy();
  }
}

async function ensureJukeboxAudio(videoId: string): Promise<void> {
  const outputPath = jukeboxFile(videoId);
  await mkdir(JUKEBOX_MUSIC_DIR, { recursive: true });
  try {
    const existing = await stat(outputPath);
    if (existing.isFile() && existing.size > 0) return;
  } catch { /* download missing cache entry */ }
  if (!audioToolsAvailable) throw new Error('Server audio tools are unavailable.');
  await rm(outputPath, { force: true });
  const temporaryPrefix = join(JUKEBOX_MUSIC_DIR, `${videoId}.${randomUUID()}`);
  const outputTemplate = `${temporaryPrefix}.%(ext)s`;
  const args = [
    '--no-playlist', '--no-progress', '--no-mtime', '--quiet', '-x', '--audio-format', 'mp3',
    '--js-runtimes', YT_DLP_JS_RUNTIME,
    '--cookies', resolve(YT_DLP_COOKIES_PATH),
    ...(process.env.FFMPEG_PATH ? ['--ffmpeg-location', FFMPEG] : []),
    '-o', outputTemplate, `https://www.youtube.com/watch?v=${videoId}`,
  ];
  try {
    await execFileAsync(YT_DLP, args, { timeout: 10 * 60 * 1000, maxBuffer: 2 * 1024 * 1024, windowsHide: true });
    const temporaryMp3 = `${temporaryPrefix}.mp3`;
    const downloaded = await stat(temporaryMp3);
    if (!downloaded.isFile() || downloaded.size === 0) throw new Error('yt-dlp did not produce an MP3 file.');
    await rename(temporaryMp3, outputPath);
  } catch (error) {
    const temporaryStem = `${videoId}.`;
    const partials = await readdir(JUKEBOX_MUSIC_DIR, { withFileTypes: true });
    await Promise.all(partials
      .filter((entry) => entry.isFile() && entry.name.startsWith(temporaryStem) && entry.name !== `${videoId}.mp3`)
      .map((entry) => rm(join(JUKEBOX_MUSIC_DIR, entry.name), { force: true })));
    await rm(outputPath, { force: true });
    throw error;
  }
}

function notifyJukeboxRequester(room: Room, track: JukeboxTrack, message: string): void {
  const requester = room.players.get(track.requesterId);
  if (requester) send(requester.socket, { type: 'jukebox:error', message });
}

function logJukeboxPreparationError(videoId: string, error: unknown): void {
  if (!(error instanceof Error)) {
    console.error(`[jukebox] audio preparation failed for ${videoId}:`, error);
    return;
  }
  const processError = error as Error & { code?: string | number; signal?: string; stderr?: string; stdout?: string };
  const stderr = processError.stderr?.trim();
  const stdout = processError.stdout?.trim();
  console.error(`[jukebox] audio preparation failed for ${videoId}:`, {
    message: processError.message,
    code: processError.code,
    signal: processError.signal,
    ...(stderr ? { stderr: stderr.slice(-8000) } : {}),
    ...(stdout ? { stdout: stdout.slice(-2000) } : {}),
  });
}

function beginJukeboxDownload(track: JukeboxTrack): void {
  if (jukeboxDownloads.has(track.videoId)) return;
  const job = ensureJukeboxAudio(track.videoId)
    .then(async () => {
      await recordJukeboxSong(track.videoId, track.title);
      for (const room of rooms.all()) {
        let changed = false;
        if (room.jukebox.current?.videoId === track.videoId && room.jukebox.current.status === 'downloading') {
          room.jukebox.current.status = 'ready';
          broadcast(room, jukeboxState(room));
          room.jukebox.current.status = 'playing';
          room.jukebox.current.startedAt = Date.now();
          void sendBroadcastWebhook(
            room.jukebox.current.requestedBy,
            `🎵 ${boldWebhookText(room.jukebox.current.requestedBy)} started playing “${boldWebhookText(room.jukebox.current.title)}”.`,
            { event: 'song_started', title: room.jukebox.current.title },
          );
          changed = true;
        }
        for (const queued of room.jukebox.queue) {
          if (queued.videoId !== track.videoId || queued.status !== 'downloading') continue;
          queued.status = 'ready';
          changed = true;
        }
        if (changed) broadcast(room, jukeboxState(room));
      }
    })
    .catch((error: unknown) => {
      logJukeboxPreparationError(track.videoId, error);
      for (const room of rooms.all()) {
        const failedTracks: JukeboxTrack[] = [];
        if (room.jukebox.current?.videoId === track.videoId && room.jukebox.current.status === 'downloading') {
          room.jukebox.current.status = 'failed';
          failedTracks.push(room.jukebox.current);
        }
        for (const queued of room.jukebox.queue) {
          if (queued.videoId !== track.videoId || queued.status !== 'downloading') continue;
          queued.status = 'failed';
          failedTracks.push(queued);
        }
        if (!failedTracks.length) continue;
        for (const failedTrack of failedTracks) {
          notifyJukeboxRequester(room, failedTrack, `“${failedTrack.title}” is unavailable or could not be prepared. Skipping it.`);
        }
        broadcast(room, jukeboxState(room));
        setTimeout(() => {
          if (room.jukebox.current?.videoId === track.videoId && room.jukebox.current.status === 'failed') advanceJukebox(room);
          room.jukebox.queue = room.jukebox.queue.filter((entry) => !(entry.videoId === track.videoId && entry.status === 'failed'));
          broadcast(room, jukeboxState(room));
        }, 1200);
      }
    })
    .finally(() => jukeboxDownloads.delete(track.videoId));
  jukeboxDownloads.set(track.videoId, job);
}

async function cleanupJukeboxCache(): Promise<void> {
  await Promise.all([mkdir(JUKEBOX_MUSIC_DIR, { recursive: true }), mkdir(JUKEBOX_THUMB_DIR, { recursive: true })]);
  const protectedIds = new Set(jukeboxDownloads.keys());
  for (const room of rooms.all()) {
    if (room.jukebox.current) protectedIds.add(room.jukebox.current.videoId);
    for (const track of room.jukebox.queue) protectedIds.add(track.videoId);
  }
  const entries: { path: string; size: number; modifiedAt: number; videoId: string }[] = [];
  for (const directory of [JUKEBOX_MUSIC_DIR, JUKEBOX_THUMB_DIR]) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      if (directory === JUKEBOX_MUSIC_DIR && entry.name === 'song-map.json') continue;
      const filePath = join(directory, entry.name);
      const file = await stat(filePath);
      const videoId = /^[A-Za-z0-9_-]{11}/.exec(entry.name)?.[0] ?? '';
      entries.push({ path: filePath, size: file.size, modifiedAt: file.mtimeMs, videoId });
    }
  }
  const now = Date.now();
  for (const entry of entries) {
    if (now - entry.modifiedAt <= JUKEBOX_CACHE_MAX_AGE_MS || protectedIds.has(entry.videoId)) continue;
    await rm(entry.path, { force: true });
    entry.size = 0;
  }
  let totalBytes = entries.reduce((total, entry) => total + entry.size, 0);
  for (const entry of entries.filter((candidate) => candidate.size > 0).sort((a, b) => a.modifiedAt - b.modifiedAt)) {
    if (totalBytes <= JUKEBOX_CACHE_MAX_BYTES) break;
    if (protectedIds.has(entry.videoId)) continue;
    await rm(entry.path, { force: true });
    totalBytes -= entry.size;
  }
}

function safeText(value: unknown, maxLength: number): string {
  return typeof value === 'string'
    ? value.replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLength)
    : '';
}

function durationSeconds(isoDuration: unknown): number {
  if (typeof isoDuration !== 'string') return 0;
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(isoDuration);
  if (!match) return 0;
  return Number(match[1] ?? 0) * 86400 + Number(match[2] ?? 0) * 3600 + Number(match[3] ?? 0) * 60 + Number(match[4] ?? 0);
}

async function youtubeApi(path: string, params: URLSearchParams): Promise<Record<string, unknown>> {
  const apiKeys = (process.env.YOUTUBE_API_KEYS || process.env.YOUTUBE_API_KEY || '')
    .split(',')
    .map((key) => key.trim())
    .filter(Boolean);
  if (!apiKeys.length) throw new Error('YouTube search is not configured. Set YOUTUBE_API_KEYS on the server.');

  for (let index = 0; index < apiKeys.length; index++) {
    params.set('key', apiKeys[index]);
    const response = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${params.toString()}`, { signal: AbortSignal.timeout(8000) });
    if (response.ok) return await response.json() as Record<string, unknown>;
    if (index < apiKeys.length - 1) {
      console.warn(`[jukebox] YouTube API key ${index + 1} failed (${response.status}); trying the next key.`);
      continue;
    }
    if (response.status === 403 || response.status === 429) throw new Error('YouTube search is temporarily unavailable. Please try again later.');
    throw new Error('YouTube search could not be completed. Please try again.');
  }
  throw new Error('YouTube search is temporarily unavailable. Please try again later.');
}

async function searchYouTube(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse, url: URL): Promise<void> {
  const rawQuery = url.searchParams.get('q') ?? '';
  const query = safeText(rawQuery, 80);
  const fail = (status: number, message: string) => {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({ error: message }));
  };
  if (!query || query.length < 2 || rawQuery.length > 80 || /[\u0000-\u001f\u007f]/.test(rawQuery)) {
    fail(400, 'Enter 2–80 valid characters to search.');
    return;
  }
  const now = Date.now();
  for (const [key, entry] of youtubeSearchCache) if (entry.expiresAt <= now) youtubeSearchCache.delete(key);
  for (const [videoId, entry] of youtubeVideoCache) if (entry.expiresAt <= now) youtubeVideoCache.delete(videoId);
  for (const [ip, timestamps] of youtubeRequests) {
    const active = timestamps.filter((timestamp) => now - timestamp < YOUTUBE_RATE_WINDOW_MS);
    if (active.length) youtubeRequests.set(ip, active);
    else youtubeRequests.delete(ip);
  }
  const ip = request.socket.remoteAddress ?? 'unknown';
  const timestamps = youtubeRequests.get(ip) ?? [];
  if (timestamps.length >= YOUTUBE_RATE_LIMIT) {
    fail(429, 'Too many searches. Please wait a moment and try again.');
    return;
  }
  timestamps.push(now);
  youtubeRequests.set(ip, timestamps);
  const cacheKey = query.toLocaleLowerCase();
  const cached = youtubeSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({ results: cached.results }));
    return;
  }

  try {
    const searchParams = new URLSearchParams({ part: 'snippet', type: 'video', maxResults: '10', videoEmbeddable: 'true', q: query });
    const searchPayload = await youtubeApi('search', searchParams);
    const searchItems = Array.isArray(searchPayload.items) ? searchPayload.items as Record<string, unknown>[] : [];
    const ids = searchItems.flatMap((item) => {
      const id = item.id as Record<string, unknown> | undefined;
      return typeof id?.videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id.videoId) ? [id.videoId] : [];
    });
    if (!ids.length) {
      youtubeSearchCache.set(cacheKey, { expiresAt: now + YOUTUBE_CACHE_MS, results: [] });
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify({ results: [] }));
      return;
    }
    const detailsPayload = await youtubeApi('videos', new URLSearchParams({ part: 'contentDetails,status', id: ids.join(',') }));
    const detailItems = Array.isArray(detailsPayload.items) ? detailsPayload.items as Record<string, unknown>[] : [];
    const details = new Map(detailItems.map((item) => [String(item.id ?? ''), item]));
    const results: YouTubeSearchResult[] = [];
    for (const item of searchItems) {
      const id = item.id as Record<string, unknown> | undefined;
      const videoId = typeof id?.videoId === 'string' ? id.videoId : '';
      const detail = details.get(videoId);
      if (!detail) continue;
      const status = detail.status as Record<string, unknown> | undefined;
      const contentDetails = detail.contentDetails as Record<string, unknown> | undefined;
      if (status?.embeddable !== true) continue;
      const seconds = durationSeconds(contentDetails?.duration);
      if (!seconds) continue;
      const snippet = item.snippet as Record<string, unknown> | undefined;
        const result: YouTubeSearchResult = {
        videoId,
        title: safeText(snippet?.title, 160),
        channel: safeText(snippet?.channelTitle, 100),
        thumbnail: `/api/jukebox/thumb/${videoId}`,
        durationSeconds: seconds,
      };
      results.push(result);
      youtubeVideoCache.set(videoId, { expiresAt: now + YOUTUBE_CACHE_MS, result });
    }
    youtubeSearchCache.set(cacheKey, { expiresAt: now + YOUTUBE_CACHE_MS, results });
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({ results }));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'YouTube search could not be completed. Please try again.';
    const status = message.includes('not configured') ? 503 : 502;
    if (status === 502) console.error('[jukebox] YouTube search failed:', error);
    fail(status, message);
  }
}

function jukeboxState(room: Room): object {
  return { type: 'jukebox:state', current: room.jukebox.current, queue: room.jukebox.queue, skipVotes: room.jukebox.skipVotes.size };
}

function advanceJukebox(room: Room, now = Date.now()): void {
  let next = room.jukebox.queue.shift();
  while (next?.status === 'failed') next = room.jukebox.queue.shift();
  room.jukebox.skipVotes.clear();
  if (next?.status === 'ready') {
    room.jukebox.current = { ...next, status: 'playing', startedAt: now };
    void sendBroadcastWebhook(
      next.requestedBy,
      `🎵 ${boldWebhookText(next.requestedBy)} started playing “${boldWebhookText(next.title)}”.`,
      { event: 'song_started', title: next.title },
    );
  } else room.jukebox.current = next ? { ...next, status: 'downloading', startedAt: null } : null;
  broadcast(room, jukeboxState(room));
}

function safeEqual(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

function liveKitRoomName(gameRoomId: string): string {
  const digest = createHash('sha256').update(gameRoomId).digest('hex').slice(0, 32);
  return `game-room-${digest}`;
}

async function issueVoiceToken(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse, url: URL): Promise<void> {
  const roomId = url.searchParams.get('room')?.trim() ?? '';
  const playerId = url.searchParams.get('playerId') ?? '';
  const authorization = request.headers.authorization ?? '';
  const resumeToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  const player = roomId && resumeToken ? rooms.findPlayerByResumeToken(roomId, resumeToken) : undefined;
  if (!player || !playerId || !safeEqual(player.id, playerId)) {
    response.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({ error: 'Join the game room before requesting voice access.' }));
    return;
  }

  const liveKitUrl = process.env.LIVEKIT_URL;
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  if (!liveKitUrl || !apiKey || !apiSecret) {
    response.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({ error: 'Voice chat is not configured on this server.' }));
    return;
  }

  try {
    const roomName = liveKitRoomName(roomId);
    const accessToken = new AccessToken(apiKey, apiSecret, { identity: player.id, name: player.name, ttl: '10m' });
    accessToken.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true });
    const token = await accessToken.toJwt();
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({ token, url: liveKitUrl, room: roomName, expiresInSeconds: 600 }));
  } catch (error) {
    console.error('[voice] Failed to issue LiveKit token:', error);
    response.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({ error: 'Could not prepare voice chat. Please try again.' }));
  }
}

function send(socket: WebSocket, message: object): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function broadcast(room: Room, message: object, except?: WebSocket): void {
  const payload = JSON.stringify(message);
  for (const player of room.players.values()) {
    if (player.socket !== except && player.socket.readyState === WebSocket.OPEN) player.socket.send(payload);
  }
}

function broadcastSeatOccupancy(room: Room): void {
  broadcast(room, { type: 'seat:state', occupancy: Object.fromEntries(room.seatOccupancy) });
}

function broadcastBigCatch(room: Room, message: object): void {
  if (BROADCAST_SCOPE === 'server') {
    for (const targetRoom of rooms.all()) broadcast(targetRoom, message);
  } else broadcast(room, message);
}

function clampToMap(x: number, z: number): { x: number; z: number } {
  const distance = Math.hypot(x, z);
  const radius = FISH_CONFIG.stones.throwEdgeRadius;
  if (distance <= radius) return { x, z };
  const scale = radius / Math.max(distance, 0.001);
  return { x: x * scale, z: z * scale };
}

function clearFishing(player: Player): void {
  player.fishing = 'idle';
  player.cast = null;
  player.biteAt = null;
  player.biteDeadline = null;
  player.biteRoll = null;
  player.reelStartedAt = null;
  player.reelCandidates = null;
  player.pendingCatch = null;
}

function syncShopInventory(room: Room, player: Player) {
  const inventory = persistentData.playerFish(room.id, player.name);
  inventoryStore.restore(player.id, inventory);
  if (player.holdingFish && !inventory.items.some((item) => item.catchId === player.holdingFish?.catchId)) clearHeldFish(room, player);
  if (player.resumeHoldingCatchId && !inventory.items.some((item) => item.catchId === player.resumeHoldingCatchId)) player.resumeHoldingCatchId = null;
  return inventory;
}

function clearHeldFish(room: Room, player: Player): void {
  if (!player.holdingFish) return;
  player.holdingFish = null;
  broadcast(room, { type: 'player_holding', playerId: player.id, fish: null });
}

function clearHeldPainting(room: Room, player: Player): void {
  if (!player.holdingPainting) return;
  player.holdingPainting = null;
  broadcast(room, { type: 'player_holding_painting', playerId: player.id, painting: null });
}

function heldFishRecord(item: CatchRecord): CatchRecord {
  return { catchId: item.catchId, species: item.species, rarity: item.rarity, weightKg: item.weightKg, caughtAt: item.caughtAt };
}

function startReel(room: Room, player: Player, now: number, escaped = false): void {
  if (!player.cast) { clearFishing(player); return; }
  player.fishing = 'reeling';
  player.reelStartedAt = now;
  player.cast = { ...player.cast, reelStartedAt: now };
  player.biteDeadline = null;
  player.biteRoll = null;
  player.reelCandidates = null;
  player.pendingCatch = null;
  broadcast(room, {
    type: 'fish_reel',
    playerId: player.id,
    startTime: now,
    duration: FISH_CONFIG.cast.reelSeconds,
    targetX: player.cast.targetX,
    targetZ: player.cast.targetZ,
    escaped,
  });
  if (escaped) broadcast(room, { type: 'fish_escaped', playerId: player.id });
}

function roomSnapshot(room: Room, player: Player) {
  return {
    type: 'joined',
    selfId: player.id,
    room: room.id,
    serverTime: Date.now(),
    players: rooms.snapshot(room),
    leaderboard: room.leaderboard,
    personalBest: room.personalBests.get(player.name.toLocaleLowerCase()) ?? null,
    stones: rooms.stoneSnapshot(room),
    campfireCooking: room.campfireCooking,
    weather: room.weather,
    theater: { ...room.theater },
    seatOccupancy: Object.fromEntries(room.seatOccupancy),
    ferrisWheelStartedAt: room.ferrisWheelStartedAt,
    shop: player.shop,
    shopConfig: SHOP_CONFIG,
    chickens: chickenSnapshots(room.chickens),
    crocodileScores: [...room.crocodileScores.values()].sort((a, b) => b.count - a.count),
    fastestSlayer: room.fastestSlayer,
    bowlingBestScore: player.bowlingBestScore,
    resumeToken: player.resumeToken,
  };
}

function sendArenaSnapshot(player: Player, arena: ArenaInstance, now = Date.now()): void {
  send(player.socket, { type: 'arenaState', arena: arenaSnapshot(arena, now) });
}

function broadcastArenaSnapshot(room: Room, arena: ArenaInstance, now = Date.now()): void {
  const snapshot = arenaSnapshot(arena, now);
  for (const participant of arena.players) {
    const player = room.players.get(participant.playerId);
    if (player?.disconnectedAt === null) send(player.socket, { type: 'arenaState', arena: snapshot });
  }
}

function arenaPartyState(room: Room, party: ArenaParty): object {
  const members = party.memberIds.map((id) => room.players.get(id)).filter((player): player is Player => Boolean(player));
  const invited = [...party.invitedIds].map((id) => room.players.get(id)).filter((player): player is Player => Boolean(player));
  return {
    type: 'arenaPartyState',
    partyId: party.id,
    leaderId: party.leaderId,
    members: members.map(({ id, name, color }) => ({ playerId: id, name, color })),
    invited: invited.map(({ id, name }) => ({ playerId: id, name })),
  };
}

function broadcastArenaParty(room: Room, party: ArenaParty): void {
  const message = arenaPartyState(room, party);
  for (const id of party.memberIds) {
    const player = room.players.get(id);
    if (player?.disconnectedAt === null) send(player.socket, message);
  }
}

function closeArenaParty(room: Room, party: ArenaParty, reason: string): void {
  const recipients = new Set([...party.memberIds, ...party.invitedIds]);
  for (const playerId of party.memberIds) playerArenaParties.delete(playerId);
  arenaParties.delete(party.id);
  for (const playerId of recipients) {
    const player = room.players.get(playerId);
    if (player?.disconnectedAt === null) send(player.socket, { type: 'arenaPartyClosed', partyId: party.id, reason });
  }
}

function removeArenaPartyMember(room: Room, party: ArenaParty, playerId: string): void {
  party.memberIds = party.memberIds.filter((id) => id !== playerId);
  playerArenaParties.delete(playerId);
  if (party.memberIds.length === 0) {
    closeArenaParty(room, party, 'empty');
    return;
  }
  if (party.leaderId === playerId) party.leaderId = party.memberIds[0];
  broadcastArenaParty(room, party);
}

function clearArenaInvites(room: Room, playerId: string): void {
  for (const party of arenaParties.values()) {
    if (!party.invitedIds.delete(playerId)) continue;
    broadcastArenaParty(room, party);
  }
}

function dropPlayerStone(room: Room, player: Player): void {
  if (!player.carryingStoneId) return;
  const stone = room.stones.get(player.carryingStoneId);
  if (stone) {
    stone.state = 'ground'; stone.x = player.x; stone.z = player.z; stone.carriedBy = null; stone.flight = null; stone.chickenHitId = null;
    broadcast(room, { type: 'stone_landed', stoneId: stone.id, position: { x: stone.x, z: stone.z }, water: false, hitPlayerId: null });
  }
  player.carryingStoneId = null;
}

function startArenaParty(room: Room, party: ArenaParty, now: number): ArenaInstance | null {
  const members = party.memberIds.map((id) => room.players.get(id));
  if (members.some((player) => !player || player.disconnectedAt !== null || player.transport?.mounted || player.arenaInstanceId || player.bowlingInstanceId || player.inHouse || player.inGarage || player.inPhotobooth || player.fishing !== 'idle')) return null;
  const leader = room.players.get(party.leaderId);
  if (!leader || Math.hypot(leader.x - WORLD_CONFIG.crocodilePortal.x, leader.z - WORLD_CONFIG.crocodilePortal.z) > WORLD_CONFIG.crocodilePortal.useRadius) return null;
  const readyMembers = members as Player[];
  const arena = createCrocodileArena(readyMembers[0], now);
  for (const member of readyMembers.slice(1)) addArenaPlayer(arena, member, now);
  arenaInstances.set(arena.id, { roomId: room.id, arena });
  const snapshot = arenaSnapshot(arena, now);
  for (const member of readyMembers) {
    dropPlayerStone(room, member);
    member.arenaInstanceId = arena.id;
    broadcast(room, { type: 'player_left', playerId: member.id });
  }
  closeArenaParty(room, party, 'started');
  for (const member of readyMembers) send(member.socket, { type: 'portalEnter', arena: snapshot });
  return arena;
}

function detachArenaPlayer(room: Room, player: Player, arena: ArenaInstance): void {
  removeArenaPlayer(arena, player.id);
  player.arenaInstanceId = null;
  if (arena.players.length === 0) arenaInstances.delete(arena.id);
  else broadcastArenaSnapshot(room, arena);
}

function leaveArena(room: Room, player: Player, now: number, respawned = false): void {
  const reference = player.arenaInstanceId ? arenaInstances.get(player.arenaInstanceId) : undefined;
  if (reference) detachArenaPlayer(room, player, reference.arena);
  player.x = WORLD_CONFIG.crocodilePortal.x;
  player.z = WORLD_CONFIG.crocodilePortal.z;
  player.facing = 0;
  player.moving = false;
  player.velocityX = 0;
  player.velocityZ = 0;
  const returned = rooms.snapshot(room).find((entry) => entry.id === player.id);
  if (returned) broadcast(room, { type: 'player_joined', player: returned, serverTime: now });
  send(player.socket, { type: 'portalExit', respawned, serverTime: now });
}

function houseSnapshot(room: Room, now = Date.now()): HouseSnapshot {
  const players = [...room.players.values()]
    .filter((entry) => entry.inHouse && entry.disconnectedAt === null)
    .map((entry) => ({
      playerId: entry.id,
      name: entry.name,
      color: entry.color,
      x: entry.x,
      z: entry.z,
      facing: entry.facing,
      moving: entry.moving,
      hasPet: entry.hasPet,
      seatedSeatId: entry.houseSeatId,
      hasAccessCard: entry.hasHouseAccessCard,
      equipped: { ...entry.shop.equipped },
    }));
  return {
    roomId: room.id,
    serverTime: now,
    players,
    exitDoor: { ...HOUSE_CONFIG.exitDoor },
    middlePartitionOpen: room.houseMiddlePartitionOpen,
    toiletDoorOpen: room.houseToiletDoorOpen,
    ghost: room.houseGhost.active
      ? {
        active: true,
        x: room.houseGhost.x,
        z: room.houseGhost.z,
        facing: room.houseGhost.facing,
        huntEndsAt: room.houseGhost.huntEndsAt,
      }
      : null,
  };
}

function broadcastHouseSnapshot(room: Room, now = Date.now(), exclude?: WebSocket): void {
  const snapshot = houseSnapshot(room, now);
  if (snapshot.players.length === 0) return;
  for (const entry of room.players.values()) {
    if (entry.inHouse && entry.disconnectedAt === null && entry.socket !== exclude) {
      send(entry.socket, { type: 'houseState', house: snapshot });
    }
  }
}

function leaveHouse(room: Room, player: Player, now: number, caughtByGhost = false): void {
  if (!player.inHouse) return;
  player.inHouse = false;
  player.houseSeatId = null;
  player.hasHouseAccessCard = false;
  const fallback = getHouseDoorWorldPosition();
  const returnPosition = player.houseReturnPosition ?? { x: fallback.x, z: fallback.z, facing: fallback.outwardFacing };
  player.x = returnPosition.x;
  player.z = returnPosition.z;
  player.facing = returnPosition.facing;
  player.houseReturnPosition = null;
  player.moving = false;
  player.velocityX = 0;
  player.velocityZ = 0;
  player.lastMoveAt = now;
  broadcastHouseSnapshot(room, now);
  const returned = rooms.snapshot(room).find((entry) => entry.id === player.id);
  if (returned) broadcast(room, { type: 'player_joined', player: returned, serverTime: now });
  if (caughtByGhost) {
    broadcast(room, { type: 'room_announcement', message: `👻 ${player.name} was caught by the office ghost!` });
  }
  send(player.socket, { type: 'houseExit', position: { x: player.x, z: player.z, facing: player.facing }, caughtByGhost, serverTime: now });
}

const SEPANG_ITEMS: readonly SepangItemType[] = ['nitro', 'oil', 'shockwave', 'shield'];
const SEPANG_BOT_NAMES = [
  'Sepang Bot', 'Apex Bot', 'Turbo Bot', 'K1 Rival',
  'Slick Bot', 'Drift King', 'Night Wing', 'Pole Ace',
];

function stepSepangBots(room: Room, now: number, dt: number): void {
  if (room.sepangRace.status !== 'racing' || room.sepangRace.bots.size === 0) return;
  const pts = SEPANG_TRACK_POINTS;
  const count = pts.length;
  const boostPads = getSepangBoostPads();
  const leaderHumanProgress = Math.max(0, ...[...room.sepangRace.racers.values()].map((r) => r.progress));

  for (const bot of room.sepangRace.bots.values()) {
    if (bot.finished) {
      // Coast past the checkered finish line before slowing down
      const pastLine = bot.x < 0;
      const targetCoast = pastLine ? 0 : 24;
      bot.speed += (targetCoast - bot.speed) * Math.min(1, dt * 3.0);
      bot.x += Math.sin(bot.facing) * bot.speed * dt;
      bot.z += Math.cos(bot.facing) * bot.speed * dt;
      continue;
    }

    const { nearestIndex } = getDistanceToSepangTrack(bot.x, bot.z);
    // Keep cursor moving forward around the loop (don't snap backwards across start/finish)
    if (nearestIndex >= bot.trackCursor || bot.trackCursor - nearestIndex > count * 0.7) {
      bot.trackCursor = nearestIndex;
    }

    const targetIdx = (bot.trackCursor + 3) % count;
    const pt = pts[targetIdx];
    const { tx, tz, yaw: yawHere } = getSepangTrackTangent(bot.trackCursor);
    const { yaw: yawAhead } = getSepangTrackTangent((bot.trackCursor + 6) % count);
    const cornerAngle = Math.abs(shortestAngleDelta(yawHere, yawAhead));

    const nx = -tz;
    const nz = tx;
    const goalX = pt.x + nx * bot.laneOffset;
    const goalZ = pt.z + nz * bot.laneOffset;
    const dx = goalX - bot.x;
    const dz = goalZ - bot.z;

    for (const pad of boostPads) {
      if (Math.hypot(bot.x - pad.x, bot.z - pad.z) <= 4.5) {
        bot.boostUntil = Math.max(bot.boostUntil, now + 1500);
      }
    }

    for (let hi = room.sepangRace.hazards.length - 1; hi >= 0; hi--) {
      const h = room.sepangRace.hazards[hi];
      if (now < h.expiresAt && Math.hypot(bot.x - h.x, bot.z - h.z) <= 3.2) {
        bot.spinUntil = now + 900;
        room.sepangRace.hazards.splice(hi, 1);
        break;
      }
    }

    const spinning = now < bot.spinUntil;
    const slowed = now < bot.slowUntil;
    const gapBehind = leaderHumanProgress - bot.progress;
    // Use straight-line turbo like a human holding Shift, plus extra catch-up if behind
    if (!spinning && cornerAngle < 0.25 && now >= bot.boostUntil && Math.random() < 0.08) {
      bot.boostUntil = now + 1400;
    }
    const rubberBand = gapBehind > 0.35 ? Math.min(14, gapBehind * 7) : gapBehind < -2.0 ? -3 : 0;
    const cornerFactor = cornerAngle > 0.55 ? 0.84 : 1;
    const boosting = now < bot.boostUntil;
    const desiredSpeed = spinning
      ? 0
      : (boosting ? 69 : (bot.targetSpeed + rubberBand) * cornerFactor) * (slowed ? 0.56 : 1);
    bot.speed += (desiredSpeed - bot.speed) * Math.min(1, dt * 5.5);
    const desiredYaw = Math.atan2(dx, dz);
    bot.facing = spinning
      ? normalizeRotation(bot.facing + 9 * dt)
      : normalizeRotation(bot.facing + shortestAngleDelta(bot.facing, desiredYaw) * Math.min(1, dt * 8.5));
    bot.x += Math.sin(bot.facing) * bot.speed * dt;
    bot.z += Math.cos(bot.facing) * bot.speed * dt;

    // Car-to-car collision against human racers & other bots (mutual impact)
    for (const racer of room.sepangRace.racers.values()) {
      const member = room.players.get(racer.playerId);
      if (!member) continue;
      const cdx = bot.x - member.x;
      const cdz = bot.z - member.z;
      const cdist = Math.hypot(cdx, cdz);
      if (cdist > 0.001 && cdist < 2.65) {
        const nx = cdx / cdist;
        const nz = cdz / cdist;
        const push = (2.65 - cdist) * 0.75;
        bot.x += nx * push;
        bot.z += nz * push;
        const impactSpeed = Math.abs(member.garageSpeed - bot.speed) + Math.abs(member.garageSpeed) * 0.35;
        if (impactSpeed > 18 && now >= bot.spinUntil) {
          bot.spinUntil = now + 850;
          bot.speed *= 0.55;
        } else {
          bot.facing = normalizeRotation(bot.facing + (nx * Math.cos(bot.facing) - nz * Math.sin(bot.facing)) * 0.45);
          bot.speed *= 0.72;
        }
        if (bot.speed - member.garageSpeed > 18 && now >= racer.shieldUntil && now >= member.garageSpinUntil) {
          member.garageSpinUntil = now + 700;
        }
      }
    }
    for (const other of room.sepangRace.bots.values()) {
      if (other.id === bot.id) continue;
      const cdx = bot.x - other.x;
      const cdz = bot.z - other.z;
      const cdist = Math.hypot(cdx, cdz);
      if (cdist > 0.001 && cdist < 2.55) {
        const nx = cdx / cdist;
        const nz = cdz / cdist;
        const push = (2.55 - cdist) * 0.55;
        bot.x += nx * push;
        bot.z += nz * push;
        other.x -= nx * push;
        other.z -= nz * push;
        if (Math.abs(bot.speed - other.speed) > 16) {
          other.spinUntil = Math.max(other.spinUntil, now + 700);
        }
        bot.speed *= 0.82;
        other.speed *= 0.82;
      }
    }

    const prevLap = bot.lap;
    const nextProg = advanceSepangProgress(bot, bot.x, bot.z, room.sepangRace.raceStartedAt, now, room.sepangRace.totalLaps);
    bot.lap = nextProg.lap;
    bot.checkpoint = nextProg.checkpoint;
    bot.progress = nextProg.progress;
    bot.finished = nextProg.finished;
    bot.finishTimeMs = nextProg.finishTimeMs;
    if (bot.lap > prevLap) {
      const lapMs = Math.max(1000, now - bot.lapStartedAt);
      bot.lapStartedAt = now;
      if (bot.bestLapMs === null || lapMs < bot.bestLapMs) bot.bestLapMs = lapMs;
      if (!room.sepangRace.fastestLap || lapMs < room.sepangRace.fastestLap.lapMs) {
        room.sepangRace.fastestLap = { playerName: bot.name, lapMs };
      }
    }
  }
}

function buildSepangRaceSnapshot(room: Room, now = Date.now()): SepangRaceSnapshot {
  const racersList: SepangRacerSnapshot[] = [];
  for (const [playerId, state] of room.sepangRace.racers) {
    const member = room.players.get(playerId);
    if (!member || !member.inGarage || !member.inGarageCircuit || member.disconnectedAt !== null) {
      room.sepangRace.racers.delete(playerId);
      continue;
    }
    racersList.push({
      playerId,
      name: member.name,
      color: member.color,
      carColor: member.garageCarColor,
      isBot: false,
      gridSlot: state.gridSlot,
      lap: state.lap,
      checkpoint: state.checkpoint,
      progress: state.progress,
      finished: state.finished,
      finishTimeMs: state.finishTimeMs,
      bestLapMs: state.bestLapMs,
      heldItem: state.heldItem,
      shieldUntil: state.shieldUntil,
      rank: 1,
    });
  }
  for (const bot of room.sepangRace.bots.values()) {
    racersList.push({
      playerId: bot.id,
      name: bot.name,
      color: bot.color,
      carColor: bot.carColor,
      isBot: true,
      gridSlot: bot.gridSlot,
      lap: bot.lap,
      checkpoint: bot.checkpoint,
      progress: bot.progress,
      finished: bot.finished,
      finishTimeMs: bot.finishTimeMs,
      bestLapMs: bot.bestLapMs,
      heldItem: null,
      shieldUntil: 0,
      rank: 1,
    });
  }
  racersList.sort((a, b) => {
    if (a.finished && b.finished) return (a.finishTimeMs ?? 0) - (b.finishTimeMs ?? 0);
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return b.progress - a.progress;
  });
  racersList.forEach((entry, idx) => {
    entry.rank = idx + 1;
  });
  const humanCount = racersList.filter((r) => !r.isBot).length;
  if (humanCount === 0 && room.sepangRace.status !== 'waiting') {
    room.sepangRace.status = 'waiting';
    room.sepangRace.countdownEndsAt = 0;
    room.sepangRace.raceStartedAt = 0;
    room.sepangRace.bots.clear();
    room.sepangRace.hazards = [];
  }
  return {
    status: room.sepangRace.status,
    totalLaps: room.sepangRace.totalLaps,
    countdownEndsAt: room.sepangRace.countdownEndsAt,
    raceStartedAt: room.sepangRace.raceStartedAt,
    racers: racersList,
    itemBoxes: room.sepangRace.itemBoxes.map((b) => ({ id: b.id, x: b.x, z: b.z, active: now >= b.respawnAt })),
    hazards: room.sepangRace.hazards.filter((h) => now < h.expiresAt).map((h) => ({ id: h.id, x: h.x, z: h.z, ownerId: h.ownerId })),
    trackRecord: room.sepangRace.trackRecord,
    fastestLap: room.sepangRace.fastestLap,
  };
}

function garageSnapshot(room: Room, now = Date.now(), forCircuit = false): GarageSnapshot {
  const circuitRace = buildSepangRaceSnapshot(room, now);
  const players = [...room.players.values()]
    .filter((entry) => entry.inGarage && entry.disconnectedAt === null && entry.inGarageCircuit === forCircuit)
    .map((entry) => ({
      playerId: entry.id,
      name: entry.name,
      color: entry.color,
      carColor: entry.garageCarColor,
      carBody: entry.garageCarBody,
      x: entry.x,
      z: entry.z,
      facing: entry.facing,
      speed: entry.garageSpeed,
      boosting: now < entry.garageBoostUntil,
      boostUntil: entry.garageBoostUntil,
      spinUntil: entry.garageSpinUntil,
      slowUntil: entry.garageSlowUntil,
      steering: entry.garageSteering,
      hornAt: entry.garageHornAt,
      hasPet: entry.hasPet,
      equipped: { ...entry.shop.equipped },
    }));
  if (forCircuit) {
    for (const bot of room.sepangRace.bots.values()) {
      players.push({
        playerId: bot.id,
        name: bot.name,
        color: bot.color,
        carColor: bot.carColor,
        carBody: SEPANG_CAR_BODIES[bot.gridSlot % SEPANG_CAR_BODIES.length],
        x: bot.x,
        z: bot.z,
        facing: bot.facing,
        speed: bot.speed,
        boosting: now < bot.boostUntil,
        boostUntil: bot.boostUntil,
        spinUntil: bot.spinUntil,
        slowUntil: bot.slowUntil,
        steering: 0,
        hornAt: 0,
        hasPet: false,
        equipped: { body: null, head: null, feet: null, rodSkin: null, bobber: null, held: null, chair: null },
      });
    }
  }
  return {
    roomId: room.id,
    serverTime: now,
    players,
    exitGate: { ...GARAGE_CONFIG.exitGate },
    inCircuit: forCircuit,
    circuitSummary: {
      status: circuitRace.status,
      participantCount: circuitRace.racers.filter((r) => !r.isBot).length,
      totalLaps: circuitRace.totalLaps,
    },
    circuitRace: forCircuit ? circuitRace : null,
  };
}

function broadcastGarageSnapshot(room: Room, now = Date.now(), exclude?: WebSocket): void {
  let openSnapshot: GarageSnapshot | null = null;
  let circuitSnapshot: GarageSnapshot | null = null;
  for (const entry of room.players.values()) {
    if (!entry.inGarage || entry.disconnectedAt !== null || entry.socket === exclude) continue;
    if (entry.inGarageCircuit) {
      circuitSnapshot ??= garageSnapshot(room, now, true);
      send(entry.socket, { type: 'garageState', garage: circuitSnapshot });
    } else {
      openSnapshot ??= garageSnapshot(room, now, false);
      send(entry.socket, { type: 'garageState', garage: openSnapshot });
    }
  }
}

function removeFromSepangCircuit(room: Room, player: Player): void {
  player.inGarageCircuit = false;
  room.sepangRace.racers.delete(player.id);
  if (room.sepangRace.racers.size === 0) {
    room.sepangRace.status = 'waiting';
    room.sepangRace.countdownEndsAt = 0;
    room.sepangRace.raceStartedAt = 0;
  }
}

function leaveGarage(room: Room, player: Player, now: number): void {
  if (!player.inGarage) return;
  removeFromSepangCircuit(room, player);
  player.garageCircuitReturnPosition = null;
  player.inGarage = false;
  player.garageSpeed = 0;
  player.garageSteering = 0;
  player.garageBoostUntil = 0;
  const fallback = getGarageDoorWorldPosition();
  const returnPosition = player.garageReturnPosition ?? { x: fallback.x, z: fallback.z, facing: fallback.outwardFacing };
  player.x = returnPosition.x;
  player.z = returnPosition.z;
  player.facing = returnPosition.facing;
  player.garageReturnPosition = null;
  player.moving = false;
  player.velocityX = 0;
  player.velocityZ = 0;
  player.lastMoveAt = now;
  broadcastGarageSnapshot(room, now);
  const returned = rooms.snapshot(room).find((entry) => entry.id === player.id);
  if (returned) broadcast(room, { type: 'player_joined', player: returned, serverTime: now });
  send(player.socket, { type: 'garageExit', position: { x: player.x, z: player.z, facing: player.facing }, serverTime: now });
}

function publishArenaEvents(room: Room, arena: ArenaInstance, events: ArenaEvent[], now: number): void {
  const participants = arena.players.map((participant) => room.players.get(participant.playerId))
    .filter((player): player is Player => Boolean(player && player.disconnectedAt === null));
  for (const event of events) {
    if (event.type === 'monsterDied') {
      for (const owner of participants) {
        void persistentData.recordCrocodileVictory(room.id, owner.name, arena.encounterId)
          .then((reward) => {
            if (!reward) return;
            owner.crocodilesSlain = reward.count;
            owner.shop = reward.shop;
            const score = { playerId: owner.id, playerName: owner.name, count: reward.count };
            room.crocodileScores.set(owner.id, score);
            broadcast(room, { type: 'crocodile_score', ...score });
            send(owner.socket, { type: 'trophy_earned', shop: reward.shop });
          })
          .catch((error: unknown) => {
            console.error('[game-data] Failed to save crocodile victory:', error);
            send(owner.socket, { type: 'notice', message: 'Could not save the Buaya Trophy.' });
          });
      }
      const killer = room.players.get(event.playerId);
      if (killer) {
        void sendBroadcastWebhook(
          killer.name,
          `🐊 ${boldWebhookText(killer.name)} defeated the Mecha Crocodile!`,
          { event: 'croc_slain', timeMs: event.timeMs },
        );
      }
      if (arena.isSolo && arena.players.length === 1 && arena.players[0].playerId === event.playerId &&
          killer && killer.disconnectedAt === null && (!room.fastestSlayer || event.timeMs < room.fastestSlayer.timeMs)) {
        const previousHolder = room.fastestSlayer ? room.players.get(room.fastestSlayer.playerId) : undefined;
        if (previousHolder) previousHolder.hasPet = false;
        const record: FastestSlayerRecord = { playerId: killer.id, name: killer.name, timeMs: event.timeMs };
        room.fastestSlayer = record;
        killer.hasPet = true;
        for (const reference of arenaInstances.values()) {
          if (reference.roomId !== room.id) continue;
          for (const participant of reference.arena.players) {
            participant.hasPet = participant.playerId === killer.id;
          }
        }
        broadcast(room, { type: 'fastest_slayer', fastestSlayer: record });
      }
      for (const participant of participants) send(participant.socket, event);
    } else for (const participant of participants) send(participant.socket, event);
  }
}

function sendBowlingSnapshot(player: Player, game: BowlingGame, now = Date.now()): void {
  send(player.socket, { type: 'bowlingState', game: game.snapshot(now) });
}

function broadcastBowlingSnapshot(room: Room, game: BowlingGame, now = Date.now()): void {
  const snapshot: BowlingSnapshot = game.snapshot(now);
  for (const participant of game.players) {
    const player = room.players.get(participant.playerId);
    if (player?.disconnectedAt === null) send(player.socket, { type: 'bowlingState', game: snapshot });
  }
}

function bowlingPartyState(room: Room, party: BowlingParty): object {
  const members = party.memberIds.map((id) => room.players.get(id)).filter((player): player is Player => Boolean(player));
  const invited = [...party.invitedIds].map((id) => room.players.get(id)).filter((player): player is Player => Boolean(player));
  return {
    type: 'bowlingPartyState',
    partyId: party.id,
    leaderId: party.leaderId,
    maxPlayers: BOWLING_CONFIG.maxPlayers,
    members: members.map(({ id, name, color }) => ({ playerId: id, name, color })),
    invited: invited.map(({ id, name }) => ({ playerId: id, name })),
  };
}

function broadcastBowlingParty(room: Room, party: BowlingParty): void {
  const message = bowlingPartyState(room, party);
  for (const id of party.memberIds) {
    const player = room.players.get(id);
    if (player?.disconnectedAt === null) send(player.socket, message);
  }
}

function closeBowlingParty(room: Room, party: BowlingParty, reason: string): void {
  const recipients = new Set([...party.memberIds, ...party.invitedIds]);
  for (const playerId of party.memberIds) playerBowlingParties.delete(playerId);
  bowlingParties.delete(party.id);
  for (const playerId of recipients) {
    const player = room.players.get(playerId);
    if (player?.disconnectedAt === null) send(player.socket, { type: 'bowlingPartyClosed', partyId: party.id, reason });
  }
}

function removeBowlingPartyMember(room: Room, party: BowlingParty, playerId: string): void {
  party.memberIds = party.memberIds.filter((id) => id !== playerId);
  playerBowlingParties.delete(playerId);
  if (party.memberIds.length === 0) {
    closeBowlingParty(room, party, 'empty');
    return;
  }
  if (party.leaderId === playerId) party.leaderId = party.memberIds[0];
  broadcastBowlingParty(room, party);
}

function clearBowlingInvites(room: Room, playerId: string): void {
  for (const party of bowlingParties.values()) {
    if (!party.invitedIds.delete(playerId)) continue;
    broadcastBowlingParty(room, party);
  }
}

function awardBowlingReward(room: Room, playerId: string, kind: 'first-strike' | 'party-win'): void {
  const player = room.players.get(playerId);
  if (!player) return;
  const label = kind === 'first-strike' ? 'First Strike' : 'Bowling Champion';
  broadcast(room, { type: 'bowlingReward', playerId, name: player.name, kind, label });
  broadcast(room, { type: 'room_announcement', message: `${player.name} earned ${label}!` });
  const message = kind === 'first-strike'
    ? `🎳 ${boldWebhookText(player.name)} scored the first strike!`
    : `🏆 ${boldWebhookText(player.name)} won the bowling game!`;
  void sendBroadcastWebhook(player.name, message, { event: kind === 'first-strike' ? 'bowling_first_strike' : 'bowling_champion' });
}

function startBowlingGame(room: Room, members: Player[], now: number, isSolo: boolean): BowlingGame | null {
  if (!members.length || members.length > BOWLING_CONFIG.maxPlayers) return null;
  if (members.some((player) => player.disconnectedAt !== null || player.transport?.mounted || player.arenaInstanceId || player.bowlingInstanceId || player.inHouse || player.inGarage || player.inPhotobooth || player.fishing !== 'idle' || player.seatedSeatId || player.ferrisSeatIndex !== null || room.theater.currentPresenterId === player.id)) return null;
  const game = new BowlingGame(randomUUID(), members, now, isSolo, isSolo ? members[0].bowlingBestScore : 0);
  bowlingGames.set(game.id, { roomId: room.id, game });
  for (const member of members) {
    dropPlayerStone(room, member);
    if (!member.bowlingReturnPosition) member.bowlingReturnPosition = { x: member.x, z: member.z };
    member.bowlingInstanceId = game.id;
    member.moving = false;
    member.velocityX = 0;
    member.velocityZ = 0;
    broadcast(room, { type: 'player_left', playerId: member.id });
    send(member.socket, { type: 'bowlingEnter', game: game.snapshot(now) });
  }
  return game;
}

function leaveBowling(room: Room, player: Player, now: number, reason: string): void {
  const reference = player.bowlingInstanceId ? bowlingGames.get(player.bowlingInstanceId) : undefined;
  if (reference) {
    reference.game.removePlayer(player.id, now);
    if (reference.game.players.every((participant) => participant.left)) bowlingGames.delete(reference.game.id);
    else broadcastBowlingSnapshot(room, reference.game, now);
  }
  player.bowlingInstanceId = null;
  const returnPosition = player.bowlingReturnPosition ?? { x: WORLD_CONFIG.bowlingAlley.x, z: WORLD_CONFIG.bowlingAlley.z };
  player.x = returnPosition.x;
  player.z = returnPosition.z;
  player.bowlingReturnPosition = null;
  player.facing = WORLD_CONFIG.bowlingAlley.rotationY;
  player.moving = false;
  player.velocityX = 0;
  player.velocityZ = 0;
  const returned = rooms.snapshot(room).find((entry) => entry.id === player.id);
  if (returned) broadcast(room, { type: 'player_joined', player: returned, serverTime: now });
  send(player.socket, { type: 'bowlingExit', reason, position: { x: player.x, z: player.z, facing: player.facing } });
}

function publishBowlingEvents(room: Room, game: BowlingGame, events: BowlingEvent[], now: number): void {
  for (const event of events) {
    if (event.type === 'firstStrike') {
      awardBowlingReward(room, event.playerId, 'first-strike');
    } else if (event.type === 'gameOver') {
      if (event.isSolo && event.playerId) {
        const player = room.players.get(event.playerId);
        if (player) {
          event.ranking.filter((entry) => entry.rank === 1).forEach((entry) => {
            const participant = game.players.find((candidate) => candidate.playerId === entry.playerId);
            if (!participant) return;
            const best = Math.max(game.bestSoloScore, entry.total);
            game.bestSoloScore = best;
            if (best > player.bowlingBestScore) {
              player.bowlingBestScore = best;
              void sendBroadcastWebhook(
                player.name,
                `🔥 ${boldWebhookText(player.name)} set a new bowling record: ${boldWebhookText(best)}!`,
                { event: 'bowling_personal_best', score: best },
              );
              void persistentData.recordBowlingBestScore(room.id, player.name, best).catch((error: unknown) => {
                console.error('[game-data] Failed to save bowling best score:', error);
              });
            }
          });
        }
      } else {
        for (const entry of event.ranking.filter((candidate) => candidate.rank === 1)) awardBowlingReward(room, entry.playerId, 'party-win');
      }
      broadcastBowlingSnapshot(room, game, now);
    }
  }
}

function updateWeather(room: Room, now: number): void {
  while (room.players.size > 0 && now >= room.weather.endsAt) {
    const startedAt = room.weather.endsAt;
    const type = room.weather.next;
    room.weather = createWeatherSnapshot(type, startedAt);
    broadcast(room, { type: 'weather:update', weather: room.weather });
  }
}

function setDebugWeather(room: Room, type: ReturnType<typeof createWeatherSnapshot>['type']): void {
  room.weather = createWeatherSnapshot(type, Date.now());
  broadcast(room, { type: 'weather:update', weather: room.weather });
}

async function recordCatch(room: Room, player: Player, now: number): Promise<void> {
  const candidate = player.pendingCatch;
  if (!candidate) return;
  const species = FISH_CONFIG.species.find((entry) => entry.id === candidate.species)!;
  const weightKg = candidate.weightKg;
  const isJunk = species.id === 'kasut-lama';
  const entry: CatchEntry = { id: randomUUID(), playerId: player.id, playerName: player.name, species: species.id, weightKg, rarity: species.rarity, timestamp: now, ...(isJunk ? { kind: 'junk' as const } : {}) };
  const inventoryItem: CatchRecord = { catchId: entry.id, species: entry.species, rarity: entry.rarity, weightKg: entry.weightKg, caughtAt: now, ...(isJunk ? { kind: 'junk' as const } : {}) };
  inventoryStore.add(player.id, inventoryItem);
  try {
    if (isJunk) await persistentData.recordJunk(room.id, player.name, inventoryItem);
    else await persistentData.recordCatch(room.id, player.name, entry, inventoryItem);
  } catch (error) {
    console.error('[game-data] Failed to persist catch:', error);
  }
  if (isJunk) {
    const messages = [
      'You caught an old shoe… someone’s having a bad day.',
      'Kasut Lama! The pond has a footwear section now.',
      'A shoe? At least it was a sole-ful catch.',
      'You found a boot. Its owner is probably still looking for it.',
    ];
    void sendBroadcastWebhook(
      player.name,
      `👟 ${boldWebhookText(player.name)} caught an old shoe!`,
      { event: 'shoe_caught', species: species.id },
    );
    player.pendingCatch = null;
    startReel(room, player, now);
    send(player.socket, { type: 'catch_result', entry, flags: { newPersonalBest: false, newRoomRecord: false }, personalBest: null, message: messages[Math.floor(Math.random() * messages.length)] });
    send(player.socket, { type: 'inventory_add', item: inventoryItem });
    return;
  }
  const playerKey = player.name.toLocaleLowerCase();
  const previousBest = room.personalBests.get(playerKey);
  const newPersonalBest = !previousBest || weightKg > previousBest.weightKg;
  if (newPersonalBest) room.personalBests.set(playerKey, entry);
  const previousRecord = room.leaderboard[0];
  const newRoomRecord = !previousRecord || weightKg > previousRecord.weightKg;
  room.leaderboard.push(entry);
  room.leaderboard.sort((a, b) => b.weightKg - a.weightKg || a.timestamp - b.timestamp);
  room.leaderboard = room.leaderboard.slice(0, FISH_CONFIG.leaderboard.maxEntries);

  if ((FISH_CONFIG.modifiers.protectedRarities as readonly string[]).includes(species.rarity)) player.pityMisses = 0;
  else player.pityMisses += 1;
  player.lastSpecies = species.id;
  player.pendingCatch = null;
  if (species.id === 'ikan-naga') dragonCatchCooldowns.set(player.id, now + 60 * 60 * 1000);
  room.fishingProfiles.set(playerKey, { pityMisses: player.pityMisses, lastSpecies: player.lastSpecies });
  const zScore = Math.log(weightKg / species.medianKg) / species.sigma;
  const heavy = zScore >= FISH_CONFIG.bigCatch.zScoreThreshold;
  const highRarity = (FISH_CONFIG.bigCatch.notableRarities as readonly string[]).includes(species.rarity);
  const rareOrBetter = ['rare', 'epic', 'legendary'].includes(species.rarity);
  const personalBestImproved = Boolean(previousBest && newPersonalBest);
  const roomRecordImproved = Boolean(previousRecord && newRoomRecord);
  const notable = species.id === 'ikan-bulan' ? weightKg > 150 : highRarity || heavy || newRoomRecord;
  startReel(room, player, now);
  send(player.socket, {
    type: 'catch_result', entry,
    flags: { newPersonalBest, newRoomRecord },
    personalBest: room.personalBests.get(playerKey),
  });
  send(player.socket, { type: 'inventory_add', item: inventoryItem });
  broadcast(room, { type: 'leaderboard_update', entries: room.leaderboard });
  if (weightKg >= 30 && (rareOrBetter || heavy || personalBestImproved || roomRecordImproved)) {
    const recordText = newRoomRecord
      ? ` and set a ${boldWebhookText('new room record')}`
      : newPersonalBest && previousBest
        ? ` and set a ${boldWebhookText('new personal best')}`
        : '';
    const isBigCatch = heavy || personalBestImproved || roomRecordImproved;
    const catchMessage = isBigCatch
      ? `🐟 ${boldWebhookText(player.name)} caught a ${boldWebhookText(weightKg.toFixed(2) + ' kg')} ${boldWebhookText(species.name)}${recordText}!`
      : `🎣 ${boldWebhookText(player.name)} caught a ${boldWebhookText(species.rarity)} ${boldWebhookText(species.name)} weighing ${boldWebhookText(weightKg.toFixed(2) + ' kg')}${recordText}!`;
    void sendBroadcastWebhook(player.name, catchMessage, {
      event: isBigCatch ? 'big_fish' : 'fish_catch',
      species: species.id,
      rarity: species.rarity,
      weightKg,
      personalBest: personalBestImproved,
      roomRecord: newRoomRecord,
    });
  }
  if (notable && (species.rarity === 'epic' || species.rarity === 'legendary' || newRoomRecord)) {
    const announcement = `${player.name} caught a ${weightKg.toFixed(2)} kg ${species.name}!`;
    broadcast(room, { type: 'room_announcement', message: announcement });
  }
  if (notable) {
    const catchMessage = `${player.name} caught a ${weightKg.toFixed(2)} kg ${species.name}!`;
    broadcast(room, { type: 'chat', message: { playerId: 'system', name: 'Mengai', text: catchMessage, at: now, catch: entry } });
  }
  if (notable) {
    const spectacular = (FISH_CONFIG.bigCatch.spectacularRarities as readonly string[]).includes(species.rarity) ||
      (highRarity && zScore >= FISH_CONFIG.bigCatch.spectacularZScoreThreshold);
    broadcastBigCatch(room, {
      type: 'big_catch',
      catchId: entry.id,
      playerName: player.name,
      species: species.id,
      rarity: species.rarity,
      weightKg,
      tier: spectacular ? 'spectacular' : 'notable',
      timestamp: now,
      catch: entry,
    });
  }
}

wss.on('connection', (socket) => {
  (socket as WebSocket & { _socket?: NetSocket })._socket?.setNoDelay(true);
  aliveSockets.add(socket);
  socket.on('pong', () => aliveSockets.add(socket));
  socket.on('message', async (raw) => {
    let message: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(raw.toString());
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid message');
      message = parsed as Record<string, unknown>;
    } catch {
      send(socket, { type: 'error', message: 'Invalid message.' });
      return;
    }

    if (message.type === 'ping') {
      const serverReceiveTime = Date.now();
      send(socket, { type: 'pong', id: message.id, serverReceiveTime, serverSendTime: Date.now() });
      return;
    }

    const membership = memberships.get(socket);
    if (message.type === 'join') {
      if (membership) {
        send(socket, { type: 'error', message: 'You have already joined a room.' });
        return;
      }
      const roomId = typeof message.room === 'string' ? message.room.trim() : '';
      const name = typeof message.name === 'string' ? message.name.trim() : '';
      if (!roomId || roomId.length > 24 || Object.hasOwn(Object.prototype, roomId) || roomId === 'prototype') {
        send(socket, { type: 'error', message: 'Enter a room name of 1–24 characters.' });
        return;
      }
      if (name.length < 1 || name.length > 16 || Object.hasOwn(Object.prototype, name.toLowerCase()) || name.toLowerCase() === 'prototype') {
        send(socket, { type: 'error', message: 'Name must be 1–16 characters.' });
        return;
      }
      const resumeToken = typeof message.resumeToken === 'string' ? message.resumeToken : undefined;
      if (memberships.has(socket) || socket.readyState !== WebSocket.OPEN) return;
      const result = rooms.createPlayer(roomId, name, socket, resumeToken);
      if (typeof result === 'string') {
        send(socket, { type: 'error', message: result });
        return;
      }
      const { room, player } = result;
      room.jukebox.emptySince = null;
      memberships.set(socket, { roomId, playerId: player.id });
      persistentData.hydrateRoom(room);
      const fishData = persistentData.playerFish(roomId, player.name);
      player.crocodilesSlain = fishData.crocodilesSlain;
      player.bowlingBestScore = fishData.bowlingBestScore;
      player.shop = fishData.shop;
      room.crocodileScores.set(player.id, { playerId: player.id, playerName: player.name, count: player.crocodilesSlain });
      inventoryStore.restore(player.id, fishData);
      const inventory = inventoryStore.list(player.id);
      if (player.resumeHoldingCatchId) {
        const restored = inventory.find((item) => item.catchId === player.resumeHoldingCatchId);
        player.holdingFish = restored ? heldFishRecord(restored) : null;
        player.resumeHoldingCatchId = null;
      }
      if (player.resumeHoldingPaintingId) {
        player.holdingPainting = paintingStore.get(roomId, player.name, player.resumeHoldingPaintingId);
        player.resumeHoldingPaintingId = null;
      }
      send(socket, roomSnapshot(room, player));
      send(socket, jukeboxState(room));
      send(socket, { type: 'inventory_sync', items: inventory, totalCaught: inventoryStore.totalCaught(player.id), personalBest: inventoryStore.personalBest(player.id), collection: inventoryStore.collection(player.id) });
      if (player.holdingFish) broadcast(room, { type: 'player_holding', playerId: player.id, fish: player.holdingFish }, socket);
      broadcast(room, { type: 'player_joined', player: rooms.snapshot(room).find((entry) => entry.id === player.id), serverTime: Date.now() }, socket);
      return;
    }

    const membershipForAction = memberships.get(socket);
    if (!membershipForAction) {
      send(socket, { type: 'error', message: 'Join a room first.' });
      return;
    }
    const player = rooms.getPlayer(membershipForAction.roomId, membershipForAction.playerId);
    const room = rooms.getRoom(membershipForAction.roomId);
    if (!player || !room) return;

    if (message.type === 'transport_input') {
      if (!player.transport?.mounted || typeof message.forward !== 'number' || typeof message.turn !== 'number'
        || !Number.isFinite(message.forward) || !Number.isFinite(message.turn)) return;
      player.transportInput = {
        forward: Math.max(-1, Math.min(1, message.forward)), turn: Math.max(-1, Math.min(1, message.turn)),
        boost: message.boost === true, brake: message.brake === true, at: Date.now(),
      };
      return;
    }
    if (typeof message.type === 'string' && TRANSPORT_ACTIONS.has(message.type)) {
      const error = changeTransport(room, player, message.type, typeof message.itemId === 'string' ? message.itemId : '', Date.now());
      if (error) send(socket, { type: 'notice', message: error });
      return;
    }
    if (message.type === 'transport_customize') {
      if (typeof message.itemId !== 'string' || typeof message.color !== 'number' || player.transport?.mounted) return;
      try {
        player.shop = await persistentData.customizeTransport(room.id, player.name, message.itemId, message.color, message.favourite === true);
        if (player.transport?.itemId === message.itemId) player.transport.color = message.color;
        send(socket, { type: 'shop_equip', shop: player.shop });
      } catch {
        send(socket, { type: 'shop_error', message: 'Could not save that transportation preference.' });
      }
      return;
    }
    if (player.transport?.mounted && (typeof message.type !== 'string' || !RIDING_MESSAGES.has(message.type))) {
      if (message.type !== 'move') send(socket, { type: 'notice', message: 'Dismount before using this activity.' });
      return;
    }

    const atShopStall = () => player.arenaInstanceId === null && player.bowlingInstanceId === null
      && player.islandOwnerName === null
      && Math.hypot(player.x - SHOP_CONFIG.stall.x, player.z - SHOP_CONFIG.stall.z) <= SHOP_CONFIG.stall.interactionRadius;

    if (message.type === 'shop_open') {
      if (!atShopStall()) { send(socket, { type: 'shop_error', message: 'Walk closer to the shop stall.' }); return; }
      send(socket, { type: 'shop_state', shop: persistentData.playerEconomy(room.id, player.name), config: SHOP_CONFIG, items: inventoryStore.list(player.id), fishPrices: Object.fromEntries(FISH_CONFIG.species.map((species) => [species.id, SHOP_CONFIG.baseValues[species.id] ?? 0])) });
      return;
    }

    if (message.type === 'quote_sale' || message.type === 'sell_selected') {
      if (!atShopStall()) { send(socket, { type: 'shop_error', message: 'Walk closer to the shop stall.' }); return; }
      const catchIds = message.catchIds;
      if (!Array.isArray(catchIds) || !catchIds.length || catchIds.length > 500
        || !catchIds.every((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 100)) {
        send(socket, { type: 'shop_error', message: 'Choose between 1 and 500 catches.' });
        return;
      }
      try {
        if (message.type === 'quote_sale') {
          send(socket, { type: 'sale_quote', quote: persistentData.quoteSale(room.id, player.name, catchIds) });
          return;
        }
        const { coins, scrap, balanceCoins, balanceScrap } = message;
        if (typeof coins !== 'number' || typeof scrap !== 'number' || typeof balanceCoins !== 'number' || typeof balanceScrap !== 'number') {
          send(socket, { type: 'shop_error', message: 'Review a sale quote first.' });
          return;
        }
        const { quote, shop } = await persistentData.sellSelected(room.id, player.name, { catchIds, coins, scrap, balance: { coins: balanceCoins, scrap: balanceScrap } });
        const inventory = syncShopInventory(room, player);
        player.shop = shop;
        send(socket, { type: 'shop_sale', result: { soldCount: quote.catchIds.length, gained: quote.coins }, shop, items: inventory.items });
      } catch (error) {
        send(socket, { type: 'shop_error', message: error instanceof Error && !(error as NodeJS.ErrnoException).code ? error.message : 'Could not save the sale.' });
      }
      return;
    }

    if (message.type === 'favourite_catch') {
      if (typeof message.catchId !== 'string' || typeof message.favourite !== 'boolean') return;
      try {
        player.shop = await persistentData.setFavourite(room.id, player.name, message.catchId, message.favourite);
        send(socket, { type: 'shop_equip', shop: player.shop });
      } catch {
        send(socket, { type: 'shop_error', message: 'Could not change this catch’s favourite status.' });
      }
      return;
    }

    if (message.type === 'sell_fish') {
      if (!atShopStall()) { send(socket, { type: 'shop_error', message: 'Walk closer to the shop stall.' }); return; }
      const species = typeof message.species === 'string' ? message.species : '';
      const count = message.count;
      if (count !== 'all' && (typeof count !== 'number' || !Number.isSafeInteger(count) || count <= 0)) {
        send(socket, { type: 'shop_error', message: 'Choose a positive whole number of catches.' });
        return;
      }
      try {
        const result = await persistentData.sellFish(room.id, player.name, species, count);
        const inventory = syncShopInventory(room, player);
        player.shop = inventory.shop;
        send(socket, { type: 'shop_sale', result: { soldCount: result.sold, gained: result.gained }, shop: player.shop, items: inventory.items });
      } catch (error) {
        send(socket, { type: 'shop_error', message: error instanceof Error && !(error as NodeJS.ErrnoException).code ? error.message : 'Fish could not be sold.' });
      }
      return;
    }

    if (message.type === 'sell_trophy') {
      if (!atShopStall()) { send(socket, { type: 'shop_error', message: 'Walk closer to the shop stall.' }); return; }
      const encounterId = typeof message.encounterId === 'string' ? message.encounterId : '';
      try {
        const shop = await persistentData.sellTrophy(room.id, player.name, encounterId);
        if (!shop) { send(socket, { type: 'shop_error', message: 'Buaya Trophy is no longer available.' }); return; }
        player.shop = shop;
        send(socket, { type: 'trophy_sold', shop, gained: SHOP_CONFIG.trophyValue });
      } catch {
        send(socket, { type: 'shop_error', message: 'Could not save the trophy sale. Please try again.' });
      }
      return;
    }

    if (message.type === 'buy_item') {
      if (!atShopStall()) { send(socket, { type: 'shop_error', message: 'Walk closer to the shop stall.' }); return; }
      const itemId = typeof message.itemId === 'string' ? message.itemId : '';
      try {
        const result = await persistentData.buyItem(room.id, player.name, itemId);
        if (!result.ok) { send(socket, { type: 'shop_error', message: result.reason ?? 'Purchase rejected.' }); return; }
        const inventory = syncShopInventory(room, player);
        player.shop = result.shop;
        send(socket, { type: 'shop_purchase', shop: result.shop, items: inventory.items });
      } catch {
        send(socket, { type: 'shop_error', message: 'Could not save the purchase. Please try again.' });
      }
      return;
    }

    if (message.type === 'equip') {
      const slot = SHOP_SLOTS.find((entry) => entry === message.slot);
      const itemId = message.itemId;
      if (!slot || (itemId !== null && typeof itemId !== 'string')) { send(socket, { type: 'shop_error', message: 'Choose a valid equipment slot and item.' }); return; }
      try {
        const result = await persistentData.equipItem(room.id, player.name, slot, itemId);
        if (!result.ok) { send(socket, { type: 'shop_error', message: result.reason ?? 'Equipment rejected.' }); return; }
        player.shop = result.shop;
        if (slot === 'chair' && !itemId) player.chairSeated = false;
        broadcast(room, { type: 'equipment_changed', playerId: player.id, equipped: player.shop.equipped, chairSeated: player.chairSeated });
        send(socket, { type: 'shop_equip', shop: result.shop });
      } catch {
        send(socket, { type: 'shop_error', message: 'Could not save that equipment change.' });
      }
      return;
    }

    if (message.type === 'shop_pin') {
      try {
        player.shop = await persistentData.pinItem(room.id, player.name, typeof message.itemId === 'string' ? message.itemId : null);
        send(socket, { type: 'shop_state', shop: player.shop, config: SHOP_CONFIG, items: inventoryStore.list(player.id) });
      } catch {
        send(socket, { type: 'shop_error', message: 'Could not save that shopping goal.' });
      }
      return;
    }

    if (message.type === 'shop_toggle_chair') {
      const chair = SHOP_CONFIG.items.find((item) => item.id === player.shop.equipped.chair && item.slot === 'chair');
      if (!player.chairSeated && (!chair || !player.shop.ownedItems.includes(chair.id) || player.fishing !== 'idle'
        || player.carryingStoneId || player.seatedSeatId || player.ferrisSeatIndex !== null || player.bowlingInstanceId || player.arenaInstanceId || player.inPhotobooth)) {
        send(socket, { type: 'shop_error', message: 'Equip a chair and stand on clear ground to sit.' });
        return;
      }
      player.chairSeated = !player.chairSeated;
      broadcast(room, { type: 'equipment_changed', playerId: player.id, equipped: player.shop.equipped, chairSeated: player.chairSeated });
      send(socket, { type: 'shop_chair', seated: player.chairSeated, shop: player.shop });
      return;
    }

    if (message.type === 'seat:sit') {
      const seatId = typeof message.seatId === 'string' ? message.seatId : '';
      const seat = THEATER_SEATS.find((entry) => entry.id === seatId);
      if (!seat || player.seatedSeatId || player.arenaInstanceId || player.bowlingInstanceId || player.inHouse || player.inPhotobooth || player.fishing !== 'idle' || player.carryingStoneId) return;
      const distance = Math.hypot(player.x - seat.x, player.z - seat.z);
      if (distance > THEATER_SEAT_INTERACTION_RADIUS || room.seatOccupancy.has(seatId)) return;
      player.seatedSeatId = seatId;
      player.x = seat.x;
      player.z = seat.z;
      player.facing = seat.rotationY;
      player.moving = false;
      player.velocityX = 0;
      player.velocityZ = 0;
      player.lastMoveAt = Date.now();
      room.seatOccupancy.set(seatId, player.id);
      broadcastSeatOccupancy(room);
      return;
    }

    if (message.type === 'seat:stand') {
      if (rooms.releaseSeat(room, player.id)) {
        player.moving = false;
        player.velocityX = 0;
        player.velocityZ = 0;
        player.lastMoveAt = Date.now();
        broadcastSeatOccupancy(room);
      }
      return;
    }

    if (message.type === 'theater:start') {
      const mode = message.mode;
      if ((mode !== 'screen' && mode !== 'pdf') || player.arenaInstanceId || player.bowlingInstanceId || room.theater.mode !== 'none') {
        send(socket, { type: 'theater:error', message: room.theater.mode !== 'none' ? `${room.theater.presenterName ?? 'Someone'} is already presenting.` : 'You cannot start presenting right now.' });
        return;
      }
      room.theater = { currentPresenterId: player.id, presenterName: player.name, mode, pdfUrl: null, currentPage: 1, freeBrowse: false };
      broadcast(room, { type: 'theater:state', state: { ...room.theater } });
      return;
    }

    if (message.type === 'theater:stop') {
      if (room.theater.currentPresenterId !== player.id) {
        send(socket, { type: 'theater:error', message: 'Only the current presenter can stop the presentation.' });
        return;
      }
      clearTheater(room);
      return;
    }

    if (message.type === 'theater:file') {
      const pdfUrl = typeof message.pdfUrl === 'string' ? message.pdfUrl : '';
      const fileId = /^\/api\/theater\/files\/([0-9a-f-]{36})\.pdf$/i.exec(pdfUrl)?.[1];
      if (room.theater.currentPresenterId !== player.id || room.theater.mode !== 'pdf' || !fileId) {
        send(socket, { type: 'theater:error', message: 'The PDF could not be attached to this presentation.' });
        return;
      }
      try { await stat(join(THEATER_DIR, `${fileId}.pdf`)); }
      catch { send(socket, { type: 'theater:error', message: 'The uploaded PDF is no longer available.' }); return; }
      const previousPdfUrl = room.theater.pdfUrl;
      room.theater.pdfUrl = pdfUrl;
      room.theater.currentPage = 1;
      if (previousPdfUrl && previousPdfUrl !== pdfUrl) {
        const previousId = /\/api\/theater\/files\/([0-9a-f-]{36})\.pdf$/i.exec(previousPdfUrl)?.[1];
        if (previousId) void rm(join(THEATER_DIR, `${previousId}.pdf`), { force: true });
      }
      broadcast(room, { type: 'theater:state', state: { ...room.theater } });
      return;
    }

    if (message.type === 'theater:page') {
      if (room.theater.currentPresenterId !== player.id || room.theater.mode !== 'pdf') {
        send(socket, { type: 'theater:error', message: 'Only the PDF presenter can change pages.' });
        return;
      }
      const page = Number(message.currentPage);
      if (!Number.isSafeInteger(page) || page < 1 || page > 10_000) return;
      room.theater.currentPage = page;
      broadcast(room, { type: 'theater:state', state: { ...room.theater } });
      return;
    }

    if (message.type === 'theater:freeBrowse') {
      if (room.theater.currentPresenterId !== player.id || room.theater.mode !== 'pdf') {
        send(socket, { type: 'theater:error', message: 'Only the PDF presenter can change free browse.' });
        return;
      }
      room.theater.freeBrowse = Boolean(message.freeBrowse);
      broadcast(room, { type: 'theater:state', state: { ...room.theater } });
      return;
    }

    if (message.type === 'theater:signal') {
      const targetId = typeof message.targetId === 'string' ? message.targetId : '';
      const signalType = message.signalType;
      const target = room.players.get(targetId);
      const isPresenter = room.theater.currentPresenterId === player.id;
      const directionIsValid = (signalType === 'viewer' && !isPresenter && targetId === room.theater.currentPresenterId)
        || (signalType === 'offer' && isPresenter)
        || (signalType === 'answer' && !isPresenter && targetId === room.theater.currentPresenterId)
        || (signalType === 'ice' && (isPresenter ? targetId !== player.id : targetId === room.theater.currentPresenterId));
      if (room.theater.mode !== 'screen' || !target || target.disconnectedAt !== null || !directionIsValid) return;
      if (signalType === 'offer' && targetId === room.theater.currentPresenterId) return;
      send(target.socket, { type: 'theater:signal', fromId: player.id, signalType, payload: message.payload });
      return;
    }

    if (message.type === 'arenaPartyCreate') {
      if (player.arenaInstanceId || player.bowlingInstanceId || player.inHouse || player.inPhotobooth || player.fishing !== 'idle') {
        send(socket, { type: 'notice', message: 'Finish your current activity before forming an arena party.' });
        return;
      }
      const portalDistance = Math.hypot(player.x - WORLD_CONFIG.crocodilePortal.x, player.z - WORLD_CONFIG.crocodilePortal.z);
      if (portalDistance > WORLD_CONFIG.crocodilePortal.useRadius) {
        send(socket, { type: 'notice', message: 'Walk closer to the portal to start an arena party.' });
        return;
      }
      const existingPartyId = playerArenaParties.get(player.id);
      const existingParty = existingPartyId ? arenaParties.get(existingPartyId) : undefined;
      if (existingParty) {
        send(socket, arenaPartyState(room, existingParty));
        return;
      }
      clearArenaInvites(room, player.id);
      const party: ArenaParty = { id: randomUUID(), roomId: room.id, leaderId: player.id, memberIds: [player.id], invitedIds: new Set() };
      arenaParties.set(party.id, party);
      playerArenaParties.set(player.id, party.id);
      send(socket, arenaPartyState(room, party));
      return;
    }

    if (message.type === 'arenaPartyInvite') {
      const partyId = playerArenaParties.get(player.id);
      const party = partyId ? arenaParties.get(partyId) : undefined;
      const targetId = typeof message.playerId === 'string' ? message.playerId : '';
      const target = room.players.get(targetId);
      if (!party || party.leaderId !== player.id) {
        send(socket, { type: 'notice', message: 'Only the party leader can invite players.' });
        return;
      }
      if (!target || targetId === player.id || target.disconnectedAt !== null || target.arenaInstanceId || target.bowlingInstanceId || playerArenaParties.has(targetId) || playerBowlingParties.has(targetId)) {
        send(socket, { type: 'notice', message: 'That player is unavailable to join this party.' });
        return;
      }
      if (!party.invitedIds.has(targetId)) {
        party.invitedIds.add(targetId);
        send(target.socket, { type: 'arenaPartyInvite', partyId: party.id, leaderId: player.id, leaderName: player.name });
        broadcastArenaParty(room, party);
      }
      return;
    }

    if (message.type === 'arenaPartyRespond') {
      const partyId = typeof message.partyId === 'string' ? message.partyId : '';
      const party = arenaParties.get(partyId);
      if (!party || party.roomId !== room.id || !party.invitedIds.has(player.id)) return;
      party.invitedIds.delete(player.id);
      if (message.accept === true && !player.arenaInstanceId && !player.bowlingInstanceId && !playerArenaParties.has(player.id) && !playerBowlingParties.has(player.id) && player.disconnectedAt === null) {
        party.memberIds.push(player.id);
        playerArenaParties.set(player.id, party.id);
        clearArenaInvites(room, player.id);
        broadcastArenaParty(room, party);
      } else {
        send(socket, { type: 'arenaPartyClosed', partyId: party.id, reason: 'declined' });
        broadcastArenaParty(room, party);
      }
      return;
    }

    if (message.type === 'arenaPartyLeave') {
      const partyId = playerArenaParties.get(player.id);
      const party = partyId ? arenaParties.get(partyId) : undefined;
      if (!party) return;
      if (party.leaderId === player.id) closeArenaParty(room, party, 'cancelled');
      else {
        removeArenaPartyMember(room, party, player.id);
        send(socket, { type: 'arenaPartyClosed', partyId: party.id, reason: 'left' });
      }
      return;
    }

    if (message.type === 'arenaPartyStart') {
      const partyId = playerArenaParties.get(player.id);
      const party = partyId ? arenaParties.get(partyId) : undefined;
      if (!party || party.leaderId !== player.id) {
        send(socket, { type: 'notice', message: 'Only the party leader can start the arena.' });
        return;
      }
      if (!startArenaParty(room, party, Date.now())) {
        send(socket, { type: 'notice', message: 'The leader must be at the portal and every party member must be available.' });
      }
      return;
    }

    if (message.type === 'portalEnter') {
      send(socket, { type: 'notice', message: 'Create a party at the portal, invite your room, then start the fight together.' });
      return;
    }

    if (message.type === 'arenaMove') {
      const reference = player.arenaInstanceId ? arenaInstances.get(player.arenaInstanceId) : undefined;
      if (!reference) return;
      const accepted = moveArenaPlayer(reference.arena, player.id, Number(message.x), Number(message.z), Number(message.facing), Date.now());
      if (!accepted) sendArenaSnapshot(player, reference.arena);
      return;
    }

    if (message.type === 'arenaStoneAction') {
      const reference = player.arenaInstanceId ? arenaInstances.get(player.arenaInstanceId) : undefined;
      if (!reference) return;
      const result = arenaStoneAction(reference.arena, player.id, Date.now());
      if (result === 'empty') send(socket, { type: 'notice', message: 'Get a stone from the pile before throwing.' });
      else if (result === 'full') send(socket, { type: 'notice', message: 'You can carry up to five stones.' });
      sendArenaSnapshot(player, reference.arena);
      return;
    }

    if (message.type === 'arenaLeave') {
      const reference = player.arenaInstanceId ? arenaInstances.get(player.arenaInstanceId) : undefined;
      if (!reference) return;
      const participant = reference.arena.players.find((entry) => entry.playerId === player.id);
      const atExit = participant && Math.hypot(participant.x - ARENA_CONFIG.exitPortal.x, participant.z - ARENA_CONFIG.exitPortal.z) <= ARENA_CONFIG.exitPortal.useRadius;
      if (reference.arena.state !== 'victory' && !atExit) {
        send(socket, { type: 'notice', message: 'Walk to the exit portal to leave the arena.' });
        return;
      }
      leaveArena(room, player, Date.now());
      return;
    }

    if (message.type === 'arenaRestart') {
      const reference = player.arenaInstanceId ? arenaInstances.get(player.arenaInstanceId) : undefined;
      if (!reference || reference.arena.state !== 'victory') return;
      const now = Date.now();
      restartCrocodileArena(reference.arena, now);
      const snapshot = arenaSnapshot(reference.arena, now);
      for (const participant of reference.arena.players) {
        const member = room.players.get(participant.playerId);
        if (member?.disconnectedAt === null) send(member.socket, { type: 'portalEnter', arena: snapshot });
      }
      return;
    }

    if (message.type === 'bowlingStartSolo') {
      if (player.arenaInstanceId || player.bowlingInstanceId || player.inHouse || player.inPhotobooth || player.fishing !== 'idle' || player.seatedSeatId || player.ferrisSeatIndex !== null || room.theater.currentPresenterId === player.id) {
        send(socket, { type: 'notice', message: 'Finish your current activity before bowling.' });
        return;
      }
      if (playerBowlingParties.has(player.id) || playerArenaParties.has(player.id)) {
        send(socket, { type: 'notice', message: 'Leave your current party before playing solo.' });
        return;
      }
      if (Math.hypot(player.x - WORLD_CONFIG.bowlingAlley.x, player.z - WORLD_CONFIG.bowlingAlley.z) > WORLD_CONFIG.bowlingAlley.useRadius) {
        send(socket, { type: 'notice', message: 'Walk to the bowling alley to play.' });
        return;
      }
      if (!startBowlingGame(room, [player], Date.now(), true)) send(socket, { type: 'notice', message: 'The bowling lane is not ready yet.' });
      return;
    }

    if (message.type === 'bowlingPartyCreate') {
      if (player.arenaInstanceId || player.bowlingInstanceId || player.inHouse || player.inPhotobooth || player.fishing !== 'idle' || player.seatedSeatId || player.ferrisSeatIndex !== null || room.theater.currentPresenterId === player.id) {
        send(socket, { type: 'notice', message: 'Finish your current activity before forming a bowling party.' });
        return;
      }
      if (playerArenaParties.has(player.id)) {
        send(socket, { type: 'notice', message: 'Leave your arena party before forming a bowling party.' });
        return;
      }
      if (Math.hypot(player.x - WORLD_CONFIG.bowlingAlley.x, player.z - WORLD_CONFIG.bowlingAlley.z) > WORLD_CONFIG.bowlingAlley.useRadius) {
        send(socket, { type: 'notice', message: 'Walk to the bowling alley to start a party.' });
        return;
      }
      const existingPartyId = playerBowlingParties.get(player.id);
      const existingParty = existingPartyId ? bowlingParties.get(existingPartyId) : undefined;
      if (existingParty) {
        send(socket, bowlingPartyState(room, existingParty));
        return;
      }
      clearBowlingInvites(room, player.id);
      const party: BowlingParty = { id: randomUUID(), roomId: room.id, leaderId: player.id, memberIds: [player.id], invitedIds: new Set() };
      bowlingParties.set(party.id, party);
      playerBowlingParties.set(player.id, party.id);
      send(socket, bowlingPartyState(room, party));
      return;
    }

    if (message.type === 'bowlingPartyInvite') {
      const partyId = playerBowlingParties.get(player.id);
      const party = partyId ? bowlingParties.get(partyId) : undefined;
      const targetId = typeof message.playerId === 'string' ? message.playerId : '';
      const target = room.players.get(targetId);
      if (!party || party.leaderId !== player.id) {
        send(socket, { type: 'notice', message: 'Only the bowling party leader can invite players.' });
        return;
      }
      if (party.memberIds.length >= BOWLING_CONFIG.maxPlayers) {
        send(socket, { type: 'notice', message: `Bowling parties allow up to ${BOWLING_CONFIG.maxPlayers} players.` });
        return;
      }
      if (!target || targetId === player.id || target.disconnectedAt !== null || target.arenaInstanceId || target.bowlingInstanceId || playerBowlingParties.has(targetId) || playerArenaParties.has(targetId)) {
        send(socket, { type: 'notice', message: 'That player is unavailable to join this party.' });
        return;
      }
      if (!party.invitedIds.has(targetId)) {
        party.invitedIds.add(targetId);
        send(target.socket, { type: 'bowlingPartyInvite', partyId: party.id, leaderId: player.id, leaderName: player.name });
        broadcastBowlingParty(room, party);
      }
      return;
    }

    if (message.type === 'bowlingPartyRespond') {
      const partyId = typeof message.partyId === 'string' ? message.partyId : '';
      const party = bowlingParties.get(partyId);
      if (!party || party.roomId !== room.id || !party.invitedIds.has(player.id)) return;
      party.invitedIds.delete(player.id);
      if (message.accept === true && !player.arenaInstanceId && !player.bowlingInstanceId && !playerArenaParties.has(player.id) &&
          !playerBowlingParties.has(player.id) && player.disconnectedAt === null && party.memberIds.length < BOWLING_CONFIG.maxPlayers) {
        party.memberIds.push(player.id);
        playerBowlingParties.set(player.id, party.id);
        clearBowlingInvites(room, player.id);
        broadcastBowlingParty(room, party);
      } else if (message.accept === true) {
        send(socket, { type: 'notice', message: 'That bowling party is already full.' });
        broadcastBowlingParty(room, party);
      } else {
        send(socket, { type: 'bowlingPartyClosed', partyId: party.id, reason: 'declined' });
        broadcastBowlingParty(room, party);
      }
      return;
    }

    if (message.type === 'bowlingPartyLeave') {
      const partyId = playerBowlingParties.get(player.id);
      const party = partyId ? bowlingParties.get(partyId) : undefined;
      if (!party) return;
      if (party.leaderId === player.id) closeBowlingParty(room, party, 'cancelled');
      else {
        removeBowlingPartyMember(room, party, player.id);
        send(socket, { type: 'bowlingPartyClosed', partyId: party.id, reason: 'left' });
      }
      return;
    }

    if (message.type === 'bowlingPartyStart') {
      const partyId = playerBowlingParties.get(player.id);
      const party = partyId ? bowlingParties.get(partyId) : undefined;
      if (!party || party.leaderId !== player.id) {
        send(socket, { type: 'notice', message: 'Only the bowling party leader can start the game.' });
        return;
      }
      if (party.memberIds.length < 2) {
        send(socket, { type: 'notice', message: 'Invite at least one more player, or choose Play Solo.' });
        return;
      }
      if (party.memberIds.length > BOWLING_CONFIG.maxPlayers) {
        send(socket, { type: 'notice', message: `Bowling parties allow up to ${BOWLING_CONFIG.maxPlayers} players.` });
        return;
      }
      if (Math.hypot(player.x - WORLD_CONFIG.bowlingAlley.x, player.z - WORLD_CONFIG.bowlingAlley.z) > WORLD_CONFIG.bowlingAlley.useRadius) {
        send(socket, { type: 'notice', message: 'The leader must be at the bowling alley to start.' });
        return;
      }
      const members = party.memberIds.map((id) => room.players.get(id)).filter((member): member is Player => Boolean(member));
      if (members.length !== party.memberIds.length || !startBowlingGame(room, members, Date.now(), false)) {
        send(socket, { type: 'notice', message: 'Every party member must be available to bowl.' });
        return;
      }
      closeBowlingParty(room, party, 'started');
      return;
    }

    if (message.type === 'bowlingThrow') {
      const reference = player.bowlingInstanceId ? bowlingGames.get(player.bowlingInstanceId) : undefined;
      if (!reference) return;
      const result = reference.game.submitThrow(player.id, Number(message.aim), Number(message.power), Date.now());
      if (result === 'invalid') send(socket, { type: 'notice', message: 'That throw input was invalid.' });
      else if (result !== 'ok') sendBowlingSnapshot(player, reference.game);
      return;
    }

    if (message.type === 'bowlingLeave') {
      if (player.bowlingInstanceId) leaveBowling(room, player, Date.now(), 'left');
      else {
        const partyId = playerBowlingParties.get(player.id);
        const party = partyId ? bowlingParties.get(partyId) : undefined;
        if (party) {
          if (party.leaderId === player.id) closeBowlingParty(room, party, 'cancelled');
          else {
            removeBowlingPartyMember(room, party, player.id);
            send(socket, { type: 'bowlingPartyClosed', partyId: party.id, reason: 'left' });
          }
        }
      }
      return;
    }

    if (message.type === 'bowlingPlayAgain') {
      const reference = player.bowlingInstanceId ? bowlingGames.get(player.bowlingInstanceId) : undefined;
      if (!reference || reference.game.phase !== 'game_over' || !reference.game.restart(Date.now())) return;
      broadcastBowlingSnapshot(room, reference.game, Date.now());
      return;
    }

    if (message.type === 'houseEnter') {
      if (player.inHouse || player.inGarage || player.transport?.mounted || player.arenaInstanceId || player.bowlingInstanceId || player.inPhotobooth || player.fishing !== 'idle'
        || player.seatedSeatId || player.ferrisSeatIndex !== null || room.theater.currentPresenterId === player.id) {
        send(socket, { type: 'notice', message: 'Finish your current activity before entering the house.' });
        return;
      }
      const door = getHouseDoorWorldPosition();
      const distance = Math.hypot(player.x - door.x, player.z - door.z);
      if (distance > WORLD_CONFIG.house.useRadius) {
        send(socket, { type: 'notice', message: 'Walk closer to the house door to go inside.' });
        return;
      }
      const now = Date.now();
      dropPlayerStone(room, player);
      player.houseReturnPosition = { x: door.x, z: door.z, facing: door.outwardFacing };
      player.inHouse = true;
      player.houseSeatId = null;
      player.x = HOUSE_CONFIG.spawn.x;
      player.z = HOUSE_CONFIG.spawn.z;
      player.facing = HOUSE_CONFIG.spawn.facing;
      player.moving = false;
      player.velocityX = 0;
      player.velocityZ = 0;
      player.lastMoveAt = now;
      broadcast(room, { type: 'player_left', playerId: player.id }, socket);
      const snapshot = houseSnapshot(room, now);
      send(socket, { type: 'houseEnter', house: snapshot });
      broadcastHouseSnapshot(room, now, socket);
      return;
    }

    if (message.type === 'houseMove') {
      if (!player.inHouse) return;
      const now = Date.now();
      const nextX = Number(message.x);
      const nextZ = Number(message.z);
      const nextFacing = Number(message.facing);
      const elapsed = Math.max(0, Math.min((now - player.lastMoveAt) / 1000, 0.5));
      const maxDist = HOUSE_CONFIG.playerMoveSpeed * elapsed * 1.45 + HOUSE_CONFIG.playerMoveSlack;
      const valid = Number.isFinite(nextX) && Number.isFinite(nextZ) && Number.isFinite(nextFacing)
        && isInsideHouseBounds(nextX, nextZ, room.houseMiddlePartitionOpen, room.houseToiletDoorOpen)
        && Math.hypot(nextX - player.x, nextZ - player.z) <= maxDist;
      if (!valid) {
        send(socket, { type: 'houseState', house: houseSnapshot(room, now) });
        return;
      }
      player.x = nextX;
      player.z = nextZ;
      player.facing = normalizeRotation(nextFacing);
      player.moving = Boolean(message.moving);
      if (player.houseSeatId && Math.hypot(nextX - player.x, nextZ - player.z) >= 0 && player.moving) {
        player.houseSeatId = null;
      }
      player.lastMoveAt = now;
      return;
    }

    if (message.type === 'houseSit') {
      if (!player.inHouse) return;
      const seatId = typeof message.seatId === 'string' ? message.seatId : '';
      const seat = getHouseSeat(seatId);
      if (!seat) return;
      const occupied = [...room.players.values()].some(
        (entry) => entry.id !== player.id && entry.inHouse && entry.disconnectedAt === null && entry.houseSeatId === seat.id,
      );
      if (occupied) {
        send(socket, { type: 'notice', message: 'Someone is already sitting in that chair.' });
        return;
      }
      if (Math.hypot(player.x - seat.x, player.z - seat.z) > HOUSE_SEAT_USE_RADIUS + 0.7) return;
      player.houseSeatId = seat.id;
      player.x = seat.x;
      player.z = seat.z;
      player.facing = seat.facing;
      player.moving = false;
      player.lastMoveAt = Date.now();
      broadcastHouseSnapshot(room, player.lastMoveAt);
      return;
    }

    if (message.type === 'houseStand') {
      if (!player.inHouse || !player.houseSeatId) return;
      player.houseSeatId = null;
      player.moving = false;
      player.lastMoveAt = Date.now();
      broadcastHouseSnapshot(room, player.lastMoveAt);
      return;
    }

    if (message.type === 'houseTogglePartition') {
      if (!player.inHouse) return;
      if (!isNearMiddlePartition(player.x, player.z)) return;
      room.houseMiddlePartitionOpen = !room.houseMiddlePartitionOpen;
      broadcastHouseSnapshot(room, Date.now());
      return;
    }

    if (message.type === 'housePickupCard') {
      if (!player.inHouse || player.hasHouseAccessCard) return;
      if (!isNearAccessCardSpot(player.x, player.z)) return;
      player.hasHouseAccessCard = true;
      broadcastHouseSnapshot(room, Date.now());
      send(socket, { type: 'notice', message: 'Picked up Staff Access Card! Tap E at security doors or exit.' });
      return;
    }

    if (message.type === 'houseToggleToiletDoor') {
      if (!player.inHouse) return;
      if (!isNearToiletDoor(player.x, player.z)) return;
      if (!player.hasHouseAccessCard) {
        send(socket, { type: 'notice', message: 'Access Card required! Grab one near the main entrance.' });
        return;
      }
      room.houseToiletDoorOpen = !room.houseToiletDoorOpen;
      broadcastHouseSnapshot(room, Date.now());
      return;
    }

    if (message.type === 'houseLeave') {
      flappyRuns.delete(socket);
      if (!player.inHouse) return;
      if (message.fromDoor === true && !player.hasHouseAccessCard) {
        send(socket, { type: 'notice', message: 'Access Card required to exit through the door! Grab one right beside the entrance.' });
        return;
      }
      leaveHouse(room, player, Date.now());
      return;
    }

    if (message.type === 'garageEnter') {
      if (player.inGarage || player.inHouse || player.transport?.mounted || player.arenaInstanceId || player.bowlingInstanceId || player.inPhotobooth || player.fishing !== 'idle'
        || player.seatedSeatId || player.ferrisSeatIndex !== null || room.theater.currentPresenterId === player.id) {
        send(socket, { type: 'notice', message: 'Finish your current activity before entering the Mini Car Garage.' });
        return;
      }
      const door = getGarageDoorWorldPosition();
      const distance = Math.hypot(player.x - door.x, player.z - door.z);
      if (distance > WORLD_CONFIG.garage.useRadius) {
        send(socket, { type: 'notice', message: 'Walk closer to the Mini Car Garage entrance.' });
        return;
      }
      const now = Date.now();
      dropPlayerStone(room, player);
      if (room.sepangRace.status === 'finished' || room.sepangRace.racers.size === 0) {
        room.sepangRace.status = 'waiting';
        room.sepangRace.countdownEndsAt = 0;
        room.sepangRace.raceStartedAt = 0;
        room.sepangRace.bots.clear();
        room.sepangRace.hazards = [];
        room.sepangRace.racers.clear();
      }
      const usedSlots = new Set([...room.sepangRace.racers.values()].map((r) => r.gridSlot));
      let gridSlot = 0;
      while (usedSlots.has(gridSlot) && gridSlot < SEPANG_CONFIG.maxRacers) gridSlot++;
      const pose = getSepangGridSlotPose(gridSlot);
      player.garageReturnPosition = { x: door.x, z: door.z, facing: door.outwardFacing };
      player.inGarage = true;
      player.inGarageCircuit = true;
      player.garageCircuitReturnPosition = null;
      player.x = pose.x;
      player.z = pose.z;
      player.facing = pose.facing;
      player.garageSpeed = 0;
      player.garageSteering = 0;
      player.garageBoostUntil = 0;
      player.garageSpinUntil = 0;
      player.garageSlowUntil = 0;
      player.moving = false;
      player.velocityX = 0;
      player.velocityZ = 0;
      player.lastMoveAt = now;
      if (room.sepangRace.status === 'waiting' && room.sepangRace.racers.size < SEPANG_CONFIG.maxRacers) {
        room.sepangRace.racers.set(player.id, {
          playerId: player.id,
          gridSlot,
          lap: 0,
          checkpoint: 0,
          progress: 0,
          finished: false,
          finishTimeMs: null,
          lapStartedAt: now,
          bestLapMs: null,
          heldItem: null,
          shieldUntil: 0,
        });
      }
      broadcast(room, { type: 'player_left', playerId: player.id }, socket);
      const snapshot = garageSnapshot(room, now, true);
      send(socket, { type: 'garageEnter', garage: snapshot });
      broadcastGarageSnapshot(room, now, socket);
      return;
    }

    if (message.type === 'garageMove') {
      if (!player.inGarage) return;
      const now = Date.now();
      if (player.inGarageCircuit && room.sepangRace.status === 'countdown') {
        send(socket, { type: 'garageState', garage: garageSnapshot(room, now, true) });
        return;
      }
      const nextX = Number(message.x);
      const nextZ = Number(message.z);
      const nextFacing = Number(message.facing);
      const nextSpeed = Number(message.speed);
      const nextSteering = Number(message.steering);
      const elapsed = Math.max(0, Math.min((now - player.lastMoveAt) / 1000, 0.5));
      const topAllowedSpeed = player.inGarageCircuit ? 72 : 36;
      const maxDist = topAllowedSpeed * elapsed * 1.35 + 4.5;
      const racerInCircuit = player.inGarageCircuit ? room.sepangRace.racers.get(player.id) : undefined;
      const freeRoam = player.inGarageCircuit && (room.sepangRace.status === 'finished' || Boolean(racerInCircuit?.finished));
      const inBounds = player.inGarageCircuit
        ? (freeRoam ? isInsideSepangStadiumBounds(nextX, nextZ) : isInsideSepangBounds(nextX, nextZ))
        : isInsideGarageWorld(nextX, nextZ, GARAGE_CONFIG.car.collisionRadius);
      const valid = Number.isFinite(nextX) && Number.isFinite(nextZ) && Number.isFinite(nextFacing)
        && Number.isFinite(nextSpeed) && Math.abs(nextSpeed) <= topAllowedSpeed
        && inBounds
        && Math.hypot(nextX - player.x, nextZ - player.z) <= maxDist;
      if (!valid) {
        send(socket, { type: 'garageState', garage: garageSnapshot(room, now, player.inGarageCircuit) });
        return;
      }
      player.x = nextX;
      player.z = nextZ;
      player.facing = normalizeRotation(nextFacing);
      player.garageSpeed = nextSpeed;
      player.garageSteering = Number.isFinite(nextSteering) ? Math.max(-1, Math.min(1, nextSteering)) : 0;
      player.garageBoostUntil = message.boosting ? Math.max(player.garageBoostUntil, now + 200) : player.garageBoostUntil;
      player.moving = Math.abs(nextSpeed) > 0.05;
      player.lastMoveAt = now;

      if (player.inGarageCircuit && room.sepangRace.status === 'racing') {
        const racer = room.sepangRace.racers.get(player.id);
        if (racer && !racer.finished) {
          const prevLap = racer.lap;
          const nextProg = advanceSepangProgress(racer, player.x, player.z, room.sepangRace.raceStartedAt, now, room.sepangRace.totalLaps);
          racer.lap = nextProg.lap;
          racer.checkpoint = nextProg.checkpoint;
          racer.progress = nextProg.progress;
          racer.finished = nextProg.finished;
          racer.finishTimeMs = nextProg.finishTimeMs;

          // Best Lap, Fastest Lap & Room Track Record
          if (racer.lap > prevLap) {
            const lapMs = Math.max(1000, now - racer.lapStartedAt);
            racer.lapStartedAt = now;
            if (racer.bestLapMs === null || lapMs < racer.bestLapMs) {
              racer.bestLapMs = lapMs;
            }
            if (!room.sepangRace.fastestLap || lapMs < room.sepangRace.fastestLap.lapMs) {
              room.sepangRace.fastestLap = { playerName: player.name, lapMs };
            }
            if (!room.sepangRace.trackRecord || lapMs < room.sepangRace.trackRecord.lapMs) {
              room.sepangRace.trackRecord = { playerName: player.name, lapMs };
            }
          }

          if (racer.finished) {
            const rankNow = [...room.sepangRace.racers.values(), ...room.sepangRace.bots.values()]
              .filter((r) => r.finished).length;
            const coinsReward = rankNow === 1 ? 50 : rankNow === 2 ? 30 : rankNow === 3 ? 15 : 10;
            void persistentData.recordSepangReward(room.id, player.name, coinsReward).then((updatedShop) => {
              if (!updatedShop) return;
              player.shop = updatedShop;
              send(socket, { type: 'shop_state', shop: updatedShop, items: inventoryStore.list(player.id) });
              send(socket, { type: 'notice', message: `🏁 Finished #${rankNow}! Earned +${coinsReward} coins!` });
            });
          }

          // Mystery Item Box Pickup
          if (!racer.heldItem) {
            for (const box of room.sepangRace.itemBoxes) {
              if (now >= box.respawnAt && Math.hypot(player.x - box.x, player.z - box.z) <= 4.2) {
                box.respawnAt = now + 6000;
                racer.heldItem = SEPANG_ITEMS[Math.floor(Math.random() * SEPANG_ITEMS.length)];
                break;
              }
            }
          }

          // Oil Slick Hazard Collision
          if (now >= racer.shieldUntil) {
            for (let hi = room.sepangRace.hazards.length - 1; hi >= 0; hi--) {
              const hazard = room.sepangRace.hazards[hi];
              if (now >= hazard.expiresAt) {
                room.sepangRace.hazards.splice(hi, 1);
                continue;
              }
              if (hazard.ownerId !== player.id && Math.hypot(player.x - hazard.x, player.z - hazard.z) <= 3.2) {
                player.garageSpinUntil = now + 950;
                room.sepangRace.hazards.splice(hi, 1);
                break;
              }
            }
          }

          if ([...room.sepangRace.racers.values()].every((entry) => entry.finished)) {
            room.sepangRace.status = 'finished';
            broadcastGarageSnapshot(room, now);
          }
        }
      }
      return;
    }

    if (message.type === 'garageCircuitUseItem') {
      if (!player.inGarage || !player.inGarageCircuit || room.sepangRace.status !== 'racing') return;
      const racer = room.sepangRace.racers.get(player.id);
      if (!racer || !racer.heldItem || racer.finished) return;
      const now = Date.now();
      const item = racer.heldItem;
      racer.heldItem = null;

      if (item === 'nitro') {
        player.garageBoostUntil = Math.max(player.garageBoostUntil, now + 2200);
      } else if (item === 'shield') {
        racer.shieldUntil = now + 6000;
      } else if (item === 'oil') {
        room.sepangRace.hazards.push({
          id: `oil-${now}-${Math.random().toString(36).slice(2, 6)}`,
          x: player.x - Math.sin(player.facing) * 3.5,
          z: player.z - Math.cos(player.facing) * 3.5,
          ownerId: player.id,
          expiresAt: now + 25_000,
        });
      } else if (item === 'shockwave') {
        for (const [otherId, otherRacer] of room.sepangRace.racers) {
          if (otherId === player.id || now < otherRacer.shieldUntil) continue;
          const otherPlayer = room.players.get(otherId);
          if (otherPlayer && Math.hypot(otherPlayer.x - player.x, otherPlayer.z - player.z) <= 34) {
            otherPlayer.garageSlowUntil = now + 1800;
          }
        }
        for (const bot of room.sepangRace.bots.values()) {
          if (Math.hypot(bot.x - player.x, bot.z - player.z) <= 34) {
            bot.slowUntil = now + 1800;
          }
        }
      }
      broadcastGarageSnapshot(room, now);
      return;
    }

    if (message.type === 'garageCircuitEnter') {
      if (!player.inGarage || player.inGarageCircuit) return;
      if (!isNearGarageRaceRegister(player.x, player.z)) {
        send(socket, { type: 'notice', message: 'Drive closer to the Car Race Register or Start/Finish arch to enter Sepang Circuit.' });
        return;
      }
      if (room.sepangRace.status === 'countdown' || room.sepangRace.status === 'racing') {
        send(socket, { type: 'notice', message: 'A Sepang Circuit race is already underway! Wait for it to finish.' });
        return;
      }
      if (room.sepangRace.status === 'finished' || room.sepangRace.racers.size === 0) {
        room.sepangRace.status = 'waiting';
        room.sepangRace.countdownEndsAt = 0;
        room.sepangRace.raceStartedAt = 0;
        room.sepangRace.bots.clear();
        room.sepangRace.hazards = [];
        room.sepangRace.racers.clear();
      }
      if (room.sepangRace.racers.size >= SEPANG_CONFIG.maxRacers) {
        send(socket, { type: 'notice', message: 'Sepang Circuit starting grid is full (max 8 drivers).' });
        return;
      }
      const usedSlots = new Set([...room.sepangRace.racers.values()].map((r) => r.gridSlot));
      let gridSlot = 0;
      while (usedSlots.has(gridSlot) && gridSlot < SEPANG_CONFIG.maxRacers) gridSlot++;
      const now = Date.now();
      const pose = getSepangGridSlotPose(gridSlot);
      player.garageCircuitReturnPosition = { x: player.x, z: player.z, facing: player.facing };
      player.inGarageCircuit = true;
      player.x = pose.x;
      player.z = pose.z;
      player.facing = pose.facing;
      player.garageSpeed = 0;
      player.garageSteering = 0;
      player.garageBoostUntil = 0;
      player.garageSpinUntil = 0;
      player.garageSlowUntil = 0;
      player.moving = false;
      player.lastMoveAt = now;
      room.sepangRace.racers.set(player.id, {
        playerId: player.id,
        gridSlot,
        lap: 0,
        checkpoint: 0,
        progress: 0,
        finished: false,
        finishTimeMs: null,
        lapStartedAt: now,
        bestLapMs: null,
        heldItem: null,
        shieldUntil: 0,
      });
      send(socket, { type: 'garageState', garage: garageSnapshot(room, now, true) });
      broadcastGarageSnapshot(room, now, socket);
      return;
    }

    if (message.type === 'garageCircuitStart') {
      if (!player.inGarage || !player.inGarageCircuit) return;
      if (room.sepangRace.status !== 'waiting' && room.sepangRace.status !== 'finished') return;
      const now = Date.now();
      if (!room.sepangRace.racers.has(player.id) && room.sepangRace.racers.size < SEPANG_CONFIG.maxRacers) {
        room.sepangRace.racers.set(player.id, {
          playerId: player.id,
          gridSlot: room.sepangRace.racers.size,
          lap: 0,
          checkpoint: 0,
          progress: 0,
          finished: false,
          finishTimeMs: null,
          lapStartedAt: now,
          bestLapMs: null,
          heldItem: null,
          shieldUntil: 0,
        });
      }
      if (room.sepangRace.racers.size === 0) return;
      room.sepangRace.bots.clear();
      room.sepangRace.hazards = [];
      room.sepangRace.fastestLap = null;
      room.sepangRace.itemBoxes = getSepangItemBoxPositions().map((b) => ({ ...b, respawnAt: 0 }));
      const countdownEnds = now + SEPANG_CONFIG.countdownMs;
      let slot = 0;
      for (const racer of room.sepangRace.racers.values()) {
        const member = room.players.get(racer.playerId);
        if (!member) continue;
        racer.gridSlot = slot++;
        racer.lap = 0;
        racer.checkpoint = 0;
        racer.progress = 0;
        racer.finished = false;
        racer.finishTimeMs = null;
        racer.lapStartedAt = countdownEnds;
        racer.bestLapMs = null;
        racer.heldItem = null;
        racer.shieldUntil = 0;
        const pose = getSepangGridSlotPose(racer.gridSlot);
        member.x = pose.x;
        member.z = pose.z;
        member.facing = pose.facing;
        member.garageSpeed = 0;
        member.garageSteering = 0;
        member.garageBoostUntil = 0;
        member.garageSpinUntil = 0;
        member.garageSlowUntil = 0;
        member.lastMoveAt = now;
      }
      // Spawn 8 competitive AI rivals (up to maxRacers = 12 total grid slots)
      const botsToSpawn = Math.min(8, SEPANG_CONFIG.maxRacers - slot);
      for (let b = 0; b < botsToSpawn; b++) {
        const botId = `sepang-bot-${slot}`;
        const pose = getSepangGridSlotPose(slot);
        room.sepangRace.bots.set(botId, {
          id: botId,
          name: SEPANG_BOT_NAMES[b % SEPANG_BOT_NAMES.length],
          color: GARAGE_CAR_COLORS[(slot + 2) % GARAGE_CAR_COLORS.length],
          carColor: (slot + 2) % GARAGE_CAR_COLORS.length,
          gridSlot: slot,
          x: pose.x,
          z: pose.z,
          facing: pose.facing,
          speed: 0,
          trackCursor: 0,
          laneOffset: (b % 3 - 1) * 2.1,
          targetSpeed: 54 + (b % 4) * 3,
          lap: 0,
          checkpoint: 0,
          progress: 0,
          finished: false,
          finishTimeMs: null,
          lapStartedAt: countdownEnds,
          bestLapMs: null,
          boostUntil: 0,
          spinUntil: 0,
          slowUntil: 0,
        });
        slot++;
      }
      room.sepangRace.status = 'countdown';
      room.sepangRace.countdownEndsAt = countdownEnds;
      room.sepangRace.raceStartedAt = countdownEnds;
      broadcastGarageSnapshot(room, now);
      return;
    }

    if (message.type === 'garageCircuitReset') {
      if (!player.inGarage || !player.inGarageCircuit) return;
      const now = Date.now();
      room.sepangRace.bots.clear();
      room.sepangRace.hazards = [];
      room.sepangRace.fastestLap = null;
      room.sepangRace.itemBoxes = getSepangItemBoxPositions().map((b) => ({ ...b, respawnAt: 0 }));
      let slot = 0;
      for (const racer of room.sepangRace.racers.values()) {
        const member = room.players.get(racer.playerId);
        if (!member) continue;
        racer.gridSlot = slot++;
        racer.lap = 0;
        racer.checkpoint = 0;
        racer.progress = 0;
        racer.finished = false;
        racer.finishTimeMs = null;
        racer.lapStartedAt = now;
        racer.bestLapMs = null;
        racer.heldItem = null;
        racer.shieldUntil = 0;
        const pose = getSepangGridSlotPose(racer.gridSlot);
        member.x = pose.x;
        member.z = pose.z;
        member.facing = pose.facing;
        member.garageSpeed = 0;
        member.garageSteering = 0;
        member.garageBoostUntil = 0;
        member.garageSpinUntil = 0;
        member.garageSlowUntil = 0;
        member.lastMoveAt = now;
      }
      room.sepangRace.status = 'waiting';
      room.sepangRace.countdownEndsAt = 0;
      room.sepangRace.raceStartedAt = 0;
      broadcastGarageSnapshot(room, now);
      return;
    }

    if (message.type === 'garageCircuitExit') {
      leaveGarage(room, player, Date.now());
      return;
    }

    if (message.type === 'garageColor') {
      if (!player.inGarage) return;
      const requested = typeof message.color === 'number' && Number.isInteger(message.color)
        ? ((message.color % GARAGE_CAR_COLORS.length) + GARAGE_CAR_COLORS.length) % GARAGE_CAR_COLORS.length
        : (player.garageCarColor + 1) % GARAGE_CAR_COLORS.length;
      player.garageCarColor = requested;
      broadcastGarageSnapshot(room, Date.now());
      return;
    }

    if (message.type === 'garageBody') {
      if (!player.inGarage) return;
      const idx = SEPANG_CAR_BODIES.indexOf(player.garageCarBody);
      player.garageCarBody = SEPANG_CAR_BODIES[(idx + 1) % SEPANG_CAR_BODIES.length];
      broadcastGarageSnapshot(room, Date.now());
      return;
    }

    if (message.type === 'garageHonk') {
      if (!player.inGarage) return;
      player.garageHornAt = Date.now();
      broadcastGarageSnapshot(room, player.garageHornAt);
      return;
    }

    if (message.type === 'garageExit') {
      leaveGarage(room, player, Date.now());
      return;
    }

    if (typeof message.type === 'string' && /^(flappy|space|dino):/.test(message.type)) {
      const game = message.type.startsWith('dino:') ? 'dino' : message.type.startsWith('space:') ? 'space' : 'flappy';
      const field = game === 'dino' ? 'dinoBest' : game === 'space' ? 'spaceBest' : 'flappyBest';
      const computer = game === 'dino' ? DINO_COMPUTER : game === 'space' ? SPACE_COMPUTER : FLAPPY_COMPUTER;
      const near = player.inHouse && Math.hypot(player.x - computer.x, player.z - computer.z) <= computer.radius;
      if (message.type === `${game}:cancel` || !near) {
        flappyRuns.delete(socket);
        if (!near) send(socket, { type: `${game}:error`, message: 'Walk closer to the arcade computer.' });
        return;
      }
      if (message.type === `${game}:open`) {
        send(socket, { type: `${game}:board`, entries: persistentData.flappyBoard(field).slice(0, 10), best: persistentData.flappyBest(room.id, player.name, field) });
      } else if (message.type === `${game}:start`) {
        const seed = Math.floor(Math.random() * 0xffffffff);
        const id = randomUUID();
        flappyRuns.set(socket, { id, state: game === 'dino' ? createDinosaur(seed) : game === 'space' ? createSpaceState(seed) : createFlappyState(seed), started: Date.now(), room: room.id, game });
        send(socket, { type: `${game}:start`, runId: id, seed });
      } else if (message.type === `${game}:input`) {
        const run = flappyRuns.get(socket);
        if (!run || run.id !== message.runId || run.room !== room.id || run.game !== game) return;
        const validInput = game === 'dino' ? typeof message.jump === 'boolean' && typeof message.duck === 'boolean' : game === 'space' ? typeof message.fire === 'boolean' && [-1, 0, 1].includes(Number(message.direction)) && typeof message.direction === 'number' : typeof message.flap === 'boolean';
        if (message.tick !== run.state.tick + 1 || !validInput
          || Number(message.tick) > (Date.now() - run.started) * 0.06 + 60 || Number(message.tick) > 72000) {
          flappyRuns.delete(socket);
          send(socket, { type: `${game}:error`, message: 'Run timing was interrupted. Start a new game.' });
          return;
        }
        if ('obstacles' in run.state) stepDinosaur(run.state, message.jump === true, message.duck === true);
        else if ('enemies' in run.state) stepSpace(run.state, Number(message.direction), message.fire === true);
        else stepFlappy(run.state, message.flap === true);
        if (run.state.ended) {
          flappyRuns.delete(socket);
          try {
            const result = await persistentData.recordFlappy(room.id, player.name, run.state.score, field);
            player.shop = persistentData.playerEconomy(room.id, player.name);
            send(socket, { type: 'shop_state', shop: player.shop, config: SHOP_CONFIG, items: inventoryStore.list(player.id), fishPrices: Object.fromEntries(FISH_CONFIG.species.map((species) => [species.id, SHOP_CONFIG.baseValues[species.id] ?? 0])) });
            send(socket, { type: `${game}:result`, score: run.state.score, ...result, entries: persistentData.flappyBoard(field).slice(0, 10) });
          } catch {
            send(socket, { type: `${game}:error`, message: 'Could not save this result. No reward was confirmed.' });
          }
        }
      }
      return;
    }
    const officeJukeboxMessage = message.type === 'jukebox:enqueue' || message.type === 'jukebox:enqueue-library'
      || message.type === 'jukebox:skip' || message.type === 'jukebox:ended' || message.type === 'jukebox:failed';
    if ((player.arenaInstanceId || player.bowlingInstanceId || player.inGarage || (player.inHouse && !officeJukeboxMessage)) && message.type !== 'chat') return;

    const canQueueJukebox = () => player.inHouse
      ? isNearHouseJukebox(player.x, player.z, 1)
      : Math.hypot(player.x - WORLD_CONFIG.jukebox.x, player.z - WORLD_CONFIG.jukebox.z) <= WORLD_CONFIG.jukebox.interactionRadius + 1;

    if (message.type === 'jukebox:enqueue') {
      const videoId = typeof message.videoId === 'string' ? message.videoId : '';
      if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
        send(socket, { type: 'jukebox:error', message: 'That song could not be added. Search for it again and try once more.' });
        return;
      }
      if (!canQueueJukebox()) {
        send(socket, { type: 'jukebox:error', message: 'Walk closer to the jukebox to add a song.' });
        return;
      }
      const searchResult = youtubeVideoCache.get(videoId);
      if (!searchResult || searchResult.expiresAt <= Date.now()) {
        send(socket, { type: 'jukebox:error', message: 'That search result has expired. Please search again.' });
        return;
      }
      if (searchResult.result.durationSeconds > JUKEBOX_MAX_DURATION_SECONDS) {
        send(socket, { type: 'jukebox:error', message: 'Songs must be 6 minutes or shorter.' });
        return;
      }
      if (room.jukebox.queue.length >= JUKEBOX_MAX_QUEUE_LENGTH) {
        send(socket, { type: 'jukebox:error', message: 'The queue is full. Try again after a song finishes.' });
        return;
      }
      const track: JukeboxTrack = { ...searchResult.result, requesterId: player.id, requestedBy: player.name, status: 'downloading' };
      room.jukebox.queue.push(track);
      if (!room.jukebox.current) advanceJukebox(room);
      else broadcast(room, jukeboxState(room));
      beginJukeboxDownload(track);
      return;
    }

    if (message.type === 'jukebox:enqueue-library') {
      const libraryId = typeof message.libraryId === 'string' ? message.libraryId : '';
      const libraryTrack = await jukeboxLibraryTrack(libraryId);
      if (!libraryTrack) {
        send(socket, { type: 'jukebox:error', message: 'That in-app music file is no longer available.' });
        return;
      }
      if (!canQueueJukebox()) {
        send(socket, { type: 'jukebox:error', message: 'Walk closer to the jukebox to add a song.' });
        return;
      }
      if (room.jukebox.queue.length >= JUKEBOX_MAX_QUEUE_LENGTH) {
        send(socket, { type: 'jukebox:error', message: 'The queue is full. Try again after a song finishes.' });
        return;
      }
      const track: JukeboxTrack = {
        videoId: `library_${libraryId}`,
        source: 'library',
        libraryId,
        title: libraryTrack.title,
        channel: 'In-app music',
        thumbnail: '',
        durationSeconds: libraryTrack.durationSeconds,
        requesterId: player.id,
        requestedBy: player.name,
        status: 'ready',
      };
      room.jukebox.queue.push(track);
      if (!room.jukebox.current) advanceJukebox(room);
      else broadcast(room, jukeboxState(room));
      return;
    }

    if (message.type === 'jukebox:skip') {
      if (player.inHouse && !canQueueJukebox()) {
        send(socket, { type: 'jukebox:error', message: 'Walk closer to the TV to skip a song.' });
        return;
      }
      if (!room.jukebox.current) return;
      if (room.jukebox.current.requesterId === player.id) {
        advanceJukebox(room);
        return;
      }
      room.jukebox.skipVotes.add(player.id);
      if (room.jukebox.skipVotes.size >= 2) advanceJukebox(room);
      else broadcast(room, jukeboxState(room));
      return;
    }

    if (message.type === 'jukebox:ended' || message.type === 'jukebox:failed') {
      const videoId = typeof message.videoId === 'string' ? message.videoId : '';
      const current = room.jukebox.current;
      if (!current || current.videoId !== videoId) return;
      if (message.type === 'jukebox:ended' && current.source !== 'library' && (current.startedAt === null || Date.now() < current.startedAt + current.durationSeconds * 1000 - 3000)) return;
      if (message.type === 'jukebox:failed') {
        send(socket, { type: 'jukebox:error', message: `“${current.title}” could not be played. Skipping to the next song.` });
        broadcast(room, { type: 'jukebox:error', message: `“${current.title}” could not be played. Skipping to the next song.` }, socket);
      }
      advanceJukebox(room);
      return;
    }

    if (message.type === 'weather:debug') {
      if (process.env.NODE_ENV === 'production') return;
      if (!isWeatherType(message.weatherType)) {
        send(socket, { type: 'notice', message: 'Unknown weather. Try clear, cloudy, rain, fog, or storm.' });
        return;
      }
      setDebugWeather(room, message.weatherType);
      return;
    }

    if (message.type === 'painting:open') {
      const painting = message.painting as {
        easelId: string;
        x: number;
        z: number;
        facing: number;
        brushColor?: string;
      } | undefined;
      if (!painting || typeof painting.easelId !== 'string' || painting.easelId.length > 80) return;
      const x = Number(painting.x), z = Number(painting.z), facing = Number(painting.facing);
      if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(facing)) return;
      if (Math.hypot(x - player.x, z - player.z) > 8) return;
      player.painting = {
        easelId: painting.easelId,
        x,
        z,
        facing,
        brushColor: typeof painting.brushColor === 'string' ? painting.brushColor.slice(0, 20) : undefined,
        strokes: [],
      };
      broadcast(room, { type: 'painting:state', playerId: player.id, painting: player.painting });
      return;
    }

    if (message.type === 'painting:stroke') {
      const easelId = typeof message.easelId === 'string' ? message.easelId : '';
      const stroke = message.stroke as {
        id: string;
        brushType: 'round' | 'soft' | 'flat' | 'eraser';
        color: string;
        size: number;
        points: Array<{ x: number; y: number; timestamp: number }>;
        startTime: number;
      } | undefined;
      if (!player.painting || player.painting.easelId !== easelId || !stroke) return;
      if (typeof stroke.id !== 'string' || !Array.isArray(stroke.points) || stroke.points.length < 1 || stroke.points.length > 500) return;
      if (!['round', 'soft', 'flat', 'eraser'].includes(stroke.brushType)) return;
      if (typeof stroke.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(stroke.color)) return;
      const size = Number(stroke.size);
      if (!Number.isFinite(size) || size < 4 || size > 24) return;
      const points = stroke.points.slice(0, 500).map((point: { x: number; y: number; timestamp: number }) => ({
        x: Math.max(0, Math.min(1024, Number(point.x))),
        y: Math.max(0, Math.min(768, Number(point.y))),
        timestamp: Number.isFinite(point.timestamp) ? Number(point.timestamp) : Date.now(),
      })).filter((point: { x: number; y: number }) => Number.isFinite(point.x) && Number.isFinite(point.y));
      if (!points.length) return;
      player.painting.strokes.push({
        id: String(stroke.id).slice(0, 80),
        brushType: stroke.brushType,
        color: stroke.color,
        size,
        points,
        startTime: Number.isFinite(stroke.startTime) ? Number(stroke.startTime) : Date.now(),
      });
      if (player.painting.strokes.length > 200) player.painting.strokes.shift();
      broadcast(room, { type: 'painting:state', playerId: player.id, painting: player.painting });
      return;
    }

    if (message.type === 'painting:stroke_batch') {
      const easelId = typeof message.easelId === 'string' ? message.easelId : '';
      const batch = message.batch as {
        strokeId: string;
        sequence: number;
        final: boolean;
        brushType: 'round' | 'soft' | 'flat' | 'eraser';
        color: string;
        size: number;
        points: Array<[number, number]>;
      } | undefined;
      if (!player.painting || player.painting.easelId !== easelId || !batch) return;
      if (typeof batch.strokeId !== 'string' || batch.strokeId.length > 80) return;
      if (!Number.isSafeInteger(batch.sequence) || batch.sequence < 0) return;
      if (!['round', 'soft', 'flat', 'eraser'].includes(batch.brushType)) return;
      if (typeof batch.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(batch.color)) return;
      const size = Number(batch.size);
      if (!Number.isFinite(size) || size < 4 || size > 24) return;
      if (!Array.isArray(batch.points) || batch.points.length < 1 || batch.points.length > 64) return;

      const points = batch.points.slice(0, 64).map(([nx, ny]) => ({
        x: Math.max(0, Math.min(1024, Number(nx) * 1024)),
        y: Math.max(0, Math.min(768, Number(ny) * 768)),
        timestamp: Date.now(),
      })).filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
      if (!points.length) return;

      const strokeId = batch.strokeId;
      let stroke = player.painting.strokes.find((item) => item.id === strokeId);
      if (!stroke) {
        stroke = {
          id: strokeId,
          brushType: batch.brushType,
          color: batch.color,
          size,
          points,
          startTime: Date.now(),
        };
        player.painting.strokes.push(stroke);
      } else {
        const existingCount = stroke.points.length;
        for (const point of points) {
          const previous = stroke.points[stroke.points.length - 1];
          if (!previous || Math.abs(previous.x - point.x) >= 0.5 || Math.abs(previous.y - point.y) >= 0.5) {
            stroke.points.push(point);
          }
        }
        if (stroke.points.length > 500) stroke.points.splice(0, stroke.points.length - 500);
        if (stroke.points.length === existingCount) return;
      }
      if (player.painting.strokes.length > 200) player.painting.strokes.shift();
      broadcast(room, { type: 'painting:state', playerId: player.id, painting: player.painting });
      return;
    }

    if (message.type === 'painting:undo') {
      const painting = player.painting;
      if (!painting || painting.easelId !== message.easelId) return;
      painting.strokes.pop();
      broadcast(room, { type: 'painting:state', playerId: player.id, painting });
      return;
    }

    if (message.type === 'painting:clear') {
      const painting = player.painting;
      if (!painting || painting.easelId !== message.easelId) return;
      painting.strokes = [];
      broadcast(room, { type: 'painting:state', playerId: player.id, painting });
      return;
    }

    if (message.type === 'painting:close') {
      if (player.painting?.easelId === message.easelId) player.painting = null;
      broadcast(room, { type: 'painting:state', playerId: player.id, painting: null });
      return;
    }

    if (message.type === 'move') {
      const seq = Number(message.seq);
      if (!Number.isSafeInteger(seq) || seq <= player.lastMoveSeq) return;
      player.lastMoveSeq = seq;
      const wasPhotobooth = player.inPhotobooth;
      const reportedRtt = Number(message.rttMs);
      if (Number.isFinite(reportedRtt)) player.latencyRttMs = Math.max(0, Math.min(500, reportedRtt));
      if (typeof message.inPhotobooth === 'boolean') {
        player.inPhotobooth = message.inPhotobooth && player.fishing === 'idle';
      }
      if (wasPhotobooth && !player.inPhotobooth) {
        const facing = Number(message.rotY);
        if (Number.isFinite(facing)) player.facing = normalizeRotation(facing);
        player.moving = false; player.velocityX = 0; player.velocityZ = 0;
        player.lastMoveAt = Date.now();
        return;
      }
      if (player.inPhotobooth) {
        const facing = Number(message.rotY);
        if (Number.isFinite(facing)) player.facing = normalizeRotation(facing);
        player.moving = false; player.velocityX = 0; player.velocityZ = 0;
        player.lastMoveAt = Date.now();
        return;
      }
      if (player.fishing !== 'idle') {
        player.moving = false;
        player.velocityX = 0;
        player.velocityZ = 0;
        player.lastMoveAt = Date.now();
        return;
      }
      if (player.seatedSeatId && !Boolean(message.moving)) {
        player.lastMoveAt = Date.now();
        return;
      }
      const x = Number(message.x), z = Number(message.z), rotY = Number(message.rotY);
      if (player.seatedSeatId && (Boolean(message.moving) || Math.hypot(x - player.x, z - player.z) > 0.2)) {
        if (rooms.releaseSeat(room, player.id)) {
          broadcastSeatOccupancy(room);
        }
        player.lastMoveAt = Date.now();
      }
      const now = Date.now();
      const elapsed = Math.min(1, Math.max(0, (now - player.lastMoveAt) / 1000));
      const previous = { x: player.x, z: player.z, rotY: player.facing };
      const next = { x, z, rotY: normalizeRotation(rotY) };
      const violation = Number.isFinite(x) && Number.isFinite(z) && Number.isFinite(rotY)
        ? movementViolation(previous, next, elapsed)
        : 'bounds';
      if (violation) {
        player.moving = false; player.velocityX = 0; player.velocityZ = 0;
        send(socket, { type: 'correction', x: player.x, z: player.z, seq });
        return;
      }
      const safeElapsed = Math.max(elapsed, 0.001);
      if (player.chairSeated && Math.hypot(x - player.x, z - player.z) > 0.015) {
        player.chairSeated = false;
        broadcast(room, { type: 'equipment_changed', playerId: player.id, equipped: player.shop.equipped, chairSeated: false });
      }
      player.velocityX = (x - player.x) / safeElapsed;
      player.velocityZ = (z - player.z) / safeElapsed;
      player.x = x; player.z = z; player.facing = next.rotY;
      player.moving = Boolean(message.moving) && Math.hypot(player.velocityX, player.velocityZ) > 0.05;
      if (!player.moving) { player.velocityX = 0; player.velocityZ = 0; }
      player.lastMoveAt = now;
      return;
    }

    if (message.type === 'speaking') {
      const speaking = message.speaking === true;
      if (player.speaking === speaking) return;
      player.speaking = speaking;
      broadcast(room, { type: 'speaking', playerId: player.id, speaking }, socket);
      return;
    }

    if (player.inPhotobooth) return;

    if (message.type === 'fish_cast') {
      if (player.carryingStoneId) {
        send(socket, { type: 'notice', message: 'Put the stone down first (E to throw).' });
        return;
      }
      if (player.fishing !== 'idle') return;
      const targetX = Number(message.targetX);
      const targetZ = Number(message.targetZ);
      if (!Number.isFinite(targetX) || !Number.isFinite(targetZ)) return;
      const playerRadius = Math.hypot(player.x, player.z);
      const targetRadius = Math.hypot(targetX, targetZ);
      const edgeDistance = playerRadius - FISH_CONFIG.pond.waterRadius;
      const castDistance = Math.hypot(targetX - player.x, targetZ - player.z);
      if (edgeDistance > FISH_CONFIG.pond.edgeRange + 1 || edgeDistance < 0 ||
          targetRadius < FISH_CONFIG.pond.waterRadius * FISH_CONFIG.pond.minTargetRadius ||
          targetRadius > FISH_CONFIG.pond.waterRadius * FISH_CONFIG.pond.maxTargetRadius ||
          castDistance > FISH_CONFIG.pond.maxCastDistance + 1) {
        send(socket, { type: 'notice', message: 'Move closer to the pond to fish.' });
        return;
      }
      clearHeldFish(room, player);
      const facing = Math.atan2(-player.x, -player.z);
      const startTime = Date.now();
      const flightSeconds = Math.max(FISH_CONFIG.cast.minFlightSeconds,
        Math.min(FISH_CONFIG.cast.maxFlightSeconds, FISH_CONFIG.cast.minFlightSeconds + castDistance * FISH_CONFIG.cast.distanceSeconds));
      player.facing = facing;
      player.moving = false; player.velocityX = 0; player.velocityZ = 0;
      player.cast = { targetX, targetZ, startX: player.x, startZ: player.z, facing, startTime, flightSeconds };
      player.fishing = 'casting';
      broadcast(room, { type: 'fish_cast_broadcast', playerId: player.id, ...player.cast });
      return;
    }

    if (message.type === 'fish_cancel') {
      if (player.fishing === 'casting' || player.fishing === 'waiting') startReel(room, player, Date.now());
      return;
    }

    if (message.type === 'stone_pickup') {
      if (player.fishing !== 'idle') {
        send(socket, { type: 'notice', message: 'Finish fishing before picking up a stone.' });
        return;
      }
      if (player.carryingStoneId) return;
      const stoneId = typeof message.stoneId === 'string' ? message.stoneId : '';
      const stone = room.stones.get(stoneId);
      if (!stone || stone.state !== 'ground' || Math.hypot(stone.x - player.x, stone.z - player.z) > FISH_CONFIG.stones.pickupRange) return;
      clearHeldFish(room, player);
      clearHeldPainting(room, player);
      stone.state = 'carried';
      stone.carriedBy = player.id;
      player.carryingStoneId = stone.id;
      stone.chickenHitId = null;
      broadcast(room, { type: 'stone_picked', stoneId: stone.id, playerId: player.id });
      return;
    }

    if (message.type === 'hold_painting') {
      const paintingId = typeof message.paintingId === 'string' ? message.paintingId : null;
      if (paintingId === null) {
        player.resumeHoldingPaintingId = null;
        clearHeldPainting(room, player);
        return;
      }
      if (player.carryingStoneId) {
        send(socket, { type: 'notice', message: 'Throw the stone first.' });
        return;
      }
      const painting = paintingStore.get(room.id, player.name, paintingId);
      if (!painting) {
        send(socket, { type: 'notice', message: 'That painting is no longer in your Backpack.' });
        return;
      }
      player.resumeHoldingCatchId = null;
      player.resumeHoldingPaintingId = null;
      clearHeldFish(room, player);
      player.holdingPainting = painting;
      broadcast(room, { type: 'player_holding_painting', playerId: player.id, painting });
      return;
    }

    if (message.type === 'inventory_release') {
      const catchId = typeof message.catchId === 'string' ? message.catchId : '';
      if (!catchId || !inventoryStore.list(player.id).some((item) => item.catchId === catchId)) return;
      try {
        if (!await persistentData.releaseFish(room.id, player.name, catchId)) return;
      } catch (error) {
        console.error('[game-data] Failed to persist fish release:', error);
        send(socket, { type: 'notice', message: 'Could not save that release. Please try again.' });
        return;
      }
      if (!inventoryStore.remove(player.id, catchId)) return;
      if (player.holdingFish?.catchId === catchId) clearHeldFish(room, player);
      if (player.resumeHoldingCatchId === catchId) player.resumeHoldingCatchId = null;
      send(socket, { type: 'inventory_remove', catchId });
      return;
    }

    if (message.type === 'hold_fish') {
      const catchId = typeof message.catchId === 'string' ? message.catchId : null;
      if (catchId === null) {
        player.resumeHoldingCatchId = null;
        clearHeldFish(room, player);
        return;
      }
      if (player.carryingStoneId) {
        send(socket, { type: 'notice', message: 'Throw the stone first.' });
        return;
      }
      const item = inventoryStore.list(player.id).find((record) => record.catchId === catchId);
      if (!item) return;
      player.resumeHoldingCatchId = null;
      player.resumeHoldingPaintingId = null;
      clearHeldPainting(room, player);
      player.holdingFish = heldFishRecord(item);
      broadcast(room, { type: 'player_holding', playerId: player.id, fish: player.holdingFish });
      return;
    }

    if (message.type === 'campfire_cook') {
      const catchId = typeof message.catchId === 'string' ? message.catchId : '';
      if (!catchId) return;
      if (room.campfireCooking || room.campfireReserved) {
        send(socket, { type: 'notice', message: 'Someone is already cooking at the campfire.' });
        return;
      }
      const fireDistance = Math.hypot(player.x - WORLD_CONFIG.campfire.x, player.z - WORLD_CONFIG.campfire.z);
      if (fireDistance > WORLD_CONFIG.campfire.useRadius) {
        send(socket, { type: 'notice', message: 'Come closer to the campfire to cook a fish.' });
        return;
      }
      const fish = inventoryStore.list(player.id).find((item) => item.catchId === catchId);
      if (!fish) {
        send(socket, { type: 'notice', message: 'That fish is no longer in your Backpack.' });
        return;
      }
      const cooking: NonNullable<Room['campfireCooking']> = {
        cookId: randomUUID(), playerId: player.id, playerName: player.name,
        fish, startedAt: Date.now(), durationMs: WORLD_CONFIG.campfire.cookDurationMs,
      };
      room.campfireReserved = true;
      let started = false;
      let persistenceFailed = false;
      try {
        started = await persistentData.startCooking(room.id, player.name, catchId, cooking);
      } catch (error) {
        console.error('[game-data] Failed to persist campfire cooking:', error);
        persistenceFailed = true;
      }
      if (!started) {
        room.campfireReserved = false;
        send(socket, { type: 'notice', message: persistenceFailed ? 'Could not save that fish for cooking. Please try again.' : 'That fish is no longer available to cook.' });
        return;
      }
      if (!inventoryStore.remove(player.id, catchId)) {
        room.campfireReserved = false;
        return;
      }
      if (player.holdingFish?.catchId === catchId) clearHeldFish(room, player);
      if (player.resumeHoldingCatchId === catchId) player.resumeHoldingCatchId = null;
      send(socket, { type: 'inventory_remove', catchId });
      room.campfireCooking = cooking;
      room.campfireReserved = false;
      broadcast(room, { type: 'campfire_cooking', cooking });
      return;
    }

    if (message.type === 'stone_throw') {
      if (player.fishing !== 'idle') {
        send(socket, { type: 'notice', message: 'Finish fishing before throwing a stone.' });
        return;
      }
      if (!player.carryingStoneId) return;
      const now = Date.now();
      if (now - player.lastStoneThrowAt < FISH_CONFIG.stones.cooldownMs) return;
      const stone = room.stones.get(player.carryingStoneId);
      if (!stone || stone.state !== 'carried' || stone.carriedBy !== player.id) {
        player.carryingStoneId = null;
        return;
      }

      const offset = FISH_CONFIG.stones.heldOffset;
      const rawX = player.x + Math.sin(player.facing) * FISH_CONFIG.stones.lobDistance;
      const rawZ = player.z + Math.cos(player.facing) * FISH_CONFIG.stones.lobDistance;
      const { x: endX, z: endZ } = clampToMap(rawX, rawZ);
      const target = [...room.players.values()]
        .filter((candidate) => candidate.id !== player.id && candidate.disconnectedAt === null)
        .map((candidate) => ({ candidate, distance: Math.hypot(candidate.x - endX, candidate.z - endZ) }))
        .filter(({ distance }) => distance <= FISH_CONFIG.stones.hitRadius)
        .sort((a, b) => a.distance - b.distance)[0]?.candidate;
      const targetId = target?.id ?? null;
      const c = Math.cos(player.facing), s = Math.sin(player.facing);
      const start = {
        x: player.x + c * offset.x + s * offset.z,
        y: offset.y,
        z: player.z - s * offset.x + c * offset.z,
      };
      const waterLanding = !target && Math.hypot(endX, endZ) < MOVEMENT_RULES.waterRadius;
      const distance = Math.hypot(endX - start.x, endZ - start.z);
      const flightMs = Math.max(FISH_CONFIG.stones.minFlightMs,
        Math.min(FISH_CONFIG.stones.maxFlightMs, FISH_CONFIG.stones.minFlightMs + distance * FISH_CONFIG.stones.flightDistanceMs));
      stone.state = 'flying';
      stone.carriedBy = null;
      stone.chickenHitId = null;
      stone.flight = { start, end: { x: endX, y: 0.2, z: endZ }, startTime: now, flightMs, targetId, throwerId: player.id, waterLanding };
      stone.respawnAt = null;
      player.carryingStoneId = null;
      player.lastStoneThrowAt = now;
      broadcast(room, { type: 'stone_thrown', stoneId: stone.id, fromId: player.id, targetId, throwerId: player.id, start: stone.flight.start, end: stone.flight.end, startTime: now, flightMs });
      return;
    }

    if (message.type === 'reel_start') {
      if (player.fishing !== 'bite' || player.biteAt === null || player.biteDeadline === null || !player.cast) return;
      const now = Date.now();
      const reportedRtt = Number(message.rttMs);
      if (Number.isFinite(reportedRtt)) player.latencyRttMs = Math.max(0, Math.min(500, reportedRtt));
      if (now > player.biteDeadline) {
        startReel(room, player, now, true);
        return;
      }
      const effectiveReactionTime = Math.max(0, now - player.biteAt - player.latencyRttMs / 2);
      const quickReaction = effectiveReactionTime < FISH_CONFIG.bite.quickReactionMs;
      const candidate = player.reelCandidates?.[quickReaction ? 'quick' : 'normal'];
      if (!candidate) { startReel(room, player, now, true); return; }
      player.pendingCatch = candidate;
      if (candidate.species === 'kasut-lama') {
        await recordCatch(room, player, now);
        return;
      }
      player.fishing = 'fighting';
      player.reelStartedAt = now;
      player.biteDeadline = null;
      broadcast(room, { type: 'reel_state', playerId: player.id, active: true });
      const params = calculateReelParameters(candidate.species, candidate.weightKg, room.weather.type);
      if (candidate.species === 'ikan-bulan') {
        params.greenWidth = 52;
        params.driftSpeed = 4.5;
        params.fillRate = 0.16;
      } else if (candidate.species === 'ikan-naga') {
        params.greenWidth = 27;
        params.driftSpeed = 8.5;
        params.fillRate = 0.15;
        params.zonePattern = 'serpent';
      }
      if (isDev) {
        const table = Object.entries(candidate.probabilities).map(([id, probability]) => `${id}: ${(probability * 100).toFixed(2)}%`).join(', ');
        console.info(`[fish-roll] room=${room.id} depth=${candidate.zone} quick=${quickReaction} pity=${player.pityMisses} { ${table} } => ${candidate.species}`);
        console.info(`[reel-difficulty] room=${room.id} difficulty=${params.difficulty.toFixed(3)} greenWidth=${params.greenWidth.toFixed(1)} driftSpeed=${params.driftSpeed.toFixed(1)} fillRate=${params.fillRate.toFixed(3)}`);
      }
      send(socket, { type: 'reel_params', greenWidth: params.greenWidth, driftSpeed: params.driftSpeed, fillRate: params.fillRate, rarity: params.rarity, rarityColor: params.rarityColor, zonePattern: params.zonePattern });
      return;
    }

    if (message.type === 'reel_end') {
      if (player.fishing !== 'fighting' || !player.pendingCatch || player.reelStartedAt === null) return;
      const now = Date.now();
      const shortestFillMs = ((1 - FISH_CONFIG.reel.catchMeterStart) / FISH_CONFIG.reel.fillRateMax) * 1000;
      const latencyGraceMs = Math.min(150, player.latencyRttMs / 2);
      const minimumElapsedMs = Math.max(0, shortestFillMs * FISH_CONFIG.reel.minimumDurationFraction - latencyGraceMs);
      const success = message.success === true && now - player.reelStartedAt >= minimumElapsedMs;
      broadcast(room, { type: 'reel_state', playerId: player.id, active: false });
      if (!success) {
        startReel(room, player, now, true);
        return;
      }
      await recordCatch(room, player, now);
      return;
    }

    if (message.type === 'chat') {
      const text = typeof message.text === 'string' ? message.text.trim() : '';
      if (!text) return;
      if (text.length > 240) {
        send(socket, { type: 'notice', message: 'Chat messages are limited to 240 characters.' });
        return;
      }
      broadcast(room, { type: 'chat', message: { playerId: player.id, name: player.name, text, at: Date.now() } });
    }

    if (message.type === 'player_emoji' && isPlayerEmoji(message.emoji)) {
      broadcast(room, { type: 'player_emoji', playerId: player.id, emoji: message.emoji });
    }
  });

  socket.on('error', (error) => {
    const membership = memberships.get(socket);
    console.error(`[ws] socket error${membership ? ` room=${membership.roomId} player=${membership.playerId}` : ''}:`, error);
  });

  socket.on('close', (code, reason) => {
    const membership = memberships.get(socket);
    const closeReason = reason.toString('utf8').trim();
    console.log(`[ws] closed code=${code} reason=${closeReason || 'none'}${membership ? ` room=${membership.roomId} player=${membership.playerId}` : ''}`);
    if (!membership) return;
    memberships.delete(socket);
    const departing = rooms.getPlayer(membership.roomId, membership.playerId);
    const existingRoom = rooms.getRoom(membership.roomId);
    if (departing && existingRoom) {
      if (existingRoom.theater.currentPresenterId === departing.id) clearTheater(existingRoom);
      if (rooms.releaseSeat(existingRoom, departing.id)) broadcastSeatOccupancy(existingRoom);
      const partyId = playerArenaParties.get(departing.id);
      const party = partyId ? arenaParties.get(partyId) : undefined;
      if (party) removeArenaPartyMember(existingRoom, party, departing.id);
      clearArenaInvites(existingRoom, departing.id);
      const bowlingPartyId = playerBowlingParties.get(departing.id);
      const bowlingParty = bowlingPartyId ? bowlingParties.get(bowlingPartyId) : undefined;
      if (bowlingParty) removeBowlingPartyMember(existingRoom, bowlingParty, departing.id);
      clearBowlingInvites(existingRoom, departing.id);
    }
    if (departing?.arenaInstanceId) {
      const reference = arenaInstances.get(departing.arenaInstanceId);
      if (reference && existingRoom && departing) detachArenaPlayer(existingRoom, departing, reference.arena);
    }
    if (departing?.bowlingInstanceId) {
      const reference = bowlingGames.get(departing.bowlingInstanceId);
      if (reference && existingRoom) {
        reference.game.removePlayer(departing.id, Date.now());
        if (reference.game.players.every((participant) => participant.left)) bowlingGames.delete(reference.game.id);
        else broadcastBowlingSnapshot(existingRoom, reference.game);
      }
      departing.bowlingInstanceId = null;
      const returnPosition = departing.bowlingReturnPosition ?? { x: WORLD_CONFIG.bowlingAlley.x, z: WORLD_CONFIG.bowlingAlley.z };
      departing.x = returnPosition.x;
      departing.z = returnPosition.z;
      departing.bowlingReturnPosition = null;
    }
    if (departing?.inHouse && existingRoom) {
      departing.inHouse = false;
      departing.houseSeatId = null;
      const fallback = getHouseDoorWorldPosition();
      const returnPosition = departing.houseReturnPosition ?? { x: fallback.x, z: fallback.z, facing: fallback.outwardFacing };
      departing.x = returnPosition.x;
      departing.z = returnPosition.z;
      departing.facing = returnPosition.facing;
      departing.houseReturnPosition = null;
      broadcastHouseSnapshot(existingRoom, Date.now(), socket);
    }
    if (departing?.inGarage && existingRoom) {
      departing.inGarage = false;
      departing.garageSpeed = 0;
      departing.garageSteering = 0;
      departing.garageBoostUntil = 0;
      const fallback = getGarageDoorWorldPosition();
      const returnPosition = departing.garageReturnPosition ?? { x: fallback.x, z: fallback.z, facing: fallback.outwardFacing };
      departing.x = returnPosition.x;
      departing.z = returnPosition.z;
      departing.facing = returnPosition.facing;
      departing.garageReturnPosition = null;
      broadcastGarageSnapshot(existingRoom, Date.now(), socket);
    }
    if (departing?.fishing === 'fighting' && existingRoom) {
      broadcast(existingRoom, { type: 'reel_state', playerId: departing.id, active: false }, socket);
    }
    if (departing?.carryingStoneId && existingRoom) {
      const stone = existingRoom.stones.get(departing.carryingStoneId);
      if (stone) {
        stone.state = 'ground'; stone.x = departing.x; stone.z = departing.z; stone.carriedBy = null; stone.flight = null; stone.respawnAt = null;
        broadcast(existingRoom, { type: 'stone_landed', stoneId: stone.id, position: { x: stone.x, z: stone.z }, water: false, hitPlayerId: null }, socket);
      }
      departing.carryingStoneId = null;
    }
    if (departing) {
      departing.inPhotobooth = false;
      if (departing.speaking && existingRoom) {
        departing.speaking = false;
        broadcast(existingRoom, { type: 'speaking', playerId: departing.id, speaking: false }, socket);
      }
      if (departing.holdingFish) {
        departing.resumeHoldingCatchId = departing.holdingFish.catchId;
        departing.holdingFish = null;
        if (existingRoom) broadcast(existingRoom, { type: 'player_holding', playerId: departing.id, fish: null }, socket);
      }
      if (departing.holdingPainting) {
        departing.resumeHoldingPaintingId = departing.holdingPainting.id;
        departing.holdingPainting = null;
        if (existingRoom) broadcast(existingRoom, { type: 'player_holding_painting', playerId: departing.id, painting: null }, socket);
      }
      clearFishing(departing);
      departing.moving = false; departing.velocityX = 0; departing.velocityZ = 0;
      departing.disconnectedAt = Date.now();
    }
  });
});

setInterval(() => {
  for (const socket of wss.clients) {
    if (socket.readyState !== WebSocket.OPEN) continue;
    if (!aliveSockets.has(socket)) {
      const missed = (missedHeartbeats.get(socket) ?? 0) + 1;
      if (missed >= 2) {
        const membership = memberships.get(socket);
        console.warn(`[ws] terminating unresponsive socket after ${missed} missed heartbeats${membership ? ` room=${membership.roomId} player=${membership.playerId}` : ''}`);
        socket.terminate();
        missedHeartbeats.delete(socket);
        continue;
      }
      missedHeartbeats.set(socket, missed);
    } else {
      missedHeartbeats.delete(socket);
    }
    aliveSockets.delete(socket);
    socket.ping();
  }
}, 15000);

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.all()) {
    updateWeather(room, now);
    let changed = false;
    for (const player of room.players.values()) {
      stepTransport(room, player, now, 0.05);
      if (player.fishing === 'casting' && player.cast && now >= player.cast.startTime + player.cast.flightSeconds * 1000) {
        player.fishing = 'waiting';
        const baseWait = FISH_CONFIG.bite.minWaitMs + Math.random() * (FISH_CONFIG.bite.maxWaitMs - FISH_CONFIG.bite.minWaitMs);
        player.biteAt = now + baseWait * WEATHER_CONFIG.states[room.weather.type].fishing.biteWaitMultiplier;
        changed = true;
      } else if (player.fishing === 'waiting' && player.biteAt !== null && player.biteAt <= now) {
        player.fishing = 'bite';
        player.biteAt = now;
        player.biteDeadline = now + FISH_CONFIG.bite.reactionWindowMs + 100 + Math.min(250, player.latencyRttMs / 2);
        const depthRadius = player.cast ? Math.hypot(player.cast.targetX, player.cast.targetZ) : FISH_CONFIG.pond.waterRadius * 0.5;
        const cooldownUntil = dragonCatchCooldowns.get(player.id) ?? 0;
        if (cooldownUntil <= now) dragonCatchCooldowns.delete(player.id);
        const excludedSpecies = cooldownUntil > now ? ['ikan-naga'] as const : [];
        const rollCandidate = (quick: boolean) => {
          const result = rollSpecies(depthRadius, { pityMisses: player.pityMisses, lastSpecies: player.lastSpecies }, quick, Math.random(), room.weather.type, excludedSpecies, player.shop.equipped.rodSkin);
          return { species: result.species.id, weightKg: rollWeight(result.species), probabilities: result.probabilities, zone: result.zone };
        };
        // Both reaction-adjusted outcomes are sampled now; the server picks
        // the quick or normal candidate when reel_start arrives.
        player.reelCandidates = { normal: rollCandidate(false), quick: rollCandidate(true) };
        const dragonBite = player.reelCandidates.normal.species === 'ikan-naga' || player.reelCandidates.quick.species === 'ikan-naga';
        broadcast(room, { type: 'fish_bite', playerId: player.id, biteAt: now, deadline: player.biteDeadline, special: dragonBite ? 'dragon' : null });
        changed = true;
      } else if (player.fishing === 'bite' && player.biteDeadline !== null && player.biteDeadline < now) {
        startReel(room, player, now, true);
        changed = true;
      } else if (player.fishing === 'reeling' && player.reelStartedAt !== null && now >= player.reelStartedAt + FISH_CONFIG.cast.reelSeconds * 1000) {
        clearFishing(player);
        changed = true;
      }
    }
    const cooking = room.campfireCooking;
    if (cooking && now >= cooking.startedAt + cooking.durationMs) {
      const recipientIds = [...room.players.values()]
        .filter((player) => player.disconnectedAt === null &&
          Math.hypot(player.x - WORLD_CONFIG.campfire.x, player.z - WORLD_CONFIG.campfire.z) <= WORLD_CONFIG.campfire.shareRadius)
        .map((player) => player.id);
      room.campfireReserved = true;
      room.campfireCooking = null;
      void persistentData.finishCooking(room.id, cooking.cookId).then((completed) => {
        if (completed) broadcast(room, { type: 'campfire_cooked', cooking, finishedAt: now, recipientIds });
      }).catch((error: unknown) => {
        console.error('[game-data] Failed to save completed cooking:', error);
        room.campfireCooking = cooking;
      }).finally(() => { room.campfireReserved = false; });
    }
    for (const stone of room.stones.values()) {
      if (stone.state === 'flying' && stone.flight && stone.chickenHitId === null) {
        const flight = stone.flight;
        const progress = Math.max(0, Math.min(1, (now - flight.startTime) / flight.flightMs));
        const eased = 1 - (1 - progress) * (1 - progress);
        const stoneX = flight.start.x + (flight.end.x - flight.start.x) * eased;
        const stoneZ = flight.start.z + (flight.end.z - flight.start.z) * eased;
        const thrower = room.players.get(flight.throwerId);
        const chickenHit = hitChickenAt(room.chickens, stoneX, stoneZ, now);
        if (chickenHit) {
          stone.chickenHitId = chickenHit.id;
          const newScore = thrower ? awardChickenScore(thrower) : 0;
          if (thrower && newScore > 0 && newScore % 10 === 0) {
            void sendBroadcastWebhook(
              thrower.name,
              `🐔 ${boldWebhookText(thrower.name)} hit a chicken milestone: ${boldWebhookText(newScore)}!`,
              { event: 'chicken_milestone', score: newScore },
            );
          }
          broadcast(room, {
            type: 'chicken_hit',
            chickenId: chickenHit.id,
            playerId: flight.throwerId,
            newScore,
            startTime: now,
          });
        }
      }
      if (stone.state === 'flying' && stone.flight && now >= stone.flight.startTime + stone.flight.flightMs) {
        const flight = stone.flight;
        const hit = !flight.waterLanding && flight.targetId ? room.players.get(flight.targetId) : undefined;
        const hitPlayerId = hit && hit.disconnectedAt === null && Math.hypot(hit.x - flight.end.x, hit.z - flight.end.z) <= FISH_CONFIG.stones.hitRadius ? hit.id : null;
        stone.x = flight.end.x; stone.z = flight.end.z; stone.flight = null;
        if (flight.waterLanding) {
          stone.state = 'respawning';
          stone.respawnAt = now + FISH_CONFIG.stones.respawnDelayMs;
        } else {
          stone.state = 'ground';
          stone.respawnAt = null;
        }
        broadcast(room, { type: 'stone_landed', stoneId: stone.id, position: { x: stone.x, z: stone.z }, water: flight.waterLanding, hitPlayerId });
        if (hitPlayerId) {
          const hitPlayer = room.players.get(hitPlayerId)!;
          const fishingCancelled = hitPlayer.fishing !== 'idle';
          if (fishingCancelled) {
            if (hitPlayer.fishing === 'fighting') broadcast(room, { type: 'reel_state', playerId: hitPlayer.id, active: false });
            clearFishing(hitPlayer);
          }
          broadcast(room, { type: 'stone_hit', playerId: hitPlayerId, stoneId: stone.id, fishingCancelled });
        }
      } else if (stone.state === 'respawning' && stone.respawnAt !== null && now >= stone.respawnAt) {
        stone.state = 'ground'; stone.x = stone.originX; stone.z = stone.originZ; stone.chickenHitId = null; stone.respawnAt = null;
        broadcast(room, { type: 'stone_respawn', stoneId: stone.id, position: { x: stone.x, z: stone.z } });
      }
    }
    if ((changed || room.players.size) && room.players.size) broadcast(room, { type: 'state', players: rooms.snapshot(room, false, false), serverTime: now });
  }
}, 50);

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.all()) {
    if (!room.players.size) continue;
    updateChickenFlock(room.chickens, now, CHICKEN_CONFIG.snapshotIntervalMs / 1000);
    broadcast(room, { type: 'chicken_state', chickens: chickenSnapshots(room.chickens), serverTime: now });
  }
}, CHICKEN_CONFIG.snapshotIntervalMs);

setInterval(() => {
  const now = Date.now();
  for (const [instanceId, reference] of [...arenaInstances]) {
    const room = rooms.getRoom(reference.roomId);
    if (!room) {
      arenaInstances.delete(instanceId);
      continue;
    }
    for (const participant of [...reference.arena.players]) {
      const member = room.players.get(participant.playerId);
      if (!member || member.disconnectedAt !== null) {
        if (member) detachArenaPlayer(room, member, reference.arena);
        else removeArenaPlayer(reference.arena, participant.playerId);
      }
    }
    if (reference.arena.players.length === 0) {
      arenaInstances.delete(instanceId);
      continue;
    }
    publishArenaEvents(room, reference.arena, updateArena(reference.arena, now), now);
    if (reference.arena.state === 'defeat' && reference.arena.respawnAt !== null && now >= reference.arena.respawnAt) {
      for (const participant of [...reference.arena.players]) {
        const member = room.players.get(participant.playerId);
        if (member) leaveArena(room, member, now, true);
      }
      continue;
    }
    if (now >= reference.arena.nextStateAt) {
      broadcastArenaSnapshot(room, reference.arena, now);
      reference.arena.nextStateAt = now + ARENA_CONFIG.tickIntervalMs;
    }
  }
}, 50);

setInterval(() => {
  const now = Date.now();
  for (const [instanceId, reference] of [...bowlingGames]) {
    const room = rooms.getRoom(reference.roomId);
    if (!room) {
      bowlingGames.delete(instanceId);
      continue;
    }
    for (const participant of [...reference.game.players]) {
      const member = room.players.get(participant.playerId);
      if ((!member || member.disconnectedAt !== null) && !participant.left) reference.game.removePlayer(participant.playerId, now);
    }
    if (reference.game.players.every((participant) => participant.left)) {
      bowlingGames.delete(instanceId);
      continue;
    }
    const events = reference.game.update(now);
    publishBowlingEvents(room, reference.game, events, now);
    broadcastBowlingSnapshot(room, reference.game, now);
  }
  for (const room of rooms.all()) {
    updateHouseGhost(room, now, (player, message) => send(player.socket, { type: 'notice', message }), (player) => leaveHouse(room, player, now, true));
    broadcastHouseSnapshot(room, now);
    if (room.sepangRace.status === 'countdown' && now >= room.sepangRace.countdownEndsAt) {
      room.sepangRace.status = 'racing';
      room.sepangRace.raceStartedAt = now;
    }
    stepSepangBots(room, now, 0.05);
    broadcastGarageSnapshot(room, now);
  }
}, 50);

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.all()) {
    if (!room.players.size) continue;
    const current = room.jukebox.current;
    if (current?.source !== 'library' && current?.status === 'playing' && current.startedAt !== null && now >= current.startedAt + current.durationSeconds * 1000) advanceJukebox(room, now);
  }
  rooms.cleanupEmptyRooms(now);
}, 1000);

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.all()) {
    for (const player of room.players.values()) {
      if (player.disconnectedAt === null || now - player.disconnectedAt < RESUME_GRACE_MS) continue;
      const remainingRoom = rooms.removePlayer(room.id, player.id);
      inventoryStore.delete(player.id);
      if (remainingRoom) broadcast(remainingRoom, { type: 'player_left', playerId: player.id });
    }
  }
}, 1000);

await Promise.all([persistentData.load(), paintingStore.load()]);
await mkdir(JUKEBOX_CACHE_DIR, { recursive: true });
await rm(THEATER_DIR, { recursive: true, force: true });
await mkdir(THEATER_DIR, { recursive: true });
const toolChecks = await Promise.allSettled([
  execFileAsync(YT_DLP, ['--version'], { timeout: 5000, windowsHide: true }),
  execFileAsync(FFMPEG, ['-version'], { timeout: 5000, windowsHide: true }),
]);
audioToolsAvailable = toolChecks.every((result) => result.status === 'fulfilled');
if (audioToolsAvailable) {
  const ytDlpVersion = toolChecks[0].status === 'fulfilled' ? toolChecks[0].value.stdout.trim().split(/\r?\n/)[0] : '';
  const ffmpegVersion = toolChecks[1].status === 'fulfilled' ? toolChecks[1].value.stdout.trim().split(/\r?\n/)[0] : '';
  console.log(`[jukebox] yt-dlp ${ytDlpVersion}; ${ffmpegVersion}`);
} else {
  if (toolChecks[0].status === 'rejected') console.warn(`[jukebox] yt-dlp check failed (${YT_DLP}):`, toolChecks[0].reason);
  if (toolChecks[1].status === 'rejected') console.warn(`[jukebox] ffmpeg check failed (${FFMPEG}):`, toolChecks[1].reason);
  console.warn('[jukebox] audio preparation is disabled until both media tools are available.');
}
console.log(`[jukebox] YouTube JS runtime: ${YT_DLP_JS_RUNTIME}; cookies file: ${resolve(YT_DLP_COOKIES_PATH)}`);
await cleanupJukeboxCache();
setInterval(() => { void cleanupJukeboxCache().catch((error) => console.error('[jukebox] cache cleanup failed:', error)); }, 60 * 60 * 1000);
server.listen(PORT, () => console.log(`Mengai server listening on http://localhost:${PORT}`));
