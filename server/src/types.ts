import type { WebSocket } from 'ws';
import type { FishKind, FishRarity, FishSpeciesId } from '../../shared/fishConfig.js';
import type { CatchRecord } from './inventory.js';
import type { SavedPainting } from '../../shared/painting.js';
import type { WeatherSnapshot } from '../../shared/weatherConfig.js';
import type { ChickenAgent, ChickenSnapshot } from '../../shared/chickenConfig.js';
import type { ShopEquipped, ShopPlayerData } from './shop.js';
import type { TransportState } from '../../shared/transport.js';
import type { SepangItemType, SepangRaceStatus, SepangTrackRecord } from '../../shared/sepangConfig.js';
import type { SepangCarBody } from '../../shared/garageConfig.js';

export type FishingState = 'idle' | 'casting' | 'waiting' | 'bite' | 'fighting' | 'reeling';

export interface ReelCatchCandidate {
  species: FishSpeciesId;
  weightKg: number;
  probabilities: Record<FishSpeciesId, number>;
  zone: 'deep' | 'middle' | 'shallow';
}

export interface CastSnapshot {
  targetX: number;
  targetZ: number;
  startX: number;
  startZ: number;
  facing: number;
  startTime: number;
  flightSeconds: number;
  reelStartedAt?: number;
}

export interface CatchEntry {
  id: string;
  playerId: string;
  playerName: string;
  species: FishSpeciesId;
  weightKg: number;
  rarity: FishRarity;
  timestamp: number;
  kind?: FishKind;
}

export interface CampfireCooking {
  cookId: string;
  playerId: string;
  playerName: string;
  fish: CatchRecord;
  startedAt: number;
  durationMs: number;
}

export interface FishingProfile {
  pityMisses: number;
  lastSpecies: FishSpeciesId | null;
}

export interface FastestSlayerRecord {
  playerId: string;
  name: string;
  timeMs: number;
}

export type StoneState = 'ground' | 'carried' | 'flying' | 'respawning';

export interface StoneFlight {
  start: { x: number; y: number; z: number };
  end: { x: number; y: number; z: number };
  startTime: number;
  flightMs: number;
  targetId: string | null;
  throwerId: string;
  waterLanding: boolean;
}

export interface Stone {
  id: string;
  originX: number;
  originZ: number;
  x: number;
  z: number;
  color: string;
  state: StoneState;
  carriedBy: string | null;
  flight: StoneFlight | null;
  chickenHitId: string | null;
  respawnAt: number | null;
}

export interface Player {
  id: string;
  name: string;
  color: string;
  x: number;
  z: number;
  facing: number;
  moving: boolean;
  velocityX: number;
  velocityZ: number;
  lastMoveSeq: number;
  lastMoveAt: number;
  resumeToken: string;
  disconnectedAt: number | null;
  latencyRttMs: number;
  fishing: FishingState;
  cast: CastSnapshot | null;
  biteAt: number | null;
  biteDeadline: number | null;
  biteRoll: number | null;
  reelStartedAt: number | null;
  reelCandidates: { normal: ReelCatchCandidate; quick: ReelCatchCandidate } | null;
  pendingCatch: ReelCatchCandidate | null;
  carryingStoneId: string | null;
  chickenScore: number;
  crocodilesSlain: number;
  hasPet: boolean;
  arenaInstanceId: string | null;
  bowlingInstanceId: string | null;
  bowlingReturnPosition: { x: number; z: number } | null;
  bowlingBestScore: number;
  inHouse: boolean;
  houseSeatId: string | null;
  hasHouseAccessCard: boolean;
  houseReturnPosition: { x: number; z: number; facing: number } | null;
  inGarage: boolean;
  inGarageCircuit: boolean;
  garageCarColor: number;
  garageCarBody: SepangCarBody;
  garageSpeed: number;
  garageSteering: number;
  garageBoostUntil: number;
  garageSpinUntil: number;
  garageSlowUntil: number;
  garageHornAt: number;
  garageReturnPosition: { x: number; z: number; facing: number } | null;
  garageCircuitReturnPosition: { x: number; z: number; facing: number } | null;
  islandOwnerName: string | null;
  islandReturnPosition: { x: number; z: number } | null;
  inPhotobooth: boolean;
  painting?: {
    easelId: string;
    x: number;
    z: number;
    facing: number;
    brushColor?: string;
    strokes: Array<{
      id: string;
      brushType: 'round' | 'soft' | 'flat' | 'eraser';
      color: string;
      size: number;
      points: Array<{ x: number; y: number; timestamp: number }>;
      startTime: number;
    }>;
  } | null;
  seatedSeatId: string | null;
  ferrisSeatIndex: number | null;
  ferrisSlot: number | null;
  ferrisRideStartedAt: number | null;
  ferrisExitQueued: boolean;
  speaking: boolean;
  lastStoneThrowAt: number;
  pityMisses: number;
  lastSpecies: FishSpeciesId | null;
  holdingFish: CatchRecord | null;
  holdingPainting: SavedPainting | null;
  resumeHoldingCatchId: string | null;
  resumeHoldingPaintingId: string | null;
  shop: ShopPlayerData;
  chairSeated: boolean;
  transport?: TransportState;
  transportSummonedAt?: number;
  transportInput?: { forward: number; turn: number; boost: boolean; brake: boolean; at: number };
  socket: WebSocket;
}

export interface Room {
  id: string;
  players: Map<string, Player>;
  leaderboard: CatchEntry[];
  personalBests: Map<string, CatchEntry>;
  fishingProfiles: Map<string, FishingProfile>;
  stones: Map<string, Stone>;
  campfireCooking: CampfireCooking | null;
  campfireReserved: boolean;
  weather: WeatherSnapshot;
  chickens: Map<string, ChickenAgent>;
  crocodileScores: Map<string, { playerId: string; playerName: string; count: number }>;
  fastestSlayer: FastestSlayerRecord | null;
  jukebox: JukeboxRoomState;
  theater: TheaterRoomState;
  seatOccupancy: Map<string, string>;
  ferrisWheelStartedAt: number;
  houseMiddlePartitionOpen: boolean;
  houseToiletDoorOpen: boolean;
  houseGhost: {
    active: boolean;
    x: number;
    z: number;
    facing: number;
    huntEndsAt: number;
    nextHuntAt: number;
    lastTickAt: number;
    currentNode: number;
  };
  islandVisitorSettings: Map<string, unknown>;
  sepangRace: {
    status: SepangRaceStatus;
    totalLaps: number;
    countdownEndsAt: number;
    raceStartedAt: number;
    trackRecord: SepangTrackRecord | null;
    fastestLap: SepangTrackRecord | null;
    itemBoxes: Array<{ id: string; x: number; z: number; respawnAt: number }>;
    hazards: Array<{ id: string; x: number; z: number; ownerId: string; expiresAt: number }>;
    bots: Map<string, {
      id: string;
      name: string;
      color: string;
      carColor: number;
      gridSlot: number;
      x: number;
      z: number;
      facing: number;
      speed: number;
      trackCursor: number;
      laneOffset: number;
      targetSpeed: number;
      lap: number;
      checkpoint: number;
      progress: number;
      finished: boolean;
      finishTimeMs: number | null;
      lapStartedAt: number;
      bestLapMs: number | null;
      boostUntil: number;
      spinUntil: number;
      slowUntil: number;
    }>;
    racers: Map<string, {
      playerId: string;
      gridSlot: number;
      lap: number;
      checkpoint: number;
      progress: number;
      finished: boolean;
      finishTimeMs: number | null;
      lapStartedAt: number;
      bestLapMs: number | null;
      heldItem: SepangItemType | null;
      shieldUntil: number;
    }>;
  };
}

export interface TheaterRoomState {
  currentPresenterId: string | null;
  presenterName: string | null;
  mode: 'none' | 'screen' | 'pdf';
  pdfUrl: string | null;
  currentPage: number;
  freeBrowse: boolean;
}

export interface JukeboxTrack {
  videoId: string;
  source?: 'library';
  libraryId?: string;
  title: string;
  channel: string;
  thumbnail: string;
  durationSeconds: number;
  requesterId: string;
  requestedBy: string;
  status: 'downloading' | 'ready' | 'playing' | 'failed';
}

export interface JukeboxRoomState {
  current: (JukeboxTrack & { startedAt: number | null }) | null;
  queue: JukeboxTrack[];
  skipVotes: Set<string>;
  emptySince: number | null;
}

export interface PlayerSnapshot {
  id: string;
  name: string;
  color: string;
  x: number;
  z: number;
  facing: number;
  moving: boolean;
  fishing: FishingState;
  cast: CastSnapshot | null;
  carryingStoneId: string | null;
  holdingFish?: CatchRecord | null;
  holdingPainting?: SavedPainting | null;
  inPhotobooth: boolean;
  painting?: {
    easelId: string;
    x: number;
    z: number;
    facing: number;
    brushColor?: string;
    strokes: Array<{
      id: string;
      brushType: 'round' | 'soft' | 'flat' | 'eraser';
      color: string;
      size: number;
      points: Array<{ x: number; y: number; timestamp: number }>;
      startTime: number;
    }>;
  } | null;
  seatedSeatId?: string | null;
  chickenScore: number;
  crocodilesSlain: number;
  hasPet: boolean;
  speaking?: boolean;
  ferrisSeatIndex?: number | null;
  ferrisSlot?: number | null;
  ferrisRideStartedAt?: number | null;
  ferrisExitQueued?: boolean;
  equipped?: ShopEquipped;
  chairSeated?: boolean;
  transport?: TransportState | null;
}

export type { ChickenSnapshot };
