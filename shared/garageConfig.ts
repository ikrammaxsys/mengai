import { normalizeRotation } from './movement.js';
import { WORLD_CONFIG } from './worldConfig.js';
import type { SepangCircuitSummary, SepangRaceSnapshot } from './sepangConfig.js';

export interface GarageBoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface GarageCircleCollider {
  x: number;
  z: number;
  radius: number;
}

export interface GarageLandmark {
  id: string;
  name: string;
  kind: 'hub' | 'race-register';
  x: number;
  z: number;
  interactRadius: number;
}

export const SEPANG_CAR_BODIES = ['roadster', 'f1', 'gt'] as const;
export type SepangCarBody = (typeof SEPANG_CAR_BODIES)[number];

export const GARAGE_CAR_COLORS = [
  '#e84a5f',
  '#3b82f6',
  '#f59e0b',
  '#10b981',
  '#a855f7',
  '#ec4899',
  '#06b6d4',
  '#f8fafc',
] as const;

export const GARAGE_CONFIG = {
  mapBounds: {
    minX: -140,
    maxX: 140,
    minZ: -140,
    maxZ: 140,
  },
  spawn: { x: 0, z: 0, facing: 0 },
  exitGate: { x: 0, z: -12, useRadius: 5.5 },
  car: {
    maxSpeed: 22,
    boostMaxSpeed: 31,
    reverseSpeed: 9,
    acceleration: 18,
    braking: 26,
    drag: 5.5,
    turnSpeed: 2.65,
    collisionRadius: 1.35,
  },
  snapshotIntervalMs: 50,
} as const;

export const GARAGE_LANDMARKS: readonly GarageLandmark[] = [
  { id: 'garage-hub', name: 'Mini Car Garage Hub', kind: 'hub', x: 16, z: -18, interactRadius: 12 },
  { id: 'race-register', name: 'Car Race Register', kind: 'race-register', x: 18, z: 22, interactRadius: 16 },
];

export const GARAGE_BOX_COLLIDERS: readonly GarageBoxCollider[] = [
  // Mini Car Garage Hub (beside central avenue)
  { minX: 10, maxX: 22, minZ: -26, maxZ: -10 },
  // Car Race Register Booth (beside Central Avenue Start/Finish)
  { minX: 12, maxX: 24, minZ: 16, maxZ: 28 },
  // Outer Corner Pavilions
  { minX: -112, maxX: -98, minZ: -112, maxZ: -98 },
  { minX: 98, maxX: 112, minZ: -112, maxZ: -98 },
  { minX: -112, maxX: -98, minZ: 98, maxZ: 112 },
  { minX: 98, maxX: 112, minZ: 98, maxZ: 112 },
];

export const GARAGE_TREE_POSITIONS: readonly [number, number][] = [
  [-56, -34], [58, -34], [-32, 34], [48, 34],
  [-92, -45], [-92, -16], [-92, 16], [-92, 45],
  [92, -45], [92, -16], [92, 16], [92, 45],
  [-45, -92], [-16, -92], [16, -92], [45, -92],
  [-45, 92], [-16, 92], [16, 92], [45, 92],
  [-118, -60], [-118, 60], [118, -60], [118, 60],
];

export const GARAGE_CIRCLE_COLLIDERS: readonly GarageCircleCollider[] = [
  ...GARAGE_TREE_POSITIONS.map(([x, z]) => ({ x, z, radius: 1.35 })),
  { x: -102, z: -22, radius: 2.1 },
  { x: 102, z: 22, radius: 2.1 },
  { x: -24, z: 102, radius: 2.1 },
  { x: 24, z: -102, radius: 2.1 },
];

export function getGarageDoorWorldPosition(): { x: number; z: number; outwardFacing: number } {
  const { x, z, rotationY, doorOffset } = WORLD_CONFIG.garage;
  return {
    x: x + Math.sin(rotationY) * doorOffset,
    z: z + Math.cos(rotationY) * doorOffset,
    outwardFacing: rotationY,
  };
}

export function isInsideGarageWorld(x: number, z: number, radius = GARAGE_CONFIG.car.collisionRadius): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const { minX, maxX, minZ, maxZ } = GARAGE_CONFIG.mapBounds;
  if (x < minX + radius || x > maxX - radius || z < minZ + radius || z > maxZ - radius) return false;
  for (const box of GARAGE_BOX_COLLIDERS) {
    if (x > box.minX - radius && x < box.maxX + radius && z > box.minZ - radius && z < box.maxZ + radius) {
      return false;
    }
  }
  for (const circle of GARAGE_CIRCLE_COLLIDERS) {
    if (Math.hypot(x - circle.x, z - circle.z) < circle.radius + radius) {
      return false;
    }
  }
  return true;
}

export function clampGaragePosition(x: number, z: number, radius = GARAGE_CONFIG.car.collisionRadius): { x: number; z: number } {
  const { minX, maxX, minZ, maxZ } = GARAGE_CONFIG.mapBounds;
  return {
    x: Math.max(minX + radius, Math.min(maxX - radius, x)),
    z: Math.max(minZ + radius, Math.min(maxZ - radius, z)),
  };
}

export function isNearGarageExitGate(x: number, z: number): boolean {
  return Math.hypot(x - GARAGE_CONFIG.exitGate.x, z - GARAGE_CONFIG.exitGate.z) <= GARAGE_CONFIG.exitGate.useRadius;
}

export function isNearGarageRaceRegister(x: number, z: number): boolean {
  const booth = GARAGE_LANDMARKS.find((l) => l.kind === 'race-register');
  if (!booth) return false;
  return Math.hypot(x - booth.x, z - booth.z) <= booth.interactRadius
    || Math.hypot(x - 0, z - booth.z) <= 10;
}

export function getGarageZoneName(x: number, z: number): string {
  if (Math.hypot(x, z + 12) < 14) return 'Mini Car Garage Hub';
  for (const landmark of GARAGE_LANDMARKS) {
    if (landmark.id === 'garage-hub') continue;
    if (Math.hypot(x - landmark.x, z - landmark.z) <= landmark.interactRadius + 4) {
      return landmark.name;
    }
  }
  if (Math.abs(x) <= 9 || Math.abs(z) <= 9) return 'Central Avenue';
  if (Math.abs(Math.abs(x) - 75) <= 10 || Math.abs(Math.abs(z) - 75) <= 10) return 'Outer Ring Road';
  return 'Open World Park';
}

export interface GarageCarState {
  x: number;
  z: number;
  facing: number;
  speed: number;
  boostUntil?: number;
  driftMs?: number;
  spinUntil?: number;
  slowUntil?: number;
  carHealth?: number;
}

export interface GarageCarInput {
  forward: number;
  turn: number;
  boost?: boolean;
  brake?: boolean;
}

export function stepGarageCar(
  current: GarageCarState,
  input: GarageCarInput,
  dt: number,
  now = Date.now(),
): GarageCarState {
  const clampedDt = Math.max(0, Math.min(dt, 0.1));
  const { maxSpeed, boostMaxSpeed, reverseSpeed, acceleration, braking, drag, turnSpeed, collisionRadius } = GARAGE_CONFIG.car;

  const boostUntil = current.boostUntil ?? 0;
  const padBoosting = now < boostUntil;
  const isBoosting = Boolean(input.boost) || padBoosting;
  const topSpeed = isBoosting ? boostMaxSpeed : maxSpeed;

  const forward = Math.max(-1, Math.min(1, Number.isFinite(input.forward) ? input.forward : 0));
  const turn = Math.max(-1, Math.min(1, Number.isFinite(input.turn) ? input.turn : 0));

  let speed = current.speed;
  if (input.brake) {
    const delta = braking * 1.4 * clampedDt;
    if (Math.abs(speed) <= delta) speed = 0;
    else speed -= Math.sign(speed) * delta;
  } else if (forward > 0.05) {
    const accel = isBoosting ? acceleration * 1.45 : acceleration;
    const target = forward * topSpeed;
    if (speed < 0) speed = Math.min(0, speed + braking * clampedDt);
    else speed = Math.min(target, speed + accel * clampedDt);
  } else if (forward < -0.05) {
    const target = forward * reverseSpeed;
    if (speed > 0) speed = Math.max(0, speed - braking * clampedDt);
    else speed = Math.max(target, speed - acceleration * 0.85 * clampedDt);
  } else {
    const delta = drag * clampedDt;
    if (Math.abs(speed) <= delta) speed = 0;
    else speed -= Math.sign(speed) * delta;
  }

  const steerFactor = Math.min(1, Math.abs(speed) / 4.5 + 0.12);
  const reverseSign = speed < -0.2 ? -1 : 1;
  const facing = normalizeRotation(current.facing + turn * turnSpeed * steerFactor * reverseSign * clampedDt);

  const stepX = Math.sin(facing) * speed * clampedDt;
  const stepZ = Math.cos(facing) * speed * clampedDt;
  let nextX = current.x;
  let nextZ = current.z;

  if (isInsideGarageWorld(current.x + stepX, current.z + stepZ, collisionRadius)) {
    nextX = current.x + stepX;
    nextZ = current.z + stepZ;
  } else if (isInsideGarageWorld(current.x + stepX, current.z, collisionRadius)) {
    nextX = current.x + stepX;
    speed *= 0.65;
  } else if (isInsideGarageWorld(current.x, current.z + stepZ, collisionRadius)) {
    nextZ = current.z + stepZ;
    speed *= 0.65;
  } else {
    speed *= -0.15;
    if (Math.abs(speed) < 0.25) speed = 0;
  }

  return { x: nextX, z: nextZ, facing, speed, boostUntil };
}

export interface GaragePlayerSnapshot {
  playerId: string;
  name: string;
  color: string;
  carColor: number;
  carBody?: SepangCarBody;
  x: number;
  z: number;
  facing: number;
  speed: number;
  boosting: boolean;
  boostUntil?: number;
  spinUntil?: number;
  slowUntil?: number;
  steering: number;
  hornAt: number;
  hasPet: boolean;
  equipped: Record<string, string | null>;
}

export interface GarageSnapshot {
  roomId: string;
  serverTime: number;
  players: GaragePlayerSnapshot[];
  exitGate: { x: number; z: number; useRadius: number };
  inCircuit: boolean;
  circuitSummary: SepangCircuitSummary;
  circuitRace: SepangRaceSnapshot | null;
}
