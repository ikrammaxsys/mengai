import * as THREE from 'three';
import { FLAPPY_COMPUTER } from '../../shared/flappyBird';
import { SPACE_COMPUTER } from '../../shared/spaceImpact';
import { DINO_COMPUTER } from '../../shared/dinosaur';
import {
  findNearestHouseSeat,
  getHouseSeat,
  HOUSE_CONFIG,
  HOUSE_JUKEBOX_TV,
  isNearAccessCardSpot,
  isNearHouseJukebox,
  isNearMiddlePartition,
  isNearToiletDoor,
  resolveHouseCameraTarget,
  stepHouseMovement,
  type HousePlayerSnapshot,
  type HouseSnapshot,
} from '../../shared/houseConfig';
import { buildHouseMap, type HouseMapRig } from './houseMap';
import { animatePlayerCharacter, createPlayerCharacter, type CharacterRig } from './characterModel';
import { createBodyAccessory, createHeadAccessory } from './accessoryModels';
import { createContactShadow } from './lighting';

export interface HouseViewCallbacks {
  leave(): void;
}

interface HouseAvatar {
  group: THREE.Group;
  character: CharacterRig;
  color: string;
  strawHat: THREE.Group;
  accessories: Partial<Record<'head' | 'body', { id: string; model: THREE.Group }>>;
  equipped: Record<string, string | null>;
  label: HTMLElement;
  targetX: number;
  targetZ: number;
  targetFacing: number;
  moving: boolean;
  seatedSeatId: string | null;
}

type CleanerTaskKind = 'window' | 'desk' | 'floor' | 'toilet';

interface CleanerTaskSpot {
  kind: CleanerTaskKind;
  node: number;
  facing: number;
  label: string;
}

interface CleanerBot {
  group: THREE.Group;
  mop: THREE.Group;
  cloth: THREE.Group;
  label: HTMLElement;
  x: number;
  z: number;
  facing: number;
  targetFacing: number;
  currentNode: number;
  path: number[];
  task: CleanerTaskSpot;
  state: 'walk' | 'work';
  workUntilMs: number;
}

interface NavNode {
  x: number;
  z: number;
  neighbors: readonly number[];
}

/** Connected collision-free office navigation graph across all rooms, West Corridor, Server Room, Meeting Room & Toilets. */
const OFFICE_NAV_GRAPH: readonly NavNode[] = [
  /* 0: N_WEST */        { x: -7.8, z: -24.8, neighbors: [1, 4, 30] },
  /* 1: N_MID */         { x: -2.0, z: -24.5, neighbors: [0, 2] },
  /* 2: N_EAST */        { x: 3.8, z: -24.5, neighbors: [1, 3, 5] },
  /* 3: N_LOUNGE */      { x: 3.2, z: -28.6, neighbors: [2] },
  /* 4: N_MID_AISLE_W */ { x: -7.8, z: -19.8, neighbors: [0, 5] },
  /* 5: N_MID_AISLE_E */ { x: 3.8, z: -19.8, neighbors: [2, 4, 6] },
  /* 6: N_SOUTH_E */     { x: 3.8, z: -15.2, neighbors: [5, 7] },
  /* 7: N_GATE */        { x: 2.2, z: -14.0, neighbors: [6, 8, 22] },
  /* 8: C_NORTH */       { x: 0.8, z: -10.0, neighbors: [7, 9, 22] },
  /* 9: C_MID */         { x: 0.0, z: -3.5, neighbors: [8, 10, 11, 21] },
  /* 10: C_PANTRY */     { x: 2.8, z: -4.5, neighbors: [9, 19] },
  /* 11: C_SOUTH */      { x: -0.4, z: 3.5, neighbors: [9, 12, 21] },
  /* 12: S_NORTH */      { x: -0.8, z: 7.5, neighbors: [11, 13] },
  /* 13: S_CENTER */     { x: -0.8, z: 11.2, neighbors: [12, 15] },
  /* 14: S_HALL_W */     { x: -7.2, z: 14.5, neighbors: [15, 17] },
  /* 15: S_HALL_C */     { x: -0.8, z: 14.5, neighbors: [13, 14, 16] },
  /* 16: S_HALL_E */     { x: 2.4, z: 14.5, neighbors: [15, 18, 20] },
  /* 17: S_STUDIO */     { x: -7.2, z: 18.0, neighbors: [14] },
  /* 18: S_LAB */        { x: 2.4, z: 18.0, neighbors: [16] },
  /* 19: WIN_PANTRY */   { x: 8.0, z: -4.5, neighbors: [10] },
  /* 20: S_EAST_HALL */  { x: 8.0, z: 14.5, neighbors: [16, 29] },
  /* 21: DESK_CENTER */  { x: -2.8, z: -0.5, neighbors: [9, 11] },
  /* 22: C_CROSS_N */    { x: 0.8, z: -12.6, neighbors: [7, 8, 23] },
  /* 23: TOILET_ENTRY */ { x: -7.8, z: -12.6, neighbors: [22, 24] },
  /* 24: TOILET_HALL_N */{ x: -10.1, z: -12.6, neighbors: [23, 25, 32] },
  /* 25: TOILET_HALL_1 */{ x: -10.1, z: -9.2, neighbors: [24, 26, 27] },
  /* 26: TOILET_1 */     { x: -13.0, z: -9.2, neighbors: [25] },
  /* 27: TOILET_HALL_2 */{ x: -10.1, z: -4.7, neighbors: [25, 28] },
  /* 28: TOILET_2 */     { x: -13.0, z: -4.7, neighbors: [27] },
  /* 29: WIN_SOUTH */    { x: 8.0, z: 10.5, neighbors: [20] },
  /* 30: WEST_HALL_N */  { x: -11.4, z: -24.8, neighbors: [0, 31, 32] },
  /* 31: SERVER_ROOM */  { x: -14.7, z: -24.8, neighbors: [30] },
  /* 32: WEST_HALL_MID */{ x: -11.4, z: -18.0, neighbors: [24, 30, 33] },
  /* 33: MEETING_ROOM */ { x: -14.15, z: -17.4, neighbors: [32] },
];

type OfficeWorkerTaskKind = 'laptop' | 'server' | 'meeting' | 'coffee';

interface OfficeWorkerTaskSpot {
  id: string;
  kind: OfficeWorkerTaskKind;
  node: number;
  x: number;
  z: number;
  facing: number;
  seated: boolean;
  label: string;
  screenColor: string;
}

const OFFICE_WORKER_TASKS: readonly OfficeWorkerTaskSpot[] = [
  // Seated laptop work at desks across Center Hall, North Wing & South Wing
  { id: 'desk-c1', kind: 'laptop', node: 21, x: -2.95, z: -0.79, facing: -Math.PI / 2, seated: true, label: 'Coding on laptop', screenColor: '#7be8ff' },
  { id: 'desk-c2', kind: 'laptop', node: 21, x: -2.95, z: 1.33, facing: -Math.PI / 2, seated: true, label: 'Designing UI', screenColor: '#b59cff' },
  { id: 'desk-n1', kind: 'laptop', node: 5, x: -1.55, z: -20.85, facing: Math.PI, seated: true, label: 'Reviewing PRs', screenColor: '#7be8ff' },
  { id: 'desk-s1', kind: 'laptop', node: 13, x: 1.35, z: 10.3, facing: Math.PI / 2, seated: true, label: 'Working on laptop', screenColor: '#8df5d2' },
  { id: 'desk-s2', kind: 'laptop', node: 13, x: -3.15, z: 10.3, facing: -Math.PI / 2, seated: true, label: 'Updating docs', screenColor: '#ffd98a' },
  // Server Room configuration right in front of the glowing server racks
  { id: 'srv-1', kind: 'server', node: 31, x: -14.8, z: -26.3, facing: -Math.PI / 2, seated: false, label: 'Configuring server', screenColor: '#4dff9b' },
  { id: 'srv-2', kind: 'server', node: 31, x: -14.8, z: -24.9, facing: -Math.PI / 2, seated: false, label: 'Checking server racks', screenColor: '#4dff9b' },
  { id: 'srv-3', kind: 'server', node: 31, x: -14.8, z: -23.6, facing: -Math.PI / 2, seated: false, label: 'Deploying update', screenColor: '#52d6ff' },
  // Seated meetings in Meeting Room & Innovation Studio
  { id: 'meet-1', kind: 'meeting', node: 33, x: -14.15, z: -15.8, facing: -Math.PI / 2, seated: true, label: 'In meeting', screenColor: '#9ce6ff' },
  { id: 'meet-2', kind: 'meeting', node: 17, x: -5.1, z: 17.85, facing: 0, seated: true, label: 'Brainstorming', screenColor: '#9ce6ff' },
  // Coffee breaks at the Pantry
  { id: 'coffee-1', kind: 'coffee', node: 10, x: 3.1, z: -5.5, facing: Math.PI, seated: false, label: 'Coffee break', screenColor: '#7be8ff' },
];

const CLEANER_TASK_SPOTS: readonly CleanerTaskSpot[] = [
  { kind: 'window', node: 19, facing: Math.PI / 2, label: 'Cleaning window' },
  { kind: 'window', node: 29, facing: Math.PI / 2, label: 'Cleaning window' },
  { kind: 'desk', node: 21, facing: -Math.PI / 2, label: 'Cleaning desk' },
  { kind: 'desk', node: 1, facing: 0, label: 'Cleaning desk' },
  { kind: 'floor', node: 9, facing: 0, label: 'Wiping floor' },
  { kind: 'floor', node: 5, facing: Math.PI, label: 'Wiping floor' },
  { kind: 'floor', node: 12, facing: 0, label: 'Wiping floor' },
  { kind: 'toilet', node: 26, facing: -Math.PI / 2, label: 'Cleaning toilet' },
  { kind: 'toilet', node: 28, facing: -Math.PI / 2, label: 'Cleaning toilet' },
];

function findGraphPath(from: number, to: number): number[] {
  if (from === to) return [];
  const queue: number[] = [from];
  const parent = new Map<number, number>([[from, -1]]);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === to) break;
    for (const next of OFFICE_NAV_GRAPH[cur].neighbors) {
      if (parent.has(next)) continue;
      parent.set(next, cur);
      queue.push(next);
    }
  }
  if (!parent.has(to)) return [];
  const path: number[] = [];
  let step = to;
  while (step !== from && step !== -1) {
    path.push(step);
    step = parent.get(step) ?? -1;
  }
  return path.reverse();
}

interface OfficeWorkerBot {
  name: string;
  group: THREE.Group;
  character: CharacterRig;
  laptop: THREE.Group;
  laptopScreenMat: THREE.MeshStandardMaterial;
  laptopLight: THREE.PointLight;
  mug: THREE.Group;
  label: HTMLElement;
  x: number;
  z: number;
  facing: number;
  targetFacing: number;
  speed: number;
  currentNode: number;
  path: number[];
  task: OfficeWorkerTaskSpot;
  state: 'walk' | 'approach' | 'work';
  untilMs: number;
  phaseOffset: number;
}

const CLEANER_SPEED = 1.85;

export class HouseView {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 140);
  private readonly scene = new THREE.Scene();
  private readonly root: HTMLElement;
  private readonly labelsHost: HTMLElement;
  private readonly zoneEl: HTMLElement;
  private readonly countEl: HTMLElement;
  private readonly exitPrompt: HTMLElement;
  private readonly avatars = new Map<string, HouseAvatar>();
  private readonly mapRig: HouseMapRig;
  private readonly cleanerBot: CleanerBot;
  private readonly officeWorkers: OfficeWorkerBot[] = [];
  private snapshot: HouseSnapshot | null = null;
  private middlePartitionOpen = false;
  private middlePartitionProgress = 0;
  private toiletDoorOpen = false;
  private toiletDoorProgress = 0;
  private localSeatedSeatId: string | null = null;
  private localHasAccessCard = false;
  private ignoreSeatUntil = 0;
  private predictedPlayer: { x: number; z: number; facing: number; moving: boolean } | null = null;
  private localPlayerId = '';
  private cameraArmDist = 5.2;
  private cameraFacing = 0;
  private cameraInitialized = false;
  private readonly tempVec = new THREE.Vector3();

  constructor(root: HTMLElement, callbacks: HouseViewCallbacks) {
    this.root = root;
    this.labelsHost = root.querySelector<HTMLElement>('#house-name-labels')!;
    this.zoneEl = root.querySelector<HTMLElement>('#house-zone-name')!;
    this.countEl = root.querySelector<HTMLElement>('#house-player-count')!;
    this.exitPrompt = root.querySelector<HTMLElement>('#house-exit-prompt')!;
    root.querySelector<HTMLButtonElement>('#house-leave-button')!.addEventListener('click', () => callbacks.leave());

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    root.querySelector<HTMLElement>('#house-canvas-host')!.appendChild(this.renderer.domElement);

    this.mapRig = buildHouseMap(this.scene);
    this.cleanerBot = this.createCleanerBot();
    this.officeWorkers = this.createOfficeWorkers();
    window.addEventListener('resize', this.onResize);
  }

  enter(snapshot: HouseSnapshot, playerId: string): void {
    this.root.classList.remove('hidden');
    this.exitPrompt.classList.add('hidden');
    this.localPlayerId = playerId;
    this.snapshot = null;
    this.predictedPlayer = null;
    this.cameraInitialized = false;
    this.clearAvatars();
    this.receive(snapshot);
  }

  close(): void {
    this.root.classList.add('hidden');
    this.exitPrompt.classList.add('hidden');
    this.snapshot = null;
    this.predictedPlayer = null;
    this.cameraInitialized = false;
    this.clearAvatars();
  }

  receive(snapshot: HouseSnapshot): void {
    const firstSnapshot = this.snapshot === null;
    this.snapshot = snapshot;
    this.middlePartitionOpen = Boolean(snapshot.middlePartitionOpen);
    this.toiletDoorOpen = Boolean(snapshot.toiletDoorOpen);
    if (firstSnapshot) {
      this.middlePartitionProgress = this.middlePartitionOpen ? 1 : 0;
      this.mapRig.setMiddlePartitionProgress(this.middlePartitionProgress);
      this.toiletDoorProgress = this.toiletDoorOpen ? 1 : 0;
      this.mapRig.setToiletDoorProgress(this.toiletDoorProgress);
    }
    const serverSelf = snapshot.players.find((player) => player.playerId === this.localPlayerId);
    if (serverSelf) {
      this.localHasAccessCard = Boolean(serverSelf.hasAccessCard);
      const nowMs = performance.now();
      if (nowMs >= this.ignoreSeatUntil) {
        this.localSeatedSeatId = serverSelf.seatedSeatId;
      } else if (!serverSelf.seatedSeatId) {
        this.ignoreSeatUntil = 0;
        this.localSeatedSeatId = null;
      }
      if (this.localSeatedSeatId && serverSelf.seatedSeatId) {
        this.predictedPlayer = {
          x: serverSelf.x,
          z: serverSelf.z,
          facing: serverSelf.facing,
          moving: false,
        };
      } else if (!this.predictedPlayer) {
        this.predictedPlayer = {
          x: serverSelf.x,
          z: serverSelf.z,
          facing: serverSelf.facing,
          moving: serverSelf.moving,
        };
      } else {
        const correction = Math.hypot(serverSelf.x - this.predictedPlayer.x, serverSelf.z - this.predictedPlayer.z);
        // Only hard-snap on genuine server rejection (> 1.8u); never pull backwards mid-stride while running.
        if (correction > 1.8) {
          this.predictedPlayer.x = serverSelf.x;
          this.predictedPlayer.z = serverSelf.z;
        } else if (!this.predictedPlayer.moving && correction > 0.08) {
          this.predictedPlayer.x += (serverSelf.x - this.predictedPlayer.x) * 0.25;
          this.predictedPlayer.z += (serverSelf.z - this.predictedPlayer.z) * 0.25;
        }
      }
    }

    const activeIds = new Set<string>();
    for (const player of snapshot.players) {
      activeIds.add(player.playerId);
      const existing = this.avatars.get(player.playerId);
      if (!existing) {
        this.avatars.set(player.playerId, this.createAvatar(player));
      } else {
        existing.targetX = player.x;
        existing.targetZ = player.z;
        existing.targetFacing = player.facing;
        existing.moving = player.moving;
        existing.seatedSeatId = player.seatedSeatId;
        existing.color = player.color;
        existing.equipped = player.equipped ?? {};
        this.applyCosmetics(existing);
      }
    }
    for (const [id, avatar] of this.avatars) {
      if (activeIds.has(id)) continue;
      this.removeAccessory(avatar, 'head');
      this.removeAccessory(avatar, 'body');
      this.scene.remove(avatar.group);
      avatar.label.remove();
      this.avatars.delete(id);
    }

    const count = snapshot.players.length;
    const cardSuffix = this.localHasAccessCard ? ' · 🪪 Access Card' : '';
    this.countEl.textContent = `${count} ${count === 1 ? 'player' : 'players'} inside${cardSuffix}`;
  }

  move(forward: number, turn: number, delta: number): { x: number; z: number; facing: number; moving: boolean; stoodUp?: boolean } | null {
    if (!this.predictedPlayer) return null;
    if (this.localSeatedSeatId) {
      if (Math.abs(forward) > 0.15) {
        this.localSeatedSeatId = null;
        this.ignoreSeatUntil = performance.now() + 280;
        const next = stepHouseMovement(this.predictedPlayer, forward, turn, delta, this.middlePartitionOpen, this.toiletDoorOpen);
        this.predictedPlayer = { ...next, moving: true };
        return { ...this.predictedPlayer, stoodUp: true };
      }
      return null;
    }
    const next = stepHouseMovement(this.predictedPlayer, forward, turn, delta, this.middlePartitionOpen, this.toiletDoorOpen);
    this.predictedPlayer = { ...next, moving: Math.abs(forward) > 0.05 };
    return this.predictedPlayer;
  }

  hasAccessCard(): boolean {
    return this.localHasAccessCard;
  }

  isNearAccessCard(): boolean {
    if (this.localHasAccessCard || !this.predictedPlayer) return false;
    return isNearAccessCardSpot(this.predictedPlayer.x, this.predictedPlayer.z);
  }

  isNearToiletDoor(): boolean {
    if (!this.predictedPlayer) return false;
    return isNearToiletDoor(this.predictedPlayer.x, this.predictedPlayer.z);
  }

  isToiletDoorOpen(): boolean {
    return this.toiletDoorOpen;
  }

  isSeated(): boolean {
    return this.localSeatedSeatId !== null;
  }

  nearbySeatId(): string | null {
    if (this.localSeatedSeatId || !this.predictedPlayer) return null;
    const occupied = new Set<string>();
    for (const player of this.snapshot?.players ?? []) {
      if (player.seatedSeatId) occupied.add(player.seatedSeatId);
    }
    return findNearestHouseSeat(this.predictedPlayer.x, this.predictedPlayer.z, occupied)?.id ?? null;
  }

  distanceToJukebox(): number {
    const player = this.predictedPlayer;
    return player ? Math.hypot(player.x - HOUSE_JUKEBOX_TV.x, player.z - HOUSE_JUKEBOX_TV.z) : Infinity;
  }

  isNearJukebox(): boolean {
    const player = this.predictedPlayer;
    return player !== null && isNearHouseJukebox(player.x, player.z);
  }

  isNearArcade(): boolean {
    const player = this.predictedPlayer;
    return this.isNearDinosaurArcade() || this.isNearSpaceArcade() || (player !== null && Math.hypot(player.x - FLAPPY_COMPUTER.x, player.z - FLAPPY_COMPUTER.z) <= FLAPPY_COMPUTER.radius);
  }
  isNearDinosaurArcade(): boolean {
    const player = this.predictedPlayer;
    return player !== null && Math.hypot(player.x - DINO_COMPUTER.x, player.z - DINO_COMPUTER.z) <= DINO_COMPUTER.radius;
  }
  isNearSpaceArcade(): boolean {
    const player = this.predictedPlayer;
    return player !== null && Math.hypot(player.x - SPACE_COMPUTER.x, player.z - SPACE_COMPUTER.z) <= SPACE_COMPUTER.radius;
  }

  isNearExit(): boolean {
    const pos = this.predictedPlayer;
    if (!pos) return false;
    const exit = this.snapshot?.exitDoor ?? HOUSE_CONFIG.exitDoor;
    return Math.hypot(pos.x - exit.x, pos.z - exit.z) <= exit.useRadius;
  }

  isNearMiddlePartition(): boolean {
    const pos = this.predictedPlayer;
    if (!pos) return false;
    return isNearMiddlePartition(pos.x, pos.z);
  }

  isMiddlePartitionOpen(): boolean {
    return this.middlePartitionOpen;
  }

  render(now: number, delta: number): void {
    const blend = 1 - Math.exp(-12 * Math.min(delta, 0.1));
    for (const [playerId, avatar] of this.avatars) {
      const isLocal = playerId === this.localPlayerId && this.predictedPlayer !== null;
      const targetX = isLocal ? this.predictedPlayer!.x : avatar.targetX;
      const targetZ = isLocal ? this.predictedPlayer!.z : avatar.targetZ;
      const targetFacing = isLocal ? this.predictedPlayer!.facing : avatar.targetFacing;
      const moving = isLocal ? this.predictedPlayer!.moving : avatar.moving;

      if (isLocal) {
        avatar.group.position.x = targetX;
        avatar.group.position.z = targetZ;
        avatar.group.rotation.y = targetFacing;
      } else {
        avatar.group.position.x += (targetX - avatar.group.position.x) * blend;
        avatar.group.position.z += (targetZ - avatar.group.position.z) * blend;
        const deltaAngle = Math.atan2(
          Math.sin(targetFacing - avatar.group.rotation.y),
          Math.cos(targetFacing - avatar.group.rotation.y),
        );
        avatar.group.rotation.y += deltaAngle * blend;
      }
      const seatId = isLocal ? this.localSeatedSeatId : avatar.seatedSeatId;
      const seat = seatId ? getHouseSeat(seatId) : undefined;
      animatePlayerCharacter(avatar.character, now * 0.001, moving && !seat, delta);
      if (seat) {
        avatar.character.legs[0].rotation.x = -Math.PI * 0.42;
        avatar.character.legs[1].rotation.x = -Math.PI * 0.42;
        avatar.character.root.position.y = 0;
      }
      const targetY = seat ? (seat.kind === 'stool' ? 0.24 : 0.06) : 0;
      avatar.group.position.y += (targetY - avatar.group.position.y) * Math.min(1, delta * 16);
    }

    this.updateCleanerBot(now, delta);
    this.updateOfficeWorkers(now, delta);
    const focus = this.predictedPlayer;
    if (focus) {
      const dt = Math.min(delta, 0.1);
      if (!this.cameraInitialized) {
        this.cameraFacing = focus.facing;
      } else {
        const turnDelta = Math.atan2(
          Math.sin(focus.facing - this.cameraFacing),
          Math.cos(focus.facing - this.cameraFacing),
        );
        this.cameraFacing += turnDelta * (1 - Math.exp(-12 * dt));
      }
      const maxDist = 5.2;
      const target = resolveHouseCameraTarget(
        focus.x,
        focus.z,
        this.cameraFacing,
        maxDist,
        this.middlePartitionOpen,
        this.toiletDoorOpen,
      );
      if (!this.cameraInitialized) {
        this.cameraArmDist = target.distance;
        this.cameraInitialized = true;
      } else {
        // Pull in quickly when a wall is behind the player; ease back out smoothly when clear.
        const armRate = target.distance < this.cameraArmDist ? 20 : 6;
        this.cameraArmDist += (target.distance - this.cameraArmDist) * (1 - Math.exp(-armRate * dt));
      }
      const ratio = Math.max(0, Math.min(1, (this.cameraArmDist - 0.8) / (maxDist - 0.8)));
      const camY = Math.min(HOUSE_CONFIG.wallHeight - 0.55, 1.95 + ratio * 1.5);
      this.camera.position.set(
        focus.x - Math.sin(this.cameraFacing) * this.cameraArmDist,
        camY,
        focus.z - Math.cos(this.cameraFacing) * this.cameraArmDist,
      );
      this.camera.lookAt(focus.x, 1.32, focus.z);
      this.zoneEl.textContent = this.zoneNameAt(focus.x, focus.z);
    }

    const targetProgress = this.middlePartitionOpen ? 1 : 0;
    if (this.middlePartitionProgress !== targetProgress) {
      const step = Math.min(1, delta * 3.2);
      if (this.middlePartitionProgress < targetProgress) {
        this.middlePartitionProgress = Math.min(targetProgress, this.middlePartitionProgress + step);
      } else {
        this.middlePartitionProgress = Math.max(targetProgress, this.middlePartitionProgress - step);
      }
      this.mapRig.setMiddlePartitionProgress(this.middlePartitionProgress);
    }

    const targetToiletProgress = this.toiletDoorOpen ? 1 : 0;
    if (this.toiletDoorProgress !== targetToiletProgress) {
      const step = Math.min(1, delta * 4.2);
      if (this.toiletDoorProgress < targetToiletProgress) {
        this.toiletDoorProgress = Math.min(targetToiletProgress, this.toiletDoorProgress + step);
      } else {
        this.toiletDoorProgress = Math.max(targetToiletProgress, this.toiletDoorProgress - step);
      }
      this.mapRig.setToiletDoorProgress(this.toiletDoorProgress);
    }

    const nearCard = !this.localSeatedSeatId && this.isNearAccessCard();
    const nearExit = !this.localSeatedSeatId && !nearCard && this.isNearExit();
    const nearToiletDoor = !this.localSeatedSeatId && !nearCard && !nearExit && this.isNearToiletDoor();
    const nearPartition = !this.localSeatedSeatId && !nearCard && !nearExit && !nearToiletDoor && this.isNearMiddlePartition();
    const nearSeat = !this.localSeatedSeatId && !nearCard && !nearExit && !nearToiletDoor && !nearPartition && this.nearbySeatId() !== null;
    if (this.localSeatedSeatId) {
      this.exitPrompt.innerHTML = 'Press <kbd>E</kbd> or <kbd>W</kbd> to stand up';
      this.exitPrompt.classList.remove('hidden');
    } else if (nearCard) {
      this.exitPrompt.innerHTML = 'Press <kbd>E</kbd> to take 🪪 Access Card';
      this.exitPrompt.classList.remove('hidden');
    } else if (nearExit) {
      this.exitPrompt.innerHTML = this.localHasAccessCard
        ? 'Press <kbd>E</kbd> to tap Access Card &amp; exit'
        : '🔒 Access Card required — grab one beside the entrance';
      this.exitPrompt.classList.remove('hidden');
    } else if (nearToiletDoor) {
      if (this.localHasAccessCard) {
        const action = this.toiletDoorOpen ? 'close' : 'unlock & open';
        this.exitPrompt.innerHTML = `Press <kbd>E</kbd> to tap Access Card (${action})`;
      } else {
        this.exitPrompt.innerHTML = '🔒 Access Card required for toilet door — grab one near entrance';
      }
      this.exitPrompt.classList.remove('hidden');
    } else if (nearPartition) {
      const action = this.middlePartitionOpen ? 'close' : 'open';
      this.exitPrompt.innerHTML = `Press <kbd>E</kbd> to ${action} glass door`;
      this.exitPrompt.classList.remove('hidden');
    } else if (this.isNearArcade()) {
      this.exitPrompt.innerHTML = this.isNearDinosaurArcade() ? 'Press <kbd>E</kbd> to play Dinosaur Runner' : this.isNearSpaceArcade() ? 'Press <kbd>E</kbd> to play Space Impact 3' : 'Press <kbd>E</kbd> to play Flappy Bird';
      this.exitPrompt.classList.remove('hidden');
    } else if (nearSeat) {
      this.exitPrompt.innerHTML = 'Press <kbd>E</kbd> to sit';
      this.exitPrompt.classList.remove('hidden');
    } else {
      this.exitPrompt.classList.add('hidden');
    }
    this.renderer.render(this.scene, this.camera);
    this.updateLabels();
  }

  private zoneNameAt(x: number, z: number): string {
    if (x < -9 && z < -2.5) {
      if (z < -11.4) {
        if (x < -13.2) {
          if (z < -27.5) return 'West Room 1';
          if (z < -22.0) return 'Main Server Room';
          return 'Meeting Room';
        }
        return 'Office — West Corridor';
      }
      if (x < -11.2) return z < -6.95 ? 'Toilet 1' : 'Toilet 2';
      return 'Toilet Hallway';
    }
    if (z < -14) {
      if (x >= -4.2 && x <= 1.8 && z <= -26.4) return 'Discovery Room';
      return 'Office — North Wing';
    }
    if (z < 6) {
      if (x >= 2.2 && z <= -7.0) return 'Office — Pantry';
      return 'Office — Center Hall';
    }
    if (z >= 15.6) {
      return x < 1.0 ? 'Innovation Studio' : 'Innovation Lab';
    }
    return 'Office — South Wing';
  }

  private updateLabels(): void {
    const width = innerWidth;
    const height = innerHeight;
    for (const avatar of this.avatars.values()) {
      this.tempVec.set(avatar.group.position.x, avatar.group.position.y + 2.15, avatar.group.position.z);
      this.tempVec.project(this.camera);
      const visible = this.tempVec.z >= -1 && this.tempVec.z <= 1;
      avatar.label.style.display = visible ? 'block' : 'none';
      if (!visible) continue;
      const sx = (this.tempVec.x * 0.5 + 0.5) * width;
      const sy = (-this.tempVec.y * 0.5 + 0.5) * height;
      avatar.label.style.transform = `translate(-50%, -100%) translate(${sx}px, ${sy}px)`;
    }
    this.tempVec.set(this.cleanerBot.group.position.x, this.cleanerBot.group.position.y + 1.9, this.cleanerBot.group.position.z);
    this.tempVec.project(this.camera);
    const botVisible = this.tempVec.z >= -1 && this.tempVec.z <= 1;
    this.cleanerBot.label.style.display = botVisible ? 'block' : 'none';
    if (botVisible) {
      const sx = (this.tempVec.x * 0.5 + 0.5) * width;
      const sy = (-this.tempVec.y * 0.5 + 0.5) * height;
      this.cleanerBot.label.style.transform = `translate(-50%, -100%) translate(${sx}px, ${sy}px)`;
    }
    for (const bot of this.officeWorkers) {
      this.tempVec.set(bot.group.position.x, bot.group.position.y + 2.15, bot.group.position.z);
      this.tempVec.project(this.camera);
      const visible = this.tempVec.z >= -1 && this.tempVec.z <= 1;
      bot.label.style.display = visible ? 'block' : 'none';
      if (!visible) continue;
      const sx = (this.tempVec.x * 0.5 + 0.5) * width;
      const sy = (-this.tempVec.y * 0.5 + 0.5) * height;
      bot.label.style.transform = `translate(-50%, -100%) translate(${sx}px, ${sy}px)`;
    }
  }

  private createCleanerBot(): CleanerBot {
    const group = new THREE.Group();
    const flatMat = (color: string, roughness = 0.72) =>
      new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });

    // Dark navy trousers (lower body)
    const pants = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.38, 0.36, 8), flatMat('#243447', 0.8));
    pants.position.y = 0.22;

    // Collared light-blue shirt (upper torso)
    const shirt = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.36, 0.58, 8), flatMat('#7ec4f2', 0.7));
    shirt.position.y = 0.68;

    // Crisp folded collar flaps around the neckline
    const collarMat = flatMat('#f6fbff', 0.65);
    const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 5, 10), collarMat);
    collarRing.rotation.x = Math.PI / 2;
    collarRing.position.y = 0.98;
    const collarLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.14), collarMat);
    collarLeft.position.set(-0.11, 0.93, 0.22);
    collarLeft.rotation.set(0.35, 0.25, -0.35);
    const collarRight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.14), collarMat);
    collarRight.position.set(0.11, 0.93, 0.22);
    collarRight.rotation.set(0.35, -0.25, 0.35);

    // Shirt placket / buttons & pocket detail
    const placket = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.04), flatMat('#5ba9de', 0.7));
    placket.position.set(0, 0.71, 0.32);
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.12, 0.04), flatMat('#96d1f7', 0.7));
    pocket.position.set(0.15, 0.74, 0.29);

    // Head & eyes
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), flatMat('#f3d7b8', 0.8));
    head.position.y = 1.24;
    const eyeMat = flatMat('#272624', 0.6);
    const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 5, 4), eyeMat);
    leftEye.position.set(-0.09, 1.28, 0.24);
    const rightEye = leftEye.clone();
    rightEye.position.x = 0.09;

    // Matching blue work cap
    const capCrown = new THREE.Mesh(new THREE.SphereGeometry(0.29, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), flatMat('#1e4f85', 0.75));
    capCrown.position.y = 1.27;
    const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.22), flatMat('#183f6b', 0.75));
    capBrim.position.set(0, 1.36, 0.24);

    // Mop held in front
    const mop = new THREE.Group();
    mop.position.set(0.26, 0.68, 0.26);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.35, 6), flatMat('#b98c5a', 0.8));
    pole.position.set(0, -0.05, 0.26);
    pole.rotation.x = 0.42;
    const mopHead = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.22), flatMat('#d9ecf2', 0.92));
    mopHead.position.set(0, -0.62, 0.54);
    mop.add(pole, mopHead);

    // Wiping cloth & squeegee for cleaning windows and desks
    const cloth = new THREE.Group();
    cloth.position.set(0.18, 1.12, 0.42);
    const sponge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.06), flatMat('#f5d55c', 0.85));
    const squeegeeBar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.04), flatMat('#36b3d4', 0.55));
    squeegeeBar.position.set(0, 0.09, 0.02);
    cloth.add(sponge, squeegeeBar);
    cloth.visible = false;

    group.add(pants, shirt, collarRing, collarLeft, collarRight, placket, pocket, head, leftEye, rightEye, capCrown, capBrim, mop, cloth);
    const startNode = 9;
    const startPos = OFFICE_NAV_GRAPH[startNode];
    const firstTask = CLEANER_TASK_SPOTS[0];
    group.position.set(startPos.x, 0, startPos.z);
    this.scene.add(group);

    const label = document.createElement('div');
    label.className = 'name-label';
    label.textContent = 'Cleaner';
    this.labelsHost.appendChild(label);

    return {
      group,
      mop,
      cloth,
      label,
      x: startPos.x,
      z: startPos.z,
      facing: 0,
      targetFacing: 0,
      currentNode: startNode,
      path: findGraphPath(startNode, firstTask.node),
      task: firstTask,
      state: 'walk',
      workUntilMs: 0,
    };
  }

  private pickNextCleanerTask(bot: CleanerBot): void {
    // Prefer a different task kind so the cleaner rotates across window, desk, floor, and toilet chores.
    const candidates = CLEANER_TASK_SPOTS.filter((spot) => spot.kind !== bot.task.kind);
    const next = candidates[Math.floor(Math.random() * candidates.length)] ?? CLEANER_TASK_SPOTS[0];
    bot.task = next;
    bot.path = findGraphPath(bot.currentNode, next.node);
    bot.state = 'walk';
    bot.label.textContent = 'Cleaner';
  }

  private updateCleanerBot(now: number, delta: number): void {
    const bot = this.cleanerBot;
    const dt = Math.min(delta, 0.1);
    const t = now * 0.001;

    if (bot.state === 'walk') {
      if (bot.path.length === 0) {
        bot.state = 'work';
        bot.targetFacing = bot.task.facing;
        bot.workUntilMs = now + 5200 + Math.random() * 2400;
        bot.label.textContent = `Cleaner · ${bot.task.label}`;
      } else {
        const nextIdx = bot.path[0];
        const nextNode = OFFICE_NAV_GRAPH[nextIdx];
        const dx = nextNode.x - bot.x;
        const dz = nextNode.z - bot.z;
        const dist = Math.hypot(dx, dz);
        const step = CLEANER_SPEED * dt;
        if (dist <= step + 0.08) {
          bot.x = nextNode.x;
          bot.z = nextNode.z;
          bot.currentNode = nextIdx;
          bot.path.shift();
          if (bot.path.length === 0) {
            bot.state = 'work';
            bot.targetFacing = bot.task.facing;
            bot.workUntilMs = now + 5200 + Math.random() * 2400;
            bot.label.textContent = `Cleaner · ${bot.task.label}`;
          }
        } else {
          bot.x += (dx / dist) * step;
          bot.z += (dz / dist) * step;
          bot.targetFacing = Math.atan2(dx, dz);
        }
      }
    } else if (now >= bot.workUntilMs) {
      this.pickNextCleanerTask(bot);
    }

    const turnDelta = Math.atan2(
      Math.sin(bot.targetFacing - bot.facing),
      Math.cos(bot.targetFacing - bot.facing),
    );
    bot.facing += turnDelta * (1 - Math.exp(-9 * dt));
    bot.group.rotation.y = bot.facing;

    if (bot.state === 'walk') {
      bot.mop.visible = true;
      bot.cloth.visible = false;
      bot.group.position.set(bot.x, Math.abs(Math.sin(t * 9)) * 0.06, bot.z);
      bot.mop.position.set(0.26, 0.68, 0.26);
      bot.mop.rotation.set(0, Math.sin(t * 6.5) * 0.2, 0);
    } else if (bot.task.kind === 'window') {
      bot.mop.visible = false;
      bot.cloth.visible = true;
      bot.group.position.set(bot.x, Math.abs(Math.sin(t * 4.5)) * 0.03, bot.z);
      bot.cloth.position.set(Math.sin(t * 5.2) * 0.28, 1.38 + Math.cos(t * 5.2) * 0.24, 0.48);
      bot.cloth.rotation.set(0, 0, Math.sin(t * 5.2) * 0.35);
    } else if (bot.task.kind === 'desk') {
      bot.mop.visible = false;
      bot.cloth.visible = true;
      bot.group.position.set(bot.x, Math.abs(Math.sin(t * 6)) * 0.025, bot.z);
      bot.cloth.position.set(Math.sin(t * 6.8) * 0.32, 0.86, 0.46 + Math.cos(t * 6.8) * 0.12);
      bot.cloth.rotation.set(Math.PI * 0.45, Math.sin(t * 6.8) * 0.4, 0);
    } else {
      // Mopping floor or cleaning toilet with energetic sweeping motions
      bot.mop.visible = true;
      bot.cloth.visible = false;
      const swayX = Math.sin(t * 3.2) * 0.25;
      bot.group.position.set(
        bot.x + Math.cos(bot.facing) * swayX,
        Math.abs(Math.sin(t * 7)) * 0.04,
        bot.z - Math.sin(bot.facing) * swayX,
      );
      bot.mop.position.set(0.18 + Math.sin(t * 6.5) * 0.16, 0.66, 0.32);
      bot.mop.rotation.set(0.15, Math.sin(t * 6.5) * 0.55, 0);
    }
  }

  private createOfficeWorkers(): OfficeWorkerBot[] {
    const staff: readonly { name: string; color: string; speed: number; initialTaskId: string; glasses?: boolean }[] = [
      { name: 'Aiman', color: '#355c8c', speed: 1.7, initialTaskId: 'desk-c1', glasses: true },
      { name: 'Farah', color: '#2f7a72', speed: 1.65, initialTaskId: 'srv-2' },
      { name: 'Hafiz', color: '#474d59', speed: 1.55, initialTaskId: 'desk-s1' },
      { name: 'Nadia', color: '#b85d4b', speed: 1.78, initialTaskId: 'meet-1' },
    ];
    const mat = (color: string, roughness = 0.65, metalness = 0.08) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness });

    const silverMat = mat('#cfd6df', 0.35, 0.55);
    const darkKeyMat = mat('#222730', 0.72);
    const lanyardMat = mat('#2a6fb0', 0.75);
    const badgeMat = mat('#f5f7fa', 0.6);
    const frameMat = mat('#20242c', 0.45);
    const mugMat = mat('#f4efe6', 0.55);
    const coffeeMat = mat('#4b2e1b', 0.35);

    return staff.map((spec) => {
      const group = new THREE.Group();
      const character = createPlayerCharacter(spec.color);
      character.hat.visible = false;
      const root = character.root;

      // Staff lanyard & ID badge
      const lanyardL = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.24, 0.02), lanyardMat);
      lanyardL.position.set(-0.07, 1.04, 0.355);
      lanyardL.rotation.z = 0.22;
      const lanyardR = lanyardL.clone();
      lanyardR.position.x = 0.07;
      lanyardR.rotation.z = -0.22;
      const idCard = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.015), badgeMat);
      idCard.position.set(0, 0.89, 0.375);
      root.add(lanyardL, lanyardR, idCard);

      if (spec.glasses) {
        for (const side of [-1, 1]) {
          const rim = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 6, 12), frameMat);
          rim.position.set(side * 0.105, 1.56, 0.355);
          root.add(rim);
        }
        const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.015), frameMat);
        bridge.position.set(0, 1.57, 0.355);
        root.add(bridge);
      }

      // Glowing laptop prop (placed on desk when seated, or held while configuring servers)
      const laptop = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.024, 0.28), silverMat);
      const keyboard = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.008, 0.18), darkKeyMat);
      keyboard.position.set(0, 0.015, -0.02);
      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, 0.014, 0.13);
      lidPivot.rotation.x = 0.24;
      const lidBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.27, 0.018), silverMat);
      lidBack.position.set(0, 0.135, 0);
      const laptopScreenMat = new THREE.MeshStandardMaterial({
        color: '#7be8ff',
        emissive: '#58d8ff',
        emissiveIntensity: 2.1,
        roughness: 0.2,
      });
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.37, 0.22), laptopScreenMat);
      screen.position.set(0, 0.135, -0.011);
      screen.rotation.y = Math.PI;
      const laptopLight = new THREE.PointLight('#7be8ff', 1.5, 3.4, 2);
      laptopLight.position.set(0, 0.16, -0.14);
      lidPivot.add(lidBack, screen, laptopLight);
      laptop.add(base, keyboard, lidPivot);
      laptop.position.set(0, 0.78, 0.56);
      laptop.visible = false;
      root.add(laptop);

      // Coffee mug prop for Pantry breaks
      const mug = new THREE.Group();
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.11, 10), mugMat);
      const coffeeTop = new THREE.Mesh(new THREE.CircleGeometry(0.048, 10), coffeeMat);
      coffeeTop.rotation.x = -Math.PI / 2;
      coffeeTop.position.y = 0.048;
      mug.add(cup, coffeeTop);
      mug.position.set(0.24, 0.96, 0.34);
      mug.visible = false;
      root.add(mug);

      group.add(root);
      group.add(createContactShadow());
      this.scene.add(group);

      const initialTask = OFFICE_WORKER_TASKS.find((item) => item.id === spec.initialTaskId) ?? OFFICE_WORKER_TASKS[0];
      group.position.set(initialTask.x, initialTask.seated ? 0.06 : 0, initialTask.z);
      group.rotation.y = initialTask.facing;

      const label = document.createElement('div');
      label.className = 'name-label';
      label.textContent = `${spec.name} · ${initialTask.label}`;
      this.labelsHost.appendChild(label);

      return {
        name: spec.name,
        group,
        character,
        laptop,
        laptopScreenMat,
        laptopLight,
        mug,
        label,
        x: initialTask.x,
        z: initialTask.z,
        facing: initialTask.facing,
        targetFacing: initialTask.facing,
        speed: spec.speed,
        currentNode: initialTask.node,
        path: [],
        task: initialTask,
        state: 'work',
        untilMs: Date.now() + 9000 + Math.random() * 8000,
        phaseOffset: Math.random() * Math.PI * 2,
      };
    });
  }

  private pickNextOfficeWorkerTask(bot: OfficeWorkerBot, now: number): void {
    const claimedIds = new Set(this.officeWorkers.filter((other) => other !== bot).map((other) => other.task.id));
    const playerOccupiedPositions = (this.snapshot?.players ?? [])
      .filter((p) => p.seatedSeatId !== null)
      .map((p) => ({ x: p.x, z: p.z }));

    const available = OFFICE_WORKER_TASKS.filter((spot) => {
      if (spot.id === bot.task.id || claimedIds.has(spot.id)) return false;
      if (spot.seated && playerOccupiedPositions.some((pos) => Math.hypot(pos.x - spot.x, pos.z - spot.z) < 0.9)) {
        return false;
      }
      return true;
    });
    const pool = available.length > 0 ? available : OFFICE_WORKER_TASKS.filter((spot) => spot.id !== bot.task.id);
    const next = pool[Math.floor(Math.random() * pool.length)] ?? OFFICE_WORKER_TASKS[0];

    bot.task = next;
    bot.path = findGraphPath(bot.currentNode, next.node);
    // Start walking back onto the current node first if seated/offset from it
    if (Math.hypot(bot.x - OFFICE_NAV_GRAPH[bot.currentNode].x, bot.z - OFFICE_NAV_GRAPH[bot.currentNode].z) > 0.25) {
      bot.path.unshift(bot.currentNode);
    }
    bot.state = bot.path.length > 0 ? 'walk' : 'approach';
    bot.untilMs = now + 1000;
    bot.label.textContent = bot.name;
  }

  private updateOfficeWorkers(now: number, delta: number): void {
    const dt = Math.min(delta, 0.1);
    for (const bot of this.officeWorkers) {
      // If a real player sits on the same chair as this bot, stand up and pick another task
      if (bot.state === 'work' && bot.task.seated) {
        const playerHere = (this.snapshot?.players ?? []).some(
          (p) => p.seatedSeatId !== null && Math.hypot(p.x - bot.task.x, p.z - bot.task.z) < 0.85,
        );
        if (playerHere) this.pickNextOfficeWorkerTask(bot, now);
      }

      if (bot.state === 'walk') {
        if (bot.path.length === 0) {
          bot.state = 'approach';
        } else {
          const targetIdx = bot.path[0];
          const target = OFFICE_NAV_GRAPH[targetIdx];
          const dx = target.x - bot.x;
          const dz = target.z - bot.z;
          const dist = Math.hypot(dx, dz);
          const step = bot.speed * dt;
          if (dist <= step + 0.08) {
            bot.x = target.x;
            bot.z = target.z;
            bot.currentNode = targetIdx;
            bot.path.shift();
            if (bot.path.length === 0) bot.state = 'approach';
          } else {
            bot.x += (dx / dist) * step;
            bot.z += (dz / dist) * step;
            bot.targetFacing = Math.atan2(dx, dz);
          }
        }
      } else if (bot.state === 'approach') {
        const dx = bot.task.x - bot.x;
        const dz = bot.task.z - bot.z;
        const dist = Math.hypot(dx, dz);
        const step = bot.speed * dt;
        if (dist <= step + 0.06) {
          bot.x = bot.task.x;
          bot.z = bot.task.z;
          bot.targetFacing = bot.task.facing;
          bot.state = 'work';
          bot.untilMs = now + 9000 + Math.random() * 8000;
          bot.label.textContent = `${bot.name} · ${bot.task.label}`;
        } else {
          bot.x += (dx / dist) * step;
          bot.z += (dz / dist) * step;
          bot.targetFacing = Math.atan2(dx, dz);
        }
      } else if (now >= bot.untilMs) {
        this.pickNextOfficeWorkerTask(bot, now);
      }

      const turnDelta = Math.atan2(
        Math.sin(bot.targetFacing - bot.facing),
        Math.cos(bot.targetFacing - bot.facing),
      );
      bot.facing += turnDelta * (1 - Math.exp(-9 * dt));
      const isWorking = bot.state === 'work';
      const seated = isWorking && bot.task.seated;
      const targetY = seated ? 0.06 : 0;
      bot.group.position.x = bot.x;
      bot.group.position.z = bot.z;
      bot.group.position.y += (targetY - bot.group.position.y) * Math.min(1, dt * 14);
      bot.group.rotation.y = bot.facing;

      const timeSec = now * 0.001 + bot.phaseOffset;
      const showLaptop = isWorking && (bot.task.kind === 'laptop' || bot.task.kind === 'server' || bot.task.kind === 'meeting');
      const showMug = isWorking && bot.task.kind === 'coffee';
      bot.laptop.visible = showLaptop;
      bot.mug.visible = showMug;

      if (showLaptop) {
        bot.laptopScreenMat.color.set(bot.task.screenColor);
        bot.laptopScreenMat.emissive.set(bot.task.screenColor);
        bot.laptopLight.color.set(bot.task.screenColor);
        const glowPulse = 1.85 + Math.sin(timeSec * 4.5) * 0.35 + Math.sin(timeSec * 11.0) * 0.15;
        bot.laptopScreenMat.emissiveIntensity = glowPulse;
        bot.laptopLight.intensity = 1.15 + Math.sin(timeSec * 4.5) * 0.25;
        if (bot.task.kind === 'server') {
          bot.laptop.position.set(0, 1.04, 0.48);
        } else {
          bot.laptop.position.set(0, 0.78, 0.56);
        }
      } else {
        bot.laptopLight.intensity = 0;
      }

      if (!isWorking) {
        animatePlayerCharacter(bot.character, timeSec, true, dt);
        bot.character.head.rotation.x = 0;
      } else if (seated) {
        animatePlayerCharacter(bot.character, timeSec, false, dt);
        bot.character.legs[0].rotation.x = -Math.PI * 0.42;
        bot.character.legs[1].rotation.x = -Math.PI * 0.42;
        bot.character.root.position.y = 0;
        // Typing on laptop / discussing in meeting
        const typingSpeed = bot.task.kind === 'meeting' ? 3.5 : 10.5;
        bot.character.arms[0].rotation.x = -0.95 + Math.sin(timeSec * typingSpeed) * 0.12;
        bot.character.arms[1].rotation.x = -0.95 - Math.sin(timeSec * typingSpeed + 0.8) * 0.12;
        bot.character.head.rotation.x = 0.14 + Math.sin(timeSec * 1.8) * 0.04;
      } else if (bot.task.kind === 'server') {
        animatePlayerCharacter(bot.character, timeSec, false, dt);
        // Holding diagnostic laptop in left hand, typing & checking server racks with right hand
        bot.character.arms[0].rotation.x = -0.88;
        const reachRack = Math.sin(timeSec * 1.6) > 0.45;
        bot.character.arms[1].rotation.x = reachRack
          ? -1.45 + Math.sin(timeSec * 8) * 0.1
          : -0.95 + Math.sin(timeSec * 11) * 0.12;
        bot.character.head.rotation.x = reachRack ? -0.1 : 0.12;
      } else {
        // Coffee break: periodically lift mug for a sip
        animatePlayerCharacter(bot.character, timeSec, false, dt);
        const sip = Math.max(0, Math.sin(timeSec * 1.2));
        bot.character.arms[1].rotation.x = -0.55 - sip * 0.65;
        bot.mug.position.set(0.24, 0.96 + sip * 0.34, 0.34 - sip * 0.06);
        bot.character.head.rotation.x = -sip * 0.08;
      }
    }
  }

  private createStrawHat(): THREE.Group {
    const root = new THREE.Group();
    const strawMat = new THREE.MeshStandardMaterial({ color: '#d9b866', roughness: 0.92, flatShading: true });
    const bandMat = new THREE.MeshStandardMaterial({ color: '#a63a3a', roughness: 0.8, flatShading: true });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.57, 0.035, 12), strawMat);
    brim.position.y = 0.03;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 0.17, 10), strawMat);
    crown.position.y = 0.12;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.245, 0.045, 10), bandMat);
    band.position.y = 0.065;
    root.add(brim, crown, band);
    root.position.set(0, 1.72, 0.04);
    root.visible = false;
    return root;
  }

  private removeAccessory(avatar: HouseAvatar, slot: 'head' | 'body'): void {
    const accessory = avatar.accessories[slot];
    if (!accessory) return;
    accessory.model.removeFromParent();
    const materials = new Set<THREE.Material>();
    accessory.model.traverse((part) => {
      if (part instanceof THREE.Mesh) {
        for (const material of Array.isArray(part.material) ? part.material : [part.material]) materials.add(material);
      }
    });
    materials.forEach((material) => material.dispose());
    delete avatar.accessories[slot];
  }

  private syncAccessory(avatar: HouseAvatar, slot: 'head' | 'body', id: string | null): void {
    if ((avatar.accessories[slot]?.id ?? null) === id) return;
    this.removeAccessory(avatar, slot);
    if (!id) return;
    const model = slot === 'head' ? createHeadAccessory(id) : createBodyAccessory(id);
    if (model) {
      avatar.character.root.add(model);
      avatar.accessories[slot] = { id, model };
    }
  }

  private applyCosmetics(avatar: HouseAvatar): void {
    const equipped = avatar.equipped;
    avatar.strawHat.visible = equipped.head === 'straw-hat';
    this.syncAccessory(avatar, 'head', avatar.strawHat.visible ? null : equipped.head ?? null);
    this.syncAccessory(avatar, 'body', equipped.body ?? null);
  }

  private createAvatar(player: HousePlayerSnapshot): HouseAvatar {
    const group = new THREE.Group();
    const character = createPlayerCharacter(player.color);
    character.hat.visible = false;
    const strawHat = this.createStrawHat();
    character.root.add(strawHat);
    group.add(character.root);
    group.add(createContactShadow());
    group.position.set(player.x, 0, player.z);
    group.rotation.y = player.facing;
    this.scene.add(group);

    const label = document.createElement('div');
    label.className = `name-label${player.playerId === this.localPlayerId ? ' self' : ''}`;
    label.textContent = player.name;
    this.labelsHost.appendChild(label);

    const avatar: HouseAvatar = {
      group,
      character,
      color: player.color,
      strawHat,
      accessories: {},
      equipped: player.equipped ?? {},
      label,
      targetX: player.x,
      targetZ: player.z,
      targetFacing: player.facing,
      moving: player.moving,
      seatedSeatId: player.seatedSeatId,
    };
    this.applyCosmetics(avatar);
    return avatar;
  }

  private clearAvatars(): void {
    for (const avatar of this.avatars.values()) {
      this.removeAccessory(avatar, 'head');
      this.removeAccessory(avatar, 'body');
      this.scene.remove(avatar.group);
      avatar.label.remove();
    }
    this.avatars.clear();
  }

  private readonly onResize = (): void => {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
  };
}
