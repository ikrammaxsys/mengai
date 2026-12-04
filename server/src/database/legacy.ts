import { readFile } from 'node:fs/promises';
import { dirname, join, parse } from 'node:path';
import { normalizeShopData } from '../shop.js';
import type { StoredGameData } from '../persistence.js';

export async function legacyGame(file: string): Promise<StoredGameData> {
  const data = JSON.parse(await readFile(file, 'utf8')) as StoredGameData;
  if (data.version !== 1 || !data.rooms || typeof data.rooms !== 'object') throw new Error('Invalid game save.');
  let shops: Record<string, Record<string, unknown>> | undefined;
  if (data.shopRevision !== undefined) {
    const { base, name, ext } = parse(file);
    const shop = JSON.parse(await readFile(join(dirname(file), base === 'pond-data.json' ? 'shop-data.json' : `${name}.shop${ext || '.json'}`), 'utf8'));
    shops = shop.version === 1 && Array.isArray(shop.snapshots) ? shop.snapshots.find((s: { revision: string }) => s.revision === data.shopRevision)?.rooms : undefined;
    if (!shops) throw new Error('No matching shop revision. Import aborted.');
  }
  for (const [roomId, room] of Object.entries(data.rooms)) {
    room.catches ??= [];
    room.campfireCooking ??= null;
    if (['__proto__','prototype','constructor'].includes(roomId) || !Array.isArray(room.catches) || !room.players) throw new Error('Invalid room.');
    for (const [name, player] of Object.entries(room.players)) {
      player.inventory ??= [];
      if (['__proto__','prototype','constructor'].includes(name) || !Array.isArray(player.inventory)) throw new Error('Invalid player.');
      player.shop = normalizeShopData((shops ? shops[roomId]?.[name] : player.shop) as Parameters<typeof normalizeShopData>[0]);
    }
  }
  delete data.shopRevision;
  return data;
}
