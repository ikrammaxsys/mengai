import * as THREE from 'three';
import {
  findNearestHouseSeat,
  getHouseSeat,
  HOUSE_CONFIG,
  isNearAccessCardSpot,
  isNearMiddlePartition,
  isNearToiletDoor,
  resolveHouseCameraTarget,
  stepHouseMovement,
  type HousePlayerSnapshot,
  type HouseSnapshot,
} from '../../shared/houseConfig';
import { buildHouseMap, type HouseMapRig } from './houseMap';

export interface HouseViewCallbacks {
  leave(): void;
}

interface HouseAvatar {
  group: THREE.Group;
  label: HTMLElement;
  targetX: number;
  targetZ: number;
  targetFacing: number;
  moving: boolean;
  seatedSeatId: string | null;
}

interface CleanerBot {
  group: THREE.Group;
  mop: THREE.Group;
  label: HTMLElement;
}

/** Deterministic closed patrol loop through all 3 office rooms (collision-free). */
const CLEANER_WAYPOINTS: readonly [number, number][] = [
  [3.8, -24.5],
  [-7.8, -24.5],
  [-7.8, -19.8],
  [3.8, -19.8],
  [3.8, -15.2],
  [2.4, -14.0],
  [1.0, -5.0],
  [-0.8, 6.0],
  [-0.8, 14.4],
  [-7.4, 14.4],
  [-7.4, 17.4],
  [-7.4, 14.4],
  [-0.8, 14.4],
  [-0.8, 6.0],
  [1.0, -5.0],
  [2.4, -14.0],
  [3.8, -15.2],
  [3.8, -19.8],
];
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
  private readonly cleanerPathLengths: number[] = [];
  private readonly cleanerTotalLength: number;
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
    let total = 0;
    for (let i = 0; i < CLEANER_WAYPOINTS.length; i++) {
      const [ax, az] = CLEANER_WAYPOINTS[i];
      const [bx, bz] = CLEANER_WAYPOINTS[(i + 1) % CLEANER_WAYPOINTS.length];
      total += Math.hypot(bx - ax, bz - az);
      this.cleanerPathLengths.push(total);
    }
    this.cleanerTotalLength = total;
    window.addEventListener('resize', this.onResize);
  }

  enter(snapshot: HouseSnapshot, playerId: string): void {
    this.root.classList.remove('hidden');
    this.exitPrompt.classList.add('hidden');
    this.localPlayerId = playerId;
    this.snapshot = null;
    this.predictedPlayer = null;
    this.clearAvatars();
    this.receive(snapshot);
  }

  close(): void {
    this.root.classList.add('hidden');
    this.exitPrompt.classList.add('hidden');
    this.snapshot = null;
    this.predictedPlayer = null;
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
      }
    }
    for (const [id, avatar] of this.avatars) {
      if (activeIds.has(id)) continue;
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
      const targetY = seat
        ? (seat.kind === 'stool' ? 0.36 : 0.26)
        : (moving ? (1 - Math.cos(now * 0.012)) * 0.014 : 0);
      avatar.group.position.y += (targetY - avatar.group.position.y) * Math.min(1, delta * 16);
    }

    this.updateCleanerBot(now);
    const focus = this.predictedPlayer;
    if (focus) {
      const target = resolveHouseCameraTarget(
        focus.x,
        focus.z,
        focus.facing,
        5.2,
        this.middlePartitionOpen,
        this.toiletDoorOpen,
      );
      const targetVec = new THREE.Vector3(target.x, target.y, target.z);
      // Snap in quickly when a wall is close behind the player so the camera never clips behind a wall; ease back out smoothly.
      const currentDist = Math.hypot(this.camera.position.x - focus.x, this.camera.position.z - focus.z);
      const speed = target.distance < currentDist - 0.25 ? 22 : 9;
      this.camera.position.lerp(targetVec, Math.min(1, delta * speed));
      this.camera.lookAt(focus.x, 1.15, focus.z);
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
      this.tempVec.set(avatar.group.position.x, avatar.group.position.y + 1.85, avatar.group.position.z);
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

    group.add(pants, shirt, collarRing, collarLeft, collarRight, placket, pocket, head, leftEye, rightEye, capCrown, capBrim, mop);
    this.scene.add(group);

    const label = document.createElement('div');
    label.className = 'name-label';
    label.textContent = 'Cleaner';
    this.labelsHost.appendChild(label);

    return { group, mop, label };
  }

  private updateCleanerBot(now: number): void {
    const dist = ((now / 1000) * CLEANER_SPEED) % this.cleanerTotalLength;
    let segIndex = 0;
    while (segIndex < this.cleanerPathLengths.length - 1 && dist > this.cleanerPathLengths[segIndex]) {
      segIndex++;
    }
    const prevLen = segIndex === 0 ? 0 : this.cleanerPathLengths[segIndex - 1];
    const segLen = Math.max(0.001, this.cleanerPathLengths[segIndex] - prevLen);
    const t = (dist - prevLen) / segLen;
    const [ax, az] = CLEANER_WAYPOINTS[segIndex];
    const [bx, bz] = CLEANER_WAYPOINTS[(segIndex + 1) % CLEANER_WAYPOINTS.length];

    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    const facing = Math.atan2(bx - ax, bz - az);

    this.cleanerBot.group.position.set(x, Math.abs(Math.sin(now * 0.009)) * 0.07, z);
    this.cleanerBot.group.rotation.y = facing;
    this.cleanerBot.mop.rotation.y = Math.sin(now * 0.0065) * 0.32;
  }

  private createAvatar(player: HousePlayerSnapshot): HouseAvatar {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.38, 0.9, 8),
      new THREE.MeshStandardMaterial({ color: player.color, roughness: 0.72, flatShading: true }),
    );
    body.position.y = 0.55;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 8, 6),
      new THREE.MeshStandardMaterial({ color: '#f3d7b8', roughness: 0.8, flatShading: true }),
    );
    head.position.y = 1.2;
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#272624', roughness: 0.6 });
    const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 5, 4), eyeMat);
    leftEye.position.set(-0.09, 1.24, 0.24);
    const rightEye = leftEye.clone();
    rightEye.position.x = 0.09;
    group.add(body, head, leftEye, rightEye);
    group.position.set(player.x, 0, player.z);
    group.rotation.y = player.facing;
    this.scene.add(group);

    const label = document.createElement('div');
    label.className = 'name-label';
    label.textContent = player.name;
    this.labelsHost.appendChild(label);

    return {
      group,
      label,
      targetX: player.x,
      targetZ: player.z,
      targetFacing: player.facing,
      moving: player.moving,
      seatedSeatId: player.seatedSeatId,
    };
  }

  private clearAvatars(): void {
    for (const avatar of this.avatars.values()) {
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
