import * as THREE from 'three';
import { AvatarCameraController } from './avatarCameraController';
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
import { animatePlayerCharacter, applyCharacterShirt, createPlayerCharacter, type CharacterRig } from './characterModel';
import { createBodyAccessory, createHeadAccessory, createHeldAccessory } from './accessoryModels';
import { createContactShadow } from './lighting';

const ARCADE_SCREEN_FILL = 0.72;

export interface HouseViewCallbacks {
  leave(): void;
  interactArcade?(game: 'flappy' | 'space' | 'dino'): void;
}

interface HouseAvatar {
  group: THREE.Group;
  character: CharacterRig;
  color: string;
  strawHat: THREE.Group;
  accessories: Partial<Record<'head' | 'body' | 'held', { id: string; model: THREE.Group }>>;
  equipped: Record<string, string | null>;
  label: HTMLElement;
  targetX: number;
  targetZ: number;
  targetFacing: number;
  moving: boolean;
  seatedSeatId: string | null;
}

export class HouseView {
  readonly avatarCamera = new AvatarCameraController();
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 140);
  private readonly scene = new THREE.Scene();
  private readonly root: HTMLElement;
  private readonly labelsHost: HTMLElement;
  private readonly zoneEl: HTMLElement;
  private readonly countEl: HTMLElement;
  private readonly exitPrompt: HTMLElement;
  private readonly arcadePrompt: HTMLElement;
  private readonly avatars = new Map<string, HouseAvatar>();
  private readonly mapRig: HouseMapRig;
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
  private readonly ghostRig: { group: THREE.Group; shroud: THREE.Group; light: THREE.PointLight; label: HTMLElement };
  private ghostActive = false;
  private ghostTargetX = 0;
  private ghostTargetZ = 0;
  private ghostTargetFacing = 0;
  private readonly tempVec = new THREE.Vector3();
  private arcadeCameraSaved: { position: THREE.Vector3; quaternion: THREE.Quaternion; fov: number; facing: number; armDist: number } | null = null;
  private arcadeCameraTransition: {
    fromPosition: THREE.Vector3;
    fromQuaternion: THREE.Quaternion;
    fromFov: number;
    toPosition: THREE.Vector3;
    toQuaternion: THREE.Quaternion;
    toFov: number;
    startedAt: number;
    entering: boolean;
    onComplete?: () => void;
  } | null = null;
  private arcadeCameraTarget: { position: THREE.Vector3; quaternion: THREE.Quaternion; fov: number } | null = null;
  private localAvatarHidden = false;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly arcadePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || !this.predictedPlayer) return;
    this.renderer.domElement.focus({ preventScroll: true });
    const bounds = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    for (const hit of this.raycaster.intersectObjects(this.scene.children, true)) {
      const game = hit.object.userData.arcadeGame as 'flappy' | 'space' | 'dino' | undefined;
      if (game && this.isNearArcadeGame(game)) {
        event.preventDefault();
        event.stopPropagation();
        this.arcadeInteraction?.(game);
        return;
      }
    }
  };
  private readonly arcadeInteraction: HouseViewCallbacks['interactArcade'];

  constructor(root: HTMLElement, callbacks: HouseViewCallbacks) {
    this.root = root;
    this.arcadeInteraction = callbacks.interactArcade;
    this.labelsHost = root.querySelector<HTMLElement>('#house-name-labels')!;
    this.zoneEl = root.querySelector<HTMLElement>('#house-zone-name')!;
    this.countEl = root.querySelector<HTMLElement>('#house-player-count')!;
    this.exitPrompt = root.querySelector<HTMLElement>('#house-exit-prompt')!;
    this.arcadePrompt = document.createElement('div');
    this.arcadePrompt.className = 'house-arcade-prompt';
    this.arcadePrompt.style.display = 'none';
    this.labelsHost.appendChild(this.arcadePrompt);
    root.querySelector<HTMLButtonElement>('#house-leave-button')!.addEventListener('click', () => callbacks.leave());

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.domElement.tabIndex = 0;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    root.querySelector<HTMLElement>('#house-canvas-host')!.appendChild(this.renderer.domElement);

    this.mapRig = buildHouseMap(this.scene);
    this.ghostRig = this.createGhostRig();
    this.renderer.domElement.addEventListener('pointerdown', this.arcadePointerDown);
    window.addEventListener('resize', this.onResize);
  }

  enter(snapshot: HouseSnapshot, playerId: string): void {
    this.root.classList.remove('hidden');
    this.exitPrompt.classList.add('hidden');
    this.arcadePrompt.style.display = 'none';
    this.localPlayerId = playerId;
    this.snapshot = null;
    this.predictedPlayer = null;
    this.cameraInitialized = false;
    this.avatarCamera.reset();
    this.ghostActive = false;
    this.ghostRig.group.visible = false;
    this.ghostRig.label.style.display = 'none';
    this.mapRig.setHauntLighting(false, true);
    this.clearAvatars();
    this.receive(snapshot);
  }

  close(): void {
    this.finishArcadeCameraImmediately();
    this.root.classList.add('hidden');
    this.exitPrompt.classList.add('hidden');
    this.arcadePrompt.style.display = 'none';
    this.snapshot = null;
    this.predictedPlayer = null;
    this.cameraInitialized = false;
    this.avatarCamera.reset();
    this.ghostActive = false;
    this.ghostRig.group.visible = false;
    this.ghostRig.label.style.display = 'none';
    this.mapRig.setHauntLighting(false, true);
    this.clearAvatars();
  }

  receive(snapshot: HouseSnapshot): void {
    const firstSnapshot = this.snapshot === null;
    this.snapshot = snapshot;
    this.middlePartitionOpen = Boolean(snapshot.middlePartitionOpen);
    this.toiletDoorOpen = Boolean(snapshot.toiletDoorOpen);
    const ghost = snapshot.ghost;
    if (ghost?.active) {
      if (!this.ghostActive) {
        this.ghostRig.group.position.set(ghost.x, 0, ghost.z);
        this.ghostRig.group.rotation.y = ghost.facing;
      }
      this.ghostActive = true;
      this.ghostTargetX = ghost.x;
      this.ghostTargetZ = ghost.z;
      this.ghostTargetFacing = ghost.facing;
    } else {
      this.ghostActive = false;
    }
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
      this.removeAccessory(avatar, 'held');
      this.scene.remove(avatar.group);
      avatar.label.remove();
      this.avatars.delete(id);
    }

    const count = snapshot.players.length;
    const cardSuffix = this.localHasAccessCard ? ' · 🪪 Access Card' : '';
    this.countEl.textContent = `${count} ${count === 1 ? 'player' : 'players'} inside${cardSuffix}`;
  }

  get avatarOrbitAvailable(): boolean {
    return this.predictedPlayer !== null && this.arcadeCameraSaved === null && this.arcadeCameraTransition === null;
  }

  private updateCameraFacing(facing: number, delta: number): void {
    if (!this.cameraInitialized) this.avatarCamera.initialize(facing);
    if (this.avatarOrbitAvailable) this.cameraFacing = this.avatarCamera.updateHeading(facing, delta);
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

  setArcadeCanvas(game: 'flappy' | 'space' | 'dino', canvas: HTMLCanvasElement | null): void {
    this.mapRig.setArcadeCanvas(game, canvas);
  }

  updateArcadeCanvas(game: 'flappy' | 'space' | 'dino'): void {
    this.mapRig.updateArcadeCanvas(game);
  }

  getArcadeScreenRect(game: 'flappy' | 'space' | 'dino'): { left: number; top: number; width: number; height: number } | null {
    const screen = this.mapRig.getArcadeScreen(game);
    if (!screen) return null;
    screen.updateWorldMatrix(true, false);
    screen.geometry.computeBoundingBox();
    const bounds = screen.geometry.boundingBox;
    if (!bounds) return null;
    const size = bounds.getSize(new THREE.Vector3());
    const left = innerWidth;
    let minX = left;
    let maxX = 0;
    let minY = innerHeight;
    let maxY = 0;
    for (const x of [-size.x / 2, size.x / 2]) {
      for (const y of [-size.y / 2, size.y / 2]) {
        const point = new THREE.Vector3(x, y, 0).applyMatrix4(screen.matrixWorld).project(this.camera);
        if (point.z < -1 || point.z > 1) return null;
        const screenX = (point.x * 0.5 + 0.5) * innerWidth;
        const screenY = (-point.y * 0.5 + 0.5) * innerHeight;
        minX = Math.min(minX, screenX);
        maxX = Math.max(maxX, screenX);
        minY = Math.min(minY, screenY);
        maxY = Math.max(maxY, screenY);
      }
    }
    const rect = {
      left: Math.max(0, minX),
      top: Math.max(0, minY),
      width: Math.min(innerWidth, maxX) - Math.max(0, minX),
      height: Math.min(innerHeight, maxY) - Math.max(0, minY),
    };
    return rect.width > 1 && rect.height > 1 ? rect : null;
  }

  enterArcadeCamera(game: 'flappy' | 'space' | 'dino'): void {
    if (!this.predictedPlayer || this.arcadeCameraSaved) return;
    const seat = game === 'space'
      ? { x: SPACE_COMPUTER.x, z: SPACE_COMPUTER.z, facing: Math.PI / 2 }
      : game === 'dino'
        ? { x: DINO_COMPUTER.x, z: DINO_COMPUTER.z, facing: -Math.PI / 2 }
        : { x: FLAPPY_COMPUTER.x, z: FLAPPY_COMPUTER.z, facing: Math.PI / 2 };
    const screen = new THREE.Vector3(
      seat.x + Math.sin(seat.facing) * 0.95,
      1.36,
      seat.z + Math.cos(seat.facing) * 0.95,
    );
    const distance = 0.78;
    const targetPosition = new THREE.Vector3(
      screen.x - Math.sin(seat.facing) * distance,
      screen.y,
      screen.z - Math.cos(seat.facing) * distance,
    );
    const orientation = this.camera.clone();
    orientation.position.copy(targetPosition);
    orientation.up.set(0, 1, 0);
    orientation.lookAt(screen);
    const targetHeight = (1.0 / ARCADE_SCREEN_FILL) / Math.max(0.25, this.camera.aspect);
    const targetFov = THREE.MathUtils.radToDeg(2 * Math.atan(targetHeight / (2 * distance)));

    this.arcadeCameraSaved = {
      position: this.camera.position.clone(),
      quaternion: this.camera.quaternion.clone(),
      fov: this.camera.fov,
      facing: this.cameraFacing,
      armDist: this.cameraArmDist,
    };
    this.arcadeCameraTarget = {
      position: targetPosition,
      quaternion: orientation.quaternion.clone(),
      fov: targetFov,
    };
    this.arcadeCameraTransition = {
      fromPosition: this.camera.position.clone(),
      fromQuaternion: this.camera.quaternion.clone(),
      fromFov: this.camera.fov,
      toPosition: targetPosition,
      toQuaternion: orientation.quaternion.clone(),
      toFov: targetFov,
      startedAt: performance.now(),
      entering: true,
    };
    this.setLocalAvatarHidden(true);
  }

  exitArcadeCamera(onComplete?: () => void): void {
    const saved = this.arcadeCameraSaved;
    if (!saved) {
      onComplete?.();
      return;
    }
    this.arcadeCameraTarget = null;
    this.arcadeCameraTransition = {
      fromPosition: this.camera.position.clone(),
      fromQuaternion: this.camera.quaternion.clone(),
      fromFov: this.camera.fov,
      toPosition: saved.position.clone(),
      toQuaternion: saved.quaternion.clone(),
      toFov: saved.fov,
      startedAt: performance.now(),
      entering: false,
      onComplete,
    };
  }

  private isNearArcadeGame(game: 'flappy' | 'space' | 'dino'): boolean {
    if (game === 'space') return this.isNearSpaceArcade();
    if (game === 'dino') return this.isNearDinosaurArcade();
    const player = this.predictedPlayer;
    return player !== null && Math.hypot(player.x - FLAPPY_COMPUTER.x, player.z - FLAPPY_COMPUTER.z) <= FLAPPY_COMPUTER.radius;
  }

  private nearbyArcadeGame(): 'flappy' | 'space' | 'dino' | null {
    if (this.isNearDinosaurArcade()) return 'dino';
    if (this.isNearSpaceArcade()) return 'space';
    const player = this.predictedPlayer;
    return player && Math.hypot(player.x - FLAPPY_COMPUTER.x, player.z - FLAPPY_COMPUTER.z) <= FLAPPY_COMPUTER.radius
      ? 'flappy'
      : null;
  }

  private updateArcadePrompt(): void {
    const game = this.arcadeCameraSaved ? null : this.nearbyArcadeGame();
    if (!game) {
      this.arcadePrompt.style.display = 'none';
      return;
    }
    const seat = game === 'space'
      ? { x: SPACE_COMPUTER.x, z: SPACE_COMPUTER.z, facing: Math.PI / 2 }
      : game === 'dino'
        ? { x: DINO_COMPUTER.x, z: DINO_COMPUTER.z, facing: -Math.PI / 2 }
        : { x: FLAPPY_COMPUTER.x, z: FLAPPY_COMPUTER.z, facing: Math.PI / 2 };
    this.tempVec.set(seat.x + Math.sin(seat.facing) * 0.95, 2.08, seat.z + Math.cos(seat.facing) * 0.95);
    this.tempVec.project(this.camera);
    if (this.tempVec.z < -1 || this.tempVec.z > 1) {
      this.arcadePrompt.style.display = 'none';
      return;
    }
    const x = (this.tempVec.x * 0.5 + 0.5) * innerWidth;
    const y = (-this.tempVec.y * 0.5 + 0.5) * innerHeight;
    const name = game === 'dino' ? 'Dinosaur Runner' : game === 'space' ? 'Space Impact 3' : 'Flappy Bird';
    this.arcadePrompt.textContent = `E / Enter · ${name}`;
    this.arcadePrompt.style.display = 'block';
    this.arcadePrompt.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`;
  }

  private setLocalAvatarHidden(hidden: boolean): void {
    this.localAvatarHidden = hidden;
    const avatar = this.avatars.get(this.localPlayerId);
    if (avatar) {
      avatar.group.visible = !hidden;
      avatar.label.style.display = hidden ? 'none' : '';
    }
  }

  private finishArcadeCameraImmediately(): void {
    const saved = this.arcadeCameraSaved;
    if (!saved) return;
    const onComplete = this.arcadeCameraTransition?.onComplete;
    this.camera.position.copy(saved.position);
    this.camera.quaternion.copy(saved.quaternion);
    this.camera.fov = saved.fov;
    this.camera.updateProjectionMatrix();
    this.cameraFacing = saved.facing;
    this.cameraArmDist = saved.armDist;
    this.arcadeCameraSaved = null;
    this.arcadeCameraTransition = null;
    this.arcadeCameraTarget = null;
    this.setLocalAvatarHidden(false);
    onComplete?.();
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

    const focus = this.predictedPlayer;
    if (focus) {
      const dt = Math.min(delta, 0.1);
      this.updateCameraFacing(focus.facing, dt);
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

    const cameraTransition = this.arcadeCameraTransition;
    if (cameraTransition) {
      const progress = Math.max(0, Math.min(1, (performance.now() - cameraTransition.startedAt) / 750));
      const eased = progress * progress * (3 - 2 * progress);
      this.camera.position.copy(cameraTransition.fromPosition).lerp(cameraTransition.toPosition, eased);
      this.camera.quaternion.copy(cameraTransition.fromQuaternion).slerp(cameraTransition.toQuaternion, eased);
      this.camera.fov = THREE.MathUtils.lerp(cameraTransition.fromFov, cameraTransition.toFov, eased);
      this.camera.updateProjectionMatrix();
      if (progress >= 1) {
        this.camera.position.copy(cameraTransition.toPosition);
        this.camera.quaternion.copy(cameraTransition.toQuaternion);
        this.camera.fov = cameraTransition.toFov;
        this.arcadeCameraTransition = null;
        if (!cameraTransition.entering) {
          const saved = this.arcadeCameraSaved;
          if (saved) {
            this.cameraFacing = saved.facing;
            this.cameraArmDist = saved.armDist;
          }
          this.arcadeCameraSaved = null;
          this.setLocalAvatarHidden(false);
          cameraTransition.onComplete?.();
        }
      }
    } else if (this.arcadeCameraTarget) {
      this.camera.position.copy(this.arcadeCameraTarget.position);
      this.camera.quaternion.copy(this.arcadeCameraTarget.quaternion);
      this.camera.fov = this.arcadeCameraTarget.fov;
      this.camera.updateProjectionMatrix();
    }
    this.mapRig.renderArcadeAttract(now);
    this.updateArcadePrompt();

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

    this.ghostRig.group.visible = this.ghostActive;
    if (this.ghostActive) {
      const ghostBlend = 1 - Math.exp(-14 * Math.min(delta, 0.1));
      this.ghostRig.group.position.x += (this.ghostTargetX - this.ghostRig.group.position.x) * ghostBlend;
      this.ghostRig.group.position.z += (this.ghostTargetZ - this.ghostRig.group.position.z) * ghostBlend;
      const gTurn = Math.atan2(
        Math.sin(this.ghostTargetFacing - this.ghostRig.group.rotation.y),
        Math.cos(this.ghostTargetFacing - this.ghostRig.group.rotation.y),
      );
      this.ghostRig.group.rotation.y += gTurn * ghostBlend;
      const t = now * 0.001;
      this.ghostRig.shroud.position.y = 0.18 + Math.sin(t * 3.8) * 0.12;
      this.ghostRig.shroud.rotation.z = Math.sin(t * 2.7) * 0.08;
      this.ghostRig.light.intensity = 2.1 + Math.sin(t * 14) * 0.55;
      // Irregular Phasmophobia-style office light flicker (on/off) during the hunt
      const flickerWave = Math.sin(t * 19.5) * Math.sin(t * 7.8 + 0.9) + Math.sin(t * 31) * 0.35;
      this.mapRig.setHauntLighting(true, flickerWave > 0.05);
    } else {
      this.mapRig.setHauntLighting(false, true);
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
      this.exitPrompt.innerHTML = this.isNearDinosaurArcade() ? 'Press <kbd>E</kbd> / <kbd>Enter</kbd> to play Dinosaur Runner' : this.isNearSpaceArcade() ? 'Press <kbd>E</kbd> / <kbd>Enter</kbd> to play Space Impact 3' : 'Press <kbd>E</kbd> / <kbd>Enter</kbd> to play Flappy Bird';
      this.exitPrompt.classList.remove('hidden');
    } else if (nearSeat) {
      this.exitPrompt.innerHTML = 'Press <kbd>E</kbd> to sit';
      this.exitPrompt.classList.remove('hidden');
    } else if (this.ghostActive) {
      this.exitPrompt.innerHTML = '👻 <strong>GHOST HUNT</strong> — Run! Don&apos;t let it touch you!';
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
          return 'ROOM 4iC';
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
      if (this.localAvatarHidden && avatar.label.classList.contains('self')) {
        avatar.label.style.display = 'none';
        continue;
      }
      this.tempVec.set(avatar.group.position.x, avatar.group.position.y + 2.15, avatar.group.position.z);
      this.tempVec.project(this.camera);
      const visible = this.tempVec.z >= -1 && this.tempVec.z <= 1;
      avatar.label.style.display = visible ? 'block' : 'none';
      if (!visible) continue;
      const sx = (this.tempVec.x * 0.5 + 0.5) * width;
      const sy = (-this.tempVec.y * 0.5 + 0.5) * height;
      avatar.label.style.transform = `translate(-50%, -100%) translate(${sx}px, ${sy}px)`;
    }
    if (this.ghostActive) {
      this.tempVec.set(this.ghostRig.group.position.x, this.ghostRig.group.position.y + 2.25, this.ghostRig.group.position.z);
      this.tempVec.project(this.camera);
      const ghostVisible = this.tempVec.z >= -1 && this.tempVec.z <= 1;
      this.ghostRig.label.style.display = ghostVisible ? 'block' : 'none';
      if (ghostVisible) {
        const sx = (this.tempVec.x * 0.5 + 0.5) * width;
        const sy = (-this.tempVec.y * 0.5 + 0.5) * height;
        this.ghostRig.label.style.transform = `translate(-50%, -100%) translate(${sx}px, ${sy}px)`;
      }
    } else {
      this.ghostRig.label.style.display = 'none';
    }
  }

  private createGhostRig(): { group: THREE.Group; shroud: THREE.Group; light: THREE.PointLight; label: HTMLElement } {
    const group = new THREE.Group();
    const shroud = new THREE.Group();
    const ghostMat = new THREE.MeshStandardMaterial({
      color: '#b8f4ff',
      emissive: '#3cd7ff',
      emissiveIntensity: 0.75,
      transparent: true,
      opacity: 0.72,
      roughness: 0.35,
    });
    const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.35, 10, 1, true), ghostMat);
    cloak.position.y = 0.72;
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), ghostMat);
    torso.position.y = 1.18;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), ghostMat);
    head.position.set(0, 1.56, 0.04);
    const eyeMat = new THREE.MeshBasicMaterial({ color: '#ff3b5c' });
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), eyeMat);
      eye.position.set(side * 0.09, 1.58, 0.25);
      const arm = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.55, 6), ghostMat);
      arm.position.set(side * 0.34, 1.12, 0.22);
      arm.rotation.x = Math.PI * 0.42;
      shroud.add(eye, arm);
    }
    shroud.add(cloak, torso, head);
    const light = new THREE.PointLight('#5ce8ff', 2.2, 9.5, 1.5);
    light.position.set(0, 1.35, 0);
    group.add(shroud, light);
    group.visible = false;
    this.scene.add(group);

    const label = document.createElement('div');
    label.className = 'name-label';
    label.textContent = '👻 GHOST';
    label.style.display = 'none';
    this.labelsHost.appendChild(label);
    return { group, shroud, light, label };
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

  private removeAccessory(avatar: HouseAvatar, slot: 'head' | 'body' | 'held'): void {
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

  private syncAccessory(avatar: HouseAvatar, slot: 'head' | 'body' | 'held', id: string | null): void {
    if ((avatar.accessories[slot]?.id ?? null) === id) return;
    this.removeAccessory(avatar, slot);
    if (!id) return;
    const model = slot === 'head' ? createHeadAccessory(id) : slot === 'held' ? createHeldAccessory(id) : createBodyAccessory(id);
    if (model) {
      avatar.character.root.add(model);
      avatar.accessories[slot] = { id, model };
    }
  }

  private applyCosmetics(avatar: HouseAvatar): void {
    const equipped = avatar.equipped;
    applyCharacterShirt(avatar.character.root, avatar.color, equipped.body);
    avatar.strawHat.visible = equipped.head === 'straw-hat';
    this.syncAccessory(avatar, 'head', avatar.strawHat.visible ? null : equipped.head ?? null);
    this.syncAccessory(avatar, 'body', equipped.body ?? null);
    this.syncAccessory(avatar, 'held', equipped.held === 'tangkal-halau-hantu' ? equipped.held : null);
  }

  private createAvatar(player: HousePlayerSnapshot): HouseAvatar {
    const group = new THREE.Group();
    if (player.playerId === this.localPlayerId && this.localAvatarHidden) group.visible = false;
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
    if (player.playerId === this.localPlayerId && this.localAvatarHidden) label.style.display = 'none';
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
      this.removeAccessory(avatar, 'held');
      this.scene.remove(avatar.group);
      avatar.label.remove();
    }
    this.avatars.clear();
  }

  private readonly onResize = (): void => {
    this.camera.aspect = innerWidth / innerHeight;
    const target = this.arcadeCameraTarget;
    if (target) {
      const targetHeight = (1.0 / ARCADE_SCREEN_FILL) / Math.max(0.25, this.camera.aspect);
      target.fov = THREE.MathUtils.radToDeg(2 * Math.atan(targetHeight / (2 * 0.78)));
      if (this.arcadeCameraTransition?.entering) this.arcadeCameraTransition.toFov = target.fov;
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
  };
}
