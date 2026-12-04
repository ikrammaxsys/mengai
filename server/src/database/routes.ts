import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { catalogVersion, gameCommand, mutations, readGame, writeGame, type GameMutation } from './gameRepository.js';
import { MusicCatalog, parseMusicRegistration } from './musicCatalog.js';

export async function readBody(request: IncomingMessage, limit: number): Promise<Buffer> {
  const parts: Buffer[] = []; let size = 0;
  for await (const part of request) {
    size += Buffer.byteLength(part);
    if (size > limit) throw new Error('Request too large.');
    parts.push(Buffer.from(part));
  }
  return Buffer.concat(parts);
}
function json(response: ServerResponse, status: number, data: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}
export async function streamFile(request: IncomingMessage, response: ServerResponse, path: string, contentType: string): Promise<void> {
  const file = await stat(path); let start = 0; let end = file.size - 1;
  const range = request.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) { response.writeHead(416, { 'Content-Range': `bytes */${file.size}` }); response.end(); return; }
    if (!match[1]) start = Math.max(0, file.size - Number(match[2]));
    else { start = Number(match[1]); if (match[2]) end = Math.min(end, Number(match[2])); }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= file.size) { response.writeHead(416, { 'Content-Range': `bytes */${file.size}` }); response.end(); return; }
  }
  response.writeHead(range ? 206 : 200, { 'Content-Type': contentType, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff', ...(range ? { 'Content-Range': `bytes ${start}-${end}/${file.size}` } : {}) });
  const input = createReadStream(path, { start, end });
  response.on('close', () => input.destroy()); input.on('error', () => response.destroy()); input.pipe(response);
}

export async function routes(request: IncomingMessage, response: ServerResponse, pool: Pool, media: string, music: MusicCatalog): Promise<boolean> {
  const url = new URL(request.url || '/', 'http://localhost'); const path = url.pathname;
  if (request.method === 'GET' && path === '/v1/music/catalog') { json(response, 200, { tracks: await music.entries() }); return true; }
  if (request.method === 'POST' && path === '/v1/music/unavailable') {
    const input = JSON.parse((await readBody(request, 8192)).toString());
    try { await music.recordMissing(input.videoId, input.title); json(response, 200, { registered: true }); }
    catch (error) { if (error instanceof Error && !('code' in error)) json(response, 400, { error: 'Invalid track.' }); else throw error; }
    return true;
  }
  if (request.method === 'POST' && path === '/v1/import/game') {
    const input = JSON.parse((await readBody(request, 64 * 1024 * 1024)).toString());
    if (input.catalogVersion !== catalogVersion || input.snapshot?.version !== 1 || !input.snapshot.rooms || !/^[0-9a-f-]{36}$/i.test(input.operationId || '')) { json(response, 400, { error: 'Invalid import.' }); return true; }
    const fingerprint = createHash('sha256').update(JSON.stringify(input.snapshot)).digest('hex');
    const db = await pool.connect();
    try {
      await db.query('BEGIN'); await db.query('SELECT pg_advisory_xact_lock(71842301)');
      const previous = await db.query('SELECT fingerprint FROM api_operations WHERE operation_id=$1', [input.operationId]);
      if (previous.rowCount) {
        if (previous.rows[0].fingerprint !== fingerprint) throw new Error('Import ID conflict.');
      } else {
        if ((await db.query('SELECT 1 FROM game_rooms LIMIT 1')).rowCount) { await db.query('ROLLBACK'); json(response, 409, { error: 'Game tables are not empty. Refusing to overwrite progress.' }); return true; }
        await writeGame(db, input.snapshot);
        await db.query('INSERT INTO api_operations(operation_id,fingerprint,result) VALUES($1,$2,$3)', [input.operationId, fingerprint, '{}']);
      }
      const snapshot = await readGame(db); await db.query('COMMIT'); json(response, 200, { snapshot });
    } finally { await db.query('ROLLBACK'); db.release(); } return true;
  }
  if (request.method === 'GET' && path === '/v1/game') {
    const db = await pool.connect();
    try { await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'); const snapshot = await readGame(db); await db.query('COMMIT'); json(response, 200, { snapshot, catalogVersion }); }
    finally { await db.query('ROLLBACK'); db.release(); } return true;
  }
  if (request.method === 'POST' && path === '/v1/game/commands') {
    let input;
    try { input = JSON.parse((await readBody(request, 128 * 1024)).toString()); } catch { json(response, 400, { error: 'Invalid command.' }); return true; }
    if (!/^[0-9a-f-]{36}$/i.test(input.operationId || '') || !mutations.includes(input.method) || !Array.isArray(input.args) || input.catalogVersion !== catalogVersion) { json(response, 400, { error: 'Invalid command or catalog version.' }); return true; }
    const fingerprint = createHash('sha256').update(JSON.stringify([input.method, input.args])).digest('hex');
    const db = await pool.connect();
    try {
      await db.query('BEGIN'); await db.query('SELECT pg_advisory_xact_lock(71842301)');
      const previous = await db.query('SELECT fingerprint,result FROM api_operations WHERE operation_id=$1', [input.operationId]);
      if (previous.rowCount && previous.rows[0].fingerprint !== fingerprint) { await db.query('ROLLBACK'); json(response, 409, { error: 'Operation ID reused with different arguments.' }); return true; }
      let result = previous.rows[0]?.result;
      if (!previous.rowCount) {
        result = (await gameCommand(db, input.method as GameMutation, input.args)) ?? null;
        await db.query('INSERT INTO api_operations(operation_id,fingerprint,result) VALUES($1,$2,$3)', [input.operationId, fingerprint, JSON.stringify(result)]);
      }
      const snapshot = await readGame(db); await db.query('COMMIT'); json(response, 200, { result, snapshot, catalogVersion });
    } catch (error) {
      await db.query('ROLLBACK');
      if (error instanceof Error && !('code' in error)) { json(response, 400, { error: error.message }); return true; }
      throw error;
    } finally { db.release(); }
    return true;
  }
  if (request.method === 'GET' && path === '/v1/paintings') {
    const result = await pool.query('SELECT id,room_id AS room,player_name AS name,title,author,saved_at AS "savedAt" FROM paintings ORDER BY saved_at,id');
    json(response, 200, { items: result.rows.map(r => ({ ...r, savedAt: Number(r.savedAt), imageUrl: `/api/paintings/${r.id}.png` })) }); return true;
  }
  const image = /^\/v1\/paintings\/([0-9a-f-]{36})$/.exec(path);
  if (image && request.method === 'GET') {
    const found = await pool.query('SELECT storage_key FROM paintings WHERE id=$1', [image[1]]);
    if (!found.rowCount) json(response, 404, { error: 'Painting not found.' });
    else await streamFile(request, response, join(media, 'paintings', found.rows[0].storage_key), 'image/png');
    return true;
  }
  if (image && request.method === 'PUT') {
    const body = JSON.parse((await readBody(request, 6 * 1024 * 1024)).toString());
    if (typeof body.room !== 'string' || typeof body.name !== 'string' || typeof body.title !== 'string' || typeof body.imageData !== 'string'
      || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.imageData.replace(/^data:image\/png;base64,/, '')) || !body.imageData.startsWith('data:image/png;base64,')) { json(response, 400, { error: 'Invalid painting.' }); return true; }
    const bytes = Buffer.from(body.imageData.slice('data:image/png;base64,'.length), 'base64');
    if (bytes.length > 4 * 1024 * 1024 || !bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) { json(response, 400, { error: 'Invalid PNG.' }); return true; }
    const storageKey = `${image[1]}-${createHash('sha256').update(bytes).digest('hex')}.png`;
    const directory = join(media, 'paintings'); await mkdir(directory, { recursive: true });
    const filename = join(directory, storageKey); await writeFile(filename, bytes);
    await pool.query('INSERT INTO paintings VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO NOTHING', [image[1], body.room, body.name.trim().toLocaleLowerCase(), body.title.trim().slice(0, 50) || 'Untitled', body.author || body.name, body.savedAt || Date.now(), storageKey]);
    json(response, 200, { id: image[1] }); return true;
  }
  const audio = /^\/v1\/music\/files\/([A-Za-z0-9_-]{11})$/.exec(path);
  if (audio && request.method === 'GET') { await streamFile(request, response, music.file(audio[1]), 'audio/mpeg'); return true; }
  if (audio && request.method === 'PUT') {
    const track = parseMusicRegistration({ videoId: audio[1], title: url.searchParams.get('title'), durationSeconds: Number(url.searchParams.get('duration')) });
    const bytes = await readBody(request, 32 * 1024 * 1024);
    if (!bytes.length) { json(response, 400, { error: 'Empty audio.' }); return true; }
    const destination = music.file(track.videoId); await mkdir(join(destination, '..'), { recursive: true });
    const temporary = `${destination}.${randomUUID()}.tmp`;
    try { await writeFile(temporary, bytes); await rename(temporary, destination); await music.register(track); }
    finally { await rm(temporary, { force: true }); }
    json(response, 200, { id: track.videoId }); return true;
  }
  return false;
}
