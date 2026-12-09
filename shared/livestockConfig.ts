import type { AnimalKind, LivestockAnimal } from './livestockTypes.js';
export const LIVESTOCK = {
  chicken: { name: 'Chicken', icon: '🐔', level: 11, cost: 50, maturityMs: 15 * 60_000, productionMs: 5 * 60_000, feed: 'chicken-feed', feedCost: 5, crops: ['wheat', 'corn'], product: 'egg', meat: 'chicken-meat', meatLevel: 12 },
  cow: { name: 'Cow', icon: '🐄', level: 15, cost: 250, maturityMs: 60 * 60_000, productionMs: 15 * 60_000, feed: 'cow-feed', feedCost: 15, crops: ['wheat', 'cabbage'], product: 'milk', meat: 'beef', meatLevel: 18 },
} as const;
export const ANIMAL_PRODUCTS = [
  { id: 'egg', name: 'Chicken Egg', icon: '🥚', level: 11, price: 35, xp: 15 },
  { id: 'chicken-meat', name: 'Chicken Meat', icon: '🍗', level: 12, price: 150, xp: 80 },
  { id: 'milk', name: 'Cow Milk', icon: '🥛', level: 15, price: 100, xp: 45 },
  { id: 'beef', name: 'Cow Meat', icon: '🥩', level: 18, price: 650, xp: 250 },
] as const;
export const LIVESTOCK_RULES = { shop: { x: -13, z: 4 }, helperXp: 3, dailyHelperXpCap: 60, productQuantity: 1, roomCapacity: 256 } as const;
export const LIVESTOCK_PENS = { chicken: { x: 7, z: -14, width: 8, depth: 5 }, cow: { x: -6, z: -17, width: 10, depth: 4 } } as const;
export const LIVESTOCK_LIMITS = [{ level: 20, chicken: 10, cow: 6 }, { level: 18, chicken: 8, cow: 4 }, { level: 15, chicken: 6, cow: 2 }, { level: 13, chicken: 4, cow: 0 }, { level: 11, chicken: 2, cow: 0 }] as const;
export function livestockLimit(level: number, kind: AnimalKind): number {
  const tier = LIVESTOCK_LIMITS.find(t => level >= t.level);
  return tier?.[kind] ?? 0;
}
export function animalStage(animal: LivestockAnimal, now: number): 'baby' | 'young' | 'adult' {
  if (animal.growthStartedAt === null) return 'baby';
  const progress = (now - animal.growthStartedAt) / LIVESTOCK[animal.kind].maturityMs;
  return progress >= 1 ? 'adult' : progress >= 0.5 ? 'young' : 'baby';
}
export function animalHungry(animal: LivestockAnimal, now: number): boolean {
  return animal.growthStartedAt === null || animalStage(animal, now) === 'adult' && animal.productionReadyAt === null;
}
/** Server sampled roaming stays within a crop-free pen. Clients only interpolate these positions. */
export function livestockPosition(animal: LivestockAnimal, now: number): { x: number; z: number; facing: number; moving: boolean } {
  const pen = LIVESTOCK_PENS[animal.kind];
  const seed = [...animal.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  const moving = Math.floor(now / 6000 + seed) % 3 !== 0;
  // Hold position during each idle interval, with continuous transitions at its boundaries.
  const block = Math.floor(now / 6000), phase = (block + seed) % 3;
  const idleBlocks = Math.floor((block + seed - 1) / 3) - Math.floor((seed - 1) / 3);
  const activeTime = (block - idleBlocks) * 6000 + (phase === 0 ? 0 : now % 6000);
  const angle = activeTime / 18_000 + seed % 1000;
  return { x: pen.x + Math.sin(angle) * (pen.width / 2 - 1.2), z: pen.z + Math.cos(angle) * (pen.depth / 2 - 0.8), facing: Math.atan2(Math.cos(angle), -Math.sin(angle)), moving };
}
