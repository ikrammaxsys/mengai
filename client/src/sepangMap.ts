import * as THREE from 'three';
import { FISH_CONFIG } from '../../shared/fishConfig';
import { populateCrocodileModel } from './crocodileModel';
import { createFishModel } from './fishModels';
import { createGiantSquidModel } from './giantSquidModel';
import {
  getSepangBoostPads,
  getSepangGridSlotPose,
  getSepangItemBoxPositions,
  getSepangTrackTangent,
  SEPANG_CONFIG,
  SEPANG_PIT_ZONE,
  SEPANG_START_LINE,
  SEPANG_TRACK_POINTS,
  type SepangPoint,
} from '../../shared/sepangConfig';

export interface SepangAudienceMember {
  root: THREE.Group;
  baseY: number;
  phase: number;
}

export interface SepangMonsterFight {
  buaya: THREE.Group;
  buayaLegs: THREE.Mesh[];
  sotong: THREE.Group;
  clashRing: THREE.Mesh;
}

export interface SepangMapRig {
  root: THREE.Group;
  startLights: THREE.MeshStandardMaterial[];
  boostPadMaterials: THREE.MeshStandardMaterial[];
  itemBoxMeshes: Map<string, THREE.Mesh>;
  hazardsGroup: THREE.Group;
  lampHeadMat: THREE.MeshStandardMaterial;
  audience: SepangAudienceMember[];
  monsterFight: SepangMonsterFight;
  dispose(): void;
}

function buildRibbonGeometry(
  points: readonly SepangPoint[],
  innerOffset: number,
  outerOffset: number,
  y: number,
): THREE.BufferGeometry {
  const count = points.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= count; i++) {
    const prev = points[(i - 1 + count) % count];
    const curr = points[i % count];
    const next = points[(i + 1) % count];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.max(0.0001, Math.hypot(tx, tz));
    // Right-hand normal in XZ
    const nx = -tz / len;
    const nz = tx / len;

    positions.push(
      curr.x + nx * innerOffset, y, curr.z + nz * innerOffset,
      curr.x + nx * outerOffset, y, curr.z + nz * outerOffset,
    );
    const v = i / count;
    uvs.push(0, v * 40, 1, v * 40);

    if (i < count) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildSepangMap(): SepangMapRig {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const mat = (color: string, roughness = 0.85, emissive?: string, emissiveIntensity = 0): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness,
      flatShading: true,
      ...(emissive ? { emissive, emissiveIntensity } : {}),
    });
    materials.push(m);
    return m;
  };

  // Grass infield & surrounds
  const ground = new THREE.Mesh(track(new THREE.PlaneGeometry(580, 500)), mat('#67ad5b', 0.95));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  // Outer gravel / run-off apron
  const runoffGeo = track(buildRibbonGeometry(
    SEPANG_TRACK_POINTS,
    -SEPANG_CONFIG.runoffHalfWidth,
    SEPANG_CONFIG.runoffHalfWidth,
    0.012,
  ));
  const runoff = new THREE.Mesh(runoffGeo, mat('#b5ab8c', 0.95));
  runoff.receiveShadow = true;
  root.add(runoff);

  // Main asphalt track ribbon
  const asphaltGeo = track(buildRibbonGeometry(
    SEPANG_TRACK_POINTS,
    -SEPANG_CONFIG.trackHalfWidth,
    SEPANG_CONFIG.trackHalfWidth,
    0.03,
  ));
  const asphalt = new THREE.Mesh(asphaltGeo, mat('#303640', 0.88));
  asphalt.receiveShadow = true;
  root.add(asphalt);

  // Red & white FIA-style track curbs on both edges
  const curbGeoL = track(buildRibbonGeometry(
    SEPANG_TRACK_POINTS,
    -SEPANG_CONFIG.trackHalfWidth - 0.85,
    -SEPANG_CONFIG.trackHalfWidth,
    0.036,
  ));
  const curbGeoR = track(buildRibbonGeometry(
    SEPANG_TRACK_POINTS,
    SEPANG_CONFIG.trackHalfWidth,
    SEPANG_CONFIG.trackHalfWidth + 0.85,
    0.036,
  ));
  const curbMat = mat('#e11d48', 0.7);
  root.add(new THREE.Mesh(curbGeoL, curbMat), new THREE.Mesh(curbGeoR, curbMat));

  // Start / Finish Checkered Line & Gantry Arch
  const sfX = SEPANG_START_LINE.x;
  const sfZ = SEPANG_START_LINE.z;
  const darkMat = mat('#111827', 0.6);
  const whiteMat = mat('#f8fafc', 0.5);
  const pillarMat = mat('#1e293b', 0.7);

  for (const pz of [-SEPANG_CONFIG.trackHalfWidth - 0.5, SEPANG_CONFIG.trackHalfWidth + 0.5]) {
    const pillar = new THREE.Mesh(track(new THREE.BoxGeometry(0.8, 5.2, 0.8)), pillarMat);
    pillar.position.set(sfX, 2.6, sfZ + pz);
    pillar.castShadow = true;
    root.add(pillar);
  }
  const gantry = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 1.1, SEPANG_CONFIG.trackWidth + 2.2)), mat('#dc2626', 0.5));
  gantry.position.set(sfX, 5.4, sfZ);
  gantry.castShadow = true;
  root.add(gantry);

  // 5-Light F1 Starting Gantry Pods
  const startLights: THREE.MeshStandardMaterial[] = [];
  const podHousingGeo = track(new THREE.BoxGeometry(1.3, 0.75, 0.9));
  const podLensGeo = track(new THREE.SphereGeometry(0.24, 10, 10));
  const housingMat = mat('#0f172a', 0.6);
  for (let l = 0; l < 5; l++) {
    const lz = sfZ - 4.0 + l * 2.0;
    const housing = new THREE.Mesh(podHousingGeo, housingMat);
    housing.position.set(sfX, 4.65, lz);
    root.add(housing);

    const lensMat = mat('#3f1d1d', 0.3, '#ef4444', 0.08);
    startLights.push(lensMat);
    const lens = new THREE.Mesh(podLensGeo, lensMat);
    lens.position.set(sfX + 0.62, 4.65, lz);
    root.add(lens);
  }

  for (let i = 0; i < 10; i++) {
    const zOffset = -SEPANG_CONFIG.trackHalfWidth + 0.7 + i * (SEPANG_CONFIG.trackWidth / 10);
    const groundTile = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.5, 0.02, SEPANG_CONFIG.trackWidth / 10)),
      i % 2 === 0 ? whiteMat : darkMat,
    );
    groundTile.position.set(sfX, 0.045, sfZ + zOffset);
    root.add(groundTile);
  }

  // Starting Grid Slot Boxes (2x4 F1 formation)
  const gridBoxMat = mat('#f8fafc', 0.6);
  for (let s = 0; s < SEPANG_CONFIG.maxRacers; s++) {
    const slot = getSepangGridSlotPose(s);
    const bar = new THREE.Mesh(track(new THREE.BoxGeometry(0.25, 0.02, 2.2)), gridBoxMat);
    bar.position.set(slot.x - 1.5, 0.045, slot.z);
    root.add(bar);
  }

  // Forward Directional Chevron Arrows painted along the track (showing which way to go)
  const arrowMat = mat('#fde047', 0.45, '#facc15', 0.35);
  const arrowBarGeo = track(new THREE.BoxGeometry(0.45, 0.02, 2.2));
  for (let i = 4; i < SEPANG_TRACK_POINTS.length; i += 8) {
    const pt = SEPANG_TRACK_POINTS[i];
    const { yaw } = getSepangTrackTangent(i);
    const chevron = new THREE.Group();
    chevron.position.set(pt.x, 0.046, pt.z);
    chevron.rotation.y = yaw;

    const leftWing = new THREE.Mesh(arrowBarGeo, arrowMat);
    leftWing.position.set(-0.68, 0, -0.35);
    leftWing.rotation.y = Math.PI * 0.25;
    const rightWing = new THREE.Mesh(arrowBarGeo, arrowMat);
    rightWing.position.set(0.68, 0, -0.35);
    rightWing.rotation.y = -Math.PI * 0.25;

    chevron.add(leftWing, rightWing);
    root.add(chevron);
  }

  // Helper to build tiered stadium grandstands with roof canopy
  const concreteMat = mat('#475569', 0.85);
  const grandstandMat = mat('#dc2626', 0.72);
  const premierMat = mat('#f59e0b', 0.55);
  const roofMat = mat('#f1f5f9', 0.65);
  const addGrandstand = (x: number, z: number, length: number, rotY: number, seatMat: THREE.MeshStandardMaterial) => {
    const stand = new THREE.Group();
    stand.position.set(x, 0, z);
    stand.rotation.y = rotY;
    for (let t = 0; t < 3; t++) {
      const step = new THREE.Mesh(track(new THREE.BoxGeometry(length, 1.3, 3.2)), t === 1 ? seatMat : concreteMat);
      step.position.set(0, 0.65 + t * 1.15, (t - 1) * 2.2);
      step.castShadow = true;
      step.receiveShadow = true;
      stand.add(step);
    }
    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(length + 1.6, 0.45, 9.2)), roofMat);
    roof.position.set(0, 5.4, 0);
    roof.rotation.x = 0.08;
    roof.castShadow = true;
    stand.add(roof);
    root.add(stand);
  };

  // Main Grandstand (iconic V-shape between Main Straight z=2 and Back Straight z=38)
  addGrandstand(26, 16, 150, 0, grandstandMat);
  addGrandstand(26, 25, 150, Math.PI + 0.04, grandstandMat);
  const premierSeat = new THREE.Mesh(track(new THREE.BoxGeometry(18, 2.2, 4.2)), premierMat);
  premierSeat.position.set(42, 3.4, 20.5);
  root.add(premierSeat);

  // Marc Marquez Tribune & K1 Grandstand (Turn 1-2 west, safely outside track)
  addGrandstand(-206, -12, 24, -Math.PI * 0.45, grandstandMat);
  addGrandstand(-200, -46, 28, -Math.PI * 0.35, premierMat);

  // K2 General Admission green hill
  const bermMat = mat('#84cc16', 0.9);
  const k2Hill = new THREE.Mesh(track(new THREE.BoxGeometry(12, 2.2, 42)), bermMat);
  k2Hill.position.set(-184, 1.1, -86);
  k2Hill.rotation.y = -0.45;
  root.add(k2Hill);

  // F Grandstand (east side)
  addGrandstand(210, -34, 30, Math.PI * 0.38, premierMat);

  // C2 General Admission green hill (south-east)
  const c2Hill = new THREE.Mesh(track(new THREE.BoxGeometry(64, 2.0, 14)), bermMat);
  c2Hill.position.set(140, 1.0, 102);
  c2Hill.rotation.y = -0.18;
  root.add(c2Hill);

  // Decorative perimeter trees outside the track
  const trunkMat = mat('#7c5538', 0.9);
  const foliageMat = mat('#3f8f4e', 0.88);
  const treeCoords: [number, number][] = [
    [-205, -130], [-145, -165], [-70, -182], [20, -184], [115, -148], [190, -105],
    [224, -20], [224, 65], [165, 130], [88, 178], [-10, 178], [-115, 148], [-196, 108],
  ];
  for (const [tx, tz] of treeCoords) {
    const trunk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 0.65, 2.8, 7)), trunkMat);
    trunk.position.set(tx, 1.4, tz);
    trunk.castShadow = true;
    const crown = new THREE.Mesh(track(new THREE.ConeGeometry(2.6, 5.2, 7)), foliageMat);
    crown.position.set(tx, 4.8, tz);
    crown.castShadow = true;
    root.add(trunk, crown);
  }

  // Turbo Boost Pads on key straights
  const boostPadMaterials: THREE.MeshStandardMaterial[] = [];
  const padGeo = track(new THREE.BoxGeometry(2.8, 0.035, 5.2));
  const padGlowGeo = track(new THREE.BoxGeometry(1.8, 0.045, 3.8));
  for (const pad of getSepangBoostPads()) {
    const padGroup = new THREE.Group();
    padGroup.position.set(pad.x, 0.04, pad.z);
    padGroup.rotation.y = pad.yaw;

    const frame = new THREE.Mesh(padGeo, mat('#0f172a', 0.5));
    const glowMat = mat('#0ea5e9', 0.3, '#38bdf8', 1.1);
    boostPadMaterials.push(glowMat);
    const glow = new THREE.Mesh(padGlowGeo, glowMat);
    padGroup.add(frame, glow);
    root.add(padGroup);
  }

  // Pit Wall & Sponsorship Barriers along Main Straight
  const pitWallMat = mat('#e2e8f0', 0.7);
  const bannerRedMat = mat('#dc2626', 0.6);
  const pitWall = new THREE.Mesh(track(new THREE.BoxGeometry(196, 1.1, 0.5)), pitWallMat);
  pitWall.position.set(-22, 0.55, 10.6);
  pitWall.castShadow = true;
  root.add(pitWall);
  // Pit Lane Repair Zone strip inside Main Straight
  const pitW = SEPANG_PIT_ZONE.maxX - SEPANG_PIT_ZONE.minX;
  const pitD = SEPANG_PIT_ZONE.maxZ - SEPANG_PIT_ZONE.minZ;
  const pitStrip = new THREE.Mesh(
    track(new THREE.BoxGeometry(pitW, 0.03, pitD)),
    mat('#10b981', 0.4, '#34d399', 0.65),
  );
  pitStrip.position.set((SEPANG_PIT_ZONE.minX + SEPANG_PIT_ZONE.maxX) / 2, 0.038, (SEPANG_PIT_ZONE.minZ + SEPANG_PIT_ZONE.maxZ) / 2);
  root.add(pitStrip);
  for (let bx = -105; bx <= 65; bx += 30) {
    const banner = new THREE.Mesh(track(new THREE.BoxGeometry(12, 0.7, 0.6)), bannerRedMat);
    banner.position.set(bx, 0.75, 10.6);
    root.add(banner);
  }

  // Stadium Outer Bowl Walls & Tiered Bleachers
  const stadiumWallMat = mat('#334155', 0.85);
  const tierMat = mat('#475569', 0.8);
  const crowdPalette = ['#ef4444', '#f59e0b', '#38bdf8', '#f8fafc', '#10b981'];
  const crowdGeo = track(new THREE.BoxGeometry(1.1, 0.9, 1.1));
  const crowdMats = crowdPalette.map((c) => mat(c, 0.75));

  const bowlSegments: Array<[number, number, number, number]> = [
    [8, -198, 470, 10],    // North stadium stand
    [8, 196, 470, 10],     // South stadium stand
    [-228, -1, 10, 404],   // West stadium stand
    [242, -1, 10, 404],    // East stadium stand
  ];
  for (const [sx, sz, sw, sd] of bowlSegments) {
    const wall = new THREE.Mesh(track(new THREE.BoxGeometry(sw, 11, sd)), stadiumWallMat);
    wall.position.set(sx, 5.5, sz);
    wall.castShadow = true;
    wall.receiveShadow = true;
    root.add(wall);

    const tier = new THREE.Mesh(track(new THREE.BoxGeometry(sw > sd ? sw - 8 : sw + 5, 5.5, sd > sw ? sd - 8 : sd + 5)), tierMat);
    tier.position.set(sx, 2.75, sz);
    root.add(tier);
  }

  // Spectators in Main Grandstand + Buaya & All Fish Species Audience!
  const audience: SepangAudienceMember[] = [];
  for (let i = 0; i < 42; i++) {
    const cx = -44 + i * 3.3;
    const spec = new THREE.Mesh(crowdGeo, crowdMats[i % crowdMats.length]);
    spec.position.set(cx, 3.3, 16);
    root.add(spec);
  }

  // VIP Buaya Spectators cheering from Premier Seat, Marc Marquez Tribune, K1, F & C2!
  const buayaSpots: Array<{ x: number; y: number; z: number; rotY: number; scale: number }> = [
    { x: 42, y: 4.5, z: 20.5, rotY: Math.PI, scale: 1.35 },        // VIP Buaya in Premier Seat
    { x: 12, y: 2.8, z: 14.2, rotY: Math.PI, scale: 1.05 },        // Main Grandstand overlooking Start/Finish
    { x: -201, y: 2.8, z: -12, rotY: Math.PI * 0.5, scale: 1.15 }, // Marc Marquez Tribune
    { x: -195, y: 2.8, z: -46, rotY: Math.PI * 0.65, scale: 1.1 }, // K1 Grandstand
    { x: 204, y: 2.8, z: -34, rotY: -Math.PI * 0.62, scale: 1.1 }, // F Grandstand
    { x: 140, y: 2.2, z: 98, rotY: Math.PI, scale: 1.15 },         // C2 General Admission
  ];
  buayaSpots.forEach((spot, idx) => {
    const buayaGroup = new THREE.Group();
    const tail = new THREE.Group();
    populateCrocodileModel(buayaGroup, tail);
    buayaGroup.scale.setScalar(spot.scale);
    buayaGroup.position.set(spot.x, spot.y, spot.z);
    buayaGroup.rotation.y = spot.rotY;
    root.add(buayaGroup);
    audience.push({ root: buayaGroup, baseY: spot.y, phase: idx * 1.1 });
  });

  // All Fish Species cheering along the Main Grandstand, K1, K2, F & C2!
  const allSpecies = FISH_CONFIG.species;
  allSpecies.forEach((species, idx) => {
    const fishModel = createFishModel(species.id, species.medianKg);
    const fishHolder = new THREE.Group();
    fishHolder.add(fishModel);
    // Distribute fish along the Main Grandstand & other stands
    let fx = -40 + idx * 5.2;
    let fy = 3.2;
    let fz = 13.8;
    let rotY = Math.PI;
    if (idx >= 24) {
      // Put remaining species at K2 & C2 fan zones
      const sub = idx - 24;
      fx = 114 + sub * 5.2;
      fy = 2.6;
      fz = 98;
      rotY = Math.PI;
    }
    fishHolder.scale.setScalar(1.65);
    fishHolder.position.set(fx, fy, fz);
    fishHolder.rotation.y = rotY;
    root.add(fishHolder);
    audience.push({ root: fishHolder, baseY: fy, phase: idx * 0.6 });
  });

  // 8 Stadium Floodlight Towers around the Arena
  const poleMat = mat('#94a3b8', 0.6);
  const lampHeadMat = mat('#f8fafc', 0.2, '#fef08a', 1.4);
  const poleGeo = track(new THREE.CylinderGeometry(0.75, 1.15, 30, 8));
  const headGeo = track(new THREE.BoxGeometry(8.5, 2.8, 1.5));
  const towerPositions: Array<[number, number, number]> = [
    [-218, -188, Math.PI * 0.25],
    [8, -194, 0],
    [232, -188, -Math.PI * 0.25],
    [238, 0, -Math.PI * 0.5],
    [232, 188, -Math.PI * 0.75],
    [8, 192, Math.PI],
    [-218, 188, Math.PI * 0.75],
    [-224, 0, Math.PI * 0.5],
  ];
  for (const [tx, tz, rotY] of towerPositions) {
    const tower = new THREE.Group();
    tower.position.set(tx, 0, tz);
    tower.rotation.y = rotY;
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 13;
    const head = new THREE.Mesh(headGeo, lampHeadMat);
    head.position.set(0, 26, 0.8);
    head.rotation.x = 0.32;
    tower.add(pole, head);
    root.add(tower);
  }

  // Mystery Item Boxes along the circuit
  const itemBoxMeshes = new Map<string, THREE.Mesh>();
  const itemGeo = track(new THREE.BoxGeometry(1.75, 1.75, 1.75));
  const itemMat = mat('#fbbf24', 0.25, '#f59e0b', 0.85);
  for (const box of getSepangItemBoxPositions()) {
    const mesh = new THREE.Mesh(itemGeo, itemMat);
    mesh.position.set(box.x, 1.35, box.z);
    mesh.castShadow = true;
    root.add(mesh);
    itemBoxMeshes.set(box.id, mesh);
  }

  const hazardsGroup = new THREE.Group();
  root.add(hazardsGroup);

  // Giant Crocodile vs Sotong Gergasi Battle Arena beside the circuit (-55, -45)
  const arenaX = -55;
  const arenaZ = -45;
  const pond = new THREE.Mesh(
    track(new THREE.CircleGeometry(13.5, 28)),
    mat('#0284c7', 0.35, '#0ea5e9', 0.25),
  );
  pond.rotation.x = -Math.PI / 2;
  pond.position.set(arenaX, 0.04, arenaZ);
  root.add(pond);

  const clashRing = new THREE.Mesh(
    track(new THREE.RingGeometry(2.2, 3.2, 24)),
    mat('#fde047', 0.3, '#facc15', 0.9),
  );
  clashRing.rotation.x = -Math.PI / 2;
  clashRing.position.set(arenaX, 0.09, arenaZ);
  root.add(clashRing);

  const buaya = new THREE.Group();
  const buayaTail = new THREE.Group();
  const buayaParts = populateCrocodileModel(buaya, buayaTail);
  buaya.scale.setScalar(3.2);
  buaya.position.set(arenaX - 5.2, 0.2, arenaZ + 1.5);
  buaya.rotation.y = Math.PI * 0.42;
  root.add(buaya);

  // Sotong Gergasi (using the game's existing Giant Squid model)
  const sotong = createGiantSquidModel();
  sotong.scale.setScalar(4.2);
  sotong.position.set(arenaX + 5.2, 5.2, arenaZ - 1.5);
  sotong.rotation.y = -Math.PI * 0.58;
  root.add(sotong);

  const monsterFight: SepangMonsterFight = {
    buaya,
    buayaLegs: buayaParts.legs,
    sotong,
    clashRing,
  };

  return {
    root,
    startLights,
    boostPadMaterials,
    itemBoxMeshes,
    hazardsGroup,
    lampHeadMat,
    audience,
    monsterFight,
    dispose() {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
