import 'dotenv/config';
import { config } from 'dotenv';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdtemp, readdir, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { Pool } from 'pg';
import { PersistenceClient, remoteGame, RemotePaintingStore } from '../server/src/database/remote.js';
import { catalogVersion } from '../server/src/database/gameRepository.js';
import { normalizeShopData } from '../server/src/shop.js';
import type { StoredGameData } from '../server/src/persistence.js';
import type { CatchEntry } from '../server/src/types.js';
import { WebSocket } from 'ws';
import { resolve } from 'node:path';

config({ path: process.env.PERSISTENCE_ENV_FILE || '.env.persistence.local', quiet: true });
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required for integration tests.');
const admin = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const schema = `mengai_test_${randomUUID().replaceAll('-', '')}`;
const directory = await mkdtemp(join(tmpdir(), 'mengai-postgres-'));
const mediaBackup = await mkdtemp(join(tmpdir(), 'mengai-media-backup-'));
const connection = new URL(process.env.DATABASE_URL);
connection.searchParams.set('options', `-c search_path=${schema}`);
const port = 4200 + Math.floor(Math.random() * 400);
const token = randomUUID() + randomUUID();
let server: ChildProcess | undefined;
let gameProcess: ChildProcess | undefined;
const sockets: WebSocket[] = [];
const client = new PersistenceClient(`http://127.0.0.1:${port}`, token);
const stop = () => {
  if (!server || server.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill.exe', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  else server.kill('SIGTERM');
};
async function start() {
  server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server/src/database/api.ts'], {
    env: { ...process.env, DATABASE_URL: connection.toString(), PERSISTENCE_API_PORT: String(port), PERSISTENCE_API_HOST: '127.0.0.1', PERSISTENCE_API_TOKEN: token, PERSISTENCE_MEDIA_DIR: directory, PERSISTENCE_MUSIC_DIR: join(directory, 'music') }, stdio: 'ignore',
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    try { await client.json('/health'); return; } catch { if (server.exitCode !== null) throw new Error('Test API exited.'); await delay(150); }
  }
  throw new Error('Test API did not become ready.');
}
const snapshot = { version: 1, rooms: { integration: { catches: [], campfireCooking: null, players: { river: { inventory: [], shop: normalizeShopData(undefined) } } } } };
async function command(method: string, args: unknown[], operationId = randomUUID()) {
  return await client.json<{ result: unknown; snapshot: StoredGameData }>('/v1/game/commands', { method, args, operationId, catalogVersion });
}
try {
  await admin.query(`CREATE SCHEMA ${schema}`);
  await start();
  assert.equal((await fetch(`${client.url}/health`)).status, 401);
  const importId = randomUUID();
  await client.json('/v1/import/game', { snapshot, operationId: importId, catalogVersion });
  await client.json('/v1/import/game', { snapshot, operationId: importId, catalogVersion });
  await assert.rejects(client.json('/v1/import/game', { snapshot, operationId: randomUUID(), catalogVersion }), /not empty/);
  const id = randomUUID();
  const reward = await command('recordFlappy', ['integration', 'River', 5, 'flappyBest'], id);
  const duplicate = await command('recordFlappy', ['integration', 'River', 5, 'flappyBest'], id);
  assert.deepEqual(duplicate.result, reward.result);
  assert.equal(duplicate.snapshot.rooms.integration.players.river.shop?.coins, reward.snapshot.rooms.integration.players.river.shop?.coins);
  await assert.rejects(command('recordFlappy', ['integration', 'River', 6, 'flappyBest'], id), /reused/);
  await Promise.all([command('recordFlappy', ['integration', 'River', 10, 'flappyBest']), command('recordFlappy', ['integration', 'Other', 20, 'flappyBest'])]);
  const latest = await client.json<{ snapshot: StoredGameData }>('/v1/game');
  assert.equal(latest.snapshot.rooms.integration.players.river.flappyBest, 10);
  assert.equal(latest.snapshot.rooms.integration.players.other.flappyBest, 20);
  await assert.rejects(command('recordFlappy', ['integration', 'River', -3]), /Invalid command arguments/);
  const stable = JSON.stringify((await client.json<{ snapshot: unknown }>('/v1/game')).snapshot);
  await assert.rejects(command('buyItem', ['integration', 'River', { bad: true }]), /Invalid command arguments/);
  assert.equal(JSON.stringify((await client.json<{ snapshot: unknown }>('/v1/game')).snapshot), stable);
  const game = remoteGame(client); await game.load();
  assert.equal(game.flappyBest('integration', 'River'), 10);
  await game.recordBowlingBestScore('integration', 'River', 120);
  assert.equal(game.playerFish('integration', 'River').bowlingBestScore, 120);
  const caughtAt = Date.now(); const catchId = randomUUID();
  const catchEntry: CatchEntry = { id: catchId, playerId: 'test-player', playerName: 'River', species: 'bluegill', rarity: 'common', weightKg: 0.2, timestamp: caughtAt };
  await game.recordCatch('integration', 'River', catchEntry, { catchId, species: 'bluegill', rarity: 'common', weightKg: 0.2, caughtAt });
  const catchDate = await admin.query<{ caught_at: Date }>(`SELECT caught_at FROM ${schema}.catch_history WHERE catch_id=$1`, [catchId]);
  assert.equal(catchDate.rows[0].caught_at.getTime(), caughtAt, 'catch date/time preserves original milliseconds');
  assert.equal(game.playerFish('integration', 'River').items.length, 1);
  await game.setFavourite('integration', 'River', catchId, true);
  assert.throws(() => game.quoteSale('integration', 'River', [catchId]), /protected/);
  await game.setFavourite('integration', 'River', catchId, false);
  await game.sellSelected('integration', 'River', game.quoteSale('integration', 'River', [catchId]));
  assert.equal(game.playerFish('integration', 'River').items.length, 0);
  assert.equal(game.playerFish('integration', 'River').totalCaught, 1);
  await game.recordCrocodileVictory('integration', 'River', 'test-encounter');
  await game.sellTrophy('integration', 'River', 'test-encounter');
  const beforeDuplicateTrophy = game.playerEconomy('integration', 'River').coins;
  assert.equal(await game.sellTrophy('integration', 'River', 'test-encounter'), null);
  assert.equal(game.playerEconomy('integration', 'River').coins, beforeDuplicateTrophy);
  const paintings = new RemotePaintingStore(client); await paintings.load();
  const png = `data:image/png;base64,${Buffer.from([137,80,78,71,13,10,26,10]).toString('base64')}`;
  const painting = await paintings.save('integration', 'River', 'Pond', png);
  const fresh = new RemotePaintingStore(client); await fresh.load();
  assert.equal(fresh.list('integration', 'river').length, 1);
  assert.equal(fresh.list('another', 'river').length, 0);
  assert.equal(await fresh.getImageData(painting.id), png);
  const audio = Buffer.from('integration-audio-fixture');
  await client.request('/v1/music/files/abcdefghijk?title=Test%20track&duration=120', { method: 'PUT', body: audio });
  await client.request('/v1/music/files/abcdefghijk?title=Test%20track&duration=120', { method: 'PUT', body: audio });
  assert.equal((await client.tracks()).length, 1);
  await client.json('/v1/music/unavailable', { videoId: 'missing1234', title: 'Unavailable legacy track' });
  assert.equal((await client.tracks()).length, 1);
  const range = await client.request('/v1/music/files/abcdefghijk', { headers: { Range: 'bytes=0-3' } });
  assert.equal(range.status, 206); assert.equal(Buffer.from(await range.arrayBuffer()).toString(), audio.subarray(0, 4).toString());
  stop(); await delay(300);
  const paintingFile = (await readdir(join(directory, 'paintings')))[0];
  await copyFile(join(directory, 'paintings', paintingFile), join(mediaBackup, paintingFile));
  await copyFile(join(directory, 'music', 'abcdefghijk.mp3'), join(mediaBackup, 'abcdefghijk.mp3'));
  await unlink(join(directory, 'paintings', paintingFile));
  await unlink(join(directory, 'music', 'abcdefghijk.mp3'));
  await copyFile(join(mediaBackup, paintingFile), join(directory, 'paintings', paintingFile));
  await copyFile(join(mediaBackup, 'abcdefghijk.mp3'), join(directory, 'music', 'abcdefghijk.mp3'));
  await start();
  assert.equal((await client.tracks()).length, 1);
  assert.equal(Buffer.from(await (await client.request('/v1/music/files/abcdefghijk')).arrayBuffer()).toString(), audio.toString());
  assert.equal(await fresh.getImageData(painting.id), png);
  stop();
  await assert.rejects(client.json('/health'));
  assert.equal(client.available, false);
  const pendingSave = game.recordBowlingBestScore('integration', 'River', 121);
  await assert.rejects(game.recordBowlingBestScore('integration', 'River', 122), /still pending/);
  await start(); await pendingSave;
  assert.equal(game.playerFish('integration', 'River').bowlingBestScore, 121);
  await client.json('/health'); assert.equal(client.available, true);
  const gamePort = port + 1000;
  gameProcess = spawn(process.execPath, [resolve('node_modules/tsx/dist/cli.mjs'), resolve('server/src/index.ts')], {
    cwd: directory,
    env: { ...process.env, PERSISTENCE_MODE: 'api', PERSISTENCE_API_URL: client.url, PERSISTENCE_API_TOKEN: token, PORT: String(gamePort), SERVER_LOG_FILE: join(directory, 'game.log'), YT_DLP_PATH: '__disabled_for_test__', FFMPEG_PATH: '__disabled_for_test__' }, stdio: 'ignore',
  });
  for (let attempt = 0; ; attempt++) {
    try { const r = await fetch(`http://127.0.0.1:${gamePort}/api/rooms`); if (r.ok) break; } catch {}
    if (attempt > 100 || gameProcess.exitCode !== null) throw new Error('Remote-backed game did not start.');
    await delay(150);
  }
  const connect = async (name: string) => {
    const socket = new WebSocket(`ws://127.0.0.1:${gamePort}`); sockets.push(socket);
    const messages: Array<Record<string, unknown>> = [];
    socket.on('message', raw => messages.push(JSON.parse(raw.toString())));
    await new Promise<void>((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
    socket.send(JSON.stringify({ type: 'join', room: 'integration', name }));
    const wait = async (type: string) => { for (let n = 0; n < 100; n++) { const index = messages.findIndex(m => m.type === type); if (index >= 0) return messages.splice(index, 1)[0]; await delay(100); } throw new Error(`Game message timeout: ${type}`); };
    return { socket, wait };
  };
  const first = await connect('River'); const joined = await first.wait('joined');
  assert.equal(joined.bowlingBestScore, 121);
  const second = await connect('Other'); await second.wait('joined');
  first.socket.send(JSON.stringify({ type: 'chat', text: 'database-backed chat' })); await second.wait('chat');
  const library = await (await fetch(`http://127.0.0.1:${gamePort}/api/jukebox/library`)).json() as { tracks: Array<{ id: string }> };
  assert.equal(library.tracks[0].id, 'yt_abcdefghijk');
  const gameAudio = await fetch(`http://127.0.0.1:${gamePort}/api/jukebox/library/yt_abcdefghijk.mp3`, { headers: { Range: 'bytes=0-3' } });
  assert.equal(gameAudio.status, 206);
  assert.equal(Buffer.from(await gameAudio.arrayBuffer()).toString(), audio.subarray(0, 4).toString());
  stop(); await delay(4000);
  first.socket.send(JSON.stringify({ type: 'chat', text: 'chat during outage' })); await second.wait('chat');
  first.socket.send(JSON.stringify({ type: 'fish_cast' })); await first.wait('notice');
  await start(); await delay(4000);
  console.log('PostgreSQL API integration passed: isolated import, retries, concurrency, rejected writes, remote game adapter, painting isolation, durable music, byte ranges, restart and outage recovery.');
  console.log('Two-client game checks passed: PostgreSQL progress on join, in-app music catalog, audio proxy, chat during outage, and paused saving actions.');
} finally {
  for (const socket of sockets) socket.terminate();
  if (gameProcess?.pid) {
    if (process.platform === 'win32') spawnSync('taskkill.exe', ['/PID', String(gameProcess.pid), '/T', '/F'], { stdio: 'ignore' });
    else gameProcess.kill('SIGTERM');
  }
  stop();
  if (!/^mengai_test_[0-9a-f]{32}$/.test(schema)) throw new Error('Invalid test schema cleanup target.');
  await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await admin.end();
  await rm(directory, { recursive: true, force: true });
  await rm(mediaBackup, { recursive: true, force: true });
}
