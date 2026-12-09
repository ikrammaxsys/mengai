import type { LivestockAction, LivestockAnimal, LivestockInventory } from './livestockTypes.js';
export type FarmAction = LivestockAction | 'farmTill' | 'farmPlant' | 'farmWater' | 'farmHarvest' | 'farmRemoveCrop' | 'farmBuySeed' | 'farmSellCrop';
export interface FarmRequest { type: FarmAction; requestId: string; plotId?: string; cropId?: string; quantity?: number | 'all'; animalId?: string; kind?: string; feedId?: string; productId?: string; name?: string; confirmed?: boolean }
export interface FarmPlot {
  id: string; gridX: number; gridZ: number; x: number; z: number;
  state: 'grass' | 'tilled' | 'planted'; ownerPlayerKey: string | null; ownerName: string | null;
  cropId: string | null; plantedAt: number | null; firstWateredAt: number | null; firstWateredBy?: string | null;
  harvestReadyAt: number | null; helpers: { playerKey: string; playerName: string; wateredAt: number }[];
  revision: number;
}
export interface FarmingPlayer {
  livestock?: LivestockInventory;
  xp: number; harvested: number; seeds: Record<string, number>; produce: Record<string, number>;
  helperDay: string; helperXp: number; requests: string[];
}
export interface FarmingRoom { plots: FarmPlot[]; animals?: LivestockAnimal[] }
export interface FarmingState { plots: FarmPlot[]; player: FarmingPlayer; playerKey: string; coins: number; serverTime: number }
export interface FarmResult { ok: boolean; message: string; plot?: FarmPlot; xp?: number; animal?: LivestockAnimal; livestockChanged?: boolean }
export const FARM_ACTIONS: readonly string[] = ['farmTill', 'farmPlant', 'farmWater', 'farmHarvest', 'farmRemoveCrop', 'farmBuySeed', 'farmSellCrop'];
