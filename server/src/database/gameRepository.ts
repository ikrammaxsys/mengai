import type { PoolClient } from 'pg';
import { JsonGameDataStore, type StoredGameData } from '../persistence.js';
import { createHash } from 'node:crypto';
import { SHOP_CONFIG } from '../shop.js';
import { SHOP_SLOTS } from '../../../shared/shop.js';
import { FISH_CONFIG } from '../../../shared/fishConfig.js';

const overridesEnabled = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';
export const catalogVersion = createHash('sha256').update(JSON.stringify({ catalog: SHOP_CONFIG, timezone: process.env.ECONOMY_TIME_ZONE || 'Asia/Kuala_Lumpur', coins: overridesEnabled ? process.env.MONEY_OVERRIDE_COINS || '' : '', scrap: overridesEnabled ? process.env.SCRAP_OVERRIDE_COUNT || '' : '', koi: overridesEnabled ? process.env.KOI_EMAS_OVERRIDE_COUNT || '' : '' })).digest('hex');
export const mutations = [
  'recordFlappy', 'recordCrocodileKill', 'recordCrocodileVictory', 'sellTrophy',
  'recordBowlingBestScore', 'recordCatch', 'recordJunk', 'releaseFish', 'startCooking',
  'finishCooking', 'sellSelected', 'setFavourite', 'sellFish', 'buyItem', 'equipItem',
  'customizeTransport', 'pinItem',
] as const;
export type GameMutation = typeof mutations[number];

export async function readGame(db: PoolClient): Promise<StoredGameData> {
  const data: StoredGameData = { version: 1, rooms: Object.create(null) };
  for (const r of (await db.query('SELECT room_id,cooking FROM game_rooms')).rows) {
    data.rooms[r.room_id] = { catches: [], players: Object.create(null), campfireCooking: r.cooking };
  }
  for (const r of (await db.query('SELECT room_id,player_name,attributes FROM game_players')).rows) {
    data.rooms[r.room_id].players[r.player_name] = { ...r.attributes, inventory: [] };
  }
  for (const r of (await db.query('SELECT room_id,player_name,data FROM player_economy')).rows) data.rooms[r.room_id].players[r.player_name].shop = r.data;
  for (const r of (await db.query('SELECT room_id,player_name,data FROM player_inventory ORDER BY data->>\'caughtAt\',catch_id')).rows) data.rooms[r.room_id].players[r.player_name].inventory.push(r.data);
  for (const r of (await db.query('SELECT room_id,data FROM catch_history ORDER BY caught_at,catch_id')).rows) data.rooms[r.room_id].catches.push(r.data);
  return data;
}

export async function writeGame(db: PoolClient, data: StoredGameData): Promise<void> {
  // The transaction advisory lock serializes economy and global-board rewards across API processes.
  for (const [roomId, room] of Object.entries(data.rooms)) {
    await db.query('INSERT INTO game_rooms VALUES($1,$2) ON CONFLICT(room_id) DO UPDATE SET cooking=$2', [roomId, JSON.stringify(room.campfireCooking)]);
    for (const [name, player] of Object.entries(room.players)) {
      const { inventory, shop, ...attributes } = player;
      await db.query('INSERT INTO game_players VALUES($1,$2,$3) ON CONFLICT(room_id,player_name) DO UPDATE SET attributes=$3', [roomId, name, JSON.stringify(attributes)]);
      if (shop) await db.query('INSERT INTO player_economy VALUES($1,$2,$3) ON CONFLICT(room_id,player_name) DO UPDATE SET data=$3', [roomId, name, JSON.stringify(shop)]);
      await db.query('DELETE FROM player_inventory WHERE room_id=$1 AND player_name=$2', [roomId, name]);
      for (const item of inventory) await db.query('INSERT INTO player_inventory VALUES($1,$2,$3,$4)', [roomId, name, item.catchId, JSON.stringify(item)]);
    }
    for (const item of room.catches) await db.query('INSERT INTO catch_history(room_id,catch_id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [roomId, item.id, JSON.stringify(item)]);
  }
}

export async function gameCommand(db: PoolClient, method: GameMutation, args: unknown[]): Promise<unknown> {
  const room = args[0];
  const name = args[1];
  if (typeof room !== 'string' || !room || room.length > 24 || ['__proto__','constructor','prototype'].includes(room)
    || typeof name !== 'string' || !name || name.length > (method === 'finishCooking' ? 100 : 16)) throw new Error('Invalid identity.');
  const text = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length <= 200;
  const integer = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
  const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  const catchItem = (v: unknown) => {
    if (!record(v) || !text(v.catchId) || !text(v.species) || typeof v.weightKg !== 'number' || !Number.isFinite(v.weightKg) || typeof v.caughtAt !== 'number' || !Number.isSafeInteger(v.caughtAt)) return false;
    const species = FISH_CONFIG.species.find(species => species.id === v.species);
    return !!species && v.rarity === species.rarity && v.weightKg >= species.minKg && v.weightKg <= species.maxKg;
  };
  const third = args[2];
  let valid = false;
  switch (method) {
    case 'recordCrocodileKill': valid = args.length === 2; break;
    case 'finishCooking': valid = args.length === 2; break;
    case 'recordFlappy': valid = args.length >= 3 && args.length <= 4 && integer(third) && (args[3] === undefined || ['flappyBest','spaceBest','dinoBest','cookingBest'].includes(String(args[3]))); break;
    case 'recordBowlingBestScore': valid = args.length === 3 && integer(third) && Number(third) <= 300; break;
    case 'recordCrocodileVictory': case 'sellTrophy': case 'releaseFish': case 'buyItem': valid = args.length === 3 && text(third); break;
    case 'pinItem': valid = args.length === 3 && (third === null || text(third)); break;
    case 'equipItem': valid = args.length === 4 && SHOP_SLOTS.some(slot => slot === third) && (args[3] === null || text(args[3])); break;
    case 'customizeTransport': valid = args.length === 5 && text(third) && integer(args[3]) && typeof args[4] === 'boolean'; break;
    case 'setFavourite': valid = args.length === 4 && text(third) && typeof args[3] === 'boolean'; break;
    case 'sellFish': valid = args.length === 4 && text(third) && (args[3] === 'all' || integer(args[3])); break;
    case 'recordJunk': valid = args.length === 3 && catchItem(third) && record(third) && third.species === 'kasut-lama'; break;
    case 'recordCatch': {
      const item = args[3];
      valid = args.length === 4 && record(third) && record(item) && catchItem(item) && third.id === item.catchId && third.species === item.species && third.rarity === item.rarity && third.timestamp === item.caughtAt && third.weightKg === item.weightKg && third.playerName === name && text(third.playerId); break;
    }
    case 'startCooking': valid = args.length === 4 && text(third) && record(args[3]) && text(args[3].cookId) && typeof args[3].startedAt === 'number' && Number.isSafeInteger(args[3].startedAt) && typeof args[3].durationMs === 'number' && args[3].durationMs > 0 && args[3].durationMs <= 86400000 && catchItem(args[3].fish) && record(args[3].fish) && args[3].fish.catchId === third; break;
    case 'sellSelected': valid = args.length === 3 && record(third) && Array.isArray(third.catchIds) && third.catchIds.length <= 1000 && third.catchIds.every(text) && integer(third.coins) && typeof third.scrap === 'number' && Number.isSafeInteger(third.scrap) && record(third.balance) && integer(third.balance.coins) && integer(third.balance.scrap); break;
  }
  if (!valid) throw new Error('Invalid command arguments.');
  const before = await readGame(db);
  const store = new JsonGameDataStore(undefined, { load: async () => before, save: data => writeGame(db, data) });
  await store.load();
  const operation = store[method] as (...values: unknown[]) => Promise<unknown>;
  return await operation.apply(store, args);
}
