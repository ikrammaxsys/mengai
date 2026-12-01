import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FISH_CONFIG, type FishSpecies } from '../../shared/fishConfig.js';
import { SHOP_SLOTS } from '../../shared/shop.js';
import type { ShopConfig, ShopPlayerData } from '../../shared/shop.js';
export type { ShopEquipped, ShopPlayerData } from '../../shared/shop.js';

const legacyConfig = fileURLToPath(new URL('../data/shop-config.json', import.meta.url));
const defaultConfig = fileURLToPath(new URL('../config/shop-config.json', import.meta.url));
const configPath = process.env.SHOP_CONFIG_FILE || (existsSync(legacyConfig) ? legacyConfig : defaultConfig);
export const SHOP_CONFIG = readShopConfig(configPath);
const economyDate = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.ECONOMY_TIME_ZONE || 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' });
const MONEY_OVERRIDE_COINS = testOverride('MONEY_OVERRIDE_COINS');
const SCRAP_OVERRIDE_COUNT = testOverride('SCRAP_OVERRIDE_COUNT');
const KOI_EMAS_OVERRIDE_COUNT = testOverride('KOI_EMAS_OVERRIDE_COUNT');

function testOverride(name: string): number | null {
  if (process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test') return null;
  const input = process.env[name]?.trim();
  const value = input ? Number(input) : NaN;
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function readShopConfig(path: string): ShopConfig {
  try {
    const config: ShopConfig = JSON.parse(readFileSync(path, 'utf8'));
    const nonnegative = (value: number) => Number.isSafeInteger(value) && value >= 0;
    if (!config.stall || ![config.stall.x, config.stall.z, config.stall.interactionRadius].every(Number.isFinite) || config.stall.interactionRadius <= 0) {
      throw new Error('stall requires finite x, z, and a positive interactionRadius');
    }
    if (!config.weightFactor || ![config.weightFactor.baseline, config.weightFactor.weightRange].every((value) => Number.isFinite(value) && value >= 0)) {
      throw new Error('weightFactor requires a nonnegative baseline and weightRange');
    }
    const tiers = config.dailySell?.tiers;
    if (!Array.isArray(tiers) || !tiers.length || tiers.some((tier, index) => !nonnegative(tier.through)
      || tier.through <= (tiers[index - 1]?.through ?? 0) || !Number.isFinite(tier.payFactor) || tier.payFactor <= 0 || tier.payFactor > 1)) {
      throw new Error('dailySell.tiers requires ascending positive thresholds and pay factors between zero and one');
    }
    const trophyValue = config.trophyValue ?? 500;
    if (!nonnegative(trophyValue) || !nonnegative(config.confirmThresholdCoins)) throw new Error('currency values must be nonnegative integers');
    const species = new Set<string>(FISH_CONFIG.species.map((entry) => entry.id));
    if (!config.baseValues || Object.entries(config.baseValues).some(([id, value]) => !species.has(id) || !nonnegative(value))) {
      throw new Error('baseValues must map known fish species to nonnegative integer values');
    }
    if (!Array.isArray(config.items)) throw new Error('items must be an array');
    const ids = new Set(config.items.map((item) => item.id));
    if (ids.size !== config.items.length) throw new Error('catalog item IDs must be unique');
    for (const item of config.items) {
      if (typeof item.id !== 'string' || !/^[a-z0-9-]+$/.test(item.id) || typeof item.name !== 'string' || !item.name.trim()
        || (item.slot !== 'transport' && !SHOP_SLOTS.includes(item.slot)) || !nonnegative(item.price) || !nonnegative(item.scrap)
        || (item.prerequisite && (!ids.has(item.prerequisite) || item.prerequisite === item.id))
        || (item.requiredFish && (!species.has(item.requiredFish.species) || !nonnegative(item.requiredFish.count) || item.requiredFish.count === 0))) {
        throw new Error(`invalid catalog entry ${item.id}`);
      }
      if (item.slot === 'transport') {
        const spec = item.transport;
        if (!spec || !['horse', 'scooter', 'kapchai', 'scrambler'].includes(spec.model)
          || ![spec.speed, spec.acceleration, spec.braking, spec.steering, spec.clearance, spec.seatHeight].every((value) => Number.isFinite(value) && value > 0)
          || spec.speed > 3 || spec.clearance > 3 || !Array.isArray(spec.colors) || !spec.colors.length
          || spec.colors.some((color) => !/^#[0-9a-f]{6}$/i.test(color))) throw new Error(`invalid transportation tuning for ${item.id}`);
      }
    }
    if (config.transportCooldownMs !== undefined && !nonnegative(config.transportCooldownMs)) throw new Error('invalid transportation cooldown');
    return { ...config, trophyValue };
  } catch (error) {
    throw new Error(`Shop configuration error in ${path}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}

export function defaultShopData(): ShopPlayerData {
  return { coins: applyMoneyOverride(0), scrap: applyScrapOverride(0), ownedItems: [], equipped: { head: null, body: null, feet: null, rodSkin: null, bobber: null, held: null, chair: null }, dailySold: { date: todayKey(), count: 0 }, pinnedItem: null, firstPurchase: false, transactions: [], trophies: [], favouriteCatchIds: [] };
}

export function todayKey(now = Date.now()): string {
  const parts = economyDate.formatToParts(now);
  return ['year', 'month', 'day'].map((part) => parts.find(({ type }) => type === part)?.value).join('-');
}

export function normalizeShopData(value: Partial<ShopPlayerData> | undefined): ShopPlayerData {
  const defaults = defaultShopData();
  if (!value) return defaults;
  const equipped = value.equipped ?? defaults.equipped;
  return {
    coins: applyMoneyOverride(safeInt(value.coins)),
    scrap: applyScrapOverride(safeInt(value.scrap)),
    ownedItems: Array.isArray(value.ownedItems) ? value.ownedItems.filter((id): id is string => typeof id === 'string') : [],
    equipped: {
      head: typeof equipped.head === 'string' ? equipped.head : null,
      body: typeof equipped.body === 'string' ? equipped.body : null,
      feet: typeof equipped.feet === 'string' ? equipped.feet : null,
      rodSkin: typeof equipped.rodSkin === 'string' ? equipped.rodSkin : null,
      bobber: typeof equipped.bobber === 'string' ? equipped.bobber : null,
      held: typeof equipped.held === 'string' ? equipped.held : null,
      chair: typeof equipped.chair === 'string' ? equipped.chair : null,
    },
    dailySold: {
      date: typeof value.dailySold?.date === 'string' ? value.dailySold.date : todayKey(),
      count: safeInt(value.dailySold?.count),
    },
    pinnedItem: typeof value.pinnedItem === 'string' ? value.pinnedItem : null,
    firstPurchase: value.firstPurchase === true,
    transactions: Array.isArray(value.transactions) ? value.transactions.slice(-100) : [],
    trophies: Array.isArray(value.trophies) ? [...value.trophies] : [],
    favouriteCatchIds: Array.isArray(value.favouriteCatchIds) ? value.favouriteCatchIds.filter((id) => typeof id === 'string') : [],
    transportColors: { ...value.transportColors },
    favouriteTransport: value.favouriteTransport ?? null,
  };
}

export function applyMoneyOverride(coins: number): number {
  return MONEY_OVERRIDE_COINS ?? coins;
}

export function applyScrapOverride(scrap: number): number {
  return SCRAP_OVERRIDE_COUNT ?? scrap;
}

export function effectiveKoiEmasCount(actualCount: number): number {
  return KOI_EMAS_OVERRIDE_COUNT ?? actualCount;
}

export function resetDailyIfNeeded(data: ShopPlayerData, now = Date.now()): void {
  const date = todayKey(now);
  if (data.dailySold.date !== date) data.dailySold = { date, count: 0 };
}

export function sellPrice(species: FishSpecies, weightKg: number): number {
  if (species.kind === 'junk') return 0;
  const base = SHOP_CONFIG.baseValues[species.id] ?? 0;
  const position = (weightKg - species.minKg) / Math.max(0.0001, species.maxKg - species.minKg);
  const clamped = Math.max(0, Math.min(1, position));
  const factor = SHOP_CONFIG.weightFactor.baseline + SHOP_CONFIG.weightFactor.weightRange * clamped;
  return Math.max(1, Math.round(base * factor));
}

export function payFactor(data: ShopPlayerData, soldIndex: number): number {
  resetDailyIfNeeded(data);
  for (const tier of SHOP_CONFIG.dailySell.tiers) {
    if (soldIndex <= tier.through) return tier.payFactor;
  }
  return SHOP_CONFIG.dailySell.tiers.at(-1)?.payFactor ?? 0.25;
}

function safeInt(value: unknown): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(Number(value))) : 0;
}
