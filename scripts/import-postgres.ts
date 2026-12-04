import 'dotenv/config';
import { config } from 'dotenv';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { legacyGame } from '../server/src/database/legacy.js';
import { PersistenceClient } from '../server/src/database/remote.js';
import { catalogVersion } from '../server/src/database/gameRepository.js';

config({ path: process.env.PERSISTENCE_ENV_FILE || '.env.persistence.local', quiet: true });
const directory = resolve(process.env.IMPORT_DATA_DIR || 'server/data');
const snapshot = await legacyGame(join(directory, 'pond-data.json'));
const rooms = Object.values(snapshot.rooms);
const summary = {
  rooms: rooms.length,
  players: rooms.reduce((n, room) => n + Object.keys(room.players).length, 0),
  catches: rooms.reduce((n, room) => n + room.catches.length, 0),
  inventory: rooms.reduce((n, room) => n + Object.values(room.players).reduce((p, player) => p + player.inventory.length, 0), 0),
  applied: false,
};
if (!process.argv.includes('--apply')) { console.log(JSON.stringify(summary)); console.log('Dry run. Stop game writers, back up saves/media, then use --apply. Originals are never rewritten.'); }
else {
  const client = new PersistenceClient(process.env.PERSISTENCE_API_URL || 'http://127.0.0.1:4100', process.env.PERSISTENCE_API_TOKEN || '');
  const hash = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
  const operationId = `${hash.slice(0,8)}-${hash.slice(8,12)}-4${hash.slice(13,16)}-a${hash.slice(17,20)}-${hash.slice(20,32)}`;
  const imported = await client.json<{ snapshot: typeof snapshot }>('/v1/import/game', { snapshot, operationId, catalogVersion });
  const canonical = (value: unknown): string => {
    if (Array.isArray(value)) return JSON.stringify(value.map(item => canonical(item)).sort());
    if (value && typeof value === 'object') return JSON.stringify(Object.entries(value).sort(([a],[b]) => a.localeCompare(b)).map(([key,item]) => [key, canonical(item)]));
    return JSON.stringify(value);
  };
  if (canonical(imported.snapshot) !== canonical(snapshot)) throw new Error('Imported game reconciliation failed. Do not reopen the game.');
  let paintings = 0; let music = 0; let missingAudio = 0;
  let paintingData: { version: number; rooms: Record<string, Record<string, Array<{ id: string; title: string; author: string; savedAt: number; imageData: string }>>> } = { version: 1, rooms: {} };
  try { paintingData = JSON.parse(await readFile(join(directory, 'painting-data.json'), 'utf8')); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  if (paintingData.version !== 1) throw new Error('Unsupported painting save.');
  for (const [room, players] of Object.entries(paintingData.rooms)) for (const [name, items] of Object.entries(players)) for (const image of items) {
    await client.json(`/v1/paintings/${image.id}`, { ...image, room, name }, 'PUT');
    const stored = Buffer.from(await (await client.request(`/v1/paintings/${image.id}`)).arrayBuffer());
    if (!stored.equals(Buffer.from(image.imageData.split(',')[1], 'base64'))) throw new Error('Painting reconciliation failed.');
    paintings++;
  }
  const musicDir = resolve(process.env.IMPORT_MUSIC_DIR || 'cache/music');
  let tracks: Array<{ id: string; title: string }> = [];
  try { tracks = JSON.parse(await readFile(join(musicDir, 'song-map.json'), 'utf8')); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  for (const track of tracks) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(track.id)) throw new Error('Invalid legacy music ID.');
    let bytes: Buffer;
    try { bytes = await readFile(join(musicDir, `${track.id}.mp3`)); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') { await client.json('/v1/music/unavailable', { videoId: track.id, title: track.title }); missingAudio++; continue; } throw error; }
    const duration = Math.min(360, Math.max(1, Math.round(bytes.length * 8 / 128000)));
    await client.request(`/v1/music/files/${track.id}?title=${encodeURIComponent(track.title)}&duration=${duration}`, { method: 'PUT', body: new Uint8Array(bytes) }); music++;
  }
  console.log(JSON.stringify({ ...summary, applied: true, reconciled: true, paintings, music, missingAudio }));
  if (missingAudio) console.warn('Some legacy music files are missing; originals remain unchanged. Restore their audio before declaring migration complete.');
}
