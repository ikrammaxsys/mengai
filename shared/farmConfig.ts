import type { ShopEquipped } from './shop.js';
import { LIVESTOCK_PENS } from './livestockConfig.js';
import { FARM_GRID } from './farmingConfig.js';

export const FARM_CONFIG = {
  entrance: { x: -22, z: 21, useRadius: 3 },
  spawn: { x: 0, z: 15, facing: Math.PI },
  exit: { x: 0, z: 18, useRadius: 3 },
  halfSize: 20,
  moveSpeed: 5,
  turnRate: 2.8,
  snapshotIntervalMs: 50,
} as const;

export interface FarmPlayer {
  id: string;
  name: string;
  color: string;
  x: number;
  z: number;
  facing: number;
  moving: boolean;
  equipped: ShopEquipped;
  tool?: 'hoe' | 'seeds' | 'water' | 'harvest';
}

export type FarmAnimalKind = 'chicken' | 'cow';
export interface FarmAnimalSnapshot {
  id: string;
  kind: FarmAnimalKind;
  x: number;
  z: number;
  facing: number;
  moving: boolean;
  color: string;
}

export const FARM_ANIMALS = {
  chicken: { count: 6, speed: 0.65, radius: 0.3 },
  cow: { count: 3, speed: 0.45, radius: 1.2 },
} as const;

export interface FarmSnapshot { livestock?: { id: string; x: number; z: number; facing: number; moving: boolean }[]; players: FarmPlayer[]; animals: FarmAnimalSnapshot[]; serverTime: number }

export function isSafeFarmAnimalPosition(x: number, z: number, kind: FarmAnimalKind): boolean {
  const radius = FARM_ANIMALS[kind].radius;
  if (!isWalkableFarmPosition(x, z) || Math.abs(x) > 19 - radius || Math.abs(z) > 19 - radius) return false;
  if (x > -16.6 - radius && x < -7.4 + radius && z > -14.6 - radius && z < -5.4 + radius) return false;
  for (const pen of Object.values(LIVESTOCK_PENS)) if (Math.abs(x - pen.x) < pen.width / 2 + radius && Math.abs(z - pen.z) < pen.depth / 2 + radius) return false;
  // Leave crop beds and the arrival/exit path clear.
  if (Math.abs(x) < 3 + radius && z > 13 - radius) return false;
  for (const [cx, cz] of FARM_GRID.sections) {
    if (Math.abs(x - cx) < 3 + radius && Math.abs(z - cz) < 3 + radius) return false;
  }
  return true;
}

export function isNearFarmEntrance(x: number, z: number): boolean {
  return Math.hypot(x - FARM_CONFIG.entrance.x, z - FARM_CONFIG.entrance.z) <= FARM_CONFIG.entrance.useRadius;
}

export function isNearFarmExit(x: number, z: number): boolean {
  return Math.hypot(x - FARM_CONFIG.exit.x, z - FARM_CONFIG.exit.z) <= FARM_CONFIG.exit.useRadius;
}

export function isWalkableFarmPosition(x: number, z: number): boolean {
  return Number.isFinite(x) && Number.isFinite(z)
    && Math.abs(x) <= FARM_CONFIG.halfSize - 1 && Math.abs(z) <= FARM_CONFIG.halfSize - 1
    && !(x > -16.6 && x < -7.4 && z > -14.6 && z < -5.4);
}

export function stepFarmMovement(pose: { x: number; z: number; facing: number }, forward: number, turn: number, delta: number) {
  const dt = Math.max(0, Math.min(delta, 0.05));
  const facing = pose.facing + Math.max(-1, Math.min(1, turn)) * FARM_CONFIG.turnRate * dt;
  const distance = Math.max(-1, Math.min(1, forward)) * FARM_CONFIG.moveSpeed * dt;
  const x = pose.x + Math.sin(facing) * distance;
  const z = pose.z + Math.cos(facing) * distance;
  const walkable = isWalkableFarmPosition(x, z);
  return { x: walkable ? x : pose.x, z: walkable ? z : pose.z, facing, moving: walkable && distance !== 0 };
}
