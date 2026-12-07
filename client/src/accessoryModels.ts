import * as THREE from 'three';

const bucketCrown = new THREE.CylinderGeometry(0.24, 0.32, 0.22, 12);
const bucketBrim = new THREE.CylinderGeometry(0.325, 0.43, 0.09, 12, 1, true);
const capBand = new THREE.CylinderGeometry(0.305, 0.329, 0.06, 12);
const dome = new THREE.SphereGeometry(0.33, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const badge = new THREE.SphereGeometry(0.075, 8, 6);
const visor = new THREE.SphereGeometry(1, 10, 6);

interface CurvedPanelSpec {
  y0: number;
  y1: number;
  thetaStart: number | ((v: number) => number);
  thetaEnd: number | ((v: number) => number);
  offsetIn: number;
  offsetOut: number;
  uSegments?: number;
  vSegments?: number;
}

function torsoRadius(y: number): number {
  if (y > 1.14) {
    const dy = Math.min(0.385, y - 1.14);
    return Math.sqrt(Math.max(0.04, 0.39 * 0.39 - dy * dy));
  }
  if (y < 0.52) {
    const dy = Math.min(0.385, 0.52 - y);
    return Math.sqrt(Math.max(0.04, 0.39 * 0.39 - dy * dy));
  }
  return 0.39;
}

function buildCurvedPanel(spec: CurvedPanelSpec): THREE.BufferGeometry {
  const uSeg = spec.uSegments ?? 12;
  const vSeg = spec.vSegments ?? 4;
  const positions: number[] = [];
  const indices: number[] = [];

  const evalTheta = (fn: number | ((v: number) => number), v: number): number =>
    typeof fn === 'function' ? fn(v) : fn;

  const sample = (u: number, v: number, offset: number): [number, number, number] => {
    const y = spec.y0 + (spec.y1 - spec.y0) * v;
    const t0 = evalTheta(spec.thetaStart, v);
    const t1 = evalTheta(spec.thetaEnd, v);
    const theta = t0 + (t1 - t0) * u;
    const r = torsoRadius(y) + offset;
    return [r * Math.sin(theta), y, r * Math.cos(theta)];
  };

  const addGrid = (
    cols: number,
    rows: number,
    pointAt: (col: number, row: number) => [number, number, number],
    flip: boolean,
  ): void => {
    const base = positions.length / 3;
    for (let row = 0; row <= rows; row++) {
      for (let col = 0; col <= cols; col++) {
        const [x, y, z] = pointAt(col, row);
        positions.push(x, y, z);
      }
    }
    const stride = cols + 1;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const a = base + row * stride + col;
        const b = a + 1;
        const d = a + stride;
        const c = d + 1;
        if (flip) indices.push(a, c, b, a, d, c);
        else indices.push(a, b, c, a, c, d);
      }
    }
  };

  addGrid(uSeg, vSeg, (col, row) => sample(col / uSeg, row / vSeg, spec.offsetOut), false);
  addGrid(uSeg, vSeg, (col, row) => sample(col / uSeg, row / vSeg, spec.offsetIn), true);
  addGrid(1, uSeg, (col, row) => sample(row / uSeg, 1, col === 0 ? spec.offsetIn : spec.offsetOut), false);
  addGrid(1, uSeg, (col, row) => sample(row / uSeg, 0, col === 0 ? spec.offsetIn : spec.offsetOut), true);
  addGrid(1, vSeg, (col, row) => sample(0, row / vSeg, col === 0 ? spec.offsetIn : spec.offsetOut), false);
  addGrid(1, vSeg, (col, row) => sample(1, row / vSeg, col === 0 ? spec.offsetIn : spec.offsetOut), true);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return geometry;
}

function frontNeckTheta(v: number): number {
  return v <= 0.3 ? 0.2 : 0.2 + ((v - 0.3) / 0.7) * 0.32;
}

function armholeArcOffset(v: number): number {
  return Math.sin(Math.pow(Math.max(0, Math.min(1, v)), 0.75) * 2.85) * 0.68;
}

function frontArmholeTheta(v: number): number {
  return Math.PI / 2 - armholeArcOffset(v);
}

function backArmholeThetaAtY(y: number): number {
  const v = (y - 0.76) / (1.17 - 0.76);
  return Math.PI / 2 + armholeArcOffset(v);
}

const vestGeometries = {
  lowerWrap: buildCurvedPanel({
    y0: 0.555,
    y1: 0.765,
    thetaStart: 0.2,
    thetaEnd: Math.PI * 2 - 0.2,
    offsetIn: -0.004,
    offsetOut: 0.026,
    uSegments: 28,
    vSegments: 3,
  }),
  leftChest: buildCurvedPanel({
    y0: 0.76,
    y1: 1.17,
    thetaStart: (v) => frontNeckTheta(v),
    thetaEnd: (v) => frontArmholeTheta(v),
    offsetIn: -0.004,
    offsetOut: 0.026,
    uSegments: 10,
    vSegments: 7,
  }),
  rightChest: buildCurvedPanel({
    y0: 0.76,
    y1: 1.17,
    thetaStart: (v) => Math.PI * 2 - frontArmholeTheta(v),
    thetaEnd: (v) => Math.PI * 2 - frontNeckTheta(v),
    offsetIn: -0.004,
    offsetOut: 0.026,
    uSegments: 10,
    vSegments: 7,
  }),
  midBack: buildCurvedPanel({
    y0: 0.76,
    y1: 1.045,
    thetaStart: (v) => backArmholeThetaAtY(0.76 + v * (1.045 - 0.76)),
    thetaEnd: (v) => Math.PI * 2 - backArmholeThetaAtY(0.76 + v * (1.045 - 0.76)),
    offsetIn: -0.004,
    offsetOut: 0.026,
    uSegments: 14,
    vSegments: 5,
  }),
  upperBackYoke: buildCurvedPanel({
    y0: 1.04,
    y1: 1.172,
    thetaStart: (v) => backArmholeThetaAtY(1.04 + v * (1.172 - 1.04)),
    thetaEnd: (v) => Math.PI * 2 - backArmholeThetaAtY(1.04 + v * (1.172 - 1.04)),
    offsetIn: -0.004,
    offsetOut: 0.03,
    uSegments: 14,
    vSegments: 4,
  }),
  shoulderYoke: buildCurvedPanel({
    y0: 1.166,
    y1: 1.248,
    thetaStart: (v) => 0.52 + v * 0.05,
    thetaEnd: (v) => Math.PI * 2 - (0.52 + v * 0.05),
    offsetIn: -0.004,
    offsetOut: 0.03,
    uSegments: 26,
    vSegments: 3,
  }),
  collarBand: buildCurvedPanel({
    y0: 1.238,
    y1: 1.286,
    thetaStart: (v) => 0.58 + v * 0.07,
    thetaEnd: (v) => Math.PI * 2 - (0.58 + v * 0.07),
    offsetIn: -0.008,
    offsetOut: 0.034,
    uSegments: 22,
    vSegments: 2,
  }),
  waistHem: buildCurvedPanel({
    y0: 0.535,
    y1: 0.572,
    thetaStart: 0.185,
    thetaEnd: Math.PI * 2 - 0.185,
    offsetIn: -0.004,
    offsetOut: 0.031,
    uSegments: 28,
    vSegments: 1,
  }),
  leftPlacket: buildCurvedPanel({
    y0: 0.535,
    y1: 1.17,
    thetaStart: (v) => {
      const y = 0.535 + v * (1.17 - 0.535);
      return y <= 0.76 ? 0.18 : frontNeckTheta((y - 0.76) / (1.17 - 0.76)) - 0.02;
    },
    thetaEnd: (v) => {
      const y = 0.535 + v * (1.17 - 0.535);
      return (y <= 0.76 ? 0.18 : frontNeckTheta((y - 0.76) / (1.17 - 0.76)) - 0.02) + 0.052;
    },
    offsetIn: -0.003,
    offsetOut: 0.031,
    uSegments: 2,
    vSegments: 7,
  }),
  rightPlacket: buildCurvedPanel({
    y0: 0.535,
    y1: 1.17,
    thetaStart: (v) => {
      const y = 0.535 + v * (1.17 - 0.535);
      const inner = y <= 0.76 ? 0.18 : frontNeckTheta((y - 0.76) / (1.17 - 0.76)) - 0.02;
      return Math.PI * 2 - inner - 0.052;
    },
    thetaEnd: (v) => {
      const y = 0.535 + v * (1.17 - 0.535);
      const inner = y <= 0.76 ? 0.18 : frontNeckTheta((y - 0.76) / (1.17 - 0.76)) - 0.02;
      return Math.PI * 2 - inner;
    },
    offsetIn: -0.003,
    offsetOut: 0.031,
    uSegments: 2,
    vSegments: 7,
  }),
  chestStrap: buildCurvedPanel({
    y0: 0.775,
    y1: 0.814,
    thetaStart: -0.22,
    thetaEnd: 0.22,
    offsetIn: 0.002,
    offsetOut: 0.032,
    uSegments: 6,
    vSegments: 1,
  }),
  leftSideTab: buildCurvedPanel({
    y0: 0.625,
    y1: 0.662,
    thetaStart: 1.78,
    thetaEnd: 2.14,
    offsetIn: 0.022,
    offsetOut: 0.037,
    uSegments: 4,
    vSegments: 1,
  }),
  rightSideTab: buildCurvedPanel({
    y0: 0.625,
    y1: 0.662,
    thetaStart: Math.PI * 2 - 2.14,
    thetaEnd: Math.PI * 2 - 1.78,
    offsetIn: 0.022,
    offsetOut: 0.037,
    uSegments: 4,
    vSegments: 1,
  }),
  leftLowerPocket: buildCurvedPanel({
    y0: 0.595,
    y1: 0.735,
    thetaStart: 0.33,
    thetaEnd: 0.82,
    offsetIn: 0.02,
    offsetOut: 0.056,
    uSegments: 6,
    vSegments: 2,
  }),
  leftLowerFlap: buildCurvedPanel({
    y0: 0.708,
    y1: 0.758,
    thetaStart: 0.31,
    thetaEnd: 0.84,
    offsetIn: 0.022,
    offsetOut: 0.062,
    uSegments: 6,
    vSegments: 1,
  }),
  rightLowerPocket: buildCurvedPanel({
    y0: 0.595,
    y1: 0.735,
    thetaStart: Math.PI * 2 - 0.82,
    thetaEnd: Math.PI * 2 - 0.33,
    offsetIn: 0.02,
    offsetOut: 0.056,
    uSegments: 6,
    vSegments: 2,
  }),
  rightLowerFlap: buildCurvedPanel({
    y0: 0.708,
    y1: 0.758,
    thetaStart: Math.PI * 2 - 0.84,
    thetaEnd: Math.PI * 2 - 0.31,
    offsetIn: 0.022,
    offsetOut: 0.062,
    uSegments: 6,
    vSegments: 1,
  }),
  upperRightPocket: buildCurvedPanel({
    y0: 0.895,
    y1: 1.015,
    thetaStart: Math.PI * 2 - 0.8,
    thetaEnd: Math.PI * 2 - 0.42,
    offsetIn: 0.02,
    offsetOut: 0.049,
    uSegments: 5,
    vSegments: 2,
  }),
  upperRightFlap: buildCurvedPanel({
    y0: 0.99,
    y1: 1.032,
    thetaStart: Math.PI * 2 - 0.82,
    thetaEnd: Math.PI * 2 - 0.4,
    offsetIn: 0.022,
    offsetOut: 0.055,
    uSegments: 5,
    vSegments: 1,
  }),
  flyPatch: buildCurvedPanel({
    y0: 0.905,
    y1: 0.998,
    thetaStart: 0.43,
    thetaEnd: 0.77,
    offsetIn: 0.02,
    offsetOut: 0.047,
    uSegments: 5,
    vSegments: 2,
  }),
  frontKeeperTab: buildCurvedPanel({
    y0: 1.015,
    y1: 1.06,
    thetaStart: 0.55,
    thetaEnd: 0.65,
    offsetIn: 0.022,
    offsetOut: 0.042,
    uSegments: 2,
    vSegments: 1,
  }),
  backKeeperTab: buildCurvedPanel({
    y0: 1.068,
    y1: 1.132,
    thetaStart: Math.PI - 0.06,
    thetaEnd: Math.PI + 0.06,
    offsetIn: 0.026,
    offsetOut: 0.044,
    uSegments: 2,
    vSegments: 1,
  }),
  backPouch: buildCurvedPanel({
    y0: 0.605,
    y1: 0.815,
    thetaStart: Math.PI - 0.48,
    thetaEnd: Math.PI + 0.48,
    offsetIn: 0.02,
    offsetOut: 0.055,
    uSegments: 10,
    vSegments: 3,
  }),
  backPouchFlap: buildCurvedPanel({
    y0: 0.785,
    y1: 0.845,
    thetaStart: Math.PI - 0.5,
    thetaEnd: Math.PI + 0.5,
    offsetIn: 0.022,
    offsetOut: 0.061,
    uSegments: 10,
    vSegments: 1,
  }),
  claspBox: new THREE.BoxGeometry(0.064, 0.05, 0.022),
  dRing: new THREE.TorusGeometry(0.024, 0.0065, 6, 12),
  snapButton: new THREE.SphereGeometry(0.015, 8, 6),
};

function piece(root: THREE.Group, geometry: THREE.BufferGeometry, color: string, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.92, flatShading: true, side: THREE.DoubleSide }));
  mesh.userData.sharedShopGeometry = true;
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  root.add(mesh);
  return mesh;
}

function addVestMesh(root: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.sharedShopGeometry = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);
  return mesh;
}

function placeOnTorso(mesh: THREE.Object3D, y: number, theta: number, offset: number): void {
  const r = torsoRadius(y) + offset;
  mesh.position.set(r * Math.sin(theta), y, r * Math.cos(theta));
  mesh.rotation.y = theta;
}

const tuxedoGeometries = {
  jacket: buildCurvedPanel({ y0: 0.5, y1: 1.2, thetaStart: 0, thetaEnd: Math.PI * 2, offsetIn: 0.008, offsetOut: 0.018, uSegments: 32, vSegments: 12 }),
  shirt: buildCurvedPanel({ y0: 0.69, y1: 1.2, thetaStart: (v) => -0.13 - v * 0.19, thetaEnd: (v) => 0.13 + v * 0.19, offsetIn: 0.02, offsetOut: 0.025, vSegments: 10 }),
  leftLapel: buildCurvedPanel({ y0: 0.76, y1: 1.2, thetaStart: (v) => -0.12 - v * 0.53, thetaEnd: (v) => -0.09 - v * 0.25, offsetIn: 0.027, offsetOut: 0.036, vSegments: 10 }),
  rightLapel: buildCurvedPanel({ y0: 0.76, y1: 1.2, thetaStart: (v) => 0.09 + v * 0.25, thetaEnd: (v) => 0.12 + v * 0.53, offsetIn: 0.027, offsetOut: 0.036, vSegments: 10 }),
  bowWing: new THREE.ConeGeometry(0.047, 0.075, 4),
  knot: new THREE.SphereGeometry(0.026, 10, 8),
  button: new THREE.SphereGeometry(0.012, 8, 6),
  pocketSquare: buildCurvedPanel({ y0: 0.98, y1: 1.025, thetaStart: 0.43, thetaEnd: 0.65, offsetIn: 0.021, offsetOut: 0.029 }),
};

function createTuxedo(): THREE.Group {
  const root = new THREE.Group();
  const jacket = new THREE.MeshStandardMaterial({ color: '#20242b', roughness: 0.76 });
  const satin = new THREE.MeshStandardMaterial({ color: '#414752', roughness: 0.36 });
  const white = new THREE.MeshStandardMaterial({ color: '#fff8e9', roughness: 0.8 });
  const black = new THREE.MeshStandardMaterial({ color: '#11151b', roughness: 0.5 });
  addVestMesh(root, tuxedoGeometries.jacket, jacket);
  addVestMesh(root, tuxedoGeometries.shirt, white);
  addVestMesh(root, tuxedoGeometries.leftLapel, satin);
  addVestMesh(root, tuxedoGeometries.rightLapel, satin);
  addVestMesh(root, tuxedoGeometries.pocketSquare, white);
  for (const side of [-1, 1]) {
    const wing = addVestMesh(root, tuxedoGeometries.bowWing, black);
    wing.position.set(side * 0.035, 1.16, torsoRadius(1.16) + 0.06);
    wing.rotation.z = side * Math.PI / 2;
    wing.rotation.x = Math.PI / 4;
    wing.name = 'tuxedo-bow-wing';
  }
  const knot = addVestMesh(root, tuxedoGeometries.knot, black);
  placeOnTorso(knot, 1.16, 0, 0.06);
  for (const y of [1.055, 0.96, 0.865]) {
    const button = addVestMesh(root, tuxedoGeometries.button, black);
    placeOnTorso(button, y, 0, 0.038);
  }
  return root;
}

const bajuMelayuGeometries = {
  tunic: buildCurvedPanel({ y0: 0.48, y1: 1.2, thetaStart: 0, thetaEnd: Math.PI * 2, offsetIn: 0.008, offsetOut: 0.018, uSegments: 32, vSegments: 12 }),
  collar: new THREE.CylinderGeometry(0.394, 0.414, 0.09, 24, 1, true),
  placket: buildCurvedPanel({ y0: 0.91, y1: 1.2, thetaStart: -0.045, thetaEnd: 0.045, offsetIn: 0.022, offsetOut: 0.028 }),
  button: new THREE.SphereGeometry(0.013, 8, 6),
  samping: new THREE.CylinderGeometry(0.425, 0.44, 0.26, 32, 1, true),
  border: new THREE.CylinderGeometry(0.441, 0.442, 0.018, 32, 1, true),
  diamond: new THREE.OctahedronGeometry(0.022),
};

function createBajuMelayu(): THREE.Group {
  const root = new THREE.Group();
  const green = new THREE.MeshStandardMaterial({ color: '#236b55', roughness: 0.78, side: THREE.DoubleSide });
  const deepGreen = new THREE.MeshStandardMaterial({ color: '#18503e', roughness: 0.8 });
  const songket = new THREE.MeshStandardMaterial({ color: '#9a7437', roughness: 0.8, side: THREE.DoubleSide });
  const gold = new THREE.MeshStandardMaterial({ color: '#e3c278', roughness: 0.48, metalness: 0.25, side: THREE.DoubleSide });
  addVestMesh(root, bajuMelayuGeometries.tunic, green);
  addVestMesh(root, bajuMelayuGeometries.placket, deepGreen);
  const collar = addVestMesh(root, bajuMelayuGeometries.collar, green);
  collar.position.y = 1.2;
  collar.name = 'baju-melayu-collar';
  for (const y of [1.205, 1.15, 1.095, 1.04, 0.985]) {
    const button = addVestMesh(root, bajuMelayuGeometries.button, gold);
    placeOnTorso(button, y, 0, 0.043);
    button.name = 'baju-melayu-button';
  }
  const samping = addVestMesh(root, bajuMelayuGeometries.samping, songket);
  samping.position.y = 0.565;
  samping.name = 'baju-melayu-samping';
  for (const y of [0.444, 0.686]) {
    const border = addVestMesh(root, bajuMelayuGeometries.border, gold);
    border.position.y = y;
    if (y > 0.6) border.scale.set(0.967, 1, 0.967);
  }
  for (let index = 0; index < 20; index++) {
    const theta = index * Math.PI / 10;
    for (const [y, radius] of [[0.51, 0.438], [0.615, 0.432]] as const) {
      const motif = addVestMesh(root, bajuMelayuGeometries.diamond, gold);
      motif.position.set(Math.sin(theta) * radius, y, Math.cos(theta) * radius);
      motif.rotation.y = theta;
      motif.scale.set(0.7, 1, 0.25);
    }
  }
  return root;
}

export function createBodyAccessory(id: string): THREE.Group | null {
  if (id === 'baju-melayu') return createBajuMelayu();
  if (id === 'classic-tuxedo') return createTuxedo();
  if (id !== 'fishing-vest') return null;

  const root = new THREE.Group();
  const sage = new THREE.MeshStandardMaterial({ color: '#6d8b67', roughness: 0.84 });
  const deepOlive = new THREE.MeshStandardMaterial({ color: '#4e694b', roughness: 0.86 });
  const pocketOlive = new THREE.MeshStandardMaterial({ color: '#839973', roughness: 0.86 });
  const khaki = new THREE.MeshStandardMaterial({ color: '#c5b286', roughness: 0.82 });
  const fleece = new THREE.MeshStandardMaterial({ color: '#f1e8d2', roughness: 0.94 });
  const brass = new THREE.MeshStandardMaterial({ color: '#d8b254', roughness: 0.42, metalness: 0.45 });
  const flyCoral = new THREE.MeshStandardMaterial({ color: '#de6c54', roughness: 0.72 });
  const flyTeal = new THREE.MeshStandardMaterial({ color: '#4ba0a2', roughness: 0.72 });

  addVestMesh(root, vestGeometries.lowerWrap, sage);
  addVestMesh(root, vestGeometries.leftChest, sage);
  addVestMesh(root, vestGeometries.rightChest, sage);
  addVestMesh(root, vestGeometries.midBack, sage);

  addVestMesh(root, vestGeometries.upperBackYoke, deepOlive);
  addVestMesh(root, vestGeometries.shoulderYoke, deepOlive);
  addVestMesh(root, vestGeometries.waistHem, deepOlive);
  addVestMesh(root, vestGeometries.leftPlacket, deepOlive);
  addVestMesh(root, vestGeometries.rightPlacket, deepOlive);
  addVestMesh(root, vestGeometries.chestStrap, deepOlive);
  addVestMesh(root, vestGeometries.leftSideTab, deepOlive);
  addVestMesh(root, vestGeometries.rightSideTab, deepOlive);

  addVestMesh(root, vestGeometries.collarBand, khaki);

  addVestMesh(root, vestGeometries.leftLowerPocket, pocketOlive);
  addVestMesh(root, vestGeometries.rightLowerPocket, pocketOlive);
  addVestMesh(root, vestGeometries.upperRightPocket, pocketOlive);
  addVestMesh(root, vestGeometries.backPouch, pocketOlive);

  addVestMesh(root, vestGeometries.leftLowerFlap, khaki);
  addVestMesh(root, vestGeometries.rightLowerFlap, khaki);
  addVestMesh(root, vestGeometries.upperRightFlap, khaki);
  addVestMesh(root, vestGeometries.backPouchFlap, khaki);
  addVestMesh(root, vestGeometries.frontKeeperTab, khaki);
  addVestMesh(root, vestGeometries.backKeeperTab, khaki);

  addVestMesh(root, vestGeometries.flyPatch, fleece);

  const clasp = addVestMesh(root, vestGeometries.claspBox, brass);
  placeOnTorso(clasp, 0.795, 0, 0.032);

  const frontRing = addVestMesh(root, vestGeometries.dRing, brass);
  placeOnTorso(frontRing, 1.008, 0.6, 0.044);

  const backRing = addVestMesh(root, vestGeometries.dRing, brass);
  placeOnTorso(backRing, 1.055, Math.PI, 0.045);

  for (const [y, theta, offset] of [
    [0.722, 0.575, 0.061],
    [0.722, -0.575, 0.061],
    [1.002, -0.61, 0.054],
    [0.8, Math.PI, 0.06],
  ] as const) {
    const snap = addVestMesh(root, vestGeometries.snapButton, brass);
    placeOnTorso(snap, y, theta, offset);
  }

  const lureA = addVestMesh(root, vestGeometries.snapButton, flyCoral);
  placeOnTorso(lureA, 0.962, 0.54, 0.048);
  lureA.scale.set(0.85, 0.85, 0.65);

  const lureB = addVestMesh(root, vestGeometries.snapButton, flyTeal);
  placeOnTorso(lureB, 0.938, 0.66, 0.048);
  lureB.scale.set(0.85, 0.85, 0.65);

  return root;
}

export function createHeadAccessory(id: string): THREE.Group | null {
  const root = new THREE.Group();
  root.position.set(0, 1.72, 0.04);
  switch (id) {
    case 'tide-bucket-hat':
      piece(root, bucketCrown, '#668fae', 0, 0.16, 0);
      piece(root, bucketBrim, '#4c7897', 0, 0.02, 0);
      piece(root, capBand, '#cbba8e', 0, 0.07, 0);
      break;
    case 'coral-beanie':
      piece(root, dome, '#cb7a6d', 0, 0.025, 0).scale.y = 0.86;
      piece(root, capBand, '#aa5f55', 0, 0.035, 0);
      piece(root, badge, '#ead5ab', 0, 0.32, 0);
      break;
    case 'buaya-cap':
      piece(root, dome, '#79a284', 0, 0.025, 0).scale.y = 0.66;
      piece(root, visor, '#4c8167', 0, 0.037, 0.27).scale.set(0.29, 0.04, 0.26);
      for (const x of [-0.13, 0.13]) {
        piece(root, badge, '#b8d2a5', x, 0.2, 0.17);
        piece(root, badge, '#284941', x, 0.22, 0.225).scale.setScalar(0.37);
      }
      break;
    default:
      return null;
  }
  return root;
}

const talismanPlate = new THREE.BoxGeometry(0.23, 0.34, 0.055);
const talismanSeal = new THREE.TorusGeometry(0.065, 0.014, 6, 12);
const talismanCord = new THREE.TorusGeometry(0.05, 0.012, 6, 12);
const talismanTassel = new THREE.ConeGeometry(0.045, 0.14, 6);

export function createHeldAccessory(id: string): THREE.Group | null {
  if (id !== 'tangkal-halau-hantu') return null;
  const root = new THREE.Group();
  root.name = 'tangkal-halau-hantu';
  root.position.set(-0.48, 0.8, 0.28);
  piece(root, talismanPlate, '#e8c76b', 0, 0, 0);
  piece(root, talismanSeal, '#a83232', 0, 0.025, 0.035);
  piece(root, talismanCord, '#a83232', 0, 0.2, 0);
  piece(root, talismanTassel, '#a83232', 0, -0.22, 0);
  return root;
}
