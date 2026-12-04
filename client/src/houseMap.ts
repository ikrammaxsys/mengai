import * as THREE from 'three';
import { HOUSE_ACCESS_CARD_SPOT, HOUSE_CONFIG, HOUSE_JUKEBOX_TV, HOUSE_MIDDLE_PARTITION, HOUSE_SEATS, HOUSE_TOILET_DOOR } from '../../shared/houseConfig';

export interface HouseMapRig {
  /** 0 = fully closed dividing Innovation Studio & Lab, 1 = folded open against the south wall. */
  setMiddlePartitionProgress(openProgress: number): void;
  /** 0 = locked closed across the West toilet corridor, 1 = unlocked & swung open. */
  setToiletDoorProgress(openProgress: number): void;
  /** Controls Phasmophobia-style flickering office lights during a Ghost Hunt. */
  setHauntLighting(hauntActive: boolean, lightOn: boolean): void;
  setArcadeCanvas(game: 'flappy' | 'space' | 'dino', canvas: HTMLCanvasElement | null): void;
  updateArcadeCanvas(game: 'flappy' | 'space' | 'dino'): void;
  renderArcadeAttract(time: number): void;
  getArcadeScreen(game: 'flappy' | 'space' | 'dino'): THREE.Mesh | null;
}

/**
 * Builds the vertical 3-room connected office interior map (North -> Center -> South):
 * - Room 1 (North,  z: -32..-14): Main entrance/exit door (top-left), Discovery Room, lounge, 2 horizontal desk banks, executive column
 * - Room 2 (Center, z: -14..+6):  2 long vertical desk banks, Pantry + 3 plants, bottom-right L-desk
 * - Room 3 (South,  z: +6..+24):  Top-left connecting doorway, 2 vertical desk banks, Innovation Studio, Innovation Lab
 * All workstation seats are empty office chairs so players can walk around freely.
 */
export function buildHouseMap(scene: THREE.Scene): HouseMapRig {
  scene.background = new THREE.Color('#f4f6f8');
  scene.fog = new THREE.FogExp2('#f4f6f8', 0.004);

  const flatMat = (color: string, roughness = 0.82, metalness = 0.05) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });

  const { minX, maxX, minZ, maxZ } = HOUSE_CONFIG.mapBounds;
  const mainMinX = -9; // West wall of Room 1 / Room 2 / Room 3; x: -16.5..-9 holds the 3 West side rooms & hallway
  const totalWidth = maxX - mainMinX;
  const totalDepth = maxZ - minZ;
  const centerX = (mainMinX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;
  const wallH = HOUSE_CONFIG.wallHeight;

  // Warm, realistic office lighting
  const hemi = new THREE.HemisphereLight('#fffdf8', '#9e958a', 1.3);
  scene.add(hemi);

  const dirLight = new THREE.DirectionalLight('#fffaf0', 1.25);
  dirLight.position.set(10, 24, 12);
  scene.add(dirLight);

  const ceilingLights: THREE.PointLight[] = [];
  for (const lz of [-24, -10, 2, 14]) {
    const ceilingLight = new THREE.PointLight('#fff9ef', 1.15, 24, 1.5);
    ceilingLight.position.set(0, wallH - 0.5, lz);
    scene.add(ceilingLight);
    ceilingLights.push(ceilingLight);
  }
  // Warm golden accent glow near the Pantry area (matching the warm backdrop in the real office)
  const pantryWarmLight = new THREE.PointLight('#ffcf86', 1.4, 14, 1.6);
  pantryWarmLight.position.set(5.6, wallH - 0.8, -10.5);
  scene.add(pantryWarmLight);

  // Procedural warm oak wood-plank floor texture
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 512;
  woodCanvas.height = 512;
  const wctx = woodCanvas.getContext('2d');
  if (wctx) {
    wctx.fillStyle = '#c4a47c';
    wctx.fillRect(0, 0, 512, 512);
    const plankH = 32;
    for (let row = 0; row < 512 / plankH; row++) {
      const shade = ['#c7a780', '#be9d75', '#cca983', '#b8966e'][row % 4];
      wctx.fillStyle = shade;
      wctx.fillRect(0, row * plankH, 512, plankH - 1);
      wctx.fillStyle = 'rgba(92, 68, 44, 0.22)';
      wctx.fillRect(0, (row + 1) * plankH - 1, 512, 1);
      const seamX = ((row * 137) % 420) + 40;
      wctx.fillRect(seamX, row * plankH, 2, plankH);
    }
  }
  const woodTex = new THREE.CanvasTexture(woodCanvas);
  woodTex.colorSpace = THREE.SRGBColorSpace;
  woodTex.wrapS = THREE.RepeatWrapping;
  woodTex.wrapT = THREE.RepeatWrapping;
  woodTex.repeat.set(6, 18);

  // Materials
  const floorWoodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.82, metalness: 0.04 });
  const floorBeigeMat = flatMat('#efe7dc', 0.9);
  const wallDarkMat = flatMat('#2e3338', 0.82);
  const wallWhiteMat = flatMat('#f5f6f8', 0.88);
  const baseboardMat = flatMat('#cfd6dc', 0.85);
  const ceilingMat = flatMat('#f7f8fa', 0.92);
  const ceilingPanelMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const wallLightMat = flatMat('#eef1f4', 0.88);
  const deskWhiteMat = flatMat('#f6f6f4', 0.75);
  const deskWoodMat = flatMat('#e2ba86', 0.78);
  const deskBrownMat = flatMat('#9b7f67', 0.82);
  const deskLegMat = flatMat('#3c4147', 0.55, 0.25);
  const dividerMat = flatMat('#3b4652', 0.78);
  const leatherMat = flatMat('#272a2f', 0.65);
  const seatCushionMat = flatMat('#333942', 0.78);
  const seatFrameMat = flatMat('#22262c', 0.55, 0.25);
  const monitorBezelMat = flatMat('#1b1f24', 0.45, 0.3);
  const monitorScreenMat = new THREE.MeshStandardMaterial({
    color: '#19323c',
    emissive: '#1e5e56',
    emissiveIntensity: 0.45,
    roughness: 0.2,
    metalness: 0.15,
  });
  const plantLeafMat = flatMat('#47874b', 0.88);
  const potMat = flatMat('#c9b297', 0.85);
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#c8ebf5',
    transparent: true,
    opacity: 0.34,
    roughness: 0.12,
    metalness: 0.15,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const handleMat = flatMat('#d9e0e6', 0.25, 0.75);
  const arcadeScreens = new Map<'flappy' | 'space' | 'dino', {
    material: THREE.MeshBasicMaterial;
    texture: THREE.CanvasTexture;
    defaultCanvas: HTMLCanvasElement;
    canvas: HTMLCanvasElement;
    mesh?: THREE.Mesh;
  }>();

  // Main office floor slab (warm wood plank laminate matching real office)
  const mainFloor = new THREE.Mesh(new THREE.BoxGeometry(totalWidth, 0.2, totalDepth), floorWoodMat);
  mainFloor.position.set(centerX, -0.1, centerZ);
  scene.add(mainFloor);

  // Floor & ceiling extension for the 3 West glass rooms + 2 Toilets + vertical West/Toilet hallway (x: -16.5..-9, z: -32..-2.5)
  const westWingW = mainMinX - minX;
  const westWingD = -2.5 - minZ;
  const westFloor = new THREE.Mesh(new THREE.BoxGeometry(westWingW, 0.2, westWingD), floorWoodMat);
  westFloor.position.set((minX + mainMinX) / 2, -0.1, (minZ + -2.5) / 2);
  const westCeiling = new THREE.Mesh(new THREE.BoxGeometry(westWingW + 0.4, 0.2, westWingD + 0.4), ceilingMat);
  westCeiling.position.set((minX + mainMinX) / 2, wallH + 0.1, (minZ + -2.5) / 2);
  scene.add(westFloor, westCeiling);
  for (const wz of [-29.8, -24.8, -18.0, -11.2, -5.4]) {
    const wLight = new THREE.PointLight('#fff8eb', 0.85, 14, 1.6);
    wLight.position.set(-13.8, wallH - 0.6, wz);
    scene.add(wLight);
    const wPanel = new THREE.Mesh(new THREE.CircleGeometry(0.16, 10), ceilingPanelMat);
    wPanel.rotation.x = Math.PI / 2;
    wPanel.position.set(-13.8, wallH - 0.01, wz);
    scene.add(wPanel);
  }

  // Helpers
  const addWall = (x1: number, z1: number, x2: number, z2: number, height: number = wallH, mat = wallWhiteMat) => {
    const w = Math.abs(x2 - x1);
    const d = Math.abs(z2 - z1);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 0.24), height, Math.max(d, 0.24)), mat);
    mesh.position.set((x1 + x2) / 2, height / 2, (z1 + z2) / 2);
    scene.add(mesh);
    if (mat === wallWhiteMat) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 0.28), 0.14, Math.max(d, 0.28)), baseboardMat);
      trim.position.set((x1 + x2) / 2, 0.07, (z1 + z2) / 2);
      scene.add(trim);
    }
  };

  const addFloorZone = (x1: number, z1: number, x2: number, z2: number, mat = floorBeigeMat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1, 0.03, z2 - z1), mat);
    mesh.position.set((x1 + x2) / 2, 0.015, (z1 + z2) / 2);
    scene.add(mesh);
  };

  const addFloorLabel = (text: string, x: number, z: number, width = 4.6) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#3b4046';
      ctx.font = '700 44px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, canvas.width / 2, canvas.height / 2);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(width, width * 0.25),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
    );
    plane.rotation.set(-Math.PI / 2, 0, Math.PI);
    plane.position.set(x, 0.04, z);
    scene.add(plane);
  };

  /** Empty office swivel chair (no name badge). */
  const addEmptySeat = (x: number, z: number, facing: number) => {
    const chair = new THREE.Group();
    chair.position.set(x, 0, z);
    chair.rotation.y = facing;

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.06, 6), seatFrameMat);
    base.position.y = 0.03;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.38, 6), seatFrameMat);
    stem.position.y = 0.22;
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.1, 0.5), seatCushionMat);
    cushion.position.y = 0.44;
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.09), seatCushionMat);
    backrest.position.set(0, 0.72, -0.21);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.4), seatFrameMat);
    armL.position.set(-0.26, 0.56, -0.02);
    const armR = armL.clone();
    armR.position.x = 0.26;

    chair.add(base, stem, cushion, backrest, armL, armR);
    scene.add(chair);
  };

  /** Dark leather armchair for meeting rooms, lounge, and executive guest seating. */
  const addArmchair = (x: number, z: number, facing: number) => {
    const chair = new THREE.Group();
    chair.position.set(x, 0, z);
    chair.rotation.y = facing;

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.32, 0.68), leatherMat);
    seat.position.y = 0.24;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.52, 0.18), leatherMat);
    back.position.set(0, 0.58, -0.25);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.38, 0.64), leatherMat);
    armL.position.set(-0.32, 0.44, 0);
    const armR = armL.clone();
    armR.position.x = 0.32;

    chair.add(seat, back, armL, armR);
    scene.add(chair);
  };

  const addDeskBlock = (x1: number, z1: number, x2: number, z2: number, mat = deskWhiteMat, addDividerAxis?: 'x' | 'z') => {
    const w = x2 - x1;
    const d = z2 - z1;
    const cx = (x1 + x2) / 2;
    const cz = (z1 + z2) / 2;
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), mat);
    top.position.set(cx, 0.76, cz);
    scene.add(top);

    for (const lx of [x1 + 0.12, x2 - 0.12]) {
      for (const lz of [z1 + 0.12, z2 - 0.12]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.08), deskLegMat);
        leg.position.set(lx, 0.36, lz);
        scene.add(leg);
      }
    }

    if (addDividerAxis === 'x') {
      const div = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, 0.28, 0.06), dividerMat);
      div.position.set(cx, 0.94, cz);
      scene.add(div);
    } else if (addDividerAxis === 'z') {
      const div = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, d - 0.08), dividerMat);
      div.position.set(cx, 0.94, cz);
      scene.add(div);
    }
  };

  const addPlant = (x: number, z: number, scale = 1) => {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * scale, 0.24 * scale, 0.45 * scale, 8), potMat);
    pot.position.y = 0.225 * scale;
    const foliage1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46 * scale, 0), plantLeafMat);
    foliage1.position.y = 0.72 * scale;
    const foliage2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34 * scale, 0), flatMat('#5ba15c', 0.85));
    foliage2.position.set(0.14 * scale, 1.02 * scale, -0.08 * scale);
    group.add(pot, foliage1, foliage2);
    scene.add(group);
  };

  const createGlassPanelMesh = (length: number, height: number, frameMat = wallDarkMat, frostBand = false): THREE.Group => {
    const group = new THREE.Group();
    const frameThick = 0.08;
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(length, frameThick, 0.11), frameMat);
    topRail.position.y = height - frameThick / 2;
    const bottomRail = new THREE.Mesh(new THREE.BoxGeometry(length, frameThick, 0.11), frameMat);
    bottomRail.position.y = frameThick / 2;
    const leftPost = new THREE.Mesh(new THREE.BoxGeometry(frameThick, height, 0.11), frameMat);
    leftPost.position.set(-length / 2 + frameThick / 2, height / 2, 0);
    const rightPost = leftPost.clone();
    rightPost.position.x = length / 2 - frameThick / 2;
    const pane = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.1, length - frameThick * 2), height - frameThick * 2, 0.04), glassMat);
    pane.position.y = height / 2;
    group.add(topRail, bottomRail, leftPost, rightPost, pane);
    if (frostBand) {
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.1, length - frameThick * 2), 0.16, 0.048),
        new THREE.MeshStandardMaterial({ color: '#f3f7fa', transparent: true, opacity: 0.65, roughness: 0.4 }),
      );
      band.position.y = 1.08;
      group.add(band);
    }
    return group;
  };

  const addGlassPanel = (cx: number, cz: number, length: number, height: number, rotY: number, frameMat = wallDarkMat, frostBand = false) => {
    const group = createGlassPanelMesh(length, height, frameMat, frostBand);
    group.position.set(cx, 0, cz);
    group.rotation.y = rotY;
    scene.add(group);
  };

  const addGlassWall = (x1: number, z1: number, x2: number, z2: number, height = 3.2, panels = 3, frameMat = wallDarkMat, frostBand = false) => {
    const dx = (x2 - x1) / panels;
    const dz = (z2 - z1) / panels;
    const segLen = Math.hypot(dx, dz);
    const rotY = -Math.atan2(dz, dx);
    for (let i = 0; i < panels; i++) {
      addGlassPanel(x1 + dx * (i + 0.5), z1 + dz * (i + 0.5), segLen, height, rotY, frameMat, frostBand);
    }
  };

  const addOpenGlassDoor = (
    x1: number,
    x2: number,
    z: number,
    height = 2.8,
    hingeSide: 'left' | 'right' = 'left',
    swingDir: 1 | -1 = 1,
    frameMat = wallDarkMat,
  ) => {
    const width = Math.abs(x2 - x1);
    const doorHeight = Math.min(2.55, height);

    // Side jambs + transom if wall is taller than doorHeight
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.1, height, 0.14), frameMat);
    postL.position.set(x1, height / 2, z);
    const postR = postL.clone();
    postR.position.x = x2;
    scene.add(postL, postR);
    if (height > doorHeight + 0.15) {
      const cx = (x1 + x2) / 2;
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(width, 0.08, 0.14), frameMat);
      lintel.position.set(cx, doorHeight, z);
      const topBar = lintel.clone();
      topBar.position.y = height - 0.04;
      const transom = new THREE.Mesh(new THREE.BoxGeometry(width - 0.12, height - doorHeight - 0.1, 0.04), glassMat);
      transom.position.set(cx, (height + doorHeight) / 2, z);
      scene.add(lintel, topBar, transom);
    }

    // Swung-open glass door leaf (angled into the room so players walk right through)
    const leafWidth = Math.min(1.15, width * 0.48);
    const pivot = new THREE.Group();
    const hingeX = hingeSide === 'left' ? x1 + 0.06 : x2 - 0.06;
    pivot.position.set(hingeX, 0, z);
    pivot.rotation.y = (hingeSide === 'left' ? -Math.PI * 0.42 : Math.PI * 0.42) * swingDir;

    const dir = hingeSide === 'left' ? 1 : -1;
    const leafFrameTop = new THREE.Mesh(new THREE.BoxGeometry(leafWidth, 0.07, 0.08), frameMat);
    leafFrameTop.position.set(dir * leafWidth / 2, doorHeight - 0.08, 0);
    const leafFrameBot = leafFrameTop.clone();
    leafFrameBot.position.y = 0.06;
    const leafEdge = new THREE.Mesh(new THREE.BoxGeometry(0.07, doorHeight - 0.08, 0.08), frameMat);
    leafEdge.position.set(dir * leafWidth, doorHeight / 2, 0);
    const leafPane = new THREE.Mesh(new THREE.BoxGeometry(leafWidth - 0.08, doorHeight - 0.2, 0.04), glassMat);
    leafPane.position.set(dir * leafWidth / 2, doorHeight / 2, 0);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 6), handleMat);
    handle.position.set(dir * (leafWidth - 0.16), 1.15, 0.07);
    const handleBack = handle.clone();
    handleBack.position.z = -0.07;

    pivot.add(leafFrameTop, leafFrameBot, leafEdge, leafPane, handle, handleBack);
    scene.add(pivot);
  };

  const addAccordionWall = (x1: number, z1: number, x2: number, z2: number, segments: number, frameMat = wallDarkMat, frostBand = false) => {
    const dx = (x2 - x1) / segments;
    const dz = (z2 - z1) / segments;
    const len = Math.hypot(dx, dz);
    const nx = -dz / len;
    const nz = dx / len;
    const zig = 0.24;
    for (let i = 0; i < segments; i++) {
      const sx = x1 + dx * i + (i % 2 === 0 ? 0 : nx * zig);
      const sz = z1 + dz * i + (i % 2 === 0 ? 0 : nz * zig);
      const ex = x1 + dx * (i + 1) + ((i + 1) % 2 === 0 ? 0 : nx * zig);
      const ez = z1 + dz * (i + 1) + ((i + 1) % 2 === 0 ? 0 : nz * zig);
      const segLen = Math.hypot(ex - sx, ez - sz);
      addGlassPanel((sx + ex) / 2, (sz + ez) / 2, segLen, 2.8, -Math.atan2(ez - sz, ex - sx), frameMat, frostBand);
    }
  };

  /** Creates a glowing monitoring dashboard texture for the wall-mounted TVs. */
  const createMonitorTexture = (title: string, accent: string, seed: number): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 288;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f1722';
      ctx.fillRect(0, 0, 512, 288);
      // Top status bar
      ctx.fillStyle = '#182436';
      ctx.fillRect(0, 0, 512, 38);
      ctx.fillStyle = '#e6f0fa';
      ctx.font = '700 18px system-ui, sans-serif';
      ctx.fillText(title, 16, 25);
      ctx.fillStyle = '#38d39f';
      ctx.beginPath();
      ctx.arc(440, 19, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillText('LIVE', 454, 24);

      // Metric cards
      for (let i = 0; i < 3; i++) {
        const x = 16 + i * 164;
        ctx.fillStyle = '#162233';
        ctx.fillRect(x, 52, 152, 62);
        ctx.fillStyle = '#8aa1ba';
        ctx.font = '600 12px system-ui, sans-serif';
        ctx.fillText(['UPTIME', 'LOAD', 'ALERTS'][i], x + 12, 72);
        ctx.fillStyle = i === 2 ? '#38d39f' : '#ffffff';
        ctx.font = '700 22px system-ui, sans-serif';
        const vals = ['99.98%', `${28 + ((seed * 13 + i * 7) % 45)}%`, '0'];
        ctx.fillText(vals[i], x + 12, 102);
      }

      // Graph panel
      ctx.fillStyle = '#141f2f';
      ctx.fillRect(16, 126, 480, 146);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      for (let y = 152; y <= 252; y += 25) {
        ctx.beginPath(); ctx.moveTo(24, y); ctx.lineTo(488, y); ctx.stroke();
      }
      // Line chart
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      for (let i = 0; i <= 18; i++) {
        const px = 26 + (i / 18) * 460;
        const py = 205 - Math.sin(i * 0.65 + seed) * 32 - Math.cos(i * 0.3 + seed * 2) * 18;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  };

  const addMonitoringTv = (x: number, y: number, z: number, title: string, accent: string, seed: number) => {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = -Math.PI / 2; // Mounted on East wall, facing West (-X)

    const bezel = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.84, 0.07), flatMat('#1b2026', 0.45, 0.35));
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.32, 0.74),
      new THREE.MeshBasicMaterial({ map: createMonitorTexture(title, accent, seed) }),
    );
    screen.position.z = 0.04;
    const mount = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.1), flatMat('#2a3038', 0.6));
    mount.position.z = -0.06;
    group.add(bezel, screen, mount);
    scene.add(group);
  };

  /** Sliding glass window along an East or West perimeter wall with a sunny outdoor view beyond it. */
  const addSlidingWindowX = (wallX: number, inwardSign: 1 | -1, z1: number, z2: number, sillH = 1.05, topH = 3.55) => {
    const span = z2 - z1;
    const cz = (z1 + z2) / 2;
    const winH = topH - sillH;

    // White wall below sill and above window header
    const sillWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, sillH, span), wallWhiteMat);
    sillWall.position.set(wallX, sillH / 2, cz);
    const sillBase = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, span), baseboardMat);
    sillBase.position.set(wallX, 0.07, cz);
    const topWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, wallH - topH, span), wallWhiteMat);
    topWall.position.set(wallX, topH + (wallH - topH) / 2, cz);
    const sillLedge = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.07, span), wallLightMat);
    sillLedge.position.set(wallX + inwardSign * 0.04, sillH, cz);
    scene.add(sillWall, sillBase, topWall, sillLedge);

    // Outer aluminum sliding window tracks
    const trackTop = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, span), wallDarkMat);
    trackTop.position.set(wallX, topH - 0.04, cz);
    const trackBot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, span), wallDarkMat);
    trackBot.position.set(wallX, sillH + 0.04, cz);
    const jambN = new THREE.Mesh(new THREE.BoxGeometry(0.2, winH, 0.08), wallDarkMat);
    jambN.position.set(wallX, sillH + winH / 2, z1 + 0.04);
    const jambS = jambN.clone();
    jambS.position.z = z2 - 0.04;
    scene.add(trackTop, trackBot, jambN, jambS);

    // Staggered sliding glass sashes (4 panels alternating inner/outer track)
    const sashCount = Math.max(2, Math.round(span / 2.6));
    const sashSpan = span / sashCount;
    for (let i = 0; i < sashCount; i++) {
      const sz = z1 + sashSpan * (i + 0.5);
      const trackOffset = i % 2 === 0 ? -0.04 : 0.04;
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.03, winH - 0.18, sashSpan - 0.06), glassMat);
      pane.position.set(wallX + trackOffset, sillH + winH / 2, sz);
      const stile = new THREE.Mesh(new THREE.BoxGeometry(0.07, winH - 0.08, 0.07), wallDarkMat);
      stile.position.set(wallX + trackOffset, sillH + winH / 2, z1 + sashSpan * (i + 1));
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.04), handleMat);
      latch.position.set(wallX + trackOffset + inwardSign * 0.04, sillH + winH * 0.48, z1 + sashSpan * (i + 1) - 0.08);
      scene.add(pane, stile, latch);
    }

    // Sunny outdoor sky + green trees backdrop outside the window (only visible through the glass!)
    const backdropCanvas = document.createElement('canvas');
    backdropCanvas.width = 512;
    backdropCanvas.height = 256;
    const bctx = backdropCanvas.getContext('2d');
    if (bctx) {
      const sky = bctx.createLinearGradient(0, 0, 0, 170);
      sky.addColorStop(0, '#6bb8eb');
      sky.addColorStop(1, '#c8ecfa');
      bctx.fillStyle = sky;
      bctx.fillRect(0, 0, 512, 175);
      bctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (const [cx, cy, r] of [[95, 58, 26], [122, 54, 22], [290, 48, 28], [322, 52, 22], [435, 68, 24]]) {
        bctx.beginPath(); bctx.arc(cx, cy, r, 0, Math.PI * 2); bctx.fill();
      }
      bctx.fillStyle = '#7fbf7a';
      bctx.beginPath();
      bctx.moveTo(0, 175);
      bctx.quadraticCurveTo(130, 128, 260, 165);
      bctx.quadraticCurveTo(390, 130, 512, 168);
      bctx.lineTo(512, 256);
      bctx.lineTo(0, 256);
      bctx.closePath();
      bctx.fill();
      bctx.fillStyle = '#9bd186';
      bctx.fillRect(0, 195, 512, 61);
      for (const tx of [60, 155, 240, 350, 455]) {
        bctx.fillStyle = '#6c513c';
        bctx.fillRect(tx - 5, 168, 10, 34);
        bctx.fillStyle = '#478752';
        bctx.beginPath(); bctx.arc(tx, 152, 24, 0, Math.PI * 2); bctx.fill();
      }
    }
    const viewTex = new THREE.CanvasTexture(backdropCanvas);
    viewTex.colorSpace = THREE.SRGBColorSpace;
    const viewPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(span + 0.6, winH + 0.4),
      new THREE.MeshBasicMaterial({ map: viewTex }),
    );
    viewPlane.rotation.y = inwardSign * (Math.PI / 2);
    viewPlane.position.set(wallX - inwardSign * 0.65, sillH + winH / 2, cz);
    scene.add(viewPlane);
  };

  const addEastSlidingWindow = (z1: number, z2: number, sillH = 1.05, topH = 3.55) => {
    addSlidingWindowX(maxX, -1, z1, z2, sillH, topH);
  };
  const addWestSlidingWindow = (z1: number, z2: number, sillH = 1.05, topH = 3.55) => {
    addSlidingWindowX(minX, 1, z1, z2, sillH, topH);
  };

  // ============================================================================
  // FULL-HEIGHT WHITE INTERIOR WALLS & CEILING (fully enclosed indoor office)
  // ============================================================================
  addWall(minX, minZ, maxX, minZ, wallH, wallWhiteMat); // North
  addWall(mainMinX, maxZ, maxX, maxZ, wallH, wallWhiteMat); // South
  // West perimeter: 3 West glass rooms + 2 Toilets (z: -32..-2.5), with a large back window in ROOM 4iC (z: -21.2..-12.2)
  addWall(minX, minZ, minX, -21.2, wallH, wallWhiteMat);
  addWestSlidingWindow(-21.2, -12.2);
  addWall(minX, -12.2, minX, -2.5, wallH, wallWhiteMat);
  addWall(minX, -2.5, mainMinX, -2.5, wallH, wallWhiteMat);
  addWall(mainMinX, -2.5, mainMinX, maxZ, wallH, wallWhiteMat);

  // West wall of Room 1 & Room 2 at x = -9: glass wall along Room 1, open turn-right into Room 2 (z: -13.6..-11.6), solid white wall along Toilet Hallway (z: -11.6..-2.5)
  addGlassWall(mainMinX, minZ, mainMinX, -30.4, wallH, 1);
  addGlassWall(mainMinX, -28.4, mainMinX, -27.2, wallH, 1);
  addGlassWall(mainMinX, -24.4, mainMinX, -13.6, wallH, 6);
  addWall(mainMinX, -11.6, mainMinX, -2.5, wallH, wallWhiteMat);

  // Corridor dividing wall at z = -27.5 across x: -13.2..-9.0 (matching sketch)
  addWall(-13.2, -27.5, mainMinX, -27.5, wallH, wallWhiteMat);
  const foyerTable = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.72, 12), deskWhiteMat);
  foyerTable.position.set(-11.1, 0.36, -29.6);
  scene.add(foyerTable);

  // 3 West Side Rooms (x: -17.5..-13.2): ONE straight framed glass wall at x = -13.2 aligned with the sofa & Meeting Room door!
  addWall(minX, -27.5, -13.2, -27.5, wallH, wallWhiteMat);
  addWall(minX, -22.0, -13.2, -22.0, wallH, wallWhiteMat);
  addGlassWall(-13.2, minZ, -13.2, -30.5, wallH, 1);
  addGlassWall(-13.2, -28.7, -13.2, -25.7, wallH, 2);
  addGlassWall(-13.2, -23.9, -13.2, -18.9, wallH, 3);
  addGlassWall(-13.2, -17.1, -13.2, -11.4, wallH, 3);

  // Glass doors opening inward (-X) for each of the 3 West side rooms, all aligned at x = -13.2
  for (const [dz1, dz2] of [[-30.5, -28.7], [-25.7, -23.9], [-18.9, -17.1]]) {
    const midZ = (dz1 + dz2) / 2;
    const span = dz2 - dz1;
    const doorHeight = 2.55;
    const jambN = new THREE.Mesh(new THREE.BoxGeometry(0.14, wallH, 0.1), wallDarkMat);
    jambN.position.set(-13.2, wallH / 2, dz1);
    const jambS = jambN.clone();
    jambS.position.z = dz2;
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, span), wallDarkMat);
    lintel.position.set(-13.2, doorHeight, midZ);
    const topBar = lintel.clone();
    topBar.position.y = wallH - 0.04;
    const transom = new THREE.Mesh(new THREE.BoxGeometry(0.04, wallH - doorHeight - 0.1, span - 0.12), glassMat);
    transom.position.set(-13.2, (wallH + doorHeight) / 2, midZ);
    scene.add(jambN, jambS, lintel, topBar, transom);

    // Swung-open glass door leaf angled inward into the West room
    const leafWidth = Math.min(1.1, span * 0.52);
    const pivot = new THREE.Group();
    pivot.position.set(-13.2, 0, dz1 + 0.06);
    pivot.rotation.y = -Math.PI * 0.42;
    const leafTop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, leafWidth), wallDarkMat);
    leafTop.position.set(0, doorHeight - 0.08, leafWidth / 2);
    const leafBot = leafTop.clone();
    leafBot.position.y = 0.06;
    const leafEdge = new THREE.Mesh(new THREE.BoxGeometry(0.08, doorHeight - 0.08, 0.07), wallDarkMat);
    leafEdge.position.set(0, doorHeight / 2, leafWidth);
    const leafPane = new THREE.Mesh(new THREE.BoxGeometry(0.04, doorHeight - 0.2, leafWidth - 0.08), glassMat);
    leafPane.position.set(0, doorHeight / 2, leafWidth / 2);
    const pull = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 6), handleMat);
    pull.position.set(0.07, 1.15, leafWidth - 0.16);
    const pullBack = pull.clone();
    pullBack.position.x = -0.07;
    pivot.add(leafTop, leafBot, leafEdge, leafPane, pull, pullBack);
    scene.add(pivot);
  }
  addFloorZone(minX + 0.15, minZ + 0.15, -13.35, -11.55, floorBeigeMat);

  // West Room 3 (ROOM 4iC big Meeting Room): large conference table + left-wall TV + ROOM 4iC door sign
  addDeskBlock(-18.2, -19.2, -16.2, -13.6, deskWoodMat);
  const meetingCoveLight = new THREE.PointLight('#ffe0a8', 1.1, 14, 1.4);
  meetingCoveLight.position.set(-17.2, wallH - 0.5, -16.2);
  scene.add(meetingCoveLight);
  addFloorLabel('ROOM 4iC', -17.2, -12.4, 3.2);

  // Wall-mounted TV on the left wall (z = -11.4, facing North -Z into ROOM 4iC)
  const room4icTvGroup = new THREE.Group();
  room4icTvGroup.position.set(-17.2, 2.05, -11.58);
  room4icTvGroup.rotation.y = Math.PI;
  const room4icBezel = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.32, 0.08), flatMat('#1b2026', 0.45, 0.35));
  const room4icScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 1.18),
    new THREE.MeshBasicMaterial({ map: createMonitorTexture('ROOM 4iC', '#52b8ff', 11) }),
  );
  room4icScreen.position.z = 0.045;
  const room4icBar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.07, 0.08), flatMat('#2a3038', 0.5, 0.3));
  room4icBar.position.set(0, -0.73, 0.01);
  room4icTvGroup.add(room4icBezel, room4icScreen, room4icBar);
  scene.add(room4icTvGroup);

  // "ROOM 4iC" sign above the front glass door (facing East +X into West Corridor)
  const r4SignCanvas = document.createElement('canvas');
  r4SignCanvas.width = 512;
  r4SignCanvas.height = 128;
  const r4ctx = r4SignCanvas.getContext('2d');
  if (r4ctx) {
    r4ctx.fillStyle = '#1f252d';
    r4ctx.fillRect(0, 0, 512, 128);
    r4ctx.fillStyle = '#52b8ff';
    r4ctx.fillRect(0, 114, 512, 14);
    r4ctx.fillStyle = '#f8fafc';
    r4ctx.font = '700 50px system-ui, sans-serif';
    r4ctx.textAlign = 'center';
    r4ctx.textBaseline = 'middle';
    r4ctx.fillText('ROOM 4iC', 256, 58);
  }
  const r4SignTex = new THREE.CanvasTexture(r4SignCanvas);
  r4SignTex.colorSpace = THREE.SRGBColorSpace;
  const r4DoorSign = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.38, 1.55),
    [
      new THREE.MeshBasicMaterial({ map: r4SignTex }),
      new THREE.MeshBasicMaterial({ map: r4SignTex }),
      wallDarkMat,
      wallDarkMat,
      wallDarkMat,
      wallDarkMat,
    ],
  );
  r4DoorSign.position.set(-13.12, 2.82, -18.0);
  scene.add(r4DoorSign);

  // West Room 2: Main Server Room (server racks with glowing LEDs, "NO SMOKING" sign & FM-200 green/red beacon!)
  addFloorZone(minX + 0.15, -27.35, -13.35, -22.15, flatMat('#d4dce0', 0.65));
  for (let i = 0; i < 3; i++) {
    const rz = -26.5 + i * 1.45;
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.25, 0.82), flatMat('#1b2027', 0.55, 0.35));
    rack.position.set(minX + 0.75, 1.125, rz);
    scene.add(rack);
    for (let led = 0; led < 4; led++) {
      const dot = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 0.04, 0.12),
        new THREE.MeshStandardMaterial({
          color: led % 2 === 0 ? '#38e89e' : '#52b8ff',
          emissive: led % 2 === 0 ? '#1ec97f' : '#2589e8',
          emissiveIntensity: 1.4,
        }),
      );
      dot.position.set(minX + 1.21, 0.65 + led * 0.42, rz - 0.18 + (led % 2) * 0.25);
      scene.add(dot);
    }
  }
  addFloorLabel('SERVER ROOM', -15.2, -24.8, 2.6);

  // Green + red FM-200 gas beacon high on the Server Room glass frame + "NO SMOKING" sign on the door frame
  const beaconBase = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.22), wallLightMat);
  beaconBase.position.set(-13.12, 2.78, -24.0);
  const beaconGreen = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.12, 8),
    new THREE.MeshStandardMaterial({ color: '#2ecc71', emissive: '#1ea85a', emissiveIntensity: 1.6 }),
  );
  beaconGreen.position.set(-13.06, 2.78, -23.94);
  const beaconRed = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.12, 8),
    new THREE.MeshStandardMaterial({ color: '#e74c3c', emissive: '#c0392b', emissiveIntensity: 1.2 }),
  );
  beaconRed.position.set(-13.06, 2.78, -24.06);
  const noSmokeSign = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.32, 0.26), flatMat('#ffffff', 0.7));
  noSmokeSign.position.set(-13.12, 1.48, -23.92);
  const noSmokeRing = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.014, 5, 12), flatMat('#d1342c', 0.6));
  noSmokeRing.rotation.y = Math.PI / 2;
  noSmokeRing.position.set(-13.1, 1.52, -23.92);
  scene.add(beaconBase, beaconGreen, beaconRed, noSmokeSign, noSmokeRing);

  // Wooden shoe rack tucked against the back white wall at the north end of the West corridor (z = -27.2)
  const shoeRack = new THREE.Group();
  shoeRack.position.set(-12.25, 0, -27.18);
  const shoeSideL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.62, 0.34), deskWoodMat);
  shoeSideL.position.set(-0.55, 0.31, 0);
  const shoeSideR = shoeSideL.clone();
  shoeSideR.position.x = 0.55;
  for (const sy of [0.16, 0.36, 0.56]) {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.04, 0.32), deskWoodMat);
    shelf.position.y = sy;
    shoeRack.add(shelf);
  }
  shoeRack.add(shoeSideL, shoeSideR);
  scene.add(shoeRack);

  // Centered row of bright round ceiling downlights + dome CCTV camera in the West hallway
  for (const hz of [-15.5, -18.5, -21.5, -24.5, -26.4]) {
    const hBulb = new THREE.Mesh(new THREE.CircleGeometry(0.18, 12), ceilingPanelMat);
    hBulb.rotation.x = Math.PI / 2;
    hBulb.position.set(-11.1, wallH - 0.01, hz);
    scene.add(hBulb);
  }
  const cctvBase = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.06, 10), wallLightMat);
  cctvBase.position.set(-9.3, wallH - 0.04, -22.8);
  const cctvDome = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), flatMat('#22272d', 0.3, 0.4));
  cctvDome.position.set(-9.3, wallH - 0.1, -22.8);
  scene.add(cctvBase, cctvDome);

  // Black leather 2-seater sofa tucked into the recessed lounge nook (x = -12.74, leaving the Access Door walkway clear!)
  const sofaGroup = new THREE.Group();
  sofaGroup.position.set(-12.74, 0, -12.72);
  const sofaMat = flatMat('#1f2328', 0.58);
  const sofaCushionMat = flatMat('#292e35', 0.62);
  const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 1.82), sofaMat);
  sofaBase.position.y = 0.22;
  const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58, 1.82), sofaMat);
  sofaBack.position.set(-0.25, 0.61, 0);
  const sofaArmN = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.44, 0.16), sofaMat);
  sofaArmN.position.set(0, 0.42, -0.83);
  const sofaArmS = sofaArmN.clone();
  sofaArmS.position.z = 0.83;
  const cushionN = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.1, 0.75), sofaCushionMat);
  cushionN.position.set(0.05, 0.42, -0.39);
  const cushionS = cushionN.clone();
  cushionS.position.z = 0.39;
  const redPillow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 0.3), flatMat('#d13b32', 0.85));
  redPillow.position.set(-0.08, 0.58, 0.62);
  redPillow.rotation.set(0.25, 0.2, -0.3);
  const yellowPillow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.24), flatMat('#f2c849', 0.85));
  yellowPillow.position.set(0.06, 0.54, 0.66);
  yellowPillow.rotation.set(0.2, -0.15, -0.22);
  sofaGroup.add(sofaBase, sofaBack, sofaArmN, sofaArmS, cushionN, cushionS, redPillow, yellowPillow);
  scene.add(sofaGroup);

  // Round white drum coffee table in front of the sofa (out of the main Access Door walkway)
  const coffeeDrum = new THREE.Group();
  coffeeDrum.position.set(-11.88, 0, -12.68);
  const drumBody = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.42, 16), flatMat('#f4f5f7', 0.72));
  drumBody.position.y = 0.21;
  const miniTree = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 7), flatMat('#2e6f40', 0.85));
  miniTree.position.set(-0.08, 0.53, 0.04);
  const sanitizer = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.14, 8), flatMat('#f7c6d4', 0.4));
  sanitizer.position.set(0.05, 0.49, -0.05);
  const orangeDeco = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 6), flatMat('#eb6e34', 0.7));
  orangeDeco.position.set(0.11, 0.47, 0.06);
  coffeeDrum.add(drumBody, miniTree, sanitizer, orangeDeco);
  scene.add(coffeeDrum);

  // White brochure / magazine rack against the south wall of the lounge nook (between Access Door and sofa!)
  const rackGroup = new THREE.Group();
  rackGroup.position.set(-12.15, 0, -11.62);
  const rackFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.78, 0.04), wallLightMat);
  rackFrameL.position.set(-0.22, 0.39, 0);
  rackFrameL.rotation.x = 0.28;
  const rackFrameR = rackFrameL.clone();
  rackFrameR.position.x = 0.22;
  const rackShelf1 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.06), flatMat('#e6edf5', 0.7));
  rackShelf1.position.set(0, 0.32, -0.02);
  rackShelf1.rotation.x = 0.28;
  const rackShelf2 = rackShelf1.clone();
  rackShelf2.position.set(0, 0.56, 0.04);
  rackGroup.add(rackFrameL, rackFrameR, rackShelf1, rackShelf2);
  scene.add(rackGroup);

  // Red fire alarm bell high on the white wall next to the Access Glass Door
  const bellBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.08), flatMat('#e8cf9a', 0.7));
  bellBox.position.set(-11.42, 2.72, -11.52);
  const bellDome = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), flatMat('#c9342b', 0.45));
  bellDome.position.set(-11.42, 2.72, -11.58);
  scene.add(bellBox, bellDome);

  // ============================================================================
  // VERTICAL NORTH-SOUTH TILED TOILET HALLWAY & TWO TOILETS (x: -16.5..-9.0, z: -14.0..-2.5)
  // Walking North (-Z): Toilet 2 & Toilet 1 on LEFT, white wall on RIGHT, Access Glass Door straight ahead at z = -14.0!
  // ============================================================================
  const tileCanvas = document.createElement('canvas');
  tileCanvas.width = 256;
  tileCanvas.height = 256;
  const tctx = tileCanvas.getContext('2d');
  if (tctx) {
    tctx.fillStyle = '#eef1f2';
    tctx.fillRect(0, 0, 256, 256);
    tctx.strokeStyle = '#c5cccf';
    tctx.lineWidth = 3;
    for (let i = 0; i <= 256; i += 64) {
      tctx.beginPath(); tctx.moveTo(i, 0); tctx.lineTo(i, 256); tctx.stroke();
      tctx.beginPath(); tctx.moveTo(0, i); tctx.lineTo(256, i); tctx.stroke();
    }
  }
  const tileTex = new THREE.CanvasTexture(tileCanvas);
  tileTex.colorSpace = THREE.SRGBColorSpace;
  tileTex.wrapS = THREE.RepeatWrapping;
  tileTex.wrapT = THREE.RepeatWrapping;
  tileTex.repeat.set(2, 10);
  const hallTileMat = new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.45, metalness: 0.05 });

  // Tiled floor running North-South straight into the Access Glass Door at z = -11.4
  const toiletHallFloor = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.04, 8.9), hallTileMat);
  toiletHallFloor.position.set(-10.1, 0.02, -6.95);
  scene.add(toiletHallFloor);

  // Dark hallway mats in front of Toilet 1, Toilet 2, and straight in front of the Access Glass Door
  const darkMatMesh = (mx: number, mz: number, mw: number, md: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(mw, 0.025, md), flatMat('#23272c', 0.92));
    m.position.set(mx, 0.045, mz);
    scene.add(m);
  };
  darkMatMesh(-10.65, -9.2, 0.62, 0.95);
  darkMatMesh(-10.65, -4.6, 0.62, 0.95);
  darkMatMesh(-10.1, -10.85, 1.75, 0.72);

  // Rectangular fluorescent ceiling light troffers along the North-South toilet hallway
  for (const hz of [-9.5, -6.8, -4.2]) {
    const trofferFrame = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.09, 0.34), flatMat('#cfd5da', 0.5));
    trofferFrame.position.set(-10.1, wallH - 0.05, hz);
    const trofferGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.24), ceilingPanelMat);
    trofferGlow.rotation.x = Math.PI / 2;
    trofferGlow.position.set(-10.1, wallH - 0.1, hz);
    scene.add(trofferFrame, trofferGlow);
  }

  // Upper frosted clerestory transom strips along both West & East walls of the toilet hallway
  const frostedMat = new THREE.MeshStandardMaterial({ color: '#e6eff3', transparent: true, opacity: 0.75, roughness: 0.4 });
  for (const wallX of [-11.06, -9.14]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.2, 8.6), frostedMat);
    strip.position.set(wallX, 3.4, -6.95);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 8.6), flatMat('#d4d8dc', 0.6));
    rail.position.set(wallX, 2.78, -6.95);
    scene.add(strip, rail);
  }

  // Red fire alarm box & hanging red fire extinguisher on the left wall just before the Access Glass Door
  const fireRedMat = flatMat('#c9342b', 0.55);
  const fireBox = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.36), fireRedMat);
  fireBox.position.set(-11.02, 2.05, -10.55);
  const extinguisherBody = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.52, 8), fireRedMat);
  extinguisherBody.position.set(-11.0, 1.28, -10.55);
  const extinguisherNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.12, 6), wallDarkMat);
  extinguisherNozzle.position.set(-11.0, 1.58, -10.55);
  scene.add(fireBox, extinguisherBody, extinguisherNozzle);

  // Two Toilet Rooms on the West (left when walking North toward the Access Door) side: x: -16.5..-11.2, z: -11.4..-2.5
  addFloorZone(minX + 0.15, -11.25, -11.35, -2.65, flatMat('#c8dce6', 0.7));
  addWall(minX, -11.4, -11.2, -11.4, wallH, wallWhiteMat); // North wall of Toilet 1
  addWall(minX, -6.95, -11.2, -6.95, wallH, wallWhiteMat); // Divider between Toilet 1 & Toilet 2
  addWall(-11.2, -11.4, -11.2, -10.0, wallH, wallWhiteMat);
  addWall(-11.2, -8.4, -11.2, -5.4, wallH, wallWhiteMat);
  addWall(-11.2, -3.8, -11.2, -2.5, wallH, wallWhiteMat);

  const blueTileWallMat = flatMat('#6894ba', 0.55);
  const addToiletRoomInterior = (centerZ: number, doorZ1: number, doorZ2: number, labelText: string) => {
    const midZ = (doorZ1 + doorZ2) / 2;
    const span = doorZ2 - doorZ1;
    const hdr = new THREE.Mesh(new THREE.BoxGeometry(0.26, wallH - 2.35, span), wallWhiteMat);
    hdr.position.set(-11.2, 2.35 + (wallH - 2.35) / 2, midZ);
    const frameN = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.35, 0.08), flatMat('#d4cab8', 0.7));
    frameN.position.set(-11.2, 1.175, doorZ1 + 0.04);
    const frameS = frameN.clone();
    frameS.position.z = doorZ2 - 0.04;
    const pivot = new THREE.Group();
    pivot.position.set(-11.2, 0, doorZ1 + 0.06);
    pivot.rotation.y = -Math.PI * 0.42;
    const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.25, span - 0.14), flatMat('#b89774', 0.78));
    doorLeaf.position.set(0, 1.125, (span - 0.14) / 2);
    pivot.add(doorLeaf);
    scene.add(hdr, frameN, frameS, pivot);

    const blueBack = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.4, 4.1), blueTileWallMat);
    blueBack.position.set(minX + 0.16, 1.2, centerZ);
    scene.add(blueBack);

    const porcelainMat = flatMat('#ffffff', 0.35);
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.62, 0.56), porcelainMat);
    tank.position.set(minX + 0.34, 0.72, centerZ);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.42, 10), porcelainMat);
    bowl.position.set(minX + 0.66, 0.21, centerZ);
    const seatLid = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 10), porcelainMat);
    seatLid.position.set(minX + 0.66, 0.44, centerZ);
    scene.add(tank, bowl, seatLid);

    const vanity = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.85, 0.62), deskWhiteMat);
    vanity.position.set(-13.8, 0.425, centerZ - 1.55);
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.08, 10), flatMat('#cfd8de', 0.3, 0.4));
    basin.position.set(-13.8, 0.88, centerZ - 1.55);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.95, 0.04), flatMat('#cce3ec', 0.15, 0.6));
    mirror.position.set(-13.8, 1.72, centerZ - 1.9);
    scene.add(vanity, basin, mirror);

    addFloorLabel(labelText, -13.8, centerZ + 0.9, 2.6);
  };

  addToiletRoomInterior(-9.2, -10.0, -8.4, 'TOILET 1');
  addToiletRoomInterior(-4.7, -5.4, -3.8, 'TOILET 2');

  // Security glass door straight across the North end of the Toilet Hallway (z = -14.0, x: -11.2..-9.0)
  const tDoorZ = HOUSE_TOILET_DOOR.z;
  const tDoorH = 2.55;
  const tJambW = new THREE.Mesh(new THREE.BoxGeometry(0.1, wallH, 0.14), wallDarkMat);
  tJambW.position.set(-11.16, wallH / 2, tDoorZ);
  const tJambE = tJambW.clone();
  tJambE.position.x = -9.04;
  const tLintel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.14), wallDarkMat);
  tLintel.position.set(-10.1, tDoorH, tDoorZ);
  const tTransom = new THREE.Mesh(new THREE.BoxGeometry(2.08, wallH - tDoorH - 0.08, 0.04), glassMat);
  tTransom.position.set(-10.1, (wallH + tDoorH) / 2, tDoorZ);
  scene.add(tJambW, tJambE, tLintel, tTransom);

  // Hinged security glass door leaf (swings open into the toilet hallway when unlocked)
  const toiletDoorPivot = new THREE.Group();
  toiletDoorPivot.position.set(-11.12, 0, tDoorZ);
  const tLeafW = 2.02;
  const tLeafTop = new THREE.Mesh(new THREE.BoxGeometry(tLeafW, 0.07, 0.08), wallDarkMat);
  tLeafTop.position.set(tLeafW / 2, tDoorH - 0.08, 0);
  const tLeafBot = tLeafTop.clone();
  tLeafBot.position.y = 0.06;
  const tLeafEdge = new THREE.Mesh(new THREE.BoxGeometry(0.07, tDoorH - 0.08, 0.08), wallDarkMat);
  tLeafEdge.position.set(tLeafW, tDoorH / 2, 0);
  const tLeafPane = new THREE.Mesh(new THREE.BoxGeometry(tLeafW - 0.08, tDoorH - 0.2, 0.04), glassMat);
  tLeafPane.position.set(tLeafW / 2, tDoorH / 2, 0);
  const tPull = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 6), handleMat);
  tPull.position.set(tLeafW - 0.18, 1.15, 0.07);
  const tPullBack = tPull.clone();
  tPullBack.position.z = -0.07;

  // Blue horizontal "PULL" safety stripe across the glass access door (matching photo!)
  const pullCanvas = document.createElement('canvas');
  pullCanvas.width = 256;
  pullCanvas.height = 48;
  const pctx = pullCanvas.getContext('2d');
  if (pctx) {
    pctx.fillStyle = '#1d3c9c';
    pctx.fillRect(0, 0, 256, 48);
    pctx.fillStyle = '#ffffff';
    pctx.font = '700 26px system-ui, sans-serif';
    pctx.textAlign = 'center';
    pctx.textBaseline = 'middle';
    pctx.fillText('PULL', 128, 25);
  }
  const pullTex = new THREE.CanvasTexture(pullCanvas);
  pullTex.colorSpace = THREE.SRGBColorSpace;
  const pullBand = new THREE.Mesh(
    new THREE.BoxGeometry(tLeafW - 0.1, 0.15, 0.055),
    new THREE.MeshBasicMaterial({ map: pullTex }),
  );
  pullBand.position.set(tLeafW / 2, 1.08, 0);

  toiletDoorPivot.add(tLeafTop, tLeafBot, tLeafEdge, tLeafPane, tPull, tPullBack, pullBand);
  scene.add(toiletDoorPivot);

  // RFID Access Card Reader boxes on both sides of the toilet security door
  const rfidLedMat = new THREE.MeshStandardMaterial({
    color: '#ff4b4b',
    emissive: '#ff2e2e',
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });
  const addRfidReader = (rx: number, ry: number, rz: number, rotY = 0, ledMaterial = rfidLedMat) => {
    const reader = new THREE.Group();
    reader.position.set(rx, ry, rz);
    reader.rotation.y = rotY;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.06), flatMat('#1b2026', 0.4));
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.07), ledMaterial);
    led.position.y = 0.06;
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.065), flatMat('#2e3742', 0.5));
    pad.position.y = -0.03;
    reader.add(box, led, pad);
    scene.add(reader);
  };
  addRfidReader(-9.12, 1.25, tDoorZ - 0.18, Math.PI);
  addRfidReader(-9.12, 1.25, tDoorZ + 0.18, 0);

  const setToiletDoorProgress = (openProgress: number): void => {
    const p = Math.max(0, Math.min(1, openProgress));
    toiletDoorPivot.rotation.y = -p * Math.PI * 0.46;
    const unlocked = p > 0.15;
    rfidLedMat.color.set(unlocked ? '#38e89e' : '#ff4b4b');
    rfidLedMat.emissive.set(unlocked ? '#1ec97f' : '#ff2e2e');
  };
  setToiletDoorProgress(0);

  // Staff Access Card pickup station right beside the main entrance
  const cardSpot = HOUSE_ACCESS_CARD_SPOT;
  const cardStand = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.88, 0.55), deskWhiteMat);
  cardStand.position.set(cardSpot.x, 0.44, cardSpot.z);
  const cardTray = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.34), flatMat('#2c343e', 0.5));
  cardTray.position.set(cardSpot.x, 0.9, cardSpot.z);
  const accessCardMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.025, 0.14),
    new THREE.MeshStandardMaterial({ color: '#45b6fe', emissive: '#1e88e5', emissiveIntensity: 0.75, roughness: 0.25 }),
  );
  accessCardMesh.position.set(cardSpot.x - 0.05, 0.94, cardSpot.z);
  accessCardMesh.rotation.y = 0.22;
  const accessCardMesh2 = accessCardMesh.clone();
  accessCardMesh2.position.set(cardSpot.x + 0.08, 0.94, cardSpot.z + 0.03);
  accessCardMesh2.rotation.y = -0.18;
  scene.add(cardStand, cardTray, accessCardMesh, accessCardMesh2);
  addFloorLabel('ACCESS CARD', cardSpot.x, cardSpot.z + 0.85, 2.4);

  // East wall with sliding windows to see outside + white wall behind the 3 monitoring TVs
  addWall(maxX, minZ, maxX, -30.8, wallH, wallWhiteMat);
  addEastSlidingWindow(-30.8, -14.8);
  addWall(maxX, -14.8, maxX, -13.2, wallH, wallWhiteMat);
  addEastSlidingWindow(-13.2, -1.6);
  addWall(maxX, -1.6, maxX, 5.4, wallH, wallWhiteMat);
  addEastSlidingWindow(5.4, 15.2);
  addWall(maxX, 15.2, maxX, 16.2, wallH, wallWhiteMat);
  addEastSlidingWindow(16.2, 23.2);
  addWall(maxX, 23.2, maxX, maxZ, wallH, wallWhiteMat);

  // 3 wall-mounted monitoring TVs in front of the 3 L-desk chairs
  addMonitoringTv(maxX - 0.14, 2.25, 0.55, 'SYSTEM MONITOR 01', '#38d39f', 1);
  addMonitoringTv(maxX - 0.14, 2.25, 2.15, 'NETWORK STATUS 02', '#52b8ff', 2);
  addMonitoringTv(maxX - 0.14, 2.25, 3.75, 'LIVE METRICS 03', '#f5b856', 3);

  // Ceiling slab + long recessed linear LED strip lights & round downlights (matching real office)
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(totalWidth + 0.4, 0.2, totalDepth + 0.4), ceilingMat);
  ceiling.position.set(centerX, wallH + 0.1, centerZ);
  scene.add(ceiling);
  for (let lz = -29; lz <= 21; lz += 4.5) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 0.22), ceilingPanelMat);
    strip.rotation.x = Math.PI / 2;
    strip.position.set(0, wallH - 0.01, lz);
    scene.add(strip);
    for (const dx of [-6.2, -2.0, 2.0, 6.2]) {
      const downlight = new THREE.Mesh(new THREE.CircleGeometry(0.14, 10), ceilingPanelMat);
      downlight.rotation.x = Math.PI / 2;
      downlight.position.set(dx, wallH - 0.01, lz + 2.25);
      scene.add(downlight);
    }
  }

  // Hanging ceiling sign: "TMS Innovation Experience Zone / Explore -> Collaboration -> Build"
  const addHangingSign = (x: number, z: number) => {
    const signGroup = new THREE.Group();
    signGroup.position.set(x, wallH - 0.95, z);
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 512;
    signCanvas.height = 144;
    const sctx = signCanvas.getContext('2d');
    if (sctx) {
      sctx.fillStyle = '#f6e7c1';
      sctx.fillRect(0, 0, 512, 144);
      sctx.fillStyle = '#2d333a';
      sctx.fillRect(0, 0, 512, 10);
      sctx.fillStyle = '#2b3036';
      sctx.font = '700 28px system-ui, sans-serif';
      sctx.fillText('TMS Innovation Experience Zone', 24, 64);
      sctx.fillStyle = '#5a4d36';
      sctx.font = '600 21px system-ui, sans-serif';
      sctx.fillText('Explore  →  Collaboration  →  Build', 24, 106);
      // Cute robot icon on right
      sctx.fillStyle = '#2b3036';
      sctx.beginPath(); sctx.roundRect(438, 42, 46, 38, 8); sctx.fill();
      sctx.fillStyle = '#f6e7c1';
      sctx.beginPath(); sctx.arc(452, 60, 5, 0, Math.PI * 2); sctx.arc(470, 60, 5, 0, Math.PI * 2); sctx.fill();
    }
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.92, 0.08),
      [wallDarkMat, wallDarkMat, wallDarkMat, wallDarkMat, new THREE.MeshBasicMaterial({ map: signTex }), new THREE.MeshBasicMaterial({ map: signTex })],
    );
    const rodL = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.95, 6), wallDarkMat);
    rodL.position.set(-1.2, 0.65, 0);
    const rodR = rodL.clone();
    rodR.position.x = 1.2;
    signGroup.add(signBoard, rodL, rodR);
    scene.add(signGroup);
  };
  addHangingSign(-0.6, 11.2);

  // Tall 3-row grey/steel-blue/navy lockers right after the KELUAR exit door (z: 4.9..7.1)
  const tallLockerColors = ['#9aa4b0', '#5a82a6', '#1f3a60', '#7ea6c4'];
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 3; row++) {
      const color = tallLockerColors[(col + row) % tallLockerColors.length];
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.68, 0.51), flatMat(color, 0.62));
      door.position.set(mainMinX + 0.35, 0.14 + row * 0.71 + 0.34, 6.85 - col * 0.54);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.04, 0.12), wallDarkMat);
      slot.position.set(mainMinX + 0.58, 0.14 + row * 0.71 + 0.42, 6.85 - col * 0.54);
      scene.add(door, slot);
    }
  }

  // White structural pillar separating the tall lockers from the TEAMWORK bay
  const westPillar = new THREE.Mesh(new THREE.BoxGeometry(0.56, wallH, 0.34), wallWhiteMat);
  westPillar.position.set(mainMinX + 0.34, wallH / 2, 4.65);
  scene.add(westPillar);

  // Lower navy/steel-blue/white checkered lockers + "TEAMWORK makes the dream work" (z: 0.4..4.2)
  const lockerColors = ['#1f3a60', '#7ea6c4', '#eef2f6'];
  const lockerW = 0.52;
  const lockerH = 0.56;
  for (let col = 0; col < 7; col++) {
    for (let row = 0; row < 3; row++) {
      const color = lockerColors[(col + row) % lockerColors.length];
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.42, lockerH - 0.03, lockerW - 0.03), flatMat(color, 0.65));
      door.position.set(mainMinX + 0.34, 0.12 + row * lockerH + lockerH / 2, 4.05 - col * lockerW);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.04, 0.12), wallDarkMat);
      slot.position.set(mainMinX + 0.56, 0.12 + row * lockerH + lockerH * 0.62, 4.05 - col * lockerW);
      scene.add(door, slot);
    }
  }
  // Wall lettering above the checkered lockers
  const quoteCanvas = document.createElement('canvas');
  quoteCanvas.width = 768;
  quoteCanvas.height = 192;
  const qctx = quoteCanvas.getContext('2d');
  if (qctx) {
    qctx.clearRect(0, 0, 768, 192);
    qctx.fillStyle = '#5a626b';
    qctx.font = '700 66px system-ui, sans-serif';
    qctx.fillText('T E A M W O R K', 20, 78);
    qctx.fillStyle = '#8b939c';
    qctx.font = '500 44px system-ui, sans-serif';
    qctx.fillText('makes the dream work', 24, 146);
  }
  const quoteTex = new THREE.CanvasTexture(quoteCanvas);
  quoteTex.colorSpace = THREE.SRGBColorSpace;
  const quotePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 1.05),
    new THREE.MeshBasicMaterial({ map: quoteTex, transparent: true, depthWrite: false }),
  );
  quotePlane.rotation.y = Math.PI / 2;
  quotePlane.position.set(mainMinX + 0.16, 2.75, 2.35);
  scene.add(quotePlane);

  // Glossy white storage cabinets continuing North along the Room 2 West wall (z: -6.4..-0.3)
  for (let i = 0; i < 7; i++) {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.46, 2.45, 0.88), flatMat('#f2f4f7', 0.45));
    cab.position.set(mainMinX + 0.36, 1.225, -0.45 - i * 0.92);
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.02, 2.4, 0.02), baseboardMat);
    seam.position.set(mainMinX + 0.6, 1.225, -0.45 - i * 0.92);
    scene.add(cab, seam);
  }

  // Wall-mounted whiteboard between the white cabinets and the golden alcove (z: -10.8..-7.5)
  const r2WbFrame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.38, 2.8), flatMat('#48505a', 0.5, 0.3));
  r2WbFrame.position.set(mainMinX + 0.15, 1.85, -9.0);
  const r2WbSurface = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.26, 2.66), flatMat('#f8fafc', 0.3));
  r2WbSurface.position.set(mainMinX + 0.18, 1.85, -9.0);
  scene.add(r2WbFrame, r2WbSurface);

  // Room 3 West wall (left side, matching real office photos from Innovation Lab corner going North):
  // 1) Tall light-oak wood slat cabinet with "Innovation Hub BUILD" recessed niche (z: 13.5..15.5)
  const oakMat = flatMat('#c9b296', 0.72);
  const oakDarkMat = flatMat('#b39a7d', 0.75);
  const cabCharcoalMat = flatMat('#23272e', 0.55);
  const woodCabGroup = new THREE.Group();
  woodCabGroup.position.set(mainMinX + 0.34, 0, 14.5);
  const wcHeader = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 2.02), cabCharcoalMat);
  wcHeader.position.set(0, wallH - 0.17, 0);
  const wcPlinth = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 2.02), cabCharcoalMat);
  wcPlinth.position.set(0, 0.08, 0);
  // Left cabinet bay with upper doors, middle niche, and lower doors
  const wcUpper = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.48, 1.24), oakMat);
  wcUpper.position.set(0, 2.72, 0.38);
  const wcLower = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.06, 1.24), oakMat);
  wcLower.position.set(0, 0.69, 0.38);
  const wcNicheBack = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.76, 1.24), oakDarkMat);
  wcNicheBack.position.set(-0.16, 1.6, 0.38);
  const wcNicheL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.76, 0.06), oakMat);
  wcNicheL.position.set(0, 1.6, 0.97);
  const wcNicheR = wcNicheL.clone();
  wcNicheR.position.z = -0.21;
  // "Innovation Hub BUILD" plaque inside the niche
  const hubCanvas = document.createElement('canvas');
  hubCanvas.width = 384;
  hubCanvas.height = 128;
  const hctx = hubCanvas.getContext('2d');
  if (hctx) {
    hctx.fillStyle = '#d8dee6';
    hctx.fillRect(16, 24, 352, 52);
    hctx.fillStyle = '#334155';
    hctx.font = '700 30px system-ui, sans-serif';
    hctx.textAlign = 'center';
    hctx.fillText('Innovation Hub', 192, 60);
    hctx.fillStyle = '#cbd5e1';
    hctx.fillRect(110, 82, 164, 30);
    hctx.fillStyle = '#1e293b';
    hctx.font = '700 20px system-ui, sans-serif';
    hctx.fillText('BUILD', 192, 104);
  }
  const hubTex = new THREE.CanvasTexture(hubCanvas);
  hubTex.colorSpace = THREE.SRGBColorSpace;
  const hubPlaque = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.28), new THREE.MeshBasicMaterial({ map: hubTex }));
  hubPlaque.rotation.y = Math.PI / 2;
  hubPlaque.position.set(0.06, 1.48, 0.38);
  woodCabGroup.add(wcHeader, wcPlinth, wcUpper, wcLower, wcNicheBack, wcNicheL, wcNicheR, hubPlaque);
  // Right wood-slat panel section
  const wcSlatBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, wallH - 0.5, 0.76), oakDarkMat);
  wcSlatBack.position.set(-0.02, 1.81, -0.62);
  woodCabGroup.add(wcSlatBack);
  for (let s = 0; s < 7; s++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.05, wallH - 0.5, 0.065), oakMat);
    slat.position.set(0.21, 1.81, -0.94 + s * 0.105);
    woodCabGroup.add(slat);
  }
  scene.add(woodCabGroup);

  // 2) Grey 2x2 metal lockers right next to the wood cabinet (z: 12.1..13.35)
  const greyLockerMat = flatMat('#cfd5db', 0.58, 0.2);
  for (let col = 0; col < 2; col++) {
    for (let row = 0; row < 2; row++) {
      const lx = mainMinX + 0.32;
      const ly = 0.62 + row * 1.04;
      const lz = 13.05 - col * 0.62;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.98, 0.58), greyLockerMat);
      box.position.set(lx, ly, lz);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.04), wallDarkMat);
      handle.position.set(lx + 0.22, ly - 0.08, lz + 0.2);
      scene.add(box, handle);
    }
  }

  // 3) 2x2 quad monitors on the white paneled wall (z: 9.8..11.8)
  const quadScreenTex = createMonitorTexture('12:06  LIVE', '#38d39f', 8);
  for (let col = 0; col < 2; col++) {
    for (let row = 0; row < 2; row++) {
      const mx = mainMinX + 0.17;
      const my = 1.62 + row * 0.64;
      const mz = 11.3 - col * 0.96;
      const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.58, 0.9), flatMat('#181c22', 0.45, 0.3));
      bezel.position.set(mx, my, mz);
      const isActive = row === 0 && col === 0;
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.84, 0.52),
        isActive
          ? new THREE.MeshBasicMaterial({ map: quadScreenTex })
          : flatMat('#12151a', 0.25, 0.1),
      );
      screen.rotation.y = Math.PI / 2;
      screen.position.set(mx + 0.03, my, mz);
      scene.add(bezel, screen);
    }
  }

  // 4) White fire exit door with 2 glass panes + glowing green "KELUAR" sign above it (z: 7.5..9.1)
  const exitDoorZ = 8.3;
  const exitDoorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.38, 1.38), flatMat('#ebe9e2', 0.65));
  exitDoorFrame.position.set(mainMinX + 0.15, 1.19, exitDoorZ);
  scene.add(exitDoorFrame);
  for (const pz of [exitDoorZ - 0.3, exitDoorZ + 0.3]) {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.56, 0.38), glassMat);
    pane.position.set(mainMinX + 0.19, 1.68, pz);
    scene.add(pane);
  }
  const keluarCanvas = document.createElement('canvas');
  keluarCanvas.width = 256;
  keluarCanvas.height = 96;
  const kctx = keluarCanvas.getContext('2d');
  if (kctx) {
    kctx.fillStyle = '#18c958';
    kctx.fillRect(0, 0, 256, 96);
    kctx.fillStyle = '#ffffff';
    kctx.font = '800 44px system-ui, sans-serif';
    kctx.textAlign = 'center';
    kctx.textBaseline = 'middle';
    kctx.fillText('KELUAR', 128, 48);
  }
  const keluarTex = new THREE.CanvasTexture(keluarCanvas);
  keluarTex.colorSpace = THREE.SRGBColorSpace;
  const keluarSign = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.24, 0.68),
    [
      new THREE.MeshBasicMaterial({ map: keluarTex }),
      flatMat('#149944', 0.4),
      flatMat('#149944', 0.4),
      flatMat('#149944', 0.4),
      flatMat('#149944', 0.4),
      flatMat('#149944', 0.4),
    ],
  );
  keluarSign.position.set(mainMinX + 0.19, 2.66, exitDoorZ);
  scene.add(keluarSign);

  // Room 1 <-> Room 2 divider at z = -14:
  // - West side (x: -9..-4.5): warm golden-lit alcove wall + wall-mounted TV facing Room 2
  // - Center (x: -4.5..+0.5): black-framed glass partition wall looking into Room 1
  // - East-center (x: +0.5..+4.3): open hallway into Room 1
  // - East (x: +4.3..+9): white wall behind the Pantry
  addWall(mainMinX, -14, -4.5, -14, wallH, flatMat('#f2d2a7', 0.85));
  const alcoveLight = new THREE.PointLight('#ffca7a', 1.4, 10, 1.6);
  alcoveLight.position.set(-6.7, wallH - 0.7, -12.8);
  scene.add(alcoveLight);
  // Wall-mounted TV on the warm alcove wall facing South (+Z) into Room 2
  const alcoveTv = new THREE.Group();
  alcoveTv.position.set(-6.7, 2.05, -13.82);
  const alcoveBezel = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.02, 0.08), flatMat('#1b2026', 0.45, 0.35));
  const alcoveScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.63, 0.9),
    new THREE.MeshBasicMaterial({ map: createMonitorTexture('TMS DASHBOARD', '#52b8ff', 7) }),
  );
  alcoveScreen.position.z = 0.045;
  alcoveTv.add(alcoveBezel, alcoveScreen);
  scene.add(alcoveTv);

  addGlassWall(-4.5, -14, 0.5, -14, wallH, 3);
  addWall(4.3, -14, maxX, -14, wallH, wallWhiteMat);

  // ============================================================================
  // ROOM 1 (NORTH, z: -32..-14) — Main Door, Discovery Room, Lounge, Desks
  // ============================================================================
  // Discovery Room (x: -4.2..+1.8, z: -31.8..-26.4) — white left wall, glass front/door & right wall
  addFloorZone(-4.2, -31.8, 1.8, -26.4, floorBeigeMat);
  addFloorLabel('DISCOVERY ROOM', -1.2, -30.7, 4.2);
  addWall(-4.2, -31.8, -4.2, -26.4, wallH, wallWhiteMat);
  addGlassWall(1.8, -31.8, 1.8, -26.4, wallH, 3);
  addGlassWall(-4.2, -26.4, -2.6, -26.4, wallH, 1);
  addOpenGlassDoor(-2.6, -0.6, -26.4, wallH, 'left', -1);
  addGlassWall(-0.6, -26.4, 1.8, -26.4, wallH, 2);

  // Discovery Room round table
  const discTable = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.98, 0.08, 16), deskWhiteMat);
  discTable.position.set(-1.2, 0.74, -28.8);
  const discPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.32, 0.72, 10), deskLegMat);
  discPedestal.position.set(-1.2, 0.36, -28.8);
  scene.add(discTable, discPedestal);

  // Discovery Room wall-mounted TV on the north back wall (facing +Z into the room)
  const discTvGroup = new THREE.Group();
  discTvGroup.position.set(-1.2, 2.05, minZ + 0.16);
  const discTvBezel = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.24, 0.07), flatMat('#1b2026', 0.45, 0.35));
  const discTvScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(2.02, 1.12),
    new THREE.MeshBasicMaterial({ map: createMonitorTexture('DISCOVERY ROOM', '#52b8ff', 6) }),
  );
  discTvScreen.position.z = 0.04;
  const discTvBar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.07, 0.08), flatMat('#2a3038', 0.5, 0.3));
  discTvBar.position.set(0, -0.69, 0.01);
  discTvGroup.add(discTvBezel, discTvScreen, discTvBar);
  scene.add(discTvGroup);

  // Discovery Room whiteboard on the left wall (x = -4.2, facing +X into the room)
  const discWbGroup = new THREE.Group();
  discWbGroup.position.set(-4.06, 1.85, -29.0);
  discWbGroup.rotation.y = Math.PI / 2;
  const discWbFrame = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.45, 0.05), flatMat('#3c434d', 0.5, 0.3));
  const discWbCanvas = document.createElement('canvas');
  discWbCanvas.width = 512;
  discWbCanvas.height = 256;
  const dwctx = discWbCanvas.getContext('2d');
  if (dwctx) {
    dwctx.fillStyle = '#f8fafc';
    dwctx.fillRect(0, 0, 512, 256);
    dwctx.strokeStyle = '#3b82f6';
    dwctx.lineWidth = 4;
    dwctx.strokeRect(36, 40, 128, 72);
    dwctx.strokeRect(216, 40, 128, 72);
    dwctx.strokeStyle = '#10b981';
    dwctx.beginPath();
    dwctx.moveTo(164, 76);
    dwctx.lineTo(216, 76);
    dwctx.moveTo(280, 112);
    dwctx.lineTo(280, 160);
    dwctx.stroke();
    dwctx.strokeStyle = '#ef4444';
    dwctx.beginPath();
    dwctx.arc(420, 96, 42, 0, Math.PI * 2);
    dwctx.stroke();
    dwctx.fillStyle = '#475569';
    dwctx.font = '700 22px system-ui, sans-serif';
    dwctx.fillText('DISCOVERY SPRINT', 42, 168);
    dwctx.fillStyle = '#94a3b8';
    dwctx.fillRect(42, 186, 190, 6);
    dwctx.fillRect(42, 204, 150, 6);
  }
  const discWbTex = new THREE.CanvasTexture(discWbCanvas);
  discWbTex.colorSpace = THREE.SRGBColorSpace;
  const discWbSurface = new THREE.Mesh(
    new THREE.PlaneGeometry(2.56, 1.32),
    new THREE.MeshStandardMaterial({ map: discWbTex, roughness: 0.35 }),
  );
  discWbSurface.position.z = 0.028;
  const discWbTray = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.04, 0.09), flatMat('#8b95a2', 0.45, 0.4));
  discWbTray.position.set(0, -0.74, 0.055);
  discWbGroup.add(discWbFrame, discWbSurface, discWbTray);
  for (const [mx, mc] of [[-0.22, '#2563eb'], [-0.04, '#dc2626'], [0.14, '#16a34a']] as const) {
    const marker = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 6), flatMat(mc, 0.5));
    marker.rotation.z = Math.PI / 2;
    marker.position.set(mx, -0.705, 0.075);
    discWbGroup.add(marker);
  }
  scene.add(discWbGroup);

  // "DISCOVERY ROOM" sign above the front glass door (facing +Z toward Room 1)
  const discSignCanvas = document.createElement('canvas');
  discSignCanvas.width = 512;
  discSignCanvas.height = 128;
  const dsctx = discSignCanvas.getContext('2d');
  if (dsctx) {
    dsctx.fillStyle = '#1f252d';
    dsctx.fillRect(0, 0, 512, 128);
    dsctx.fillStyle = '#52b8ff';
    dsctx.fillRect(0, 114, 512, 14);
    dsctx.fillStyle = '#f8fafc';
    dsctx.font = '700 44px system-ui, sans-serif';
    dsctx.textAlign = 'center';
    dsctx.textBaseline = 'middle';
    dsctx.fillText('DISCOVERY ROOM', 256, 58);
  }
  const discSignTex = new THREE.CanvasTexture(discSignCanvas);
  discSignTex.colorSpace = THREE.SRGBColorSpace;
  const discDoorSign = new THREE.Mesh(
    new THREE.BoxGeometry(1.65, 0.38, 0.06),
    [
      wallDarkMat,
      wallDarkMat,
      wallDarkMat,
      wallDarkMat,
      new THREE.MeshBasicMaterial({ map: discSignTex }),
      new THREE.MeshBasicMaterial({ map: discSignTex }),
    ],
  );
  discDoorSign.position.set(-1.6, 2.82, -26.32);
  scene.add(discDoorSign);

  // Lounge area right of Discovery Room
  const coffeeTable = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.42, 1.3), deskWhiteMat);
  coffeeTable.position.set(3.1, 0.21, -28.7);
  scene.add(coffeeTable);
  addPlant(3.1, -28.7, 0.42);
  const planterBox = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.65, 0.8), deskWoodMat);
  planterBox.position.set(4.3, 0.325, -30.2);
  scene.add(planterBox);
  addPlant(4.3, -30.2, 0.68);

  // Room 1 Middle workstation bank (5-wide, brown L-cap on left)
  addDeskBlock(-6.6, -23.0, -4.9, -21.4, deskBrownMat);
  addDeskBlock(-4.9, -23.0, 2.6, -21.4, deskWhiteMat, 'x');

  // Room 1 Bottom workstation bank (7-wide)
  addDeskBlock(-7.6, -18.4, 2.8, -16.8, deskWhiteMat, 'x');

  // Room 1 East column executive desks
  addDeskBlock(5.5, -29.3, 7.5, -27.3, deskWoodMat);
  addWall(5.4, -27.1, 7.6, -27.1, 1.35, dividerMat);
  addDeskBlock(5.5, -26.8, 7.5, -24.8, deskWhiteMat);
  addDeskBlock(5.5, -22.3, 7.5, -20.3, deskWoodMat);
  addDeskBlock(5.5, -18.9, 7.5, -17.2, deskWoodMat);
  addDeskBlock(5.5, -17.0, 7.5, -15.3, deskWoodMat);

  // ============================================================================
  // ROOM 2 (CENTER, z: -14..+6) — 2 Vertical Banks, Pantry + Plants, L-Desk
  // ============================================================================
  addDeskBlock(-5.4, -11.4, -3.6, -5.0, deskWhiteMat, 'z');
  addDeskBlock(-5.4, -2.4, -3.6, 4.0, deskWhiteMat, 'z');

  // Pantry / Kitchenette (Top-right of Room 2: x: 4.5..8.8, z: -13.8..-7.2)
  addFloorZone(4.5, -13.8, 8.8, -7.2, flatMat('#eaf0f2', 0.9));
  const pantryBack = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.92, 1.0), deskWhiteMat);
  pantryBack.position.set(6.7, 0.46, -13.2);
  const pantrySide = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.92, 6.2), deskWhiteMat);
  pantrySide.position.set(8.25, 0.46, -10.5);
  const pantryReturn = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.92, 0.75), deskWhiteMat);
  pantryReturn.position.set(6.5, 0.46, -7.65);
  scene.add(pantryBack, pantrySide, pantryReturn);

  const upperCab = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.85, 0.6), deskWoodMat);
  upperCab.position.set(7.0, 2.45, -13.4);
  const fridge = new THREE.Mesh(new THREE.BoxGeometry(0.92, 2.1, 0.92), wallDarkMat);
  fridge.position.set(5.0, 1.05, -13.2);
  const coffeeMaker = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.42, 0.38), flatMat('#2a2d32', 0.5, 0.3));
  coffeeMaker.position.set(6.1, 1.13, -13.15);
  const sinkBasin = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.55), flatMat('#9aa6ae', 0.35, 0.6));
  sinkBasin.position.set(7.2, 0.93, -13.1);
  scene.add(upperCab, fridge, coffeeMaker, sinkBasin);

  // Partition wall directly in front (south) of the Pantry with double frosted-glass whiteboard panels & tilted TV
  const pantryFrontZ = -7.15;
  const pantryWall = new THREE.Mesh(new THREE.BoxGeometry(4.45, wallH, 0.24), flatMat('#ded7cc', 0.85));
  pantryWall.position.set(6.72, wallH / 2, pantryFrontZ);
  const pantryCrown = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.16, 0.28), flatMat('#4a433c', 0.8));
  pantryCrown.position.set(6.72, wallH - 0.08, pantryFrontZ);
  const pantryBase = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.14, 0.28), baseboardMat);
  pantryBase.position.set(6.72, 0.07, pantryFrontZ);
  scene.add(pantryWall, pantryCrown, pantryBase);

  // Double frosted-white glass whiteboard panels on the south face of the pantry wall
  const wbMat = flatMat('#eaf2f4', 0.35, 0.05);
  const wbFrame = new THREE.Mesh(new THREE.BoxGeometry(2.68, wallH - 0.35, 0.04), wallDarkMat);
  wbFrame.position.set(6.45, (wallH - 0.2) / 2, pantryFrontZ + 0.13);
  const wbLeft = new THREE.Mesh(new THREE.BoxGeometry(1.28, wallH - 0.42, 0.05), wbMat);
  wbLeft.position.set(5.79, (wallH - 0.2) / 2, pantryFrontZ + 0.14);
  const wbRight = new THREE.Mesh(new THREE.BoxGeometry(1.28, wallH - 0.42, 0.05), wbMat);
  wbRight.position.set(7.11, (wallH - 0.2) / 2, pantryFrontZ + 0.14);
  // Small colorful chart on whiteboard + notice plaque on right side
  const chartCard = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.44, 0.02), flatMat('#ffffff', 0.7));
  chartCard.position.set(5.82, 1.85, pantryFrontZ + 0.175);
  const noticeSign = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.42, 0.02), flatMat('#f5f5f5', 0.7));
  noticeSign.position.set(8.25, 1.88, pantryFrontZ + 0.14);
  const noticeStripe = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 0.025), flatMat('#c94a42', 0.7));
  noticeStripe.position.set(8.25, 1.98, pantryFrontZ + 0.145);
  scene.add(wbFrame, wbLeft, wbRight, chartCard, noticeSign, noticeStripe);

  // Tilted TV mounted high on the left (west) edge of the Pantry partition wall
  const pantryTvGroup = new THREE.Group();
  pantryTvGroup.position.set(HOUSE_JUKEBOX_TV.x, 3.1, HOUSE_JUKEBOX_TV.z);
  const tvArm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.08), wallDarkMat);
  tvArm.position.set(0.14, 0.25, 0);
  const tvPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), wallDarkMat);
  tvPole.position.set(0.04, 0.35, 0);
  const tvBody = new THREE.Group();
  tvBody.rotation.set(0.22, -Math.PI / 2, 0); // Angled slightly downward, facing West into the hall
  const tvBezel = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.78, 0.07), flatMat('#1b2026', 0.45, 0.35));
  const tvScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.22, 0.68),
    new THREE.MeshBasicMaterial({ map: createMonitorTexture('OFFICE DISPLAY', '#38d39f', 5) }),
  );
  tvScreen.position.z = 0.04;
  tvBody.add(tvBezel, tvScreen);
  pantryTvGroup.add(tvArm, tvPole, tvBody);
  scene.add(pantryTvGroup);

  const addStool = (x: number, z: number, color: string) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, 0.58, 6), deskLegMat);
    leg.position.set(x, 0.29, z);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.08, 10), flatMat(color, 0.75));
    top.position.set(x, 0.6, z);
    scene.add(leg, top);
  };

  // 3 potted plants lined up vertically outside the pantry
  addPlant(3.7, -11.2, 1.0);
  addPlant(3.7, -9.8, 1.0);
  addPlant(3.7, -8.4, 1.0);

  // Bottom-right L-desk in Room 2
  addDeskBlock(2.4, -1.4, 8.7, -0.4, deskWhiteMat);
  addDeskBlock(7.4, -0.4, 8.7, 3.8, deskWhiteMat);
  addDeskBlock(6.2, 3.8, 8.7, 4.6, deskWoodMat);

  // ============================================================================
  // ROOM 3 (SOUTH, z: +6..+24) — Workstations, Innovation Studio & Innovation Lab
  // ============================================================================
  addDeskBlock(-5.6, 8.2, -3.8, 13.8, deskWhiteMat, 'z');
  addDeskBlock(2.0, 8.2, 3.8, 13.8, deskWhiteMat, 'z');

  // Desktop monitor + stand placed on the desk in front of each swivel workstation chair
  const addDeskMonitor = (seatX: number, seatZ: number, facing: number) => {
    const mx = seatX + Math.sin(facing) * 0.95;
    const mz = seatZ + Math.cos(facing) * 0.95;
    const group = new THREE.Group();
    group.position.set(mx, 0.81, mz);
    group.rotation.y = facing + Math.PI; // Screen faces the seated player

    const standBase = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.16), deskLegMat);
    standBase.position.y = 0.01;
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.04), deskLegMat);
    neck.position.set(0, 0.1, -0.02);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.03), monitorBezelMat);
    panel.position.set(0, 0.28, 0);
    const spaceMonitor = Math.abs(seatX + 6.05) < 0.01 && Math.abs(seatZ + 5.55) < 0.01;
    const dinosaurMonitor = Math.abs(seatX + 2.95) < 0.01 && Math.abs(seatZ + 10.85) < 0.01;
    const flappyMonitor = Math.abs(seatX + 6.05) < 0.01 && Math.abs(seatZ + 10.85) < 0.01;
    const arcadeGame = flappyMonitor ? 'flappy' : spaceMonitor ? 'space' : dinosaurMonitor ? 'dino' : null;
    const arcadeMonitor = arcadeGame !== null;
    const arcadeCanvas = document.createElement('canvas');
    arcadeCanvas.width = 512; arcadeCanvas.height = 256;
    let screenMaterial: THREE.Material;
    if (arcadeMonitor) {
      const context = arcadeCanvas.getContext('2d')!;
      const gradient = context.createLinearGradient(0, 0, 512, 256);
      gradient.addColorStop(0, '#173b48'); gradient.addColorStop(1, '#347e73');
      context.fillStyle = gradient; context.fillRect(0, 0, 512, 256);
      context.fillStyle = '#fff'; context.textAlign = 'center'; context.font = 'bold 30px sans-serif';
      context.fillText(dinosaurMonitor ? 'DINO RUNNER' : spaceMonitor ? 'SPACE IMPACT' : 'OFFICE ARCADE', 256, 116);
      context.fillStyle = '#baf5dc'; context.font = 'bold 18px sans-serif';
      context.fillText('PRESS ENTER', 256, 166);
      const texture = new THREE.CanvasTexture(arcadeCanvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.MeshBasicMaterial({ map: texture });
      arcadeScreens.set(arcadeGame!, { material, texture, defaultCanvas: arcadeCanvas, canvas: arcadeCanvas });
      screenMaterial = material;
      panel.geometry.dispose();
      panel.geometry = new THREE.BoxGeometry(1.16, 0.74, 0.1);
      panel.position.y = 0.55;
      const bezelEdge = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.65, 0.018), flatMat('#3c4650', 0.38, 0.35));
      bezelEdge.position.set(0, 0.55, 0.055);
      group.add(bezelEdge);

      const keyboard = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.035, 0.15), flatMat('#45505b', 0.42, 0.2));
      keyboard.position.set(0, 0.02, 0.39);
      const keyboardKeys = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.012, 0.09), flatMat('#aab7bf', 0.55, 0.1));
      keyboardKeys.position.set(0, 0.044, 0.39);
      const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.1, 8), flatMat('#e4aa78', 0.55));
      mug.position.set(0.4, 0.055, 0.38);
      const mugHandle = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.009, 5, 8), flatMat('#e4aa78', 0.55));
      mugHandle.position.set(0.45, 0.06, 0.38);
      const sticky = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.008, 0.12), flatMat('#e7d86d', 0.86));
      sticky.position.set(-0.43, 0.008, 0.42);
      const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.22, 6), deskLegMat);
      lampStem.position.set(-0.48, 0.12, 0.36);
      const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.09, 8, 1, true), flatMat('#d5b77a', 0.5));
      lampShade.position.set(-0.48, 0.26, 0.36);
      const deskGlow = new THREE.PointLight('#8be8d2', 0.45, 2.6);
      deskGlow.position.set(0, 0.48, 0.35);
      const badgeCanvas = document.createElement('canvas');
      badgeCanvas.width = 256; badgeCanvas.height = 32;
      const badgeContext = badgeCanvas.getContext('2d')!;
      badgeContext.fillStyle = '#4d5b66'; badgeContext.fillRect(0, 0, 256, 32);
      badgeContext.fillStyle = '#d6e5e5'; badgeContext.font = 'bold 19px sans-serif'; badgeContext.textAlign = 'center';
      badgeContext.fillText('MENGAI ARCADE', 128, 23);
      const badgeTexture = new THREE.CanvasTexture(badgeCanvas);
      badgeTexture.colorSpace = THREE.SRGBColorSpace;
      const badge = new THREE.Mesh(
        new THREE.PlaneGeometry(0.38, 0.035),
        new THREE.MeshBasicMaterial({ map: badgeTexture }),
      );
      badge.position.set(0, 0.205, 0.076);
      const powerLed = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshBasicMaterial({ color: '#7ef4c1' }));
      powerLed.position.set(0.46, 0.205, 0.078);
      const innerShadow = new THREE.Mesh(
        new THREE.PlaneGeometry(1.0, 0.625),
        new THREE.MeshBasicMaterial({ color: '#071a20', transparent: true, opacity: 0.12, side: THREE.DoubleSide }),
      );
      innerShadow.position.set(0, 0.55, 0.082);
      group.add(keyboard, keyboardKeys, mug, mugHandle, sticky, lampStem, lampShade, deskGlow, badge, powerLed, innerShadow);
    } else {
      screenMaterial = monitorScreenMat;
    }
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(arcadeMonitor ? 1.0 : 0.51, arcadeMonitor ? 0.625 : 0.29),
      screenMaterial,
    );
    screen.position.set(0, arcadeMonitor ? 0.55 : 0.28, arcadeMonitor ? 0.08 : 0.018);
    if (arcadeGame) screen.userData.arcadeGame = arcadeGame;
    group.add(standBase, neck, panel, screen);
    if (arcadeGame) arcadeScreens.get(arcadeGame)!.mesh = screen;
    scene.add(group);
  };

  // Render every sittable chair across all 3 rooms from the shared HOUSE_SEATS list
  for (const seat of HOUSE_SEATS) {
    if (seat.kind === 'swivel') {
      addEmptySeat(seat.x, seat.z, seat.facing);
      addDeskMonitor(seat.x, seat.z, seat.facing);
    } else if (seat.kind === 'armchair') {
      // Skip separate armchair mesh for the 2 sofa spots (the sofa mesh is already rendered at x = -12.74)
      if (Math.abs(seat.x - -12.68) < 0.05) continue;
      addArmchair(seat.x, seat.z, seat.facing);
    } else addStool(seat.x, seat.z, seat.color ?? '#efe5d0');
  }

  // Crisp white aluminum glass partition walls & glass doors for Innovation Studio and AI & Innovation Lab (matching photo!)
  const whiteFrameMat = flatMat('#eef2f5', 0.55);
  addOpenGlassDoor(-8.85, -6.0, 15.6, wallH, 'left', 1, whiteFrameMat);
  addAccordionWall(-6.0, 15.6, 1.0, 15.6, 6, whiteFrameMat, true);
  addOpenGlassDoor(1.0, 3.6, 15.6, wallH, 'left', 1, whiteFrameMat);
  addGlassWall(3.6, 15.6, 8.9, 15.6, wallH, 3, whiteFrameMat, true);

  // White dividing pillar + dark "TMS Innovation Experience Zone" sign + RFID pad between Studio and Lab
  const labPillar = new THREE.Mesh(new THREE.BoxGeometry(0.42, wallH, 0.22), wallWhiteMat);
  labPillar.position.set(1.0, wallH / 2, 15.6);
  const labSign = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.3, 0.06), flatMat('#2e343b', 0.6));
  labSign.position.set(1.0, wallH - 0.35, 15.46);
  const labPad = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.05), flatMat('#1b2026', 0.4));
  labPad.position.set(1.0, 1.35, 15.46);
  scene.add(labPillar, labSign, labPad);

  // Frosted white glass decal "AI & Innovation Lab / EXPLORE" on the front glass of Innovation Lab
  const labDecalCanvas = document.createElement('canvas');
  labDecalCanvas.width = 512;
  labDecalCanvas.height = 160;
  const ldctx = labDecalCanvas.getContext('2d');
  if (ldctx) {
    ldctx.clearRect(0, 0, 512, 160);
    ldctx.fillStyle = 'rgba(255,255,255,0.92)';
    ldctx.beginPath(); ldctx.arc(82, 74, 30, 0, Math.PI * 2); ldctx.fill();
    ldctx.font = '700 34px system-ui, sans-serif';
    ldctx.fillText('AI & Innovation Lab', 128, 76);
    ldctx.fillRect(128, 92, 340, 4);
    ldctx.font = '600 22px system-ui, sans-serif';
    ldctx.fillText('EXPLORE', 240, 126);
  }
  const labDecalTex = new THREE.CanvasTexture(labDecalCanvas);
  labDecalTex.colorSpace = THREE.SRGBColorSpace;
  const labDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 0.6),
    new THREE.MeshBasicMaterial({ map: labDecalTex, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
  );
  labDecal.rotation.y = Math.PI;
  labDecal.position.set(6.2, 2.05, 15.52);
  scene.add(labDecal);

  // Interactive folding accordion glass door between Innovation Studio & Innovation Lab (white frames + frost band)
  const middleSegments = 6;
  const middleSpan = HOUSE_MIDDLE_PARTITION.maxZ - HOUSE_MIDDLE_PARTITION.minZ;
  const middleSegLen = Math.hypot(middleSpan / middleSegments, 0.24);
  const middlePanels: THREE.Group[] = [];
  for (let i = 0; i < middleSegments; i++) {
    const panel = createGlassPanelMesh(middleSegLen, wallH - 0.1, whiteFrameMat, true);
    if (i === 0) {
      const pull = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 6), handleMat);
      pull.position.set(-middleSegLen / 2 + 0.14, 1.08, 0.08);
      const pullBack = pull.clone();
      pullBack.position.z = -0.08;
      panel.add(pull, pullBack);
    }
    scene.add(panel);
    middlePanels.push(panel);
  }

  // Floor track line for the folding glass partition
  const track = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, middleSpan), wallDarkMat);
  track.position.set(HOUSE_MIDDLE_PARTITION.x, 0.025, (HOUSE_MIDDLE_PARTITION.minZ + HOUSE_MIDDLE_PARTITION.maxZ) / 2);
  scene.add(track);

  const setMiddlePartitionProgress = (openProgress: number): void => {
    const p = Math.max(0, Math.min(1, openProgress));
    const anchorZ = HOUSE_MIDDLE_PARTITION.maxZ;
    // Closed: spans minZ..maxZ with gentle zigzag. Open: folds tightly into a stacked bundle at anchorZ.
    const currentSpan = middleSpan * (1 - p * 0.9);
    const stepZ = currentSpan / middleSegments;
    const zig = Math.sqrt(Math.max(0.04, middleSegLen * middleSegLen - stepZ * stepZ));
    const startZ = anchorZ - currentSpan;
    for (let i = 0; i < middleSegments; i++) {
      const sz = startZ + stepZ * i;
      const ez = startZ + stepZ * (i + 1);
      const sx = HOUSE_MIDDLE_PARTITION.x + (i % 2 === 0 ? 0 : zig);
      const ex = HOUSE_MIDDLE_PARTITION.x + ((i + 1) % 2 === 0 ? 0 : zig);
      const panel = middlePanels[i];
      panel.position.set((sx + ex) / 2, 0, (sz + ez) / 2);
      panel.rotation.y = -Math.atan2(ez - sz, ex - sx);
    }
  };
  setMiddlePartitionProgress(0);

  // Innovation Studio (Bottom-left of Room 3) + large wall-mounted presentation TV
  addFloorLabel('INNOVATION STUDIO', -4.0, 17.0, 4.6);
  addDeskBlock(-6.2, 18.6, -1.8, 20.8, deskWhiteMat);
  const studioTv = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.25, 2.2), flatMat('#1b2026', 0.45, 0.3));
  studioTv.position.set(mainMinX + 0.16, 2.1, 19.7);
  scene.add(studioTv);

  // AI & Innovation Lab (Bottom-right of Room 3): marble-white center island + warm backlit wood display shelving!
  addFloorLabel('AI & INNOVATION LAB', 5.0, 17.0, 4.2);
  const labIsland = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.88, 3.2), flatMat('#f2f1ed', 0.55));
  labIsland.position.set(4.6, 0.44, 19.8);
  const benchSlot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 1.4), wallDarkMat);
  benchSlot.position.set(4.6, 0.89, 19.8);
  scene.add(labIsland, benchSlot);

  // Warm backlit wooden display rack on the right (South) wall of AI & Innovation Lab
  const labBenchSouth = new THREE.Mesh(new THREE.BoxGeometry(5.8, 2.85, 0.72), deskWoodMat);
  labBenchSouth.position.set(5.4, 1.425, 23.45);
  const shelfGlowMat = new THREE.MeshBasicMaterial({ color: '#ffe5a8' });
  for (const sy of [0.85, 1.55, 2.25]) {
    const stripS = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.05, 0.06), shelfGlowMat);
    stripS.position.set(5.4, sy, 23.06);
    scene.add(stripS);
  }
  const labWarmLight = new THREE.PointLight('#ffda91', 1.25, 12, 1.5);
  labWarmLight.position.set(6.2, 2.6, 21.8);
  scene.add(labBenchSouth, labWarmLight);

  // Rolling mobile whiteboard stand outside the Innovation Lab glass wall with yellow-black floor tape
  const mobileBoard = new THREE.Group();
  mobileBoard.position.set(7.1, 0, 14.3);
  const mbLeg = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.55), flatMat('#3c4147', 0.6));
  mbLeg.position.y = 0.08;
  const mbPost = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.25, 6), flatMat('#3c4147', 0.6));
  mbPost.position.y = 0.7;
  const mbPanel = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.9, 0.06), flatMat('#f5f6f8', 0.5));
  mbPanel.position.y = 1.28;
  mobileBoard.add(mbLeg, mbPost, mbPanel);
  scene.add(mobileBoard);
  const tapeMat = flatMat('#f2c849', 0.8);
  const tapeN = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.015, 0.08), tapeMat);
  tapeN.position.set(7.1, 0.012, 13.7);
  const tapeW = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.015, 1.4), tapeMat);
  tapeW.position.set(6.3, 0.012, 14.4);
  scene.add(tapeN, tapeW);

  // ============================================================================
  // MAIN ENTRANCE / EXIT DOOR TO ISLAND (Top-left of Room 1, set into north wall)
  // ============================================================================
  const exit = HOUSE_CONFIG.exitDoor;
  const exitGroup = new THREE.Group();
  exitGroup.position.set(exit.x, 0, minZ + 0.16);

  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.55, 0.16), wallDarkMat);
  doorFrame.position.y = 1.275;
  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.56, 2.38, 0.2), flatMat('#8b5936', 0.78));
  doorLeaf.position.y = 1.19;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), flatMat('#f0ca6a', 0.35));
  knob.position.set(0.48, 1.15, 0.14);
  const exitMat = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.05, 0.9), flatMat('#d99b52', 0.9));
  exitMat.position.set(0, 0.025, 0.75);
  const matRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.25, 20),
    new THREE.MeshBasicMaterial({ color: '#47c9b3', side: THREE.DoubleSide, transparent: true, opacity: 0.72 }),
  );
  matRing.rotation.x = -Math.PI / 2;
  matRing.position.set(0, 0.04, 0.85);
  const exitLight = new THREE.PointLight('#7ce8d5', 1.0, 6, 2);
  exitLight.position.set(0, 2.1, 0.7);
  exitGroup.add(doorFrame, doorLeaf, knob, exitMat, matRing, exitLight);
  scene.add(exitGroup);
  // RFID Card Reader right beside the main Exit Door
  addRfidReader(exit.x + 1.15, 1.25, minZ + 0.16, 0, new THREE.MeshStandardMaterial({ color: '#45b6fe', emissive: '#1e88e5', emissiveIntensity: 1.3, roughness: 0.25 }));
  addFloorLabel('EXIT', exit.x, minZ + 1.55, 2.2);

  const setHauntLighting = (hauntActive: boolean, lightOn: boolean): void => {
    if (!hauntActive) {
      scene.background = new THREE.Color('#f4f6f8');
      if (scene.fog instanceof THREE.FogExp2) scene.fog.color.set('#f4f6f8');
      hemi.intensity = 1.3;
      dirLight.intensity = 1.25;
      for (const light of ceilingLights) light.intensity = 1.15;
      pantryWarmLight.intensity = 1.4;
      alcoveLight.intensity = 1.4;
      meetingCoveLight.intensity = 1.1;
      labWarmLight.intensity = 1.25;
      ceilingPanelMat.color.set('#ffffff');
      return;
    }
    const bgHex = lightOn ? '#b9c7d6' : '#090d14';
    scene.background = new THREE.Color(bgHex);
    if (scene.fog instanceof THREE.FogExp2) scene.fog.color.set(bgHex);
    hemi.intensity = lightOn ? 0.95 : 0.14;
    dirLight.intensity = lightOn ? 0.8 : 0.08;
    for (const light of ceilingLights) light.intensity = lightOn ? 0.9 : 0.04;
    pantryWarmLight.intensity = lightOn ? 0.8 : 0.05;
    alcoveLight.intensity = lightOn ? 0.8 : 0.05;
    meetingCoveLight.intensity = lightOn ? 0.7 : 0.05;
    labWarmLight.intensity = lightOn ? 0.75 : 0.05;
    ceilingPanelMat.color.set(lightOn ? '#dbeeff' : '#18202c');
  };

  return {
    setMiddlePartitionProgress,
    setToiletDoorProgress,
    setHauntLighting,
    setArcadeCanvas(game, canvas) {
      const screen = arcadeScreens.get(game);
      if (!screen) return;
      const source = canvas ?? screen.defaultCanvas;
      if (screen.canvas === source) return;
      const texture = new THREE.CanvasTexture(source);
      texture.colorSpace = THREE.SRGBColorSpace;
      screen.material.map = texture;
      screen.material.needsUpdate = true;
      screen.texture.dispose();
      screen.texture = texture;
      screen.canvas = source;
    },
    updateArcadeCanvas(game) {
      const screen = arcadeScreens.get(game);
      if (screen) screen.texture.needsUpdate = true;
    },
    renderArcadeAttract(time) {
      for (const [game, screen] of arcadeScreens) {
        if (screen.canvas !== screen.defaultCanvas) continue;
        const context = screen.defaultCanvas.getContext('2d');
        if (!context) continue;
        const gradient = context.createLinearGradient(0, 0, 512, 256);
        gradient.addColorStop(0, '#173b48'); gradient.addColorStop(1, '#347e73');
        context.fillStyle = gradient; context.fillRect(0, 0, 512, 256);
        context.fillStyle = '#fff'; context.textAlign = 'center'; context.font = 'bold 28px sans-serif';
        context.fillText(game === 'dino' ? 'DINO RUNNER' : game === 'space' ? 'SPACE IMPACT' : 'OFFICE ARCADE', 256, 96);
        const blink = 0.55 + (Math.sin(time * 0.004) + 1) * 0.22;
        context.globalAlpha = blink;
        context.fillStyle = '#baf5dc'; context.font = 'bold 20px sans-serif';
        context.fillText('PRESS ENTER', 256, 184);
        context.globalAlpha = 1;
        screen.texture.needsUpdate = true;
      }
    },
    getArcadeScreen(game) {
      return arcadeScreens.get(game)?.mesh ?? null;
    },
  };
}
