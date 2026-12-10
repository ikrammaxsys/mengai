import * as THREE from 'three';
import { AvatarCameraController } from './avatarCameraController';
import {
  GARAGE_CAR_COLORS,
  GARAGE_CONFIG,
  getGarageZoneName,
  stepGarageCar,
  type GarageCarInput,
  type GarageCarState,
  type GaragePlayerSnapshot,
  type GarageSnapshot,
  type SepangCarBody,
} from '../../shared/garageConfig';
import {
  isInSepangPitLane,
  isSepangFacingWrongWay,
  SEPANG_CONFIG,
  SEPANG_TRACK_POINTS,
  stepSepangCar,
} from '../../shared/sepangConfig';
import { normalizeRotation, shortestAngleDelta } from '../../shared/movement';
import { buildSepangMap, type SepangMapRig } from './sepangMap';
import { animateCrocodileWalk } from './crocodileModel';
import { applyCharacterShirt, createPlayerCharacter, type CharacterRig } from './characterModel';
import { createBodyAccessory, createHeadAccessory } from './accessoryModels';
import { createContactShadow } from './lighting';

export interface GarageViewCallbacks {
  leave(): void;
  cycleColor(): void;
  cycleBody(): void;
  honk(): void;
  enterCircuit(): void;
  startCircuit(): void;
  resetCircuit(): void;
  exitCircuit(): void;
  useCircuitItem(): void;
}

interface MiniCarVisual {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  bodyMaterial: THREE.MeshStandardMaterial;
  brakeLightsMaterial: THREE.MeshStandardMaterial;
  boostFlame: THREE.Mesh;
  wheels: THREE.Group[];
  frontSteerPivots: THREE.Group[];
  character: CharacterRig;
  strawHat: THREE.Group;
  accessories: Partial<Record<'head' | 'body', { id: string; model: THREE.Group }>>;
  equipped: Record<string, string | null>;
  color: string;
  carColor: number;
  carBody: SepangCarBody;
  f1Kit: THREE.Group;
  gtKit: THREE.Group;
  label: HTMLElement;
  hornBadge: HTMLElement;
  targetX: number;
  targetZ: number;
  targetFacing: number;
  speed: number;
  steering: number;
  boosting: boolean;
  hornAt: number;
  lastPlayedHornAt: number;
}

export class GarageView {
  readonly avatarCamera = new AvatarCameraController();
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 280);
  private readonly rearCamera = new THREE.PerspectiveCamera(74, 250 / 74, 0.2, 160);
  private readonly scene = new THREE.Scene();
  private readonly root: HTMLElement;
  private readonly labelsHost: HTMLElement;
  private readonly zoneEl: HTMLElement;
  private readonly countEl: HTMLElement;
  private readonly speedEl: HTMLElement;
  private readonly exitPrompt: HTMLElement;
  private readonly racePrompt: HTMLButtonElement;
  private readonly circuitPanel: HTMLElement;
  private readonly circuitStatusEl: HTMLElement;
  private readonly circuitRecordEl: HTMLElement;
  private readonly circuitStandingsEl: HTMLElement;
  private readonly circuitStartBtn: HTMLButtonElement;
  private readonly circuitItemBtn: HTMLButtonElement;
  private readonly circuitNightBtn: HTMLButtonElement;
  private readonly circuitRainBtn: HTMLButtonElement;
  private readonly circuitResetBtn: HTMLButtonElement;
  private readonly healthFillEl: HTMLElement;
  private readonly healthTextEl: HTMLElement;
  private readonly circuitMinimap: HTMLCanvasElement;
  private readonly rearMirrorFrame: HTMLElement;
  private readonly wrongWayEl: HTMLElement;
  private readonly circuitCountdownEl: HTMLElement;
  private readonly driftBadgeEl: HTMLElement;
  private readonly sepangRig: SepangMapRig;
  private readonly rainPoints: THREE.Points;
  private readonly cars = new Map<string, MiniCarVisual>();
  private readonly hazardMeshes = new Map<string, THREE.Mesh>();
  private readonly hazardGeo = new THREE.CylinderGeometry(2.6, 2.8, 0.06, 14);
  private readonly hazardMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.15, metalness: 0.6 });
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private snapshot: GarageSnapshot | null = null;
  private inCircuit = false;
  private nightMode = false;
  private rainMode = false;
  private lastCircuitStatus = '';
  private localPlayerId = '';
  private predictedCar: GarageCarState | null = null;
  private localSteer = 0;
  private localBoosting = false;
  private localBraking = false;
  private cameraFacing = 0;
  private cameraInitialized = false;
  private cameraShakeUntil = 0;
  private lastCrashSoundAt = 0;
  private readonly tempVec = new THREE.Vector3();
  private audioCtx: AudioContext | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;

  constructor(root: HTMLElement, callbacks: GarageViewCallbacks) {
    this.root = root;
    this.labelsHost = root.querySelector<HTMLElement>('#garage-name-labels')!;
    this.zoneEl = root.querySelector<HTMLElement>('#garage-zone-name')!;
    this.countEl = root.querySelector<HTMLElement>('#garage-player-count')!;
    this.speedEl = root.querySelector<HTMLElement>('#garage-speed-value')!;
    this.exitPrompt = root.querySelector<HTMLElement>('#garage-exit-prompt')!;
    this.racePrompt = root.querySelector<HTMLButtonElement>('#garage-race-prompt')!;
    this.circuitPanel = root.querySelector<HTMLElement>('#garage-circuit-panel')!;
    this.circuitStatusEl = root.querySelector<HTMLElement>('#garage-circuit-status')!;
    this.circuitRecordEl = root.querySelector<HTMLElement>('#garage-circuit-record')!;
    this.circuitStandingsEl = root.querySelector<HTMLElement>('#garage-circuit-standings')!;
    this.circuitStartBtn = root.querySelector<HTMLButtonElement>('#garage-circuit-start')!;
    this.circuitItemBtn = root.querySelector<HTMLButtonElement>('#garage-circuit-item-btn')!;
    this.circuitNightBtn = root.querySelector<HTMLButtonElement>('#garage-circuit-night-btn')!;
    this.circuitRainBtn = root.querySelector<HTMLButtonElement>('#garage-circuit-rain-btn')!;
    this.circuitResetBtn = root.querySelector<HTMLButtonElement>('#garage-circuit-reset')!;
    this.healthFillEl = root.querySelector<HTMLElement>('#garage-health-fill')!;
    this.healthTextEl = root.querySelector<HTMLElement>('#garage-health-text')!;
    this.circuitMinimap = root.querySelector<HTMLCanvasElement>('#garage-circuit-minimap')!;
    this.rearMirrorFrame = root.querySelector<HTMLElement>('#garage-rear-mirror-frame')!;
    this.wrongWayEl = root.querySelector<HTMLElement>('#garage-wrong-way')!;
    this.circuitCountdownEl = root.querySelector<HTMLElement>('#garage-circuit-countdown')!;
    this.driftBadgeEl = root.querySelector<HTMLElement>('#garage-drift-badge')!;

    root.querySelector<HTMLButtonElement>('#garage-leave-button')!.addEventListener('click', () => callbacks.leave());
    root.querySelector<HTMLButtonElement>('#garage-color-button')!.addEventListener('click', () => callbacks.cycleColor());
    root.querySelector<HTMLButtonElement>('#garage-body-button')!.addEventListener('click', () => callbacks.cycleBody());
    root.querySelector<HTMLButtonElement>('#garage-honk-button')!.addEventListener('click', () => callbacks.honk());
    this.racePrompt.addEventListener('click', () => callbacks.enterCircuit());
    this.circuitStartBtn.addEventListener('click', () => callbacks.startCircuit());
    this.circuitItemBtn.addEventListener('click', () => callbacks.useCircuitItem());
    this.circuitNightBtn.addEventListener('click', () => this.toggleNightMode());
    this.circuitRainBtn.addEventListener('click', () => this.toggleRainMode());
    this.circuitResetBtn.addEventListener('click', () => callbacks.resetCircuit());

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.domElement.tabIndex = 0;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    root.querySelector<HTMLElement>('#garage-canvas-host')!.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color('#8ecae6');
    this.scene.fog = new THREE.Fog('#8ecae6', 95, 240);

    const hemi = new THREE.HemisphereLight('#e0f2fe', '#4d7c42', 0.9);
    this.hemiLight = hemi;
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff4d6', 1.45);
    this.sunLight = sun;
    sun.position.set(45, 70, 35);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 220;
    sun.shadow.camera.left = -95;
    sun.shadow.camera.right = 95;
    sun.shadow.camera.top = 95;
    sun.shadow.camera.bottom = -95;
    this.scene.add(sun);

    this.sepangRig = buildSepangMap();
    this.sepangRig.root.visible = true;
    this.scene.add(this.sepangRig.root);

    // Lightweight rain particle system for Wet Race mode
    const rainCount = 450;
    const rainPos = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 60;
      rainPos[i * 3 + 1] = Math.random() * 24;
      rainPos[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainMat = new THREE.PointsMaterial({ color: '#bae6fd', size: 0.25, transparent: true, opacity: 0.65 });
    this.rainPoints = new THREE.Points(rainGeo, rainMat);
    this.rainPoints.visible = false;
    this.scene.add(this.rainPoints);

    window.addEventListener('resize', this.onResize);
  }

  private readonly onResize = (): void => {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
  };

  get avatarOrbitAvailable(): boolean {
    return this.predictedCar !== null;
  }

  isNearExit(): boolean {
    return false;
  }

  isNearRaceRegister(): boolean {
    return false;
  }

  isInCircuit(): boolean {
    return this.inCircuit;
  }

  private toggleNightMode(): void {
    this.nightMode = !this.nightMode;
    this.applyLightingMode();
  }

  private toggleRainMode(): void {
    this.rainMode = !this.rainMode;
    this.rainPoints.visible = this.inCircuit && this.rainMode;
    this.circuitRainBtn.textContent = this.rainMode ? '☀️ Dry' : '🌧️ Rain';
    this.applyLightingMode();
  }

  private applyLightingMode(): void {
    const night = this.inCircuit && this.nightMode;
    const skyColor = night ? '#090f24' : this.rainMode ? '#64748b' : '#8ecae6';
    this.scene.background = new THREE.Color(skyColor);
    this.scene.fog = new THREE.Fog(skyColor, night ? 110 : 95, night ? 290 : 240);
    this.hemiLight.intensity = night ? 0.52 : this.rainMode ? 0.65 : 0.9;
    this.sunLight.intensity = night ? 0.68 : this.rainMode ? 0.85 : 1.45;
    this.sepangRig.lampHeadMat.emissiveIntensity = night ? 2.6 : 1.1;
    this.circuitNightBtn.textContent = this.nightMode ? '☀️ Day' : '🌙 Night';
  }

  enter(snapshot: GarageSnapshot, playerId: string): void {
    this.root.classList.remove('hidden');
    this.exitPrompt.classList.add('hidden');
    this.racePrompt.classList.add('hidden');
    this.circuitPanel.classList.add('hidden');
    this.circuitMinimap.classList.add('hidden');
    this.rearMirrorFrame.classList.add('hidden');
    this.wrongWayEl.classList.add('hidden');
    this.circuitCountdownEl.classList.add('hidden');
    this.localPlayerId = playerId;
    this.snapshot = null;
    this.inCircuit = false;
    this.lastCircuitStatus = '';
    this.predictedCar = null;
    this.cameraInitialized = false;
    this.avatarCamera.reset();
    this.clearCars();
    this.receive(snapshot);
    this.initAudio();
  }

  close(): void {
    this.root.classList.add('hidden');
    this.exitPrompt.classList.add('hidden');
    this.racePrompt.classList.add('hidden');
    this.circuitPanel.classList.add('hidden');
    this.circuitMinimap.classList.add('hidden');
    this.rearMirrorFrame.classList.add('hidden');
    this.wrongWayEl.classList.add('hidden');
    this.circuitCountdownEl.classList.add('hidden');
    this.snapshot = null;
    this.inCircuit = false;
    this.lastCircuitStatus = '';
    this.predictedCar = null;
    this.cameraInitialized = false;
    this.avatarCamera.reset();
    this.clearCars();
    this.stopAudio();
  }

  private initAudio(): void {
    try {
      if (!this.audioCtx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === 'suspended') void this.audioCtx.resume();
      if (!this.engineOsc) {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = 58;
        gain.gain.value = 0.018;
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start();
        this.engineOsc = osc;
        this.engineGain = gain;
      }
    } catch {
      // Ignore audio errors if blocked by browser autoplay policy
    }
  }

  private stopAudio(): void {
    try {
      this.engineOsc?.stop();
      this.engineOsc?.disconnect();
      this.engineGain?.disconnect();
    } catch {
      // Ignore
    }
    this.engineOsc = null;
    this.engineGain = null;
  }

  private playCrashSound(): void {
    if (!this.audioCtx) return;
    try {
      if (this.audioCtx.state === 'suspended') void this.audioCtx.resume();
      const now = this.audioCtx.currentTime;
      const gain = this.audioCtx.createGain();
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      gain.connect(this.audioCtx.destination);
      const osc = this.audioCtx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(115, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.16);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.18);
    } catch {
      // Ignore
    }
  }

  private playHornSound(isLocal: boolean): void {
    if (!this.audioCtx) return;
    try {
      if (this.audioCtx.state === 'suspended') void this.audioCtx.resume();
      const now = this.audioCtx.currentTime;
      const gain = this.audioCtx.createGain();
      gain.gain.setValueAtTime(isLocal ? 0.09 : 0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      gain.connect(this.audioCtx.destination);
      for (const freq of [392, 493.88]) {
        const osc = this.audioCtx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.25);
      }
    } catch {
      // Ignore
    }
  }

  receive(snapshot: GarageSnapshot): void {
    const first = this.snapshot === null;
    const circuitChanged = this.inCircuit !== snapshot.inCircuit;
    const prevCircuitStatus = this.lastCircuitStatus;
    const nextCircuitStatus = snapshot.circuitRace?.status ?? '';
    this.snapshot = snapshot;
    this.inCircuit = snapshot.inCircuit;
    this.lastCircuitStatus = nextCircuitStatus;

    this.sepangRig.root.visible = true;
    this.circuitPanel.classList.toggle('hidden', !this.inCircuit);
    this.circuitMinimap.classList.toggle('hidden', !this.inCircuit);
    this.rearMirrorFrame.classList.toggle('hidden', !this.inCircuit);
    if (!this.inCircuit) {
      this.driftBadgeEl.classList.add('hidden');
      this.wrongWayEl.classList.add('hidden');
    }
    if (circuitChanged) this.applyLightingMode();

    if (circuitChanged) {
      this.clearCars();
      this.cameraInitialized = false;
      this.avatarCamera.reset();
    }

    const snapToServerPose = first || circuitChanged
      || (this.inCircuit && nextCircuitStatus === 'countdown' && prevCircuitStatus !== 'countdown')
      || (this.inCircuit && nextCircuitStatus === 'waiting' && prevCircuitStatus === 'finished');

    const seen = new Set<string>();

    for (const player of snapshot.players) {
      seen.add(player.playerId);
      let visual = this.cars.get(player.playerId);
      if (!visual) {
        visual = this.createMiniCarVisual(player);
        this.cars.set(player.playerId, visual);
        this.scene.add(visual.group);
        this.labelsHost.appendChild(visual.label);
      }
      this.syncCarAppearance(visual, player);
      visual.targetX = player.x;
      visual.targetZ = player.z;
      visual.targetFacing = player.facing;
      visual.speed = player.speed;
      visual.steering = player.steering;
      visual.boosting = player.boosting;
      visual.hornAt = player.hornAt;

      if (player.hornAt > visual.lastPlayedHornAt && Date.now() - player.hornAt < 1200) {
        visual.lastPlayedHornAt = player.hornAt;
        this.playHornSound(player.playerId === this.localPlayerId);
      }

      if (player.playerId === this.localPlayerId) {
        if (snapToServerPose || !this.predictedCar) {
          this.predictedCar = {
            x: player.x,
            z: player.z,
            facing: player.facing,
            speed: player.speed,
            boostUntil: player.boosting ? Date.now() + 250 : 0,
          };
          visual.group.position.set(player.x, 0, player.z);
          visual.group.rotation.y = player.facing;
        } else {
          // Sync server-authoritative item effects (Nitro, Oil spin-out, Shockwave slow)
          const nowLocal = Date.now();
          if (player.boostUntil && player.boostUntil > snapshot.serverTime) {
            this.predictedCar.boostUntil = Math.max(this.predictedCar.boostUntil ?? 0, nowLocal + (player.boostUntil - snapshot.serverTime));
          }
          if (player.spinUntil && player.spinUntil > snapshot.serverTime) {
            this.predictedCar.spinUntil = Math.max(this.predictedCar.spinUntil ?? 0, nowLocal + (player.spinUntil - snapshot.serverTime));
          }
          if (player.slowUntil && player.slowUntil > snapshot.serverTime) {
            this.predictedCar.slowUntil = Math.max(this.predictedCar.slowUntil ?? 0, nowLocal + (player.slowUntil - snapshot.serverTime));
          }
          // Only snap if the server rejected a move and the car diverged significantly.
          const dist = Math.hypot(player.x - this.predictedCar.x, player.z - this.predictedCar.z);
          if (dist > 18.0) {
            this.predictedCar.x = player.x;
            this.predictedCar.z = player.z;
            this.predictedCar.facing = player.facing;
            this.predictedCar.speed = player.speed;
          }
        }
      }
    }

    for (const [id, visual] of this.cars) {
      if (!seen.has(id)) {
        this.scene.remove(visual.group);
        visual.label.remove();
        this.cars.delete(id);
      }
    }

    const count = snapshot.players.length;
    if (this.inCircuit) {
      this.countEl.textContent = `${count} ${count === 1 ? 'driver' : 'drivers'} in Sepang Circuit`;
      this.updateCircuitHud(snapshot);
    } else {
      this.countEl.textContent = `${count} ${count === 1 ? 'driver' : 'drivers'} in open world`;
      this.circuitCountdownEl.classList.add('hidden');
    }
  }

  private updateCircuitHud(snapshot: GarageSnapshot): void {
    const race = snapshot.circuitRace;
    if (!race) return;

    const selfRacer = race.racers.find((r) => r.playerId === this.localPlayerId);
    if (race.status === 'waiting') {
      this.circuitStatusEl.textContent = `Waiting on grid (${race.racers.length}/${SEPANG_CONFIG.maxRacers})`;
      this.circuitCountdownEl.classList.add('hidden');
    } else if (race.status === 'countdown') {
      const remaining = Math.max(1, Math.ceil((race.countdownEndsAt - snapshot.serverTime) / 1000));
      this.circuitStatusEl.textContent = `Starting in ${remaining}...`;
      this.circuitCountdownEl.textContent = `${remaining}`;
      this.circuitCountdownEl.classList.remove('hidden');
    } else if (race.status === 'racing') {
      const lapDisplay = selfRacer ? Math.min(race.totalLaps, selfRacer.lap + 1) : 1;
      const posDisplay = selfRacer ? `Pos ${selfRacer.rank}/${race.racers.length}` : '';
      const elapsedSec = Math.max(0, (snapshot.serverTime - race.raceStartedAt) / 1000).toFixed(1);
      this.circuitStatusEl.textContent = `Lap ${lapDisplay}/${race.totalLaps}${posDisplay ? ` · ${posDisplay}` : ''} · ${elapsedSec}s`;
      if (snapshot.serverTime - race.raceStartedAt < 1100) {
        this.circuitCountdownEl.textContent = 'GO!';
        this.circuitCountdownEl.classList.remove('hidden');
      } else {
        this.circuitCountdownEl.classList.add('hidden');
      }
    } else {
      this.circuitStatusEl.textContent = 'Race Finished! Free Roam unlocked';
      this.circuitCountdownEl.classList.add('hidden');
    }

    this.circuitStartBtn.classList.toggle('hidden', race.status !== 'waiting');
    this.circuitResetBtn.classList.toggle('hidden', race.status !== 'finished');

    if (race.fastestLap && race.trackRecord) {
      this.circuitRecordEl.textContent = `⚡ FL: ${(race.fastestLap.lapMs / 1000).toFixed(2)}s · 🏆 ${(race.trackRecord.lapMs / 1000).toFixed(2)}s (${race.trackRecord.playerName})`;
    } else if (race.trackRecord) {
      this.circuitRecordEl.textContent = `🏆 Record: ${(race.trackRecord.lapMs / 1000).toFixed(2)}s (${race.trackRecord.playerName})`;
    } else if (race.fastestLap) {
      this.circuitRecordEl.textContent = `⚡ Fastest Lap: ${(race.fastestLap.lapMs / 1000).toFixed(2)}s (${race.fastestLap.playerName})`;
    } else {
      this.circuitRecordEl.textContent = 'Drift (Space+Turn) · Pit Lane repairs!';
    }

    const itemLabels: Record<string, string> = {
      nitro: '⚡ Nitro (F)',
      oil: '🛢️ Oil Slick (F)',
      shockwave: '💥 Shockwave (F)',
      shield: '🛡️ Shield (F)',
    };
    const held = selfRacer?.heldItem ?? null;
    this.circuitItemBtn.classList.toggle('hidden', !held || race.status !== 'racing');
    if (held) this.circuitItemBtn.textContent = itemLabels[held] ?? 'Use Item (F)';

    // Sync Item Boxes visibility & Oil Slick hazards
    for (const box of race.itemBoxes) {
      const mesh = this.sepangRig.itemBoxMeshes.get(box.id);
      if (mesh) mesh.visible = box.active;
    }
    const seenHazards = new Set<string>();
    for (const h of race.hazards) {
      seenHazards.add(h.id);
      if (!this.hazardMeshes.has(h.id)) {
        const m = new THREE.Mesh(this.hazardGeo, this.hazardMat);
        m.position.set(h.x, 0.05, h.z);
        this.sepangRig.hazardsGroup.add(m);
        this.hazardMeshes.set(h.id, m);
      }
    }
    for (const [hid, mesh] of this.hazardMeshes) {
      if (!seenHazards.has(hid)) {
        this.sepangRig.hazardsGroup.remove(mesh);
        this.hazardMeshes.delete(hid);
      }
    }

    this.circuitStandingsEl.replaceChildren();
    const leaderProg = race.racers[0]?.progress ?? 0;
    for (const racer of race.racers) {
      const li = document.createElement('li');
      if (racer.playerId === this.localPlayerId) li.className = 'is-self';
      const left = document.createElement('span');
      left.textContent = `${racer.rank}. ${racer.name}`;
      const right = document.createElement('span');
      if (racer.finished && racer.finishTimeMs !== null) {
        right.textContent = `${(racer.finishTimeMs / 1000).toFixed(1)}s`;
      } else if (race.status === 'racing') {
        const gapSec = Math.max(0, (leaderProg - racer.progress) * 1.15);
        right.textContent = racer.rank === 1
          ? `L${Math.min(race.totalLaps, racer.lap + 1)}`
          : `L${Math.min(race.totalLaps, racer.lap + 1)} +${gapSec.toFixed(1)}s`;
      } else {
        right.textContent = 'Ready';
      }
      li.append(left, right);
      this.circuitStandingsEl.appendChild(li);
    }

    this.drawCircuitMinimap();
  }

  private drawCircuitMinimap(): void {
    const ctx = this.circuitMinimap.getContext('2d');
    if (!ctx) return;
    const w = this.circuitMinimap.width;
    const h = this.circuitMinimap.height;
    ctx.clearRect(0, 0, w, h);

    const { minX, maxX, minZ, maxZ } = SEPANG_CONFIG.mapBounds;
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;
    const pad = 12;
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const ox = (w - spanX * scale) / 2;
    const oz = (h - spanZ * scale) / 2;
    const toX = (x: number) => ox + (x - minX) * scale;
    const toY = (z: number) => oz + (z - minZ) * scale;

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    SEPANG_TRACK_POINTS.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
      else ctx.lineTo(toX(pt.x), toY(pt.z));
    });
    ctx.closePath();
    ctx.stroke();

    // Start/Finish marker
    const startPt = SEPANG_TRACK_POINTS[0];
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(toX(startPt.x) - 2, toY(startPt.z) - 5, 4, 10);

    for (const [id, visual] of this.cars) {
      const cx = id === this.localPlayerId && this.predictedCar ? this.predictedCar.x : visual.group.position.x;
      const cz = id === this.localPlayerId && this.predictedCar ? this.predictedCar.z : visual.group.position.z;
      ctx.beginPath();
      ctx.arc(toX(cx), toY(cz), id === this.localPlayerId ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = id === this.localPlayerId ? '#38bdf8' : visual.color;
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  drive(input: GarageCarInput, delta: number): { x: number; z: number; facing: number; speed: number; boosting: boolean; steering: number } | null {
    if (!this.predictedCar) return null;
    const now = Date.now();
    const dt = Math.min(delta, 0.05);
    this.localSteer = input.turn;
    this.localBoosting = Boolean(input.boost) || now < (this.predictedCar.boostUntil ?? 0);
    this.localBraking = Boolean(input.brake);
    if (this.inCircuit) {
      const race = this.snapshot?.circuitRace;
      const locked = race?.status === 'countdown';
      const selfRacer = race?.racers.find((r) => r.playerId === this.localPlayerId);
      const freeRoam = race?.status === 'finished' || Boolean(selfRacer?.finished);
      this.predictedCar = stepSepangCar(this.predictedCar, input, dt, now, locked, !freeRoam, this.rainMode);
      if (!locked) {
        for (const [id, visual] of this.cars) {
          if (id === this.localPlayerId) continue;
          const dx = this.predictedCar.x - visual.group.position.x;
          const dz = this.predictedCar.z - visual.group.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.001 && dist < 2.65) {
            const nx = dx / dist;
            const nz = dz / dist;
            const push = (2.65 - dist) * 0.72;
            this.predictedCar.x += nx * push;
            this.predictedCar.z += nz * push;
            const sideTorque = nx * Math.cos(this.predictedCar.facing) - nz * Math.sin(this.predictedCar.facing);
            this.predictedCar.facing = normalizeRotation(this.predictedCar.facing + sideTorque * 0.28);
            this.predictedCar.speed *= 0.74;
            this.predictedCar.carHealth = Math.max(20, (this.predictedCar.carHealth ?? 100) - 6);
            this.cameraShakeUntil = now + 240;
            if (now - this.lastCrashSoundAt > 260) {
              this.lastCrashSoundAt = now;
              this.playCrashSound();
            }
          }
        }
      }
      const health = Math.round(this.predictedCar.carHealth ?? 100);
      this.healthFillEl.style.width = `${health}%`;
      this.healthFillEl.style.backgroundColor = health > 65 ? '#10b981' : health > 35 ? '#f59e0b' : '#ef4444';
      this.healthTextEl.textContent = isInSepangPitLane(this.predictedCar.x, this.predictedCar.z) && health < 100 ? 'PIT!' : `${health}%`;
    } else {
      this.predictedCar = stepGarageCar(this.predictedCar, input, dt, now);
    }

    const local = this.cars.get(this.localPlayerId);
    if (local) {
      local.group.position.set(this.predictedCar.x, 0, this.predictedCar.z);
      local.group.rotation.y = this.predictedCar.facing;
      local.speed = this.predictedCar.speed;
      local.steering = input.turn;
      local.boosting = this.localBoosting;
    }

    if (this.engineOsc && this.engineGain && this.audioCtx) {
      const topRef = this.inCircuit ? 48 : GARAGE_CONFIG.car.maxSpeed;
      const speedRatio = Math.min(1.45, Math.abs(this.predictedCar.speed) / topRef);
      this.engineOsc.frequency.setTargetAtTime(55 + speedRatio * 105 + (this.localBoosting ? 26 : 0), this.audioCtx.currentTime, 0.05);
      this.engineGain.gain.setTargetAtTime(0.018 + speedRatio * 0.025, this.audioCtx.currentTime, 0.05);
    }

    if (this.inCircuit) {
      this.zoneEl.textContent = 'Sepang International Circuit';
      this.exitPrompt.classList.add('hidden');
      this.racePrompt.classList.add('hidden');
      const driftMs = this.predictedCar.driftMs ?? 0;
      const showDrift = driftMs > 80;
      this.driftBadgeEl.classList.toggle('hidden', !showDrift);
      if (showDrift) {
        this.driftBadgeEl.textContent = driftMs >= 1000 ? '🔥 SUPER TURBO READY!' : driftMs >= 450 ? '⚡ MINI TURBO READY!' : '💨 DRIFTING...';
      }
      const race = this.snapshot?.circuitRace;
      const selfRacer = race?.racers.find((r) => r.playerId === this.localPlayerId);
      const wrongWay = race?.status === 'racing' && !selfRacer?.finished
        && isSepangFacingWrongWay(this.predictedCar.x, this.predictedCar.z, this.predictedCar.facing, this.predictedCar.speed);
      this.wrongWayEl.classList.toggle('hidden', !wrongWay);
      this.drawCircuitMinimap();
    } else {
      this.driftBadgeEl.classList.add('hidden');
      this.zoneEl.textContent = getGarageZoneName(this.predictedCar.x, this.predictedCar.z);
      this.exitPrompt.classList.toggle('hidden', !this.isNearExit());
      const nearRace = this.isNearRaceRegister();
      this.racePrompt.classList.toggle('hidden', !nearRace);
      if (nearRace && this.snapshot) {
        const { participantCount, status } = this.snapshot.circuitSummary;
        const suffix = status === 'racing' || status === 'countdown'
          ? ` (${participantCount} racing)`
          : participantCount > 0
            ? ` (${participantCount} waiting)`
            : '';
        this.racePrompt.innerHTML = `🏁 Press <kbd>E</kbd> to enter Sepang Circuit${suffix}`;
      }
    }
    const kmh = Math.round(Math.abs(this.predictedCar.speed) * 4.2);
    this.speedEl.textContent = `${kmh}`;
    return {
      x: this.predictedCar.x,
      z: this.predictedCar.z,
      facing: this.predictedCar.facing,
      speed: this.predictedCar.speed,
      boosting: this.localBoosting,
      steering: input.turn,
    };
  }

  render(now: number, delta: number): void {
    const dt = Math.min(delta, 0.05);

    // Subtle pulse on Sepang boost pads / F1 gantry lights
    if (this.inCircuit) {
      const boostPulse = 0.9 + Math.sin(now * 0.008) * 0.45;
      for (const m of this.sepangRig.boostPadMaterials) m.emissiveIntensity = boostPulse;
      for (const boxMesh of this.sepangRig.itemBoxMeshes.values()) {
        if (boxMesh.visible) {
          boxMesh.rotation.y += dt * 2.2;
          boxMesh.position.y = 1.35 + Math.sin(now * 0.005) * 0.25;
        }
      }
      for (const fan of this.sepangRig.audience) {
        fan.root.position.y = fan.baseY + Math.abs(Math.sin(now * 0.006 + fan.phase)) * 0.45;
      }
      // Animate Giant Crocodile vs Sotong Gergasi battle beside the circuit
      const mf = this.sepangRig.monsterFight;
      const lunge = Math.sin(now * 0.0045);
      mf.buaya.position.x = -60.2 + Math.max(0, lunge) * 2.2;
      mf.buaya.position.y = 0.2 + Math.abs(Math.sin(now * 0.009)) * 0.35;
      animateCrocodileWalk(mf.buayaLegs, now, true);
      mf.sotong.position.y = 5.2 + Math.sin(now * 0.004) * 0.65;
      mf.sotong.position.x = -49.8 + Math.max(0, -lunge) * 1.4;
      mf.sotong.rotation.z = Math.sin(now * 0.005) * 0.14;
      const clashScale = 0.8 + Math.abs(Math.sin(now * 0.009)) * 0.7;
      mf.clashRing.scale.setScalar(clashScale);
      if (this.rainPoints.visible && this.predictedCar) {
        this.rainPoints.position.set(this.predictedCar.x, 0, this.predictedCar.z);
        const pos = this.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          let ry = pos.getY(i) - dt * 26;
          if (ry < 0) ry = 24;
          pos.setY(i, ry);
        }
        pos.needsUpdate = true;
      }

      const race = this.snapshot?.circuitRace;
      const lights = this.sepangRig.startLights;
      if (race?.status === 'countdown') {
        const elapsed = Math.max(0, 3000 - (race.countdownEndsAt - now));
        const litCount = Math.min(5, Math.floor((elapsed / 3000) * 5) + 1);
        lights.forEach((m, idx) => {
          m.emissive.set('#ef4444');
          m.emissiveIntensity = idx < litCount ? 2.2 : 0.08;
        });
      } else if (race?.status === 'racing' && now - race.raceStartedAt < 1200) {
        lights.forEach((m) => {
          m.emissive.set('#22c55e');
          m.emissiveIntensity = 2.0;
        });
      } else {
        lights.forEach((m) => {
          m.emissive.set('#ef4444');
          m.emissiveIntensity = 0.08;
        });
      }
    }

    for (const [id, visual] of this.cars) {
      if (id !== this.localPlayerId) {
        visual.group.position.x = THREE.MathUtils.lerp(visual.group.position.x, visual.targetX, 0.25);
        visual.group.position.z = THREE.MathUtils.lerp(visual.group.position.z, visual.targetZ, 0.25);
        const angleDelta = shortestAngleDelta(visual.group.rotation.y, visual.targetFacing);
        visual.group.rotation.y += angleDelta * 0.25;
      }

      // Spin all 4 wheels & steer front 2
      for (const wheel of visual.wheels) {
        wheel.rotation.x += visual.speed * dt * 2.8;
      }
      const steerAngle = THREE.MathUtils.clamp(visual.steering * 0.42, -0.45, 0.45);
      for (const pivot of visual.frontSteerPivots) {
        pivot.rotation.y = steerAngle;
      }

      // Body pitch/roll suspension feel
      visual.bodyGroup.rotation.z = THREE.MathUtils.lerp(
        visual.bodyGroup.rotation.z,
        THREE.MathUtils.clamp(-visual.steering * Math.abs(visual.speed) * 0.006, -0.09, 0.09),
        0.18,
      );
      visual.bodyGroup.position.y = Math.abs(visual.speed) > 0.4 ? Math.sin(now * 0.025) * 0.014 : 0;

      // Boost exhaust & brake lights
      visual.boostFlame.visible = visual.boosting && Math.abs(visual.speed) > 1.5;
      if (visual.boostFlame.visible) {
        const s = 0.85 + Math.sin(now * 0.04) * 0.25;
        visual.boostFlame.scale.set(s, s, 1 + Math.sin(now * 0.05) * 0.4);
      }
      const braking = id === this.localPlayerId ? this.localBraking : visual.speed < -0.2;
      visual.brakeLightsMaterial.emissiveIntensity = braking ? 1.8 : 0.35;

      // Horn badge
      const honking = now - visual.hornAt < 900;
      visual.hornBadge.style.display = honking ? 'block' : 'none';
    }

    // Chase camera behind the local mini car
    if (this.predictedCar) {
      const targetFacing = this.predictedCar.facing;
      if (!this.cameraInitialized) {
        this.cameraFacing = targetFacing;
        this.cameraInitialized = true;
      } else {
        this.cameraFacing += shortestAngleDelta(this.cameraFacing, targetFacing) * Math.min(1, dt * 6.5);
      }

      const camYaw = this.avatarCamera.movementHeading ?? this.cameraFacing;
      const dist = 7.4;
      const height = 3.2;

      const desiredX = this.predictedCar.x - Math.sin(camYaw) * dist;
      const desiredZ = this.predictedCar.z - Math.cos(camYaw) * dist;
      const desiredY = height;

      const shakeX = now < this.cameraShakeUntil ? (Math.sin(now * 0.09) * 0.24) : 0;
      const shakeY = now < this.cameraShakeUntil ? (Math.cos(now * 0.11) * 0.16) : 0;
      this.camera.position.set(desiredX + shakeX, desiredY + shakeY, desiredZ);
      this.camera.lookAt(this.predictedCar.x, 1.05, this.predictedCar.z);

      const fovRef = this.inCircuit ? 68 : GARAGE_CONFIG.car.boostMaxSpeed;
      const targetFov = 62 + Math.min(16, (Math.abs(this.predictedCar.speed) / fovRef) * 16);
      if (Math.abs(this.camera.fov - targetFov) > 0.1) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 0.12);
        this.camera.updateProjectionMatrix();
      }
    }

    // Project player name labels
    for (const visual of this.cars.values()) {
      this.tempVec.set(visual.group.position.x, 2.35, visual.group.position.z).project(this.camera);
      if (this.tempVec.z > 1) {
        visual.label.style.display = 'none';
      } else {
        visual.label.style.display = 'flex';
        const sx = (this.tempVec.x * 0.5 + 0.5) * innerWidth;
        const sy = (-this.tempVec.y * 0.5 + 0.5) * innerHeight;
        visual.label.style.transform = `translate(-50%, -100%) translate(${sx}px, ${sy}px)`;
      }
    }

    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, innerWidth, innerHeight);
    this.renderer.render(this.scene, this.camera);

    // Render 3D Rear-View Mirror at top-center
    if (this.inCircuit && this.predictedCar) {
      const mw = Math.min(250, Math.round(innerWidth * 0.28));
      const mh = 74;
      const mx = Math.round((innerWidth - mw) / 2);
      const my = innerHeight - 14 - mh;
      this.rearMirrorFrame.style.width = `${mw}px`;
      this.rearMirrorFrame.style.height = `${mh}px`;

      const { x, z, facing } = this.predictedCar;
      this.rearCamera.aspect = mw / mh;
      this.rearCamera.updateProjectionMatrix();
      this.rearCamera.position.set(x - Math.sin(facing) * 0.6, 1.95, z - Math.cos(facing) * 0.6);
      this.rearCamera.lookAt(x - Math.sin(facing) * 18, 1.25, z - Math.cos(facing) * 18);

      const localVisual = this.cars.get(this.localPlayerId);
      if (localVisual) localVisual.group.visible = false;
      this.renderer.setScissorTest(true);
      this.renderer.setViewport(mx, my, mw, mh);
      this.renderer.setScissor(mx, my, mw, mh);
      this.renderer.clearDepth();
      this.renderer.render(this.scene, this.rearCamera);
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, innerWidth, innerHeight);
      if (localVisual) localVisual.group.visible = true;
    }
  }

  private createMiniCarVisual(player: GaragePlayerSnapshot): MiniCarVisual {
    const group = new THREE.Group();
    const shadow = createContactShadow();
    shadow.scale.setScalar(1.35);
    group.add(shadow);

    const bodyGroup = new THREE.Group();
    group.add(bodyGroup);

    const paintHex = GARAGE_CAR_COLORS[player.carColor % GARAGE_CAR_COLORS.length] ?? '#e84a5f';
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: paintHex, roughness: 0.45, metalness: 0.15 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.85 });
    const metalMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.4, metalness: 0.5 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#93c5fd', roughness: 0.2, transparent: true, opacity: 0.72 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 });
    const headlightMat = new THREE.MeshStandardMaterial({ color: '#fffbeb', emissive: '#fde047', emissiveIntensity: 1.1 });
    const brakeLightsMaterial = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 0.35 });

    // Lower chassis & hood
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.46, 2.55), bodyMaterial);
    chassis.position.set(0, 0.5, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    bodyGroup.add(chassis);

    // Racing stripe along hood & trunk
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.48, 2.57), stripeMat);
    stripe.position.set(0, 0.51, 0);
    bodyGroup.add(stripe);

    // Open-top cabin tub + rear rollbar
    const cabinFloor = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.14, 1.05), darkMat);
    cabinFloor.position.set(0, 0.72, -0.08);
    bodyGroup.add(cabinFloor);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.46, 0.08), glassMat);
    windshield.position.set(0, 0.96, 0.46);
    windshield.rotation.x = -0.35;
    bodyGroup.add(windshield);

    const rollbar = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.44, 0.1), metalMat);
    rollbar.position.set(0, 0.95, -0.62);
    bodyGroup.add(rollbar);

    // Steering wheel
    const steeringCol = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.32, 8), darkMat);
    steeringCol.position.set(0, 0.88, 0.32);
    steeringCol.rotation.x = 0.6;
    bodyGroup.add(steeringCol);
    const steeringRim = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 6, 12), darkMat);
    steeringRim.position.set(0, 0.98, 0.22);
    steeringRim.rotation.x = 0.6;
    bodyGroup.add(steeringRim);

    // Bumpers & headlights / brake lights
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.16, 0.18), metalMat);
    frontBumper.position.set(0, 0.34, 1.3);
    bodyGroup.add(frontBumper);
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.16, 0.18), metalMat);
    rearBumper.position.set(0, 0.34, -1.3);
    bodyGroup.add(rearBumper);

    for (const lx of [-0.48, 0.48]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), headlightMat);
      hl.position.set(lx, 0.54, 1.28);
      bodyGroup.add(hl);
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.08), brakeLightsMaterial);
      bl.position.set(lx, 0.54, -1.28);
      bodyGroup.add(bl);
    }

    // Boost exhaust flame cone
    const boostFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.75, 8),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.85 }),
    );
    boostFlame.rotation.x = -Math.PI / 2;
    boostFlame.position.set(0, 0.36, -1.65);
    boostFlame.visible = false;
    bodyGroup.add(boostFlame);

    // Formula F1 Wing & Halo Kit
    const f1Kit = new THREE.Group();
    const f1Nose = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 0.85), bodyMaterial);
    f1Nose.position.set(0, 0.36, 1.55);
    const f1FrontWing = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.1, 0.42), darkMat);
    f1FrontWing.position.set(0, 0.22, 1.75);
    const f1RearWing = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.12, 0.45), darkMat);
    f1RearWing.position.set(0, 1.08, -1.32);
    const f1WingStrut = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.25), metalMat);
    f1WingStrut.position.set(0, 0.82, -1.28);
    f1Kit.add(f1Nose, f1FrontWing, f1RearWing, f1WingStrut);
    f1Kit.visible = false;
    bodyGroup.add(f1Kit);

    // GT Coupe Roof & Rear Spoiler Kit
    const gtKit = new THREE.Group();
    const gtRoof = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.38, 1.15), bodyMaterial);
    gtRoof.position.set(0, 1.24, -0.15);
    const gtSpoiler = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.1, 0.32), darkMat);
    gtSpoiler.position.set(0, 0.96, -1.22);
    gtKit.add(gtRoof, gtSpoiler);
    gtKit.visible = false;
    bodyGroup.add(gtKit);

    // 4 Wheels (front 2 inside steer pivots)
    const wheels: THREE.Group[] = [];
    const frontSteerPivots: THREE.Group[] = [];
    const tireGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 14);
    const hubGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.26, 10);

    for (const wz of [0.82, -0.82]) {
      for (const wx of [-0.76, 0.76]) {
        const steerPivot = new THREE.Group();
        steerPivot.position.set(wx, 0.32, wz);
        const wheelSpin = new THREE.Group();
        const tire = new THREE.Mesh(tireGeo, darkMat);
        tire.rotation.z = Math.PI / 2;
        tire.castShadow = true;
        const hub = new THREE.Mesh(hubGeo, metalMat);
        hub.rotation.z = Math.PI / 2;
        wheelSpin.add(tire, hub);
        steerPivot.add(wheelSpin);
        group.add(steerPivot);
        wheels.push(wheelSpin);
        if (wz > 0) frontSteerPivots.push(steerPivot);
      }
    }

    // Seated driver character avatar inside the mini car
    const character = createPlayerCharacter(player.color);
    character.root.scale.setScalar(0.82);
    character.root.position.set(0, 0.56, -0.1);
    for (const leg of character.legs) leg.rotation.x = -Math.PI * 0.42;
    for (const arm of character.arms) arm.rotation.x = -Math.PI * 0.35;
    bodyGroup.add(character.root);

    const strawHat = createHeadAccessory('straw-hat') ?? new THREE.Group();
    strawHat.visible = false;
    character.head.add(strawHat);

    const label = document.createElement('div');
    label.className = 'name-label';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = player.name;
    const hornBadge = document.createElement('span');
    hornBadge.className = 'garage-horn-badge';
    hornBadge.textContent = '📢 BEEP!';
    hornBadge.style.display = 'none';
    label.append(hornBadge, nameSpan);

    return {
      group,
      bodyGroup,
      bodyMaterial,
      brakeLightsMaterial,
      boostFlame,
      wheels,
      frontSteerPivots,
      character,
      strawHat,
      accessories: {},
      equipped: {},
      color: player.color,
      carColor: player.carColor,
      carBody: 'roadster',
      f1Kit,
      gtKit,
      label,
      hornBadge,
      targetX: player.x,
      targetZ: player.z,
      targetFacing: player.facing,
      speed: player.speed,
      steering: player.steering,
      boosting: player.boosting,
      hornAt: player.hornAt,
      lastPlayedHornAt: 0,
    };
  }

  private syncCarAppearance(visual: MiniCarVisual, player: GaragePlayerSnapshot): void {
    if (visual.carColor !== player.carColor) {
      visual.carColor = player.carColor;
      visual.bodyMaterial.color.set(GARAGE_CAR_COLORS[player.carColor % GARAGE_CAR_COLORS.length] ?? '#e84a5f');
    }
    const nextBody: SepangCarBody = player.carBody ?? 'roadster';
    if (visual.carBody !== nextBody) {
      visual.carBody = nextBody;
      visual.f1Kit.visible = nextBody === 'f1';
      visual.gtKit.visible = nextBody === 'gt';
    }
    const nextEquipped = player.equipped ?? {};
    const bodyId = nextEquipped.body ?? null;
    const headId = nextEquipped.head ?? null;

    if (visual.equipped.body !== bodyId) {
      visual.equipped.body = bodyId;
      if (visual.accessories.body) {
        visual.accessories.body.model.removeFromParent();
        delete visual.accessories.body;
      }
      const headModel = createHeadAccessory('straw-hat') ?? new THREE.Group();
      void headModel;
      applyCharacterShirt(visual.character.root, visual.color, bodyId);
      if (bodyId) {
        const model = createBodyAccessory(bodyId);
        if (model) {
          visual.character.body.add(model);
          visual.accessories.body = { id: bodyId, model };
        }
      }
    }

    if (visual.equipped.head !== headId) {
      visual.equipped.head = headId;
      if (visual.accessories.head) {
        visual.accessories.head.model.removeFromParent();
        delete visual.accessories.head;
      }
      visual.strawHat.visible = headId === 'straw-hat';
      if (headId && headId !== 'straw-hat') {
        const model = createHeadAccessory(headId);
        if (model) {
          visual.character.head.add(model);
          visual.accessories.head = { id: headId, model };
        }
      }
    }
  }

  private clearCars(): void {
    for (const visual of this.cars.values()) {
      this.scene.remove(visual.group);
      visual.label.remove();
    }
    this.cars.clear();
  }
}
