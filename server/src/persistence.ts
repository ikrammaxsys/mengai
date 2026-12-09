import { createFarmPlots, newFarmingPlayer } from '../../shared/farmingConfig.js';
import type { FarmingPlayer, FarmingRoom, FarmResult } from '../../shared/farmingTypes.js';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { dirname, join, parse } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CampfireCooking, CatchEntry, Room } from './types.js';
import type { CatchRecord } from './inventory.js';
import { FISH_CONFIG } from '../../shared/fishConfig.js';
import { protectedCatchIds, type SaleQuote, type ShopTransaction } from '../../shared/shop.js';
import { applyScrapOverride, effectiveKoiEmasCount, normalizeShopData, payFactor, resetDailyIfNeeded, sellPrice, SHOP_CONFIG, type ShopEquipped, type ShopPlayerData } from './shop.js';

export interface PlayerFishData {
  items: CatchRecord[];
  totalCaught: number;
  personalBest: CatchRecord | null;
  collection: CatchRecord[];
  crocodilesSlain: number;
  bowlingBestScore: number;
  shop: ShopPlayerData;
}

export interface PersistentGameDataStore {
  farmingState(roomId: string, name: string): { room: FarmingRoom; player: FarmingPlayer };
  farmingTransaction(roomId: string, name: string, change: (room: FarmingRoom, player: FarmingPlayer, shop: ShopPlayerData) => FarmResult): Promise<FarmResult>;
  flappyBoard(game?: 'flappyBest' | 'spaceBest' | 'dinoBest'): import('../../shared/flappyBird.js').FlappyEntry[];
  flappyBest(room: string, name: string, game?: 'flappyBest' | 'spaceBest' | 'dinoBest'): number;
  recordFlappy(room: string, name: string, score: number, game?: 'flappyBest' | 'spaceBest' | 'dinoBest'): Promise<{ best: number; coins: number }>;
  load(): Promise<void>;
  hydrateRoom(room: Room): void;
  playerFish(roomId: string, playerName: string): PlayerFishData;
  recordCrocodileKill(roomId: string, playerName: string): Promise<number>;
  recordCrocodileVictory(roomId: string, playerName: string, encounterId: string): Promise<{ count: number; shop: ShopPlayerData } | null>;
  sellTrophy(roomId: string, playerName: string, encounterId: string): Promise<ShopPlayerData | null>;
  recordBowlingBestScore(roomId: string, playerName: string, score: number): Promise<number>;
  recordCatch(roomId: string, playerName: string, entry: CatchEntry, item: CatchRecord): Promise<void>;
  recordJunk(roomId: string, playerName: string, item: CatchRecord): Promise<void>;
  releaseFish(roomId: string, playerName: string, catchId: string): Promise<boolean>;
  startCooking(roomId: string, playerName: string, catchId: string, cooking: CampfireCooking): Promise<boolean>;
  finishCooking(roomId: string, cookId: string): Promise<boolean>;
  flush(): Promise<void>;
  playerEconomy(roomId: string, playerName: string): ShopPlayerData;
  quoteSale(roomId: string, playerName: string, catchIds: string[]): SaleQuote;
  sellSelected(roomId: string, playerName: string, quote: SaleQuote): Promise<{ quote: SaleQuote; shop: ShopPlayerData }>;
  setFavourite(roomId: string, playerName: string, catchId: string, favourite: boolean): Promise<ShopPlayerData>;
  sellFish(roomId: string, playerName: string, species: string, count: number | 'all'): Promise<{ coins: number; scrap: number; sold: number; gained: number; items: CatchRecord[] }>;
  buyItem(roomId: string, playerName: string, itemId: string): Promise<{ ok: boolean; reason?: string; shop: ShopPlayerData; items: CatchRecord[] }>;
  equipItem(roomId: string, playerName: string, slot: keyof ShopEquipped, itemId: string | null): Promise<{ ok: boolean; reason?: string; shop: ShopPlayerData }>;
  customizeTransport(roomId: string, playerName: string, itemId: string, color: number, favourite: boolean): Promise<ShopPlayerData>;
  pinItem(roomId: string, playerName: string, itemId: string | null): Promise<ShopPlayerData>;
}

interface StoredPlayer {
  farming?: FarmingPlayer;
  flappyBest?: number;
  spaceBest?: number;
  dinoBest?: number;
  inventory: CatchRecord[];
  crocodilesSlain?: number;
  bowlingBestScore?: number;
  shop?: Partial<ShopPlayerData>;
  ownerKeyHash?: string;
}

function recordTransaction(shop: ShopPlayerData, type: ShopTransaction['type'], itemId: string, quantity: number, coins = 0, scrap = 0): void {
  shop.transactions = [...shop.transactions, {
    id: randomUUID(), type, itemId, quantity, coins, scrap,
    balance: { coins: shop.coins, scrap: shop.scrap }, at: Date.now(),
  }].slice(-100);
}


interface StoredRoom {
  farming?: FarmingRoom;
  catches: CatchEntry[];
  players: Record<string, StoredPlayer>;
  campfireCooking: CampfireCooking | null;
}

interface StoredGameData {
  version: 1;
  shopRevision?: string;
  rooms: Record<string, StoredRoom>;
}

type StoredShopRooms = Record<string, Record<string, Partial<ShopPlayerData>>>;

interface StoredShopSnapshot {
  revision: string;
  rooms: StoredShopRooms;
}

interface StoredShopData {
  version: 1;
  snapshots: StoredShopSnapshot[];
}

export const DEFAULT_GAME_DATA_FILE = fileURLToPath(new URL('../data/pond-data.json', import.meta.url));

export class JsonGameDataStore implements PersistentGameDataStore {
  flappyBoard(game: 'flappyBest' | 'spaceBest' | 'dinoBest' = 'flappyBest'): import('../../shared/flappyBird.js').FlappyEntry[] {
    return Object.entries(this.data.rooms).flatMap(([room, data]) => Object.entries(data.players)
      .filter(([, player]) => (player[game] ?? 0) > 0)
      .map(([name, player]) => ({ room, name, score: player[game]! })))
      .sort((a, b) => b.score - a.score || a.room.localeCompare(b.room) || a.name.localeCompare(b.name));
  }

  flappyBest(room: string, name: string, game: 'flappyBest' | 'spaceBest' | 'dinoBest' = 'flappyBest'): number {
    return this.data.rooms[room]?.players[normalizePlayerName(name)]?.[game] ?? 0;
  }

  recordFlappy(room: string, name: string, score: number, game: 'flappyBest' | 'spaceBest' | 'dinoBest' = 'flappyBest'): Promise<{ best: number; coins: number }> {
    return this.updateEconomy(room, name, draft => {
      const previous = draft[game] ?? 0;
      if (!Number.isSafeInteger(score) || score <= previous) return { best: previous, coins: 0 };
      const coins = 30 + (score > (this.flappyBoard(game)[0]?.score ?? 0) ? 50 : 0);
      draft[game] = score;
      draft.shop = normalizeShopData(draft.shop);
      draft.shop.coins = (draft.shop.coins ?? 0) + coins;
      recordTransaction(draft.shop as ShopPlayerData, 'minigame-reward', game === 'dinoBest' ? 'dinosaur-runner' : game === 'spaceBest' ? 'space-impact-3' : 'flappy-bird', 1, coins);
      return { best: score, coins };
    });
  }
  private data: StoredGameData = { version: 1, rooms: {} };
  private writeQueue: Promise<void> = Promise.resolve();
  private committedShop?: StoredShopSnapshot;
  readonly shopFilePath: string;

  constructor(private readonly filePath = process.env.GAME_DATA_FILE || DEFAULT_GAME_DATA_FILE) {
    const { dir, base, name, ext } = parse(filePath);
    this.shopFilePath = join(dir, base === 'pond-data.json' ? 'shop-data.json' : `${name}.shop${ext || '.json'}`);
  }

  async load(): Promise<void> {
    let raw: string;
    try {
      raw = await readFile(this.filePath, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || (parsed as StoredGameData).version !== 1 ||
        !(parsed as StoredGameData).rooms || typeof (parsed as StoredGameData).rooms !== 'object') {
      throw new Error(`Unsupported or invalid game data file: ${this.filePath}`);
    }
    this.data = parsed as StoredGameData;
    const revision = this.data.shopRevision;
    if (revision !== undefined) {
      const shopData = JSON.parse(await readFile(this.shopFilePath, 'utf8')) as StoredShopData;
      this.committedShop = shopData?.version === 1 && Array.isArray(shopData.snapshots)
        ? shopData.snapshots.find((snapshot) => snapshot?.revision === revision)
        : undefined;
      if (!this.committedShop?.rooms) throw new Error(`No matching shop revision in ${this.shopFilePath}`);
    }
    let hasEmbeddedShop = false;
    for (const [roomId, room] of Object.entries(this.data.rooms)) {
      for (const [playerKey, player] of Object.entries(room.players)) {
        hasEmbeddedShop ||= player.shop !== undefined;
        const shop = this.committedShop ? this.committedShop.rooms[roomId]?.[playerKey] : player.shop;
        player.shop = normalizeShopData(shop);
        if (!Array.isArray(player.inventory)) player.inventory = [];
        delete player.ownerKeyHash;
      }
    }
    if (revision === undefined && hasEmbeddedShop) await this.writeData(this.data);
  }

  hydrateRoom(room: Room): void {
    const stored = this.data.rooms[room.id];
    room.campfireCooking = stored?.campfireCooking ?? null;
    room.leaderboard = (stored?.catches ?? [])
      .slice()
      .sort((a, b) => b.weightKg - a.weightKg || a.timestamp - b.timestamp)
      .slice(0, FISH_CONFIG.leaderboard.maxEntries);
    room.personalBests.clear();
    for (const entry of stored?.catches ?? []) {
      const key = normalizePlayerName(entry.playerName);
      const previous = room.personalBests.get(key);
      if (!previous || entry.weightKg > previous.weightKg) room.personalBests.set(key, entry);
    }
  }

  playerFish(roomId: string, playerName: string): PlayerFishData {
    const room = this.data.rooms[roomId];
    const playerKey = normalizePlayerName(playerName);
    const catches = (room?.catches ?? []).filter((entry) => normalizePlayerName(entry.playerName) === playerKey);
    const bestCatch = catches.reduce<CatchEntry | null>((best, entry) => !best || entry.weightKg > best.weightKg ? entry : best, null);
    const speciesBest = new Map<string, CatchEntry>();
    for (const entry of catches) {
      const previous = speciesBest.get(entry.species);
      if (!previous || entry.weightKg > previous.weightKg) speciesBest.set(entry.species, entry);
    }
    return {
      items: (room?.players[playerKey]?.inventory ?? []).map((item) => ({ ...item })),
      totalCaught: catches.length,
      personalBest: bestCatch ? catchRecord(bestCatch) : null,
      collection: [...speciesBest.values()].map(catchRecord),
      crocodilesSlain: room?.players[playerKey]?.crocodilesSlain ?? 0,
      bowlingBestScore: room?.players[playerKey]?.bowlingBestScore ?? 0,
      shop: normalizeShopData(room?.players[playerKey]?.shop),
    };
  }

  recordCrocodileKill(roomId: string, playerName: string): Promise<number> {
    const room = this.room(roomId);
    const playerKey = normalizePlayerName(playerName);
    const player = room.players[playerKey] ??= { inventory: [] };
    player.crocodilesSlain = (player.crocodilesSlain ?? 0) + 1;
    const count = player.crocodilesSlain;
    return this.queueWrite().then(() => count);
  }

  recordBowlingBestScore(roomId: string, playerName: string, score: number): Promise<number> {
    const room = this.room(roomId);
    const playerKey = normalizePlayerName(playerName);
    const player = room.players[playerKey] ??= { inventory: [] };
    const safeScore = Math.max(0, Math.floor(Number.isFinite(score) ? score : 0));
    player.bowlingBestScore = Math.max(player.bowlingBestScore ?? 0, safeScore);
    const best = player.bowlingBestScore;
    return this.queueWrite().then(() => best);
  }

  playerEconomy(roomId: string, playerName: string): ShopPlayerData {
    const player = this.data.rooms[roomId]?.players[normalizePlayerName(playerName)];
    const shop = normalizeShopData(player?.shop);
    resetDailyIfNeeded(shop);
    return shop;
  }

  async sellFish(roomId: string, playerName: string, species: string, count: number | 'all'): Promise<{ coins: number; scrap: number; sold: number; gained: number; items: CatchRecord[] }> {
    return this.updateEconomy(roomId, playerName, (player) => this.sellFromInventory(player, species, count));
  }

  private sellFromInventory(player: StoredPlayer, species: string, count: number | 'all') {
    const shop = normalizeShopData(player.shop);
    resetDailyIfNeeded(shop);
    const fishSpecies = FISH_CONFIG.species.find((entry) => entry.id === species);
    if (!fishSpecies) throw new Error('Unknown fish species.');
    const protectedIds = new Set(shop.favouriteCatchIds);
    const matches = player.inventory.filter((item) => item.species === species && !protectedIds.has(item.catchId));
    const removeCount = count === 'all' ? matches.length : Math.max(0, Math.floor(count));
    if (removeCount <= 0) return { coins: shop.coins, scrap: shop.scrap, sold: 0, gained: 0, items: [...player.inventory] };
    const selected = matches.slice(0, removeCount);
    if (!selected.length) return { coins: shop.coins, scrap: shop.scrap, sold: 0, gained: 0, items: [...player.inventory] };
    let gain = 0;
    let scrapGain = 0;
    for (const item of selected) {
      if (fishSpecies.kind === 'junk') scrapGain += 1;
      else {
        const index = shop.dailySold.count + 1;
        const raw = sellPrice(fishSpecies, item.weightKg);
        gain += Math.max(1, Math.round(raw * payFactor(shop, index)));
        shop.dailySold.count += 1;
      }
      const index = player.inventory.findIndex((entry) => entry.catchId === item.catchId);
      if (index >= 0) player.inventory.splice(index, 1);
    }
    const previousScrap = shop.scrap;
    shop.coins += gain;
    shop.scrap = applyScrapOverride(shop.scrap + scrapGain);
    recordTransaction(shop, fishSpecies.kind === 'junk' ? 'scrap-recycle' : 'fish-sale', species, selected.length, gain, shop.scrap - previousScrap);
    player.shop = shop;
    return { coins: shop.coins, scrap: shop.scrap, sold: selected.length, gained: gain, items: [...player.inventory] };
  }

  quoteSale(roomId: string, playerName: string, catchIds: string[]): SaleQuote {
    const inventory = this.data.rooms[roomId]?.players[normalizePlayerName(playerName)]?.inventory ?? [];
    return this.priceSelected(inventory, this.playerEconomy(roomId, playerName), catchIds);
  }

  sellSelected(roomId: string, playerName: string, quote: SaleQuote): Promise<{ quote: SaleQuote; shop: ShopPlayerData }> {
    return this.updateEconomy(roomId, playerName, (player) => {
      const shop = normalizeShopData(player.shop);
      const current = this.priceSelected(player.inventory, shop, quote.catchIds);
      if (current.coins !== quote.coins || current.scrap !== quote.scrap
        || current.balance.coins !== quote.balance.coins || current.balance.scrap !== quote.balance.scrap) {
        throw new Error('The payout changed. Review a new quote before selling.');
      }
      const sold = new Set(current.catchIds);
      const selected = player.inventory.filter((item) => sold.has(item.catchId));
      const fish = selected.filter((item) => item.kind !== 'junk' && item.species !== 'kasut-lama');
      const junkCount = selected.length - fish.length;
      shop.dailySold.count += fish.length;
      shop.coins = current.balance.coins;
      shop.scrap = current.balance.scrap;
      if (fish.length) recordTransaction(shop, 'fish-sale', fish.every((item) => item.species === fish[0].species) ? fish[0].species : 'mixed-catches', fish.length, current.coins);
      if (junkCount) recordTransaction(shop, 'scrap-recycle', 'kasut-lama', junkCount, 0, current.scrap);
      player.inventory = player.inventory.filter((item) => !sold.has(item.catchId));
      player.shop = shop;
      return { quote: current, shop };
    });
  }

  private priceSelected(inventory: CatchRecord[], shop: ShopPlayerData, catchIds: string[]): SaleQuote {
    resetDailyIfNeeded(shop);
    const ids = new Set(catchIds);
    if (!ids.size || ids.size !== catchIds.length) throw new Error('Choose distinct catches to sell.');
    const protectedIds = new Set(shop.favouriteCatchIds);
    const selected = inventory.filter((item) => ids.has(item.catchId));
    if (selected.length !== ids.size || selected.some((item) => protectedIds.has(item.catchId))) {
      throw new Error('One or more catches are protected or no longer in your Backpack.');
    }
    let nextFish = shop.dailySold.count;
    let coins = 0;
    let junk = 0;
    for (const item of selected) {
      const species = FISH_CONFIG.species.find((entry) => entry.id === item.species);
      if (!species) throw new Error('One or more catches cannot be sold.');
      if (species.kind === 'junk') junk++;
      else coins += Math.max(1, Math.round(sellPrice(species, item.weightKg) * payFactor(shop, ++nextFish)));
    }
    const scrap = applyScrapOverride(shop.scrap + junk);
    return { catchIds: [...ids], coins, scrap: scrap - shop.scrap, balance: { coins: shop.coins + coins, scrap } };
  }

  setFavourite(roomId: string, playerName: string, catchId: string, favourite: boolean): Promise<ShopPlayerData> {
    return this.updateEconomy(roomId, playerName, (player) => {
      const shop = normalizeShopData(player.shop);
      if (!player.inventory.some((item) => item.catchId === catchId)) throw new Error('That catch is no longer in your Backpack.');
      const favourites = new Set(shop.favouriteCatchIds);
      if (favourite) favourites.add(catchId);
      else favourites.delete(catchId);
      shop.favouriteCatchIds = [...favourites];
      player.shop = shop;
      return shop;
    });
  }

  async buyItem(roomId: string, playerName: string, itemId: string): Promise<{ ok: boolean; reason?: string; shop: ShopPlayerData; items: CatchRecord[] }> {
    return this.updateEconomy(roomId, playerName, (player) => this.purchaseItem(player, itemId));
  }

  private purchaseItem(player: StoredPlayer, itemId: string) {
    const shop = normalizeShopData(player.shop);
    resetDailyIfNeeded(shop);
    const item = SHOP_CONFIG.items.find((entry) => entry.id === itemId);
    if (!item) return { ok: false, reason: 'Unknown item.', shop, items: player.inventory };
    if (shop.ownedItems.includes(itemId)) return { ok: false, reason: 'Already owned.', shop, items: player.inventory };
    if (shop.coins < item.price) return { ok: false, reason: `Need ${item.price - shop.coins} more coins.`, shop, items: player.inventory };
    if (shop.scrap < item.scrap) return { ok: false, reason: `Need ${item.scrap - shop.scrap} more scrap.`, shop, items: player.inventory };
    if (item.prerequisite && !shop.ownedItems.includes(item.prerequisite)) {
      const prerequisite = SHOP_CONFIG.items.find((entry) => entry.id === item.prerequisite);
      return { ok: false, reason: prerequisite ? `Requires ${prerequisite.name}.` : 'Prerequisite item not owned.', shop, items: player.inventory };
    }
    if (item.requiresBuayaTrophy && !shop.trophies.length) {
      return { ok: false, reason: 'Earn a Buaya Trophy to unlock this item.', shop, items: player.inventory };
    }
    if (item.requiredFish) {
      const requirement = item.requiredFish;
      const matching = player.inventory.filter((entry) => entry.species === requirement.species);
      const copies = requirement.species === 'golden-koi' ? Math.min(effectiveKoiEmasCount(matching.length), matching.length) : matching.length;
      if (copies <= requirement.count) return { ok: false, reason: 'More spare catches are required. The last catch is protected.', shop, items: player.inventory };
      const protectedIds = protectedCatchIds(player.inventory, shop.favouriteCatchIds);
      const eligible = matching.filter((entry) => !protectedIds.has(entry.catchId));
      if (eligible.length < requirement.count) return { ok: false, reason: 'Spare catches are protected in the Backpack.', shop, items: player.inventory };
      const spent = new Set(eligible.slice(-requirement.count).map((entry) => entry.catchId));
      player.inventory = player.inventory.filter((entry) => !spent.has(entry.catchId));
    }
    const previousScrap = shop.scrap;
    shop.coins -= item.price;
    shop.scrap = applyScrapOverride(shop.scrap - item.scrap);
    shop.ownedItems.push(itemId);
    if (!shop.firstPurchase) shop.firstPurchase = true;
    if (shop.pinnedItem === itemId) shop.pinnedItem = null;
    recordTransaction(shop, 'purchase', itemId, 1, 0 - item.price, shop.scrap - previousScrap);
    player.shop = shop;
    return { ok: true, shop, items: [...player.inventory] };
  }

  recordCrocodileVictory(roomId: string, playerName: string, encounterId: string): Promise<{ count: number; shop: ShopPlayerData } | null> {
    return this.updateEconomy(roomId, playerName, (player) => {
      const shop = normalizeShopData(player.shop);
      if (shop.trophies.some((trophy) => trophy.encounterId === encounterId)) return null;
      shop.trophies.push({ encounterId, earnedAt: Date.now(), soldAt: null });
      recordTransaction(shop, 'trophy-award', 'buaya-trophy', 1);
      player.crocodilesSlain = (player.crocodilesSlain ?? 0) + 1;
      player.shop = shop;
      return { count: player.crocodilesSlain, shop };
    });
  }

  sellTrophy(roomId: string, playerName: string, encounterId: string): Promise<ShopPlayerData | null> {
    return this.updateEconomy(roomId, playerName, (player) => {
      const shop = normalizeShopData(player.shop);
      const trophy = shop.trophies.find((entry) => entry.encounterId === encounterId && entry.soldAt === null);
      if (!trophy) return null;
      shop.trophies = shop.trophies.map((entry) => entry === trophy ? { ...entry, soldAt: Date.now() } : entry);
      shop.coins += SHOP_CONFIG.trophyValue;
      recordTransaction(shop, 'trophy-sale', 'buaya-trophy', 1, SHOP_CONFIG.trophyValue);
      player.shop = shop;
      return shop;
    });
  }

  customizeTransport(roomId: string, playerName: string, itemId: string, color: number, favourite: boolean): Promise<ShopPlayerData> {
    return this.updateEconomy(roomId, playerName, (player) => {
      const shop = normalizeShopData(player.shop);
      const spec = SHOP_CONFIG.items.find((item) => item.id === itemId && item.slot === 'transport')?.transport;
      if (!spec || !shop.ownedItems.includes(itemId) || !Number.isInteger(color) || color < 0 || color >= spec.colors.length) {
        throw new Error('Choose a colour from an owned vehicle.');
      }
      shop.transportColors = { ...shop.transportColors, [itemId]: color };
      if (favourite) shop.favouriteTransport = itemId;
      player.shop = shop;
      return shop;
    });
  }

  async equipItem(roomId: string, playerName: string, slot: keyof ShopEquipped, itemId: string | null): Promise<{ ok: boolean; reason?: string; shop: ShopPlayerData }> {
    return this.updateEconomy(roomId, playerName, (player) => this.equipOwnedItem(player, slot, itemId));
  }

  private equipOwnedItem(player: StoredPlayer, slot: keyof ShopEquipped, itemId: string | null) {
    const shop = normalizeShopData(player.shop);
    if (itemId !== null) {
      const item = SHOP_CONFIG.items.find((entry) => entry.id === itemId);
      if (!item || item.slot !== slot || !shop.ownedItems.includes(itemId)) return { ok: false, reason: 'Item is not owned or does not fit this slot.', shop };
    }
    shop.equipped[slot] = itemId;
    player.shop = shop;
    return { ok: true, shop };
  }

  async pinItem(roomId: string, playerName: string, itemId: string | null): Promise<ShopPlayerData> {
    return this.updateEconomy(roomId, playerName, (player) => {
      const shop = normalizeShopData(player.shop);
      shop.pinnedItem = itemId && SHOP_CONFIG.items.some((item) => item.id === itemId) ? itemId : null;
      player.shop = shop;
      return shop;
    });
  }

  recordCatch(roomId: string, playerName: string, entry: CatchEntry, item: CatchRecord): Promise<void> {
    const room = this.room(roomId);
    const playerKey = normalizePlayerName(playerName);
    const player = room.players[playerKey] ??= { inventory: [] };
    room.catches.push(entry);
    player.inventory.push(item);
    return this.queueWrite();
  }

  recordJunk(roomId: string, playerName: string, item: CatchRecord): Promise<void> {
    const room = this.room(roomId);
    const playerKey = normalizePlayerName(playerName);
    const player = room.players[playerKey] ??= { inventory: [] };
    player.inventory.push(item);
    return this.queueWrite();
  }

  async releaseFish(roomId: string, playerName: string, catchId: string): Promise<boolean> {
    return this.enqueue(() => this.releaseStoredFish(roomId, playerName, catchId));
  }

  private async releaseStoredFish(roomId: string, playerName: string, catchId: string): Promise<boolean> {
    if (this.playerEconomy(roomId, playerName).favouriteCatchIds.includes(catchId)) return false;
    const inventory = this.data.rooms[roomId]?.players[normalizePlayerName(playerName)]?.inventory;
    if (!inventory) return false;
    const index = inventory.findIndex((item) => item.catchId === catchId);
    if (index < 0) return false;
    const [removed] = inventory.splice(index, 1);
    try {
      await this.writeData(this.data);
    } catch (error) {
      inventory.splice(index, 0, removed);
      throw error;
    }
    return true;
  }

  async startCooking(roomId: string, playerName: string, catchId: string, cooking: CampfireCooking): Promise<boolean> {
    return this.enqueue(() => this.startStoredCooking(roomId, playerName, catchId, cooking));
  }

  private async startStoredCooking(roomId: string, playerName: string, catchId: string, cooking: CampfireCooking): Promise<boolean> {
    if (this.playerEconomy(roomId, playerName).favouriteCatchIds.includes(catchId)) return false;
    const room = this.data.rooms[roomId];
    const inventory = room?.players[normalizePlayerName(playerName)]?.inventory;
    if (!room || room.campfireCooking || !inventory) return false;
    const index = inventory.findIndex((item) => item.catchId === catchId);
    if (index < 0) return false;
    const [removed] = inventory.splice(index, 1);
    room.campfireCooking = cooking;
    try {
      await this.writeData(this.data);
    } catch (error) {
      inventory.splice(index, 0, removed);
      room.campfireCooking = null;
      throw error;
    }
    return true;
  }

  async finishCooking(roomId: string, cookId: string): Promise<boolean> {
    const room = this.data.rooms[roomId];
    if (!room?.campfireCooking || room.campfireCooking.cookId !== cookId) return false;
    const cooking = room.campfireCooking;
    room.campfireCooking = null;
    try {
      await this.queueWrite();
    } catch (error) {
      room.campfireCooking = cooking;
      throw error;
    }
    return true;
  }

  async flush(): Promise<void> { await this.writeQueue; }

  private room(roomId: string): StoredRoom {
    return this.data.rooms[roomId] ??= { catches: [], players: {}, campfireCooking: null };
  }

  farmingState(roomId: string, name: string): { room: FarmingRoom; player: FarmingPlayer } {
    const room = this.room(roomId);
    const player = room.players[normalizePlayerName(name)];
    return structuredClone({ room: room.farming ?? { plots: createFarmPlots() }, player: player?.farming ?? newFarmingPlayer() });
  }

  farmingTransaction(roomId: string, name: string, change: (room: FarmingRoom, player: FarmingPlayer, shop: ShopPlayerData) => FarmResult): Promise<FarmResult> {
    return this.enqueue(async () => {
      const room = this.room(roomId);
      const key = normalizePlayerName(name);
      const player = room.players[key] ?? { inventory: [] };
      const farming = structuredClone(room.farming ?? { plots: createFarmPlots() });
      const draft = structuredClone(player);
      draft.farming ??= newFarmingPlayer();
      const shop = normalizeShopData(draft.shop);
      draft.shop = shop;
      const result = change(farming, draft.farming, shop);
      if (!result.ok) return result;
      const snapshot: StoredGameData = { ...this.data, rooms: { ...this.data.rooms, [roomId]: { ...room, farming, players: { ...room.players, [key]: draft } } } };
      await this.writeData(snapshot);
      room.farming = farming;
      player.farming = draft.farming; player.shop = draft.shop;
      room.players[key] = player;
      return structuredClone(result);
    });
  }

  private updateEconomy<T>(roomId: string, playerName: string, change: (draft: StoredPlayer) => T): Promise<T> {
    return this.enqueue(async () => {
      const room = this.room(roomId);
      const key = normalizePlayerName(playerName);
      const player = room.players[key] ??= { inventory: [] };
      const draft = { ...player, inventory: [...player.inventory] };
      const result = change(draft);
      if (draft.shop === player.shop) return result;

      const remaining = new Set(draft.inventory.map((entry) => entry.catchId));
      const removed = new Set(player.inventory.filter((entry) => !remaining.has(entry.catchId)).map((entry) => entry.catchId));
      const snapshot: StoredGameData = {
        ...this.data,
        rooms: { ...this.data.rooms, [roomId]: { ...room, players: { ...room.players, [key]: draft } } },
      };
      await this.writeData(snapshot);
      player.shop = draft.shop;
      player.flappyBest = draft.flappyBest;
      player.spaceBest = draft.spaceBest;
      player.dinoBest = draft.dinoBest;
      if (draft.crocodilesSlain !== player.crocodilesSlain) player.crocodilesSlain = draft.crocodilesSlain;
      if (removed.size) {
        for (let i = player.inventory.length - 1; i >= 0; i--) {
          if (removed.has(player.inventory[i].catchId)) player.inventory.splice(i, 1);
        }
      }
      return result;
    });
  }

  private queueWrite(): Promise<void> {
    return this.enqueue(() => this.writeData(this.data));
  }

  private async writeData(data: StoredGameData): Promise<void> {
    const shopRooms: [string, StoredShopRooms[string]][] = [];
    const rooms = Object.fromEntries(Object.entries(data.rooms).map(([roomId, room]) => {
      const shops: [string, Partial<ShopPlayerData>][] = [];
      const players = Object.fromEntries(Object.entries(room.players).map(([key, { shop: playerShop, ...player }]) => {
        if (playerShop) shops.push([key, playerShop]);
        return [key, player];
      }));
      if (shops.length) shopRooms.push([roomId, Object.fromEntries(shops)]);
      return [roomId, { ...room, players }];
    }));
    const shop: StoredShopSnapshot = { revision: randomUUID(), rooms: Object.fromEntries(shopRooms) };
    const shopData: StoredShopData = {
      version: 1,
      snapshots: this.committedShop ? [this.committedShop, shop] : [shop],
    };
    const pondData = { ...data, shopRevision: shop.revision, rooms };
    // Keep the current shop snapshot readable until the pond rename commits the new pair.
    await this.writeJson(this.shopFilePath, shopData);
    await this.writeJson(this.filePath, pondData);
    this.committedShop = shop;
  }

  private async writeJson(filePath: string, data: StoredGameData | StoredShopData): Promise<void> {
    const payload = JSON.stringify(data, null, 2);
    const temporaryPath = `${filePath}.${process.pid}.tmp`;
    try {
      await mkdir(dirname(filePath), { recursive: true });
      await writeFile(temporaryPath, payload, 'utf8');
      for (let attempt = 0; ; attempt++) {
        try { await rename(temporaryPath, filePath); break; }
        catch (error) {
          // Windows scanners can briefly lock the destination. Never delete the committed save.
          const code = (error as NodeJS.ErrnoException).code;
          if (process.platform !== 'win32' || !['EPERM', 'EBUSY', 'EACCES'].includes(code ?? '') || attempt >= 5) throw error;
          await delay(25 * 2 ** attempt);
        }
      }
    } catch (error) {
      console.error(`[game-data] Could not save ${filePath}:`, error);
      throw error;
    }
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const write = this.writeQueue.then(operation);
    this.writeQueue = write.then(() => undefined, () => undefined);
    return write;
  }
}

export function normalizePlayerName(name: string): string { return name.trim().toLocaleLowerCase(); }

function catchRecord(entry: CatchEntry): CatchRecord {
  return { catchId: entry.id, species: entry.species, rarity: entry.rarity, weightKg: entry.weightKg, caughtAt: entry.timestamp };
}
