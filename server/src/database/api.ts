import 'dotenv/config';
import { config } from 'dotenv';
import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { MusicCatalog, parseMusicRegistration } from './musicCatalog.js';
import { routes } from './routes.js';

config({ path: process.env.PERSISTENCE_ENV_FILE || '.env.persistence.local', quiet: true });

const token = process.env.PERSISTENCE_API_TOKEN;
if (!token || Buffer.byteLength(token) < 32) throw new Error('PERSISTENCE_API_TOKEN must contain at least 32 bytes.');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
const database = new Pool({ connectionString: process.env.DATABASE_URL, max: 10, connectionTimeoutMillis: 5000, statement_timeout: 10000 });
database.on('error', () => console.error('[persistence-api] Database connection failed.'));
const catalog = new MusicCatalog(database, resolve(process.env.PERSISTENCE_MUSIC_DIR || 'server/media/music'));
const expectedAuthorization = Buffer.from(`Bearer ${token}`);

await database.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));

const server = createServer(async (request, response) => {
  const supplied = Buffer.from(request.headers.authorization || '');
  const reply = (status: number, data: unknown) => {
    response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(data));
  };
  if (supplied.length !== expectedAuthorization.length || !timingSafeEqual(supplied, expectedAuthorization)) {
    reply(401, { error: 'Unauthorized.' }); return;
  }
  try {
    if (await routes(request, response, database, resolve(process.env.PERSISTENCE_MEDIA_DIR || 'server/media'), catalog)) return;
    const path = new URL(request.url || '/', 'http://localhost').pathname;
    if (request.method === 'GET' && path === '/health') {
      await database.query('SELECT 1'); reply(200, { ready: true }); return;
    }
    if (request.method === 'GET' && path === '/v1/music') {
      reply(200, { tracks: await catalog.list() }); return;
    }
    if (request.method === 'POST' && path === '/v1/music') {
      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of request) {
        bytes += Buffer.byteLength(chunk);
        if (bytes > 8192) { reply(413, { error: 'Request too large.' }); return; }
        chunks.push(Buffer.from(chunk));
      }
      let track;
      try { track = parseMusicRegistration(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reply(400, { error: 'Invalid music registration.' }); return; }
      await catalog.register(track);
      reply(200, { id: track.videoId }); return;
    }
    reply(404, { error: 'Not found.' });
  } catch {
    reply(503, { error: 'Persistent storage is unavailable.' });
  }
});
server.requestTimeout = 15000;
server.headersTimeout = 10000;
server.listen(Number(process.env.PERSISTENCE_API_PORT || 4100), process.env.PERSISTENCE_API_HOST || '127.0.0.1', () => console.log('[persistence-api] Ready'));
async function shutdown() {
  server.close();
  server.closeIdleConnections();
  await database.end();
}
process.once('SIGTERM', () => { void shutdown(); });
process.once('SIGINT', () => { void shutdown(); });
