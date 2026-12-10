import { normalizeRotation, shortestAngleDelta } from './movement.js';
import type { GarageCarInput, GarageCarState } from './garageConfig.js';

export interface SepangPoint {
  x: number;
  z: number;
}

export type SepangRaceStatus = 'waiting' | 'countdown' | 'racing' | 'finished';
export type SepangItemType = 'nitro' | 'oil' | 'shockwave' | 'shield';

export interface SepangItemBoxSnapshot {
  id: string;
  x: number;
  z: number;
  active: boolean;
}

export interface SepangHazardSnapshot {
  id: string;
  x: number;
  z: number;
  ownerId: string;
}

export interface SepangTrackRecord {
  playerName: string;
  lapMs: number;
}

export interface SepangRacerSnapshot {
  playerId: string;
  name: string;
  color: string;
  carColor: number;
  isBot?: boolean;
  gridSlot: number;
  lap: number;
  checkpoint: number;
  progress: number;
  finished: boolean;
  finishTimeMs: number | null;
  bestLapMs?: number | null;
  heldItem?: SepangItemType | null;
  shieldUntil?: number;
  rank: number;
}

export interface SepangRaceSnapshot {
  status: SepangRaceStatus;
  totalLaps: number;
  countdownEndsAt: number;
  raceStartedAt: number;
  racers: SepangRacerSnapshot[];
  itemBoxes: SepangItemBoxSnapshot[];
  hazards: SepangHazardSnapshot[];
  trackRecord: SepangTrackRecord | null;
  fastestLap: SepangTrackRecord | null;
}

export interface SepangCircuitSummary {
  status: SepangRaceStatus;
  participantCount: number;
  totalLaps: number;
}

export const SEPANG_CONFIG = {
  totalLaps: 2,
  countdownMs: 3000,
  trackWidth: 14,
  trackHalfWidth: 7,
  laneHalfWidth: 5.9,
  runoffHalfWidth: 9.8,
  barrierHalfWidth: 7.2,
  maxWrongWayAngleRad: Math.PI * 0.44,
  maxRacers: 12,
  checkpointCount: 10,
  mapBounds: {
    minX: -230,
    maxX: 245,
    minZ: -200,
    maxZ: 200,
  },
} as const;

// Control points tracing Sepang International Circuit in driving direction
// (Start/Finish on Main Straight -> left toward Turn 1 -> K1/K2 -> Top Straight -> Turn 4 -> F -> C2 -> Bottom Hairpin -> Back Straight -> Turn 15 -> Main Straight)
const SEPANG_CONTROL_POINTS: readonly SepangPoint[] = [
  { x: 14, z: 2 },      // Start / Finish Line (heading -X)
  { x: -75, z: 2 },     // Main Straight west
  { x: -152, z: 2 },    // Braking zone Turn 1
  { x: -180, z: -10 },  // Turn 1 entry (Marc Marquez Tribune)
  { x: -184, z: -26 },  // Turn 1-2 apex
  { x: -170, z: -42 },  // Turn 2 exit (K1)
  { x: -168, z: -64 },  // K2 General Admission sweep
  { x: -144, z: -104 }, // Turn 3 entry
  { x: -80, z: -136 },  // Top straight
  { x: -12, z: -162 },  // Turn 4 braking
  { x: 14, z: -156 },   // Turn 4 apex
  { x: 22, z: -120 },   // Turn 4 exit
  { x: 40, z: -82 },    // Turn 5
  { x: 76, z: -84 },    // Turn 6 entry
  { x: 110, z: -102 },  // Turn 6 crest
  { x: 146, z: -82 },   // Turn 7
  { x: 176, z: -44 },   // Turn 8 (F Grandstand)
  { x: 204, z: 6 },     // East sweep
  { x: 208, z: 54 },    // Turn 9 entry
  { x: 184, z: 72 },    // Turn 9 exit
  { x: 104, z: 72 },    // Straight past C2
  { x: 46, z: 76 },     // Turn 10-11 entry
  { x: 32, z: 98 },     // Turn 11
  { x: 64, z: 122 },    // Turn 12
  { x: 56, z: 158 },    // Bottom apex (C2 south)
  { x: 28, z: 164 },    // Bottom hairpin exit
  { x: -34, z: 132 },   // Southwest sweep
  { x: -108, z: 104 },  // Turn 14 approach
  { x: -158, z: 88 },   // Turn 14 entry
  { x: -176, z: 68 },   // Turn 14 hairpin
  { x: -154, z: 48 },   // Turn 14 exit onto Back Straight
  { x: -42, z: 42 },    // Back Straight mid
  { x: 72, z: 38 },     // Back Straight east
  { x: 136, z: 36 },    // Turn 15 braking
  { x: 164, z: 22 },    // Turn 15 hairpin around Main Grandstand
  { x: 158, z: 4 },     // Turn 15 exit
  { x: 112, z: 2 },     // Main Straight east
];

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    (2 * p1)
    + (-p0 + p2) * t
    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
    + (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function buildClosedTrackPolyline(controlPoints: readonly SepangPoint[], samplesPerSegment = 6): SepangPoint[] {
  const n = controlPoints.length;
  const points: SepangPoint[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = controlPoints[(i - 1 + n) % n];
    const p1 = controlPoints[i];
    const p2 = controlPoints[(i + 1) % n];
    const p3 = controlPoints[(i + 2) % n];
    for (let s = 0; s < samplesPerSegment; s++) {
      const t = s / samplesPerSegment;
      points.push({
        x: catmullRom(p0.x, p1.x, p2.x, p3.x, t),
        z: catmullRom(p0.z, p1.z, p2.z, p3.z, t),
      });
    }
  }
  return points;
}

export const SEPANG_TRACK_POINTS: readonly SepangPoint[] = buildClosedTrackPolyline(SEPANG_CONTROL_POINTS, 6);

export const SEPANG_CHECKPOINT_INDICES: readonly number[] = Array.from(
  { length: SEPANG_CONFIG.checkpointCount },
  (_, idx) => Math.floor((idx * SEPANG_TRACK_POINTS.length) / SEPANG_CONFIG.checkpointCount),
);

export const SEPANG_BOOST_PAD_INDICES: readonly number[] = [
  8,   // Main Straight west
  50,  // Top Straight
  118, // C2 Straight
  188, // Back Straight
].map((idx) => idx % SEPANG_TRACK_POINTS.length);

export function getSepangBoostPads(): Array<{ x: number; z: number; yaw: number }> {
  return SEPANG_BOOST_PAD_INDICES.map((idx) => {
    const pt = SEPANG_TRACK_POINTS[idx];
    const { yaw } = getSepangTrackTangent(idx);
    return { x: pt.x, z: pt.z, yaw };
  });
}

export const SEPANG_ITEM_BOX_INDICES: readonly number[] = [
  24,  // After Turn 1-2
  66,  // After Turn 4
  134, // C2 Corner
  174, // Turn 14 exit
].map((idx) => idx % SEPANG_TRACK_POINTS.length);

export function getSepangItemBoxPositions(): Array<{ id: string; x: number; z: number }> {
  return SEPANG_ITEM_BOX_INDICES.map((idx, i) => {
    const pt = SEPANG_TRACK_POINTS[idx];
    return { id: `item-${i}`, x: pt.x, z: pt.z };
  });
}

export const SEPANG_START_LINE: { x: number; z: number; facing: number } = {
  x: SEPANG_TRACK_POINTS[0].x,
  z: SEPANG_TRACK_POINTS[0].z,
  facing: -Math.PI / 2,
};

export function getSepangGridSlotPose(slotIndex: number): { x: number; z: number; facing: number } {
  const safeSlot = Math.max(0, Math.min(SEPANG_CONFIG.maxRacers - 1, slotIndex));
  const row = Math.floor(safeSlot / 2);
  const col = safeSlot % 2;
  return {
    x: 24 + row * 6.5 + col * 2.2,
    z: col === 0 ? -0.5 : 4.5,
    facing: -Math.PI / 2,
  };
}

export function getDistanceToSepangTrack(x: number, z: number): {
  distance: number;
  nearestIndex: number;
  nearestPoint: SepangPoint;
} {
  let bestDistSq = Infinity;
  let bestIndex = 0;
  let bestPoint: SepangPoint = SEPANG_TRACK_POINTS[0];
  const pts = SEPANG_TRACK_POINTS;
  const count = pts.length;
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % count];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz;
    let t = lenSq > 0.000001 ? ((x - a.x) * abx + (z - a.z) * abz) / lenSq : 0;
    t = Math.max(0, Math.min(1, t));
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const dx = x - px;
    const dz = z - pz;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIndex = i;
      bestPoint = { x: px, z: pz };
    }
  }
  return {
    distance: Math.sqrt(bestDistSq),
    nearestIndex: bestIndex,
    nearestPoint: bestPoint,
  };
}

export function getSepangTrackTangent(index: number): { tx: number; tz: number; yaw: number } {
  const pts = SEPANG_TRACK_POINTS;
  const count = pts.length;
  const prev = pts[(index - 1 + count) % count];
  const next = pts[(index + 1) % count];
  const dx = next.x - prev.x;
  const dz = next.z - prev.z;
  const len = Math.max(0.0001, Math.hypot(dx, dz));
  const tx = dx / len;
  const tz = dz / len;
  return { tx, tz, yaw: Math.atan2(tx, tz) };
}

export function isInsideSepangBounds(x: number, z: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const { distance } = getDistanceToSepangTrack(x, z);
  return distance <= SEPANG_CONFIG.barrierHalfWidth;
}

export function isInsideSepangStadiumBounds(x: number, z: number, radius = 1.35): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const { minX, maxX, minZ, maxZ } = SEPANG_CONFIG.mapBounds;
  if (x < minX + 6 + radius || x > maxX - 6 - radius || z < minZ + 6 + radius || z > maxZ - 6 - radius) return false;
  for (const box of SEPANG_BOX_COLLIDERS) {
    const dx = x - box.cx;
    const dz = z - box.cz;
    const c = Math.cos(box.rotY);
    const s = Math.sin(box.rotY);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (Math.abs(lx) < box.halfW + radius && Math.abs(lz) < box.halfD + radius) {
      return false;
    }
  }
  for (const circle of SEPANG_CIRCLE_COLLIDERS) {
    if (Math.hypot(x - circle.x, z - circle.z) < circle.radius + radius) {
      return false;
    }
  }
  return true;
}

export function isSepangForwardDirection(x: number, z: number, dx: number, dz: number): boolean {
  const distMoved = Math.hypot(dx, dz);
  if (distMoved < 0.15) return true;
  const { nearestIndex } = getDistanceToSepangTrack(x, z);
  const { tx, tz } = getSepangTrackTangent(nearestIndex);
  const dot = (dx / distMoved) * tx + (dz / distMoved) * tz;
  return dot >= -0.15;
}

export function isSepangFacingWrongWay(x: number, z: number, facing: number, speed: number): boolean {
  const { nearestIndex } = getDistanceToSepangTrack(x, z);
  const { tx, tz } = getSepangTrackTangent(nearestIndex);
  const fx = Math.sin(facing);
  const fz = Math.cos(facing);
  const dot = fx * tx + fz * tz;
  if (speed < -1.0 && dot > 0.2) return true;
  return dot < -0.25;
}

export const SEPANG_PIT_ZONE = {
  minX: -54,
  maxX: 6,
  minZ: 5.4,
  maxZ: 9.2,
} as const;

export const SEPANG_BOX_COLLIDERS: readonly {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  rotY: number;
}[] = [
  // Main Grandstand complex (upper, lower, premier seat)
  { cx: 26, cz: 20.5, halfW: 76, halfD: 9.5, rotY: 0 },
  // Pit wall along Main Straight
  { cx: -22, cz: 10.6, halfW: 98, halfD: 0.7, rotY: 0 },
  // Start/Finish Gantry pillars
  { cx: 14, cz: -5.5, halfW: 0.7, halfD: 0.7, rotY: 0 },
  { cx: 14, cz: 9.5, halfW: 0.7, halfD: 0.7, rotY: 0 },
  // Marc Marquez Tribune
  { cx: -206, cz: -12, halfW: 12.5, halfD: 4.8, rotY: -Math.PI * 0.45 },
  // K1 Grandstand
  { cx: -200, cz: -46, halfW: 14.5, halfD: 4.8, rotY: -Math.PI * 0.35 },
  // K2 General Admission hill
  { cx: -184, cz: -86, halfW: 6, halfD: 21, rotY: -0.45 },
  // F Grandstand
  { cx: 210, cz: -34, halfW: 15.5, halfD: 4.8, rotY: Math.PI * 0.38 },
  // C2 General Admission hill
  { cx: 140, cz: 102, halfW: 32, halfD: 7, rotY: -0.18 },
];

export const SEPANG_CIRCLE_COLLIDERS: readonly { x: number; z: number; radius: number }[] = [
  // Trees
  ...([
    [-205, -130], [-145, -165], [-70, -182], [20, -184], [115, -148], [190, -105],
    [224, -20], [224, 65], [165, 130], [88, 178], [-10, 178], [-115, 148], [-196, 108],
  ] as const).map(([x, z]) => ({ x, z, radius: 1.5 })),
  // Floodlight towers
  ...([
    [-218, -188], [8, -194], [232, -188], [238, 0],
    [232, 188], [8, 192], [-218, 188], [-224, 0],
  ] as const).map(([x, z]) => ({ x, z, radius: 1.4 })),
  // Giant Crocodile vs Sotong Gergasi Battle Arena beside the circuit
  { x: -55, z: -45, radius: 12.5 },
];

export function isInSepangPitLane(x: number, z: number): boolean {
  return x >= SEPANG_PIT_ZONE.minX && x <= SEPANG_PIT_ZONE.maxX && z >= SEPANG_PIT_ZONE.minZ && z <= SEPANG_PIT_ZONE.maxZ;
}

export function stepSepangCar(
  current: GarageCarState,
  input: GarageCarInput,
  dt: number,
  now = Date.now(),
  locked = false,
  restrictLane = true,
  wet = false,
): GarageCarState {
  if (locked) {
    return {
      ...current,
      speed: 0,
    };
  }

  const clampedDt = Math.max(0, Math.min(dt, 0.1));
  let boostUntil = current.boostUntil ?? 0;
  let driftMs = current.driftMs ?? 0;
  let carHealth = current.carHealth ?? 100;
  const spinUntil = current.spinUntil ?? 0;
  const slowUntil = current.slowUntil ?? 0;

  for (const padIdx of SEPANG_BOOST_PAD_INDICES) {
    const pad = SEPANG_TRACK_POINTS[padIdx];
    if (Math.hypot(current.x - pad.x, current.z - pad.z) <= 4.2) {
      boostUntil = Math.max(boostUntil, now + 1400);
    }
  }

  const spinning = now < spinUntil;
  const slowed = now < slowUntil;
  const padBoosting = now < boostUntil;
  const isBoosting = !spinning && (Boolean(input.boost) || padBoosting);

  const forward = Math.max(-1, Math.min(1, Number.isFinite(input.forward) ? input.forward : 0));
  const turn = Math.max(-1, Math.min(1, Number.isFinite(input.turn) ? input.turn : 0));

  const isDrifting = !spinning && restrictLane && Boolean(input.brake) && Math.abs(turn) > 0.25 && current.speed > 18;
  if (isDrifting) {
    driftMs = Math.min(2000, driftMs + clampedDt * 1000);
    carHealth = Math.max(20, carHealth - 3.0 * clampedDt);
  } else {
    if (driftMs >= 450 && !spinning) {
      boostUntil = Math.max(boostUntil, now + (driftMs >= 1000 ? 1800 : 1100));
    }
    driftMs = 0;
  }

  const healthFactor = 0.84 + 0.16 * (carHealth / 100);
  const speedScale = (slowed ? 0.56 : 1) * healthFactor;
  const maxSpeed = 48 * speedScale;
  const boostMaxSpeed = 68 * speedScale;
  const reverseSpeed = 12;
  const acceleration = 38;
  const braking = wet ? 33 : 46;
  const drag = wet ? 4.4 : 5.5;
  const turnSpeed = (isDrifting ? 3.55 : 2.95) * (wet ? 0.86 : 1);
  const topSpeed = isBoosting ? boostMaxSpeed : isDrifting ? maxSpeed * 0.88 : maxSpeed;

  let speed = current.speed;
  if (spinning) {
    speed = Math.max(0, speed - braking * 0.8 * clampedDt);
  } else if (isDrifting) {
    speed = Math.min(topSpeed, Math.max(18, speed));
  } else if (input.brake) {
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
  let facing = spinning
    ? normalizeRotation(current.facing + 9.5 * clampedDt)
    : normalizeRotation(current.facing + turn * turnSpeed * steerFactor * reverseSign * clampedDt);

  const stepX = Math.sin(facing) * speed * clampedDt;
  const stepZ = Math.cos(facing) * speed * clampedDt;
  let nextX = current.x + stepX;
  let nextZ = current.z + stepZ;

  if (restrictLane) {
    const limit = SEPANG_CONFIG.laneHalfWidth;
    const after = getDistanceToSepangTrack(nextX, nextZ);
    if (after.distance > limit) {
      const dx = nextX - after.nearestPoint.x;
      const dz = nextZ - after.nearestPoint.z;
      const len = Math.max(0.001, Math.hypot(dx, dz));
      nextX = after.nearestPoint.x + (dx / len) * limit;
      nextZ = after.nearestPoint.z + (dz / len) * limit;
      // Glide smoothly along the invisible lane wall instead of stopping
      const { yaw: wallYaw } = getSepangTrackTangent(after.nearestIndex);
      facing = normalizeRotation(facing + shortestAngleDelta(facing, wallYaw) * Math.min(1, clampedDt * 8));
      speed *= Math.max(0.85, 1 - 1.2 * clampedDt);
    }
  } else {
    if (isInsideSepangStadiumBounds(nextX, nextZ)) {
      // Clear
    } else if (isInsideSepangStadiumBounds(nextX, current.z)) {
      nextZ = current.z;
      speed *= 0.65;
    } else if (isInsideSepangStadiumBounds(current.x, nextZ)) {
      nextX = current.x;
      speed *= 0.65;
    } else {
      nextX = current.x;
      nextZ = current.z;
      speed *= -0.15;
      if (Math.abs(speed) < 0.25) speed = 0;
    }
  }

  if (isInSepangPitLane(nextX, nextZ)) {
    carHealth = Math.min(100, carHealth + 55 * clampedDt);
  }

  return { x: nextX, z: nextZ, facing, speed, boostUntil, driftMs, spinUntil, slowUntil, carHealth };
}

export interface SepangProgressState {
  lap: number;
  checkpoint: number;
  progress: number;
  finished: boolean;
  finishTimeMs: number | null;
}

export function advanceSepangProgress(
  state: SepangProgressState,
  x: number,
  z: number,
  raceStartedAt: number,
  now: number,
  totalLaps: number = SEPANG_CONFIG.totalLaps,
): SepangProgressState {
  if (state.finished) return state;

  const cpCount = SEPANG_CHECKPOINT_INDICES.length;
  const nextCp = (state.checkpoint + 1) % cpCount;
  const targetPoint = SEPANG_TRACK_POINTS[SEPANG_CHECKPOINT_INDICES[nextCp]];
  const distToCp = Math.hypot(x - targetPoint.x, z - targetPoint.z);
  const triggerRadius = nextCp === 0 ? 5.5 : SEPANG_CONFIG.trackWidth * 1.25;

  let lap = state.lap;
  let checkpoint = state.checkpoint;
  let finished = false;
  let finishTimeMs: number | null = null;

  if (distToCp <= triggerRadius) {
    checkpoint = nextCp;
    if (nextCp === 0) {
      lap += 1;
      if (lap >= totalLaps) {
        finished = true;
        finishTimeMs = Math.max(0, now - raceStartedAt);
      }
    }
  }

  // Continuous progress for live 1st/2nd/3rd ranking
  const currPt = SEPANG_TRACK_POINTS[SEPANG_CHECKPOINT_INDICES[checkpoint]];
  const nextPt = SEPANG_TRACK_POINTS[SEPANG_CHECKPOINT_INDICES[(checkpoint + 1) % cpCount]];
  const segLen = Math.max(1, Math.hypot(nextPt.x - currPt.x, nextPt.z - currPt.z));
  const distRemaining = Math.hypot(nextPt.x - x, nextPt.z - z);
  const frac = Math.max(0, Math.min(0.99, 1 - distRemaining / segLen));
  const progress = finished ? totalLaps * cpCount + 1 : lap * cpCount + checkpoint + frac;

  return { lap, checkpoint, progress, finished, finishTimeMs };
}
