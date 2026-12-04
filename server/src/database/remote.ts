import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { JsonGameDataStore, type StoredGameData } from '../persistence.js';
import { mutations, catalogVersion } from './gameRepository.js';
import type { SavedPainting } from '../../../shared/painting.js';

export class ApiError extends Error { constructor(readonly status: number, message: string) { super(message); } }
export interface RemoteTrack { id: string; title: string; durationSeconds: number; playbackUrl: string }
export class PersistenceClient {
  available = false;
  constructor(readonly url: string, private readonly token: string) {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(parsed.hostname))) throw new Error('Persistence API requires HTTPS outside localhost.');
    if (!token) throw new Error('PERSISTENCE_API_TOKEN is required.');
  }
  async request(path: string, init: RequestInit = {}): Promise<Response> {
    try {
      const timeout = path.includes('/music/files/') ? 600000 : path.startsWith('/v1/paintings/') ? 60000 : 10000;
      const result = await fetch(`${this.url.replace(/\/$/, '')}${path}`, { ...init, headers: { ...Object.fromEntries(new Headers(init.headers)), Authorization: `Bearer ${this.token}` }, signal: AbortSignal.timeout(timeout) });
      if (!result.ok) throw new ApiError(result.status, result.status < 500 ? (await result.json()).error || 'Request rejected.' : 'Persistent storage is unavailable.');
      this.available = true; return result;
    } catch (error) { if (!(error instanceof ApiError) || error.status >= 500) this.available = false; throw error; }
  }
  async json<T>(path: string, body?: unknown, method = 'POST'): Promise<T> {
    return await (await this.request(path, body === undefined ? {} : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json() as T;
  }
  async tracks(): Promise<RemoteTrack[]> { return (await this.json<{ tracks: RemoteTrack[] }>('/v1/music')).tracks; }
}

export function remoteGame(client: PersistenceClient): JsonGameDataStore {
  const cache = new JsonGameDataStore(); let queue: Promise<unknown> = Promise.resolve();
  const inflight = new Set<string>(); let refreshing = false;
  const sync = (payload: { snapshot: StoredGameData; catalogVersion: string }) => {
    if (payload.catalogVersion !== catalogVersion) throw new Error('Game and API shop catalogs differ.');
    cache.replaceData(payload.snapshot);
  };
  const refresh = () => {
    const job = queue.then(async () => { sync(await client.json('/v1/game')); });
    queue = job.catch(() => undefined); return job;
  };
  return new Proxy(cache, {
    get(target, key) {
      if (key === 'load') return async () => {
        for (let attempt = 0; ; attempt++) {
          try { await refresh(); break; } catch (error) { if (attempt >= 14) throw error; await delay(1000); }
        }
        setInterval(() => {
          if (inflight.size || refreshing) return;
          refreshing = true;
          void refresh().catch(() => { client.available = false; }).finally(() => { refreshing = false; });
        }, 3000).unref();
      };
      if (mutations.includes(key as typeof mutations[number])) return (...args: unknown[]) => {
        const identity = `${args[0]}\0${String(args[1]).trim().toLocaleLowerCase()}`;
        if (inflight.has(identity)) return Promise.reject(new Error('A previous save is still pending. Please wait.'));
        inflight.add(identity);
        const body = { method: key, args, operationId: randomUUID(), catalogVersion };
        const job = queue.then(async () => {
          for (;;) {
            try {
              const result = await client.json<{ snapshot: StoredGameData; catalogVersion: string; result: unknown }>('/v1/game/commands', body);
              sync(result); return result.result;
            } catch (error) {
              if (error instanceof ApiError && error.status < 500) throw new Error(`${String(key)}: ${error.message}`);
              client.available = false;
              // Preserve this operation ID until its commit status is known; never replay with a new ID.
              await delay(2000);
            }
          }
        });
        const completed = job.finally(() => inflight.delete(identity));
        queue = completed.catch(() => undefined); return completed;
      };
      const value = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

interface PaintingRow extends SavedPainting { room: string; name: string }
export class RemotePaintingStore {
  private items: PaintingRow[] = [];
  constructor(private readonly client: PersistenceClient) {}
  async load(): Promise<void> { this.items = (await this.client.json<{ items: PaintingRow[] }>('/v1/paintings')).items; }
  list(room: string, name: string): SavedPainting[] { return this.items.filter(p => p.room === room && p.name === name.trim().toLocaleLowerCase()).map(({ room: _room, name: _name, ...item }) => item); }
  get(room: string, name: string, id: string): SavedPainting | null { return this.list(room, name).find(p => p.id === id) || null; }
  async getImageData(id: string): Promise<string | null> {
    try { const response = await this.client.request(`/v1/paintings/${id}`); return `data:image/png;base64,${Buffer.from(await response.arrayBuffer()).toString('base64')}`; }
    catch (error) { if (error instanceof ApiError && error.status === 404) return null; throw error; }
  }
  async save(room: string, name: string, title: string, imageData: string): Promise<SavedPainting> {
    const id = randomUUID(); const savedAt = Date.now();
    const body = { room, name, title, imageData, savedAt };
    for (;;) {
      try { await this.client.json(`/v1/paintings/${id}`, body, 'PUT'); break; }
      catch (error) { if (error instanceof ApiError && error.status < 500) throw error; await delay(2000); }
    }
    const painting = { id, title: title.trim().slice(0, 50) || 'Untitled', author: name, savedAt, imageUrl: `/api/paintings/${id}.png` };
    this.items.push({ ...painting, room, name: name.trim().toLocaleLowerCase() }); return painting;
  }
  async flush(): Promise<void> {}
}
