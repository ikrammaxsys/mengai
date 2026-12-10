import { randomInt, randomUUID } from 'node:crypto';
import type { FishingProfile, Player, PlayerSnapshot, Room } from './types.js';
import { FISH_CONFIG } from '../../shared/fishConfig.js';
import { createWeatherSnapshot } from '../../shared/weatherConfig.js';
import { createChickenFlock } from './chickens.js';
import { WORLD_CONFIG } from '../../shared/worldConfig.js';
import { getHouseDoorWorldPosition } from '../../shared/houseConfig.js';
import { getGarageDoorWorldPosition } from '../../shared/garageConfig.js';
import { getSepangItemBoxPositions, SEPANG_CONFIG } from '../../shared/sepangConfig.js';
import { defaultShopData } from './shop.js';

const COLORS = ['#f07853', '#5c9ee8', '#e6b84b', '#a978d1', '#4cb89b', '#e37eae', '#7eb653', '#e08a43'];
export const RESUME_GRACE_MS = 20_000;

export class Rooms {
  private readonly rooms = new Map<string, Room>();

  createPlayer(roomId: string, name: string, socket: Player['socket'], resumeToken?: string): { room: Room; player: Player } | string {
    let room = this.rooms.get(roomId);
    if (!room) {
      const stones = new Map(FISH_CONFIG.stones.pebbles.map((pebble) => [pebble.id, {
         id: pebble.id, originX: pebble.x, originZ: pebble.z, x: pebble.x, z: pebble.z, color: pebble.color,
         state: 'ground' as const, carriedBy: null, flight: null, chickenHitId: null, respawnAt: null,
       }]));
       const createdAt = Date.now();
        room = { id: roomId, players: new Map(), leaderboard: [], personalBests: new Map(), fishingProfiles: new Map(), stones, campfireCooking: null, campfireReserved: false, weather: createWeatherSnapshot('clear', createdAt), chickens: createChickenFlock(createdAt), crocodileScores: new Map(), fastestSlayer: null, jukebox: { current: null, queue: [], skipVotes: new Set(), emptySince: null }, theater: { currentPresenterId: null, presenterName: null, mode: 'none', pdfUrl: null, currentPage: 1, freeBrowse: false }, seatOccupancy: new Map(), ferrisWheelStartedAt: createdAt, houseMiddlePartitionOpen: false, houseToiletDoorOpen: false, houseGhost: { active: false, x: 0, z: 0, facing: 0, huntEndsAt: 0, nextHuntAt: 0, lastTickAt: createdAt, currentNode: 9 }, islandVisitorSettings: new Map(), sepangRace: { status: 'waiting', totalLaps: SEPANG_CONFIG.totalLaps, countdownEndsAt: 0, raceStartedAt: 0, trackRecord: null, fastestLap: null, itemBoxes: getSepangItemBoxPositions().map((b) => ({ ...b, respawnAt: 0 })), hazards: [], bots: new Map(), racers: new Map() } };
       this.rooms.set(roomId, room);
    } else if (room.players.size === 0) room.weather = createWeatherSnapshot('clear', Date.now());
    if (room.players.size === 0 && room.jukebox.emptySince !== null) {
      if (room.jukebox.current && room.jukebox.current.startedAt !== null) room.jukebox.current.startedAt += Date.now() - room.jukebox.emptySince;
      room.jukebox.emptySince = null;
    }
    const normalized = name.toLocaleLowerCase();
    const existing = [...room.players.values()].find((player) => player.name.toLocaleLowerCase() === normalized);
    if (existing) {
        const now = Date.now();
        if (existing.disconnectedAt !== null && now - existing.disconnectedAt >= RESUME_GRACE_MS) {
          room.players.delete(existing.id);
          if (room.players.size === 0) room.weather = createWeatherSnapshot('clear', now);
        } else if (existing.disconnectedAt !== null && resumeToken && existing.resumeToken === resumeToken) {
          this.releaseSeat(room, existing.id);
          existing.socket = socket;
          existing.disconnectedAt = null;
          if (existing.arenaInstanceId) {
            existing.arenaInstanceId = null;
            existing.x = WORLD_CONFIG.crocodilePortal.x;
            existing.z = WORLD_CONFIG.crocodilePortal.z;
            existing.facing = 0;
          }
          if (existing.bowlingInstanceId) {
            existing.bowlingInstanceId = null;
            const returnPosition = existing.bowlingReturnPosition ?? { x: WORLD_CONFIG.bowlingAlley.x, z: WORLD_CONFIG.bowlingAlley.z };
            existing.x = returnPosition.x;
            existing.z = returnPosition.z;
            existing.bowlingReturnPosition = null;
          }
          if (existing.inHouse) {
            existing.inHouse = false;
            existing.houseSeatId = null;
            existing.hasHouseAccessCard = false;
            const fallback = getHouseDoorWorldPosition();
            const returnPosition = existing.houseReturnPosition ?? { x: fallback.x, z: fallback.z, facing: fallback.outwardFacing };
            existing.x = returnPosition.x;
            existing.z = returnPosition.z;
            existing.facing = returnPosition.facing;
            existing.houseReturnPosition = null;
          }
          if (existing.inGarage) {
            existing.inGarage = false;
            existing.inGarageCircuit = false;
            existing.garageCircuitReturnPosition = null;
            room.sepangRace.racers.delete(existing.id);
            existing.garageSpeed = 0;
            existing.garageSteering = 0;
            existing.garageBoostUntil = 0;
            const fallback = getGarageDoorWorldPosition();
            const returnPosition = existing.garageReturnPosition ?? { x: fallback.x, z: fallback.z, facing: fallback.outwardFacing };
            existing.x = returnPosition.x;
            existing.z = returnPosition.z;
            existing.facing = returnPosition.facing;
            existing.garageReturnPosition = null;
          }
        existing.lastMoveSeq = 0;
        existing.lastMoveAt = now;
        existing.velocityX = 0;
        existing.velocityZ = 0;
        existing.moving = false;
        return { room, player: existing };
      } else {
        return 'That name is already taken in this room.';
      }
    }

    const id = randomUUID();
    const index = room.players.size;
    const profile: FishingProfile = room.fishingProfiles.get(normalized) ?? { pityMisses: 0, lastSpecies: null };
    room.fishingProfiles.set(normalized, profile);
      const angle = (index / Math.max(1, index + 1)) * Math.PI * 2 + Math.PI / 4;
      const radius = 10 + (index % 3) * 1.5;
      const now = Date.now();
      const player: Player = {
      id,
      name,
      color: COLORS[randomInt(COLORS.length)],
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      facing: 0,
      moving: false,
      velocityX: 0,
      velocityZ: 0,
      lastMoveSeq: 0,
      lastMoveAt: now,
      resumeToken: randomUUID(),
      disconnectedAt: null,
      latencyRttMs: 0,
      fishing: 'idle',
      cast: null,
      biteAt: null,
      biteDeadline: null,
      biteRoll: null,
      reelStartedAt: null,
      reelCandidates: null,
      pendingCatch: null,
      carryingStoneId: null,
      chickenScore: 0,
      crocodilesSlain: 0,
      hasPet: room.fastestSlayer?.name.toLocaleLowerCase() === normalized,
      arenaInstanceId: null,
      bowlingInstanceId: null,
      bowlingReturnPosition: null,
      bowlingBestScore: 0,
      inHouse: false,
      houseSeatId: null,
      hasHouseAccessCard: false,
      houseReturnPosition: null,
      inGarage: false,
      inGarageCircuit: false,
      garageCarColor: index % 8,
      garageCarBody: 'roadster',
      garageSpeed: 0,
      garageSteering: 0,
      garageBoostUntil: 0,
      garageSpinUntil: 0,
      garageSlowUntil: 0,
      garageHornAt: 0,
      garageReturnPosition: null,
      garageCircuitReturnPosition: null,
      islandOwnerName: null,
      islandReturnPosition: null,
      inPhotobooth: false,
      painting: null,
      seatedSeatId: null,
      ferrisSeatIndex: null,
      ferrisSlot: null,
      ferrisRideStartedAt: null,
      ferrisExitQueued: false,
      speaking: false,
      lastStoneThrowAt: 0,
      pityMisses: profile.pityMisses,
      lastSpecies: profile.lastSpecies,
      holdingFish: null,
      holdingPainting: null,
      resumeHoldingCatchId: null,
      resumeHoldingPaintingId: null,
      shop: defaultShopData(),
      chairSeated: false,
      socket,
    };
    if (room.fastestSlayer && room.fastestSlayer.name.toLocaleLowerCase() === normalized) {
      room.fastestSlayer = { ...room.fastestSlayer, playerId: id, name };
    }
    room.players.set(id, player);
    return { room, player };
  }

  removePlayer(roomId: string, playerId: string): Room | undefined {
    const room = this.rooms.get(roomId);
    if (!room) return undefined;
    room.players.delete(playerId);
    if (room.players.size === 0) {
      room.weather = createWeatherSnapshot('clear', Date.now());
      if (room.jukebox.current || room.jukebox.queue.length) room.jukebox.emptySince = Date.now();
    }
    if (room.players.size === 0 && room.leaderboard.length === 0 && !room.fastestSlayer && !room.jukebox.current && !room.jukebox.queue.length) {
      this.rooms.delete(roomId);
      return undefined;
    }
    return room.players.size > 0 ? room : undefined;
  }

  cleanupEmptyRooms(now: number): void {
    for (const [roomId, room] of this.rooms) {
      if (room.players.size || room.jukebox.emptySince === null || now - room.jukebox.emptySince < 60_000) continue;
      room.jukebox.current = null;
      room.jukebox.queue = [];
      room.jukebox.skipVotes.clear();
      room.jukebox.emptySince = null;
      if (!room.leaderboard.length && !room.fastestSlayer) this.rooms.delete(roomId);
    }
  }

  getPlayer(roomId: string, playerId: string): Player | undefined {
    return this.rooms.get(roomId)?.players.get(playerId);
  }

  findPlayerByResumeToken(roomId: string, resumeToken: string): Player | undefined {
    const room = this.rooms.get(roomId);
    if (!room) return undefined;
    return [...room.players.values()].find((player) => player.resumeToken === resumeToken && player.disconnectedAt === null);
  }

  getRoom(roomId: string): Room | undefined { return this.rooms.get(roomId); }

  releaseSeat(room: Room, playerId: string): boolean {
    const player = room.players.get(playerId);
    if (player) player.seatedSeatId = null;
    for (const [seatId, occupantId] of room.seatOccupancy) {
      if (occupantId === playerId) {
        room.seatOccupancy.delete(seatId);
        return true;
      }
    }
    return false;
  }

  all(): IterableIterator<Room> {
    return this.rooms.values();
  }

  list(): { room: string; playerCount: number }[] {
    return [...this.rooms.values()]
      .map((room) => ({ room: room.id, playerCount: [...room.players.values()].filter((player) => player.arenaInstanceId === null && player.bowlingInstanceId === null).length }))
      .sort((a, b) => a.room.localeCompare(b.room, undefined, { numeric: true, sensitivity: 'base' }));
  }

  snapshot(room: Room, includeHoldingFish = true, includeSpeaking = true, includeHoldingPainting = includeHoldingFish): PlayerSnapshot[] {
    return [...room.players.values()].filter((player) => player.arenaInstanceId === null && player.bowlingInstanceId === null && !player.inHouse && !player.inGarage && player.islandOwnerName === null).map(({ id, name, color, x, z, facing, fishing, cast, carryingStoneId, holdingFish, holdingPainting, moving, inPhotobooth, painting, seatedSeatId, ferrisSeatIndex, ferrisSlot, ferrisRideStartedAt, ferrisExitQueued, chickenScore, crocodilesSlain, hasPet, speaking, shop, chairSeated }) => ({
      id, name, color, x, z, facing, fishing, cast, carryingStoneId,
      inPhotobooth,
      painting,
      seatedSeatId,
      ferrisSeatIndex,
      ferrisSlot,
      ferrisRideStartedAt,
      ferrisExitQueued,
      chickenScore,
      crocodilesSlain,
      hasPet,
      ...(includeSpeaking ? { speaking } : {}),
      ...(includeHoldingFish ? { holdingFish } : {}),
      ...(includeHoldingPainting ? { holdingPainting } : {}),
      equipped: shop.equipped,
      chairSeated,
      transport: room.players.get(id)?.transport ?? null,
      moving,
    }));
  }

  islandSnapshot(room: Room, ownerName: string, includeHoldingFish = true, includeHoldingPainting = includeHoldingFish): PlayerSnapshot[] {
    const ownerKey = ownerName.trim().toLocaleLowerCase();
    return [...room.players.values()]
      .filter((player) => player.arenaInstanceId === null && player.bowlingInstanceId === null && player.islandOwnerName === ownerKey)
      .map(({ id, name, color, x, z, facing, fishing, cast, carryingStoneId, holdingFish, holdingPainting, moving, inPhotobooth, painting, seatedSeatId, chickenScore, crocodilesSlain, hasPet, shop, chairSeated }) => ({
        id, name, color, x, z, facing, fishing, cast, carryingStoneId, inPhotobooth, painting, seatedSeatId, chickenScore, crocodilesSlain, hasPet, equipped: shop.equipped, chairSeated,
        ...(includeHoldingFish ? { holdingFish } : {}),
        ...(includeHoldingPainting ? { holdingPainting } : {}),
        moving,
      }));
  }

  stoneSnapshot(room: Room) { return [...room.stones.values()]; }
}
