import { WORLD_CONFIG } from './worldConfig.js';

export interface HouseBoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Low desks/tables set this to false so the camera stays smooth over them; walls default to true. */
  blocksCamera?: boolean;
}

export const HOUSE_JUKEBOX_TV = { x: 4.32, z: -7.1, interactionRadius: 2.5 } as const;

export function isNearHouseJukebox(x: number, z: number, slack = 0): boolean {
  return Math.hypot(x - HOUSE_JUKEBOX_TV.x, z - HOUSE_JUKEBOX_TV.z) <= HOUSE_JUKEBOX_TV.interactionRadius + slack;
}

export const HOUSE_CONFIG = {
  /**
   * Vertical 3-room connected office floorplan (North -> Center -> South):
   * - Room 1 (North,  z: -32..-14): Main entrance/exit door (top-left), Discovery Room, lounge, 2 horizontal desk banks, executive column
   * - Room 2 (Center, z: -14..+6):  2 long vertical desk banks, Pantry + 3 plants, bottom-right L-desk
   * - Room 3 (South,  z: +6..+24):  Top-left connecting door, 2 vertical desk banks, Innovation Studio, Innovation Lab
   */
  mapBounds: {
    minX: -21.0,
    maxX: 9,
    minZ: -32,
    maxZ: 24,
  },
  wallHeight: 4.6,
  playerMoveSpeed: 5.2,
  playerMoveSlack: 0.75,
  playerTurnRate: 3.4,
  playerCollisionRadius: 0.45,
  /** Spawns just inside the top-left door of Room 1, facing south into the office. */
  spawn: { x: -6.4, z: -29.8, facing: 0 },
  /** Main entry/exit door on the north-west wall of Room 1 returning to the island. */
  exitDoor: { x: -6.4, z: -31.35, useRadius: 2.3 },
  snapshotIntervalMs: 50,
} as const;

/**
 * Interior wall and major fixture colliders shared between client movement and server validation.
 * All connecting doorways and aisles are kept wide (>= 1.8 units) for smooth navigation.
 */
export const HOUSE_COLLIDERS: readonly HouseBoxCollider[] = [
  // Outer cutout south of the 2 West toilet rooms (Room 2 & Room 3 west wall is at x = -9 for z >= -2.5)
  { minX: -22, maxX: -9, minZ: -2.5, maxZ: 24 },

  // West wall of Room 1 & Room 2 at x = -9 separating them from the West Hallway & Toilet Hallway
  // Openings: z: -30.4..-28.4 (to West Room 1), z: -27.2..-24.4 (to Room 1), z: -13.6..-11.6 (turn right into Room 2 right after Access Door!)
  { minX: -9.22, maxX: -8.78, minZ: -32, maxZ: -30.4 },
  { minX: -9.22, maxX: -8.78, minZ: -28.4, maxZ: -27.2 },
  { minX: -9.22, maxX: -8.78, minZ: -24.4, maxZ: -13.6 },
  { minX: -9.22, maxX: -8.78, minZ: -11.6, maxZ: -2.5 },

  // Dividing walls for the 3 West glass rooms (z: -32..-11.4, east glass wall straight at x = -13.2) + 2 Toilet rooms (z: -11.4..-2.5)
  { minX: -21.0, maxX: -9.0, minZ: -27.65, maxZ: -27.35 },
  { minX: -21.0, maxX: -13.2, minZ: -22.15, maxZ: -21.85 },
  { minX: -21.0, maxX: -11.2, minZ: -11.55, maxZ: -11.25 },
  { minX: -21.0, maxX: -11.2, minZ: -7.1, maxZ: -6.8 },

  // Straight east glass wall of the 3 West rooms at x = -13.2 (in line with the sofa!)
  // West Room 1 doorway: z: -30.5..-28.7
  { minX: -13.35, maxX: -13.05, minZ: -32, maxZ: -30.5 },
  { minX: -13.35, maxX: -13.05, minZ: -28.7, maxZ: -25.7 },
  // West Room 2 doorway: z: -25.7..-23.9
  { minX: -13.35, maxX: -13.05, minZ: -23.9, maxZ: -18.9 },
  // West Room 3 (Meeting Room) doorway: z: -18.9..-17.1, straight glass wall behind sofa z: -17.1..-11.4
  { minX: -13.35, maxX: -13.05, minZ: -17.1, maxZ: -11.4 },
  // Toilet wall at x = -11.2 south of z = -11.4 (Toilet 1 doorway: z: -10.0..-8.4, Toilet 2 doorway: z: -5.4..-3.8)
  { minX: -11.35, maxX: -11.05, minZ: -11.4, maxZ: -10.0 },
  { minX: -11.35, maxX: -11.05, minZ: -8.4, maxZ: -5.4 },
  { minX: -11.35, maxX: -11.05, minZ: -3.8, maxZ: -2.5 },

  // Dividing wall between Room 1 (North) and Room 2 (Center) at z = -14 (doorway x: +0.5..+4.3 on the +X / executive side)
  { minX: -9, maxX: 0.5, minZ: -14.22, maxZ: -13.78 },
  { minX: 4.3, maxX: 9, minZ: -14.22, maxZ: -13.78 },

  // West Room 3 (ROOM 4iC Meeting Room): big conference table
  { minX: -18.2, maxX: -16.2, minZ: -19.2, maxZ: -13.6, blocksCamera: false },

  // Room 1: Discovery Room walls (x: -4.2..+1.8, z: -31.8..-26.4, doorway on south wall x: -2.6..-0.6)
  { minX: -4.35, maxX: -4.05, minZ: -31.9, maxZ: -26.3 },
  { minX: 1.65, maxX: 1.95, minZ: -31.9, maxZ: -26.3 },
  { minX: -4.35, maxX: -2.6, minZ: -26.55, maxZ: -26.25 },
  { minX: -0.6, maxX: 1.95, minZ: -26.55, maxZ: -26.25 },

  // Room 1: Horizontal workstation banks (desks only)
  { minX: -6.6, maxX: 2.6, minZ: -23.0, maxZ: -21.4, blocksCamera: false },
  { minX: -7.6, maxX: 2.8, minZ: -18.4, maxZ: -16.8, blocksCamera: false },

  // Room 1: East executive desk blocks
  { minX: 5.4, maxX: 7.6, minZ: -29.4, maxZ: -24.8, blocksCamera: false },
  { minX: 5.4, maxX: 7.6, minZ: -22.4, maxZ: -20.2, blocksCamera: false },
  { minX: 5.4, maxX: 7.6, minZ: -19.0, maxZ: -15.3, blocksCamera: false },

  // Room 2: Upper & lower vertical desk banks
  { minX: -5.4, maxX: -3.6, minZ: -11.4, maxZ: -5.0, blocksCamera: false },
  { minX: -5.4, maxX: -3.6, minZ: -2.4, maxZ: 4.0, blocksCamera: false },

  // Room 2: Pantry counter block (low counter) + full-height Pantry front wall (blocks camera)
  { minX: 4.5, maxX: 8.8, minZ: -13.8, maxZ: -7.2, blocksCamera: false },
  { minX: 4.5, maxX: 8.9, minZ: -7.28, maxZ: -7.02, blocksCamera: true },

  // Room 2: Bottom-right L-shaped desk
  { minX: 2.4, maxX: 8.7, minZ: -1.4, maxZ: -0.4, blocksCamera: false },
  { minX: 7.4, maxX: 8.7, minZ: -0.4, maxZ: 4.6, blocksCamera: false },

  // Room 3: Two vertical workstation banks (north half)
  { minX: -5.6, maxX: -3.8, minZ: 8.2, maxZ: 13.8, blocksCamera: false },
  { minX: 2.0, maxX: 3.8, minZ: 8.2, maxZ: 13.8, blocksCamera: false },

  // Room 3: Partition wall separating north workstations from Innovation Studio & Lab (z = 15.6)
  // Doorway into Innovation Studio at x: -8.4..-6.0, doorway into Innovation Lab at x: +1.2..+3.6
  { minX: -6.0, maxX: 1.0, minZ: 15.4, maxZ: 15.8 },
  { minX: 3.6, maxX: 9.0, minZ: 15.4, maxZ: 15.8 },

  // Room 3: Innovation Studio conference table & Innovation Lab workbench
  { minX: -6.2, maxX: -1.8, minZ: 18.6, maxZ: 20.8, blocksCamera: false },
  { minX: 3.8, maxX: 5.4, minZ: 18.2, maxZ: 21.4, blocksCamera: false },
];

/** Folding accordion glass partition between Innovation Studio and Innovation Lab (can open and close). */
export const HOUSE_MIDDLE_PARTITION = {
  collider: { minX: 0.8, maxX: 1.2, minZ: 15.8, maxZ: 24.0 } as HouseBoxCollider,
  x: 1.0,
  minZ: 15.8,
  maxZ: 23.9,
  interactRadiusX: 3.2,
  interactMinZ: 14.8,
  interactMaxZ: 23.8,
} as const;

/** Access card pickup desk right beside the main entrance in Room 1. */
export const HOUSE_ACCESS_CARD_SPOT = {
  x: -4.95,
  z: -29.9,
  useRadius: 1.9,
} as const;

/** Security glass door across the North end of the vertical Toilet Hallway at z = -11.4 (straight = Room 1 hallway, right = Room 2). */
export const HOUSE_TOILET_DOOR = {
  collider: { minX: -11.2, maxX: -9.0, minZ: -11.58, maxZ: -11.22 } as HouseBoxCollider,
  x: -10.1,
  z: -11.4,
  useRadius: 2.1,
} as const;

export type HouseSeatKind = 'swivel' | 'armchair' | 'stool';

export interface HouseSeat {
  id: string;
  x: number;
  z: number;
  facing: number;
  kind: HouseSeatKind;
  color?: string;
}

export const HOUSE_SEAT_USE_RADIUS = 1.5;

function buildHouseSeats(): HouseSeat[] {
  const seats: HouseSeat[] = [];
  let seq = 1;
  const add = (x: number, z: number, facing: number, kind: HouseSeatKind, color?: string) => {
    seats.push({ id: `seat-${seq++}`, x, z, facing, kind, ...(color ? { color } : {}) });
  };

  // Room 1: Discovery Room (4 armchairs around round table)
  for (const ang of [Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.75, -Math.PI * 0.25]) {
    add(-1.2 + Math.sin(ang) * 1.55, -28.8 + Math.cos(ang) * 1.55, ang + Math.PI, 'armchair');
  }
  // Room 1: Lounge (2 armchairs)
  add(3.1, -30.2, 0, 'armchair');
  add(3.1, -27.2, Math.PI, 'armchair');

  // Room 1: Middle workstation bank (5 north + 4 south)
  for (let i = 0; i < 5; i++) add(-4.9 + i * 1.65, -23.55, 0, 'swivel');
  for (let i = 0; i < 4; i++) add(-3.2 + i * 1.65, -20.85, Math.PI, 'swivel');

  // Room 1: Bottom workstation bank (7 north + 7 south)
  for (let i = 0; i < 7; i++) {
    const sx = -6.85 + i * 1.48;
    add(sx, -18.95, 0, 'swivel');
    add(sx, -16.25, Math.PI, 'swivel');
  }

  // Room 1: East executive column (guest armchairs + executive swivel seats)
  add(4.85, -28.7, Math.PI / 2, 'armchair');
  add(4.85, -27.8, Math.PI / 2, 'armchair');
  add(8.15, -28.3, -Math.PI / 2, 'swivel');
  add(8.15, -25.8, -Math.PI / 2, 'swivel');

  add(4.85, -21.7, Math.PI / 2, 'armchair');
  add(4.85, -20.8, Math.PI / 2, 'armchair');
  add(8.15, -21.3, -Math.PI / 2, 'swivel');

  add(4.85, -18.4, Math.PI / 2, 'armchair');
  add(4.85, -17.6, Math.PI / 2, 'armchair');
  add(8.15, -18.05, -Math.PI / 2, 'swivel');

  add(4.85, -16.5, Math.PI / 2, 'armchair');
  add(4.85, -15.7, Math.PI / 2, 'armchair');
  add(8.15, -16.15, -Math.PI / 2, 'swivel');

  // Room 2: Upper vertical bank (6 west + 6 east)
  for (let i = 0; i < 6; i++) {
    const sz = -10.85 + i * 1.06;
    add(-6.05, sz, Math.PI / 2, 'swivel');
    add(-2.95, sz, -Math.PI / 2, 'swivel');
  }

  // Room 2: Lower vertical bank (6 west + 6 east)
  for (let i = 0; i < 6; i++) {
    const sz = -1.85 + i * 1.06;
    add(-6.05, sz, Math.PI / 2, 'swivel');
    add(-2.95, sz, -Math.PI / 2, 'swivel');
  }

  // Room 2: Pantry stools
  add(7.1, -10.8, Math.PI / 2, 'stool', '#e8a4a8');
  add(7.1, -9.7, Math.PI / 2, 'stool', '#efe5d0');
  add(6.2, -8.5, 0, 'stool', '#597a58');

  // Room 2: Bottom-right L-desk seats (including 3 facing the monitoring TVs)
  add(7.6, -2.05, 0, 'swivel');
  add(4.8, 0.25, Math.PI, 'swivel');
  add(6.75, 0.9, Math.PI / 2, 'swivel');
  add(6.75, 2.15, Math.PI / 2, 'swivel');
  add(6.75, 3.4, Math.PI / 2, 'swivel');

  // Room 3: Two 4-row vertical workstation banks (16 seats)
  for (let i = 0; i < 4; i++) {
    const sz = 8.9 + i * 1.4;
    add(-6.25, sz, Math.PI / 2, 'swivel');
    add(-3.15, sz, -Math.PI / 2, 'swivel');
    add(1.35, sz, Math.PI / 2, 'swivel');
    add(4.45, sz, -Math.PI / 2, 'swivel');
  }

  // Room 3: Innovation Studio (5 conference armchairs)
  add(-5.1, 17.85, 0, 'armchair');
  add(-3.3, 17.85, 0, 'armchair');
  add(-5.1, 21.55, Math.PI, 'armchair');
  add(-3.3, 21.55, Math.PI, 'armchair');
  add(-1.05, 19.7, -Math.PI / 2, 'armchair');

  // West junction sofa (2 sittable seats tucked into the recessed lounge nook at x = -12.68)
  add(-12.68, -13.12, Math.PI / 2, 'armchair');
  add(-12.68, -12.28, Math.PI / 2, 'armchair');

  // West Room 3 (ROOM 4iC Meeting Room behind the sofa glass wall): 8 meeting armchairs around the big conference table
  for (const mz of [-18.4, -17.0, -15.6, -14.2]) {
    add(-18.75, mz, Math.PI / 2, 'armchair');
    add(-15.65, mz, -Math.PI / 2, 'armchair');
  }

  return seats;
}

export const HOUSE_SEATS: readonly HouseSeat[] = buildHouseSeats();
const HOUSE_SEAT_MAP = new Map(HOUSE_SEATS.map((seat) => [seat.id, seat]));

export function getHouseSeat(seatId: string): HouseSeat | undefined {
  return HOUSE_SEAT_MAP.get(seatId);
}

export function findNearestHouseSeat(x: number, z: number, occupiedSeatIds?: ReadonlySet<string>): HouseSeat | null {
  let best: HouseSeat | null = null;
  let bestDist = HOUSE_SEAT_USE_RADIUS;
  for (const seat of HOUSE_SEATS) {
    if (occupiedSeatIds?.has(seat.id)) continue;
    const dist = Math.hypot(x - seat.x, z - seat.z);
    if (dist <= bestDist) {
      bestDist = dist;
      best = seat;
    }
  }
  return best;
}

export interface HousePlayerSnapshot {
  playerId: string;
  name: string;
  color: string;
  x: number;
  z: number;
  facing: number;
  moving: boolean;
  hasPet: boolean;
  seatedSeatId: string | null;
  hasAccessCard: boolean;
  equipped?: Record<string, string | null>;
}

export interface HouseGhostSnapshot {
  active: boolean;
  x: number;
  z: number;
  facing: number;
  huntEndsAt: number;
}

export interface HouseSnapshot {
  roomId: string;
  serverTime: number;
  players: HousePlayerSnapshot[];
  exitDoor: { x: number; z: number; useRadius: number };
  middlePartitionOpen: boolean;
  toiletDoorOpen: boolean;
  ghost?: HouseGhostSnapshot | null;
}

export const HOUSE_GHOST_CONFIG = {
  minIdleMs: 25_000,
  maxIdleMs: 48_000,
  minHuntMs: 16_000,
  maxHuntMs: 24_000,
  speed: 3.55,
  killRadius: 0.95,
  minSpawnDistance: 6.5,
} as const;

export interface HouseGhostNode {
  x: number;
  z: number;
  neighbors: readonly number[];
}

/** Connected collision-free office navigation graph for Ghost Hunt pathfinding. */
export const HOUSE_GHOST_NODES: readonly HouseGhostNode[] = [
  /* 0: N_WEST */        { x: -7.8, z: -24.8, neighbors: [1, 4, 19] },
  /* 1: N_MID */         { x: -2.0, z: -24.5, neighbors: [0, 2] },
  /* 2: N_EAST */        { x: 3.8, z: -24.5, neighbors: [1, 3, 5] },
  /* 3: N_LOUNGE */      { x: 3.2, z: -28.6, neighbors: [2] },
  /* 4: N_MID_AISLE_W */ { x: -7.8, z: -19.8, neighbors: [0, 5] },
  /* 5: N_MID_AISLE_E */ { x: 3.8, z: -19.8, neighbors: [2, 4, 6] },
  /* 6: N_SOUTH_E */     { x: 3.8, z: -15.2, neighbors: [5, 7] },
  /* 7: N_GATE */        { x: 2.2, z: -14.0, neighbors: [6, 8, 17] },
  /* 8: C_NORTH */       { x: 0.8, z: -10.0, neighbors: [7, 9, 17] },
  /* 9: C_MID */         { x: 0.0, z: -3.5, neighbors: [8, 10, 11] },
  /* 10: C_PANTRY */     { x: 2.8, z: -4.5, neighbors: [9] },
  /* 11: C_SOUTH */      { x: -0.4, z: 3.5, neighbors: [9, 12] },
  /* 12: S_NORTH */      { x: -0.8, z: 7.5, neighbors: [11, 13] },
  /* 13: S_CENTER */     { x: -0.8, z: 11.2, neighbors: [12, 14] },
  /* 14: S_HALL_C */     { x: -0.8, z: 14.5, neighbors: [13, 15, 16] },
  /* 15: S_STUDIO */     { x: -7.2, z: 17.5, neighbors: [14] },
  /* 16: S_LAB */        { x: 2.4, z: 17.5, neighbors: [14] },
  /* 17: C_CROSS_N */    { x: 0.8, z: -12.6, neighbors: [7, 8, 18] },
  /* 18: TOILET_ENTRY */ { x: -7.8, z: -12.6, neighbors: [17] },
  /* 19: WEST_HALL_N */  { x: -11.4, z: -24.8, neighbors: [0, 20] },
  /* 20: WEST_HALL_MID */{ x: -11.4, z: -18.0, neighbors: [19] },
];

export interface HouseTransform {
  x: number;
  z: number;
  facing: number;
}

/** World position of the exterior house door trigger / return spot on the main island. */
export function getHouseDoorWorldPosition(extraDistance = 0): { x: number; z: number; outwardFacing: number } {
  const { x, z, rotationY, doorOffset } = WORLD_CONFIG.house;
  const dist = doorOffset + extraDistance;
  return {
    x: x + Math.sin(rotationY) * dist,
    z: z + Math.cos(rotationY) * dist,
    outwardFacing: rotationY,
  };
}

export function isNearMiddlePartition(x: number, z: number): boolean {
  return Math.abs(x - HOUSE_MIDDLE_PARTITION.x) <= HOUSE_MIDDLE_PARTITION.interactRadiusX
    && z >= HOUSE_MIDDLE_PARTITION.interactMinZ
    && z <= HOUSE_MIDDLE_PARTITION.interactMaxZ;
}

export function isNearAccessCardSpot(x: number, z: number): boolean {
  return Math.hypot(x - HOUSE_ACCESS_CARD_SPOT.x, z - HOUSE_ACCESS_CARD_SPOT.z) <= HOUSE_ACCESS_CARD_SPOT.useRadius;
}

export function isNearToiletDoor(x: number, z: number): boolean {
  return Math.hypot(x - HOUSE_TOILET_DOOR.x, z - HOUSE_TOILET_DOOR.z) <= HOUSE_TOILET_DOOR.useRadius;
}

export function isInsideHouseCollider(
  x: number,
  z: number,
  radius: number = HOUSE_CONFIG.playerCollisionRadius,
  middlePartitionOpen = false,
  toiletDoorOpen = false,
): boolean {
  for (const box of HOUSE_COLLIDERS) {
    if (x > box.minX - radius && x < box.maxX + radius && z > box.minZ - radius && z < box.maxZ + radius) {
      return true;
    }
  }
  if (!middlePartitionOpen) {
    const box = HOUSE_MIDDLE_PARTITION.collider;
    if (x > box.minX - radius && x < box.maxX + radius && z > box.minZ - radius && z < box.maxZ + radius) {
      return true;
    }
  }
  if (!toiletDoorOpen) {
    const box = HOUSE_TOILET_DOOR.collider;
    if (x > box.minX - radius && x < box.maxX + radius && z > box.minZ - radius && z < box.maxZ + radius) {
      return true;
    }
  }
  return false;
}

export function isInsideHouseBounds(
  x: number,
  z: number,
  middlePartitionOpen = false,
  toiletDoorOpen = false,
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const pad = HOUSE_CONFIG.playerCollisionRadius;
  const { minX, maxX, minZ, maxZ } = HOUSE_CONFIG.mapBounds;
  if (x < minX + pad || x > maxX - pad || z < minZ + pad || z > maxZ - pad) return false;
  return !isInsideHouseCollider(x, z, pad * 0.85, middlePartitionOpen, toiletDoorOpen);
}

export function clampHousePosition(x: number, z: number): { x: number; z: number } {
  const pad = HOUSE_CONFIG.playerCollisionRadius;
  const { minX, maxX, minZ, maxZ } = HOUSE_CONFIG.mapBounds;
  return {
    x: Math.max(minX + pad, Math.min(maxX - pad, x)),
    z: Math.max(minZ + pad, Math.min(maxZ - pad, z)),
  };
}

/**
 * Spring-arm camera solver: marches backward from the player along `-facing`
 * and stops cleanly in front of any outer or interior wall so walls never hide the player.
 */
export function resolveHouseCameraTarget(
  playerX: number,
  playerZ: number,
  facing: number,
  maxDistance = 5.2,
  middlePartitionOpen = false,
  toiletDoorOpen = false,
): { x: number; y: number; z: number; distance: number } {
  const dirX = -Math.sin(facing);
  const dirZ = -Math.cos(facing);
  const { minX, maxX, minZ, maxZ } = HOUSE_CONFIG.mapBounds;
  const wallPad = 0.34;
  const steps = 26;

  const hitsWall = (x: number, z: number): boolean => {
    if (x <= minX + wallPad || x >= maxX - wallPad || z <= minZ + wallPad || z >= maxZ - wallPad) return true;
    for (const box of HOUSE_COLLIDERS) {
      if (box.blocksCamera === false) continue;
      if (x > box.minX - wallPad && x < box.maxX + wallPad && z > box.minZ - wallPad && z < box.maxZ + wallPad) {
        return true;
      }
    }
    if (!middlePartitionOpen) {
      const box = HOUSE_MIDDLE_PARTITION.collider;
      if (x > box.minX - wallPad && x < box.maxX + wallPad && z > box.minZ - wallPad && z < box.maxZ + wallPad) {
        return true;
      }
    }
    if (!toiletDoorOpen) {
      const box = HOUSE_TOILET_DOOR.collider;
      if (x > box.minX - wallPad && x < box.maxX + wallPad && z > box.minZ - wallPad && z < box.maxZ + wallPad) {
        return true;
      }
    }
    return false;
  };

  let safeDist = 0.65;
  for (let i = 1; i <= steps; i++) {
    const d = (i / steps) * maxDistance;
    const tx = playerX + dirX * d;
    const tz = playerZ + dirZ * d;
    if (hitsWall(tx, tz)) break;
    safeDist = d;
  }

  const ratio = Math.max(0, Math.min(1, (safeDist - 0.8) / (maxDistance - 0.8)));
  const camY = Math.min(HOUSE_CONFIG.wallHeight - 0.55, 1.95 + ratio * 1.5);
  return {
    x: playerX + dirX * safeDist,
    y: camY,
    z: playerZ + dirZ * safeDist,
    distance: safeDist,
  };
}

export function stepHouseMovement(
  current: HouseTransform,
  forwardAxis: number,
  turnAxis: number,
  deltaSeconds: number,
  middlePartitionOpen = false,
  toiletDoorOpen = false,
): HouseTransform {
  const dt = Math.max(0, Math.min(deltaSeconds, 0.1));
  const rawFacing = current.facing + turnAxis * HOUSE_CONFIG.playerTurnRate * dt;
  const facing = Math.atan2(Math.sin(rawFacing), Math.cos(rawFacing));
  if (!forwardAxis || dt === 0) return { x: current.x, z: current.z, facing };

  const dx = Math.sin(facing) * forwardAxis * HOUSE_CONFIG.playerMoveSpeed * dt;
  const dz = Math.cos(facing) * forwardAxis * HOUSE_CONFIG.playerMoveSpeed * dt;

  // Axis-separated sliding so players glide smoothly along office walls and desks.
  const tryX = clampHousePosition(current.x + dx, current.z);
  const nextX = isInsideHouseCollider(tryX.x, current.z, HOUSE_CONFIG.playerCollisionRadius, middlePartitionOpen, toiletDoorOpen) ? current.x : tryX.x;

  const tryZ = clampHousePosition(nextX, current.z + dz);
  const nextZ = isInsideHouseCollider(nextX, tryZ.z, HOUSE_CONFIG.playerCollisionRadius, middlePartitionOpen, toiletDoorOpen) ? current.z : tryZ.z;

  return { x: nextX, z: nextZ, facing };
}
