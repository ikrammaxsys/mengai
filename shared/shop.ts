import type { FishSpeciesId } from './fishConfig.js';
import type { TransportSpec } from './transport.js';

export const SHOP_SLOTS = ['head', 'body', 'feet', 'rodSkin', 'bobber', 'held', 'chair'] as const;
export type ShopSlot = typeof SHOP_SLOTS[number];
export type ShopEquipped = Record<ShopSlot, string | null>;

export interface ShopTransaction {
  id: string;
  type: 'animal-sale' | 'crop-sale' | 'fish-sale' | 'scrap-recycle' | 'purchase' | 'trophy-award' | 'trophy-sale' | 'minigame-reward';
  itemId: string;
  quantity: number;
  coins: number;
  scrap: number;
  balance: { coins: number; scrap: number };
  at: number;
}

export interface BuayaTrophy {
  encounterId: string;
  earnedAt: number;
  soldAt: number | null;
}

export interface ShopPlayerData {
  coins: number;
  scrap: number;
  ownedItems: string[];
  equipped: ShopEquipped;
  dailySold: { date: string; count: number };
  pinnedItem: string | null;
  firstPurchase: boolean;
  transactions: ShopTransaction[];
  trophies: BuayaTrophy[];
  favouriteCatchIds: string[];
  transportColors?: Record<string, number>;
  favouriteTransport?: string | null;
}

export interface SaleQuote {
  catchIds: string[];
  coins: number;
  scrap: number;
  balance: { coins: number; scrap: number };
}

export function protectedCatchIds<T extends { catchId: string; species: FishSpeciesId; weightKg: number }>(inventory: readonly T[], favourites: readonly string[]): Set<string> {
  const heaviest = new Map<FishSpeciesId, T>();
  for (const item of inventory) {
    if (item.species === 'kasut-lama') continue;
    const previous = heaviest.get(item.species);
    if (!previous || item.weightKg > previous.weightKg || (item.weightKg === previous.weightKg && item.catchId < previous.catchId)) {
      heaviest.set(item.species, item);
    }
  }
  return new Set([...favourites, ...[...heaviest.values()].map((item) => item.catchId)]);
}

export interface ShopItem {
  id: string;
  name: string;
  slot: ShopSlot | 'transport';
  price: number;
  scrap: number;
  prerequisite: string | null;
  requiredFish: { species: FishSpeciesId; count: number } | null;
  collection?: string;
  description?: string;
  rarity?: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'limited';
  requiresBuayaTrophy?: boolean;
  transport?: TransportSpec;
}

export interface ShopConfig {
  stall: { x: number; z: number; interactionRadius: number };
  weightFactor: { baseline: number; weightRange: number };
  dailySell: { tiers: { through: number; payFactor: number }[] };
  confirmThresholdCoins: number;
  trophyValue: number;
  baseValues: Partial<Record<FishSpeciesId, number>>;
  items: ShopItem[];
  transportCooldownMs?: number;
}
