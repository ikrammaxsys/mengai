import * as THREE from 'three';
import { FISH_CONFIG, type FishSpeciesId } from '../../shared/fishConfig';
import { createBluegillModel, updateBluegillModel } from './bluegillModel';
import { createBuntalModel, updateBuntalModel } from './buntalModel';
import { createCommonCarpModel, updateCommonCarpModel } from './commonCarpModel';
import { createGiantSquidModel } from './giantSquidModel';
import { createGoldenKoiModel, updateGoldenKoiModel } from './koiModel';
import { createIkanBulanModel, updateIkanBulanModel } from './ikanBulanModel';
import { createLargemouthBassModel, updateLargemouthBassModel } from './largemouthBassModel';
import { createOarfishModel } from './oarfishModel';
import { createRainbowTroutModel, updateRainbowTroutModel } from './rainbowTroutModel';
import { createStingrayModel, updateStingrayModel } from './stingrayModel';
import { createSwordfishModel, updateSwordfishModel } from './swordfishModel';

const fishById = new Map(FISH_CONFIG.species.map((fish) => [fish.id, fish]));

interface FishPalette {
  body: string;
  belly: string;
  fin: string;
  accent: string;
  iris: string;
  lip: string;
}

const PALETTES: Partial<Record<FishSpeciesId, FishPalette>> = {
  bluegill: { body: '#4f86bd', belly: '#9ebbd0', fin: '#315f91', accent: '#69a3ce', iris: '#315f82', lip: '#d76d70' },
  'rainbow-trout': { body: '#b7a06f', belly: '#dcb8a2', fin: '#9a7667', accent: '#c95d70', iris: '#54786e', lip: '#b86d67' },
  'largemouth-bass': { body: '#607d48', belly: '#b2af78', fin: '#485e3b', accent: '#40563a', iris: '#a79449', lip: '#6f5b43' },
  'common-carp': { body: '#b8783f', belly: '#ddb978', fin: '#985e36', accent: '#d7a45d', iris: '#74563b', lip: '#9d6948' },
  'golden-koi': { body: '#fff1dc', belly: '#fff7e9', fin: '#dc8f3d', accent: '#dc5535', iris: '#9a753f', lip: '#cf5e4c' },
  buntal: { body: '#dfa565', belly: '#f1d59d', fin: '#cd894e', accent: '#80664b', iris: '#6f8d6c', lip: '#d68a76' },
  pari: { body: '#7868a8', belly: '#b9a8c2', fin: '#5d557f', accent: '#afa0c8', iris: '#75639a', lip: '#a87991' },
  'ikan-bulan': { body: '#91a8b7', belly: '#c7d2d3', fin: '#7f98a6', accent: '#b9ccd0', iris: '#32464c', lip: '#8aa3ad' },
};

function standardMaterial(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.48,
    metalness: 0.04,
    flatShading: false,
  });
}

function addEllipsoid(
  group: THREE.Group,
  color: string,
  position: [number, number, number],
  scale: [number, number, number],
  segments = 8,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, segments, Math.max(8, segments - 2)),
    standardMaterial(color),
  );
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function addExtrudedShape(
  group: THREE.Group,
  shape: THREE.Shape,
  color: string,
  depth = 0.12,
  position: [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: 0.022,
    bevelThickness: 0.016,
    curveSegments: 12,
  });
  geometry.translate(0, 0, -depth / 2);
  const mesh = new THREE.Mesh(geometry, standardMaterial(color));
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function createFacetedBody(
  group: THREE.Group,
  bodyColor: string,
  bellyColor: string,
  widthScale = 1,
  heightScale = 1,
  pattern: 'none' | 'bluegill' | 'bass' | 'trout' | 'carp' | 'koi' = 'none',
): void {
  const rings = [
    { x: -0.96, radius: 0.05, flatten: 0.38 },
    { x: -0.82, radius: 0.30, flatten: 0.58 },
    { x: -0.62, radius: 0.50, flatten: 0.68 },
    { x: -0.36, radius: 0.66, flatten: 0.76 },
    { x: 0.04, radius: 0.72, flatten: 0.82 },
    { x: 0.38, radius: 0.66, flatten: 0.86 },
    { x: 0.64, radius: 0.52, flatten: 0.86 },
    { x: 0.78, radius: 0.34, flatten: 0.78 },
    { x: 0.86, radius: 0.12, flatten: 0.62 },
  ];
  const radialSegments = 32;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const body = new THREE.Color(bodyColor);
  const belly = new THREE.Color(bellyColor);

  for (let ringIndex = 0; ringIndex < rings.length; ringIndex++) {
    const ring = rings[ringIndex];
    for (let side = 0; side < radialSegments; side++) {
      const angle = side / radialSegments * Math.PI * 2;
      const y = Math.sin(angle) * ring.radius * heightScale;
      const z = Math.cos(angle) * ring.radius * ring.flatten * widthScale;
      positions.push(ring.x, y, z);

      const bellyMix = THREE.MathUtils.smoothstep(y, -0.58, -0.08);
      let tint = belly.clone().lerp(body, 1 - bellyMix);
      const visibleSide = Math.abs(Math.cos(angle)) > 0.24;
      const stripePositions = pattern === 'bluegill'
        ? [-0.48, -0.32, -0.16, 0, 0.16, 0.32]
        : pattern === 'bass'
          ? [-0.55, -0.39, -0.23, -0.07, 0.09, 0.25, 0.41]
          : [];
      if (visibleSide && stripePositions.some((stripeX) => Math.abs(ring.x - stripeX) < 0.035) && y > -0.48 * heightScale && y < 0.48 * heightScale) {
        tint = new THREE.Color(pattern === 'bass' ? '#40563a' : '#3972a9');
      }
      if (visibleSide && pattern === 'trout') {
        const spotBand = Math.sin(ring.x * 9.1) + Math.sin(y * 11.3);
        if (spotBand > 1.08 || (Math.abs(ring.x + 0.18) < 0.08 && Math.abs(y - 0.16) < 0.09)) {
          tint = new THREE.Color('#c95d70');
        }
      }
      if (visibleSide && pattern === 'carp') {
        const scaleRow = Math.floor((y + 0.55) / 0.17);
        const scaleColumn = Math.floor((ring.x + 0.72) / 0.19);
        if ((scaleRow + scaleColumn) % 2 === 0 && ring.x > -0.62 && ring.x < 0.62) {
          tint = new THREE.Color('#d09a55');
        }
      }
      if (visibleSide && pattern === 'koi') {
        if ((ring.x < -0.18 && ring.x > -0.55 && y > 0.02) ||
          (ring.x > 0.02 && ring.x < 0.38 && y < 0.18) ||
          (ring.x > 0.48 && ring.x < 0.68 && y > -0.02)) {
          tint = new THREE.Color('#dc5535');
        }
      }
      colors.push(tint.r, tint.g, tint.b);
    }
  }

  for (let ringIndex = 0; ringIndex < rings.length - 1; ringIndex++) {
    for (let side = 0; side < radialSegments; side++) {
      const nextSide = (side + 1) % radialSegments;
      const a = ringIndex * radialSegments + side;
      const b = ringIndex * radialSegments + nextSide;
      const c = (ringIndex + 1) * radialSegments + side;
      const d = (ringIndex + 1) * radialSegments + nextSide;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const material = standardMaterial('#ffffff');
  material.vertexColors = true;
  const bodyMesh = new THREE.Mesh(geometry, material);
  bodyMesh.name = 'soft-poly-fish-body';
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);
}

function addCharacterEye(
  group: THREE.Group,
  x: number,
  y: number,
  z: number,
  size: number,
  iris: string,
): void {
  addEllipsoid(group, '#fffaf0', [x, y, z], [size, size * 1.08, size * 0.46], 16);
  addEllipsoid(group, iris, [x + size * 0.02, y - size * 0.02, z + size * 0.41], [size * 0.58, size * 0.66, size * 0.24], 14);
  addEllipsoid(group, '#1d2529', [x + size * 0.03, y - size * 0.02, z + size * 0.58], [size * 0.27, size * 0.38, size * 0.12], 12);
  addEllipsoid(group, '#ffffff', [x - size * 0.18, y + size * 0.24, z + size * 0.68], [size * 0.12, size * 0.16, size * 0.07], 10);
}

function addCharacterMouth(
  group: THREE.Group,
  lip: string,
  x = 0.78,
  y = -0.22,
  z = 0.62,
  size = 0.13,
): void {
  addEllipsoid(group, '#49373a', [x, y, z], [size, size * 0.7, size * 0.32], 8);
  addEllipsoid(group, lip, [x - size * 0.08, y + size * 0.38, z + size * 0.28], [size * 0.82, size * 0.14, size * 0.13], 8);
  addEllipsoid(group, '#e58b87', [x - size * 0.04, y - size * 0.28, z + size * 0.29], [size * 0.52, size * 0.13, size * 0.11], 8);
}

function addTail(group: THREE.Group, color: string, width = 0.18, height = 0.58): void {
  const left = new THREE.Shape();
  left.moveTo(-0.86, 0);
  left.quadraticCurveTo(-1.18, 0.28, -1.34, height);
  left.quadraticCurveTo(-1.02, 0.45, -0.76, 0.12);
  left.closePath();
  addExtrudedShape(group, left, color, width);

  const right = new THREE.Shape();
  right.moveTo(-0.86, 0);
  right.quadraticCurveTo(-1.18, -0.28, -1.34, -height);
  right.quadraticCurveTo(-1.02, -0.45, -0.76, -0.12);
  right.closePath();
  addExtrudedShape(group, right, color, width);
}

function addDorsal(group: THREE.Group, color: string, x = -0.08, y = 0.52, width = 0.64, height = 0.5): void {
  const shape = new THREE.Shape();
  shape.moveTo(x - width * 0.5, y - height * 0.22);
  shape.quadraticCurveTo(x - width * 0.23, y + height, x, y + height * 0.72);
  shape.quadraticCurveTo(x + width * 0.35, y + height * 0.42, x + width * 0.5, y - height * 0.22);
  shape.closePath();
  addExtrudedShape(group, shape, color, 0.16);
}

function addPectoral(group: THREE.Group, color: string, side: -1 | 1, y = -0.18): void {
  const shape = new THREE.Shape();
  shape.moveTo(-0.02, y + 0.06);
  shape.quadraticCurveTo(side * 0.18, y - 0.08, side * 0.36, y - 0.34);
  shape.quadraticCurveTo(side * 0.12, y - 0.38, -0.12, y - 0.06);
  shape.closePath();
  addExtrudedShape(group, shape, color, 0.11, [0, 0, side * 0.46]);
}

function addGill(group: THREE.Group, color: string, side: -1 | 1): void {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.28, 0.32, side * 0.48),
    new THREE.Vector3(0.18, 0.05, side * 0.57),
    new THREE.Vector3(0.22, -0.22, side * 0.51),
  ]);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.012, 8, false), standardMaterial(color));
  mesh.castShadow = true;
  group.add(mesh);
}

function addSpots(
  group: THREE.Group,
  color: string,
  points: [number, number, number, number][],
): void {
  for (const [x, y, z, size] of points) {
    addEllipsoid(group, color, [x, y, z], [size, size * 0.82, size * 0.24], 6);
  }
}

function createStandardFish(palette: FishPalette, speciesId: FishSpeciesId): THREE.Group {
  const fish = new THREE.Group();
  const compact = speciesId === 'buntal';
  const pattern = speciesId === 'bluegill'
    ? 'bluegill'
    : speciesId === 'largemouth-bass'
      ? 'bass'
      : speciesId === 'rainbow-trout'
        ? 'trout'
        : speciesId === 'common-carp'
          ? 'carp'
          : speciesId === 'golden-koi'
            ? 'koi'
            : 'none';
  createFacetedBody(
    fish,
    palette.body,
    palette.belly,
    compact ? 0.86 : 1,
    compact ? 1.08 : 1,
    pattern,
  );

  addTail(fish, palette.fin, compact ? 0.14 : 0.16, compact ? 0.42 : 0.58);
  addDorsal(
    fish,
    palette.fin,
    -0.12,
    0.54,
    0.66,
    0.52,
  );
  addPectoral(fish, palette.fin, 1);
  addPectoral(fish, palette.fin, -1);

  addCharacterEye(fish, 0.48, 0.26, 0.56, compact ? 0.14 : 0.16, palette.iris);
  addCharacterEye(fish, 0.18, 0.26, 0.64, compact ? 0.14 : 0.16, palette.iris);
  addGill(fish, palette.accent, 1);
  addGill(fish, palette.accent, -1);

  addEllipsoid(fish, palette.body, [0.66, -0.08, 0.48], [0.24, 0.18, 0.22], 12);
  addCharacterMouth(fish, palette.lip);

  return fish;
}

function disposeGroup(group: THREE.Group): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  group.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      geometries.add(node.geometry);
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) materials.add(material);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}

export function createFishModel(speciesId: FishSpeciesId, weightKg: number): THREE.Group {
  const species = fishById.get(speciesId)!;
  const fish = new THREE.Group();
  const rawFactor = Math.cbrt(Math.max(0.01, weightKg) / species.medianKg);
  const factor = speciesId === 'ikan-bulan' ? Math.min(1.4, rawFactor) : rawFactor;
  fish.scale.setScalar(factor);

  if (speciesId === 'sotong-gergasi') {
    fish.add(createGiantSquidModel());
  } else if (speciesId === 'common-carp') {
    const carp = createCommonCarpModel();
    fish.add(carp);
    fish.userData.animate = (time: number): void => updateCommonCarpModel(carp, time);
  } else if (speciesId === 'largemouth-bass') {
    const bass = createLargemouthBassModel();
    fish.add(bass);
    fish.userData.animate = (time: number): void => updateLargemouthBassModel(bass, time);
  } else if (speciesId === 'rainbow-trout') {
    const trout = createRainbowTroutModel();
    fish.add(trout);
    fish.userData.animate = (time: number): void => updateRainbowTroutModel(trout, time);
  } else if (speciesId === 'bluegill') {
    const bluegill = createBluegillModel();
    fish.add(bluegill);
    fish.userData.animate = (time: number): void => updateBluegillModel(bluegill, time);
  } else if (speciesId === 'todak') {
    const swordfish = createSwordfishModel();
    fish.add(swordfish);
    fish.userData.animate = (time: number): void => updateSwordfishModel(swordfish, time);
  } else if (speciesId === 'golden-koi') {
    const koi = createGoldenKoiModel();
    fish.add(koi);
    fish.userData.animate = (time: number): void => updateGoldenKoiModel(koi, time);
  } else if (speciesId === 'pari') {
    const stingray = createStingrayModel();
    fish.add(stingray);
    fish.userData.animate = (time: number): void => updateStingrayModel(stingray, time);
  } else if (speciesId === 'buntal') {
    const buntal = createBuntalModel();
    fish.add(buntal);
    fish.userData.animate = (time: number): void => updateBuntalModel(buntal, time);
  } else if (speciesId === 'ikan-naga') {
    fish.add(createOarfishModel());
  } else if (speciesId === 'ikan-bulan') {
    const sunfish = createIkanBulanModel();
    fish.add(sunfish);
    fish.userData.animate = (time: number): void => updateIkanBulanModel(sunfish, time);
  } else if (speciesId === 'kasut-lama') {
    addEllipsoid(fish, '#70533d', [0, -0.12, 0], [0.67, 0.32, 0.29], 7);
    addEllipsoid(fish, '#604734', [-0.28, 0.18, 0], [0.31, 0.52, 0.28], 7);
    addEllipsoid(fish, '#805f44', [0.42, -0.12, 0], [0.34, 0.23, 0.28], 7);
  } else {
    const palette = PALETTES[speciesId]!;
    fish.add(createStandardFish(palette, speciesId));
  }

  return fish;
}

export function animateFishModel(fish: THREE.Group, time: number): void {
  const animate = fish.userData.animate;
  if (typeof animate === 'function') animate(time);
}

export class FishArt {
  private readonly previewRenderer: THREE.WebGLRenderer;
  private readonly previewScene = new THREE.Scene();
  private readonly previewCamera = new THREE.PerspectiveCamera(35, 1.5, 0.1, 30);
  private previewFish?: THREE.Group;
  private previewVisible = false;
  private previewEndsAt = 0;
  private readonly iconRenderer: THREE.WebGLRenderer;
  private readonly iconScene = new THREE.Scene();
  private readonly iconCamera = new THREE.PerspectiveCamera(38, 1.5, 0.1, 30);

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.previewRenderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    this.previewRenderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.previewRenderer.setSize(300, 190, false);
    this.previewRenderer.outputColorSpace = THREE.SRGBColorSpace;
    this.previewScene.add(new THREE.HemisphereLight('#fff9e8', '#738b7a', 2.2));
    const key = new THREE.DirectionalLight('#fff5d3', 3);
    key.position.set(-2, 4, 5);
    this.previewScene.add(key);
    this.previewCamera.position.set(0, 0.25, 6);
    this.previewCamera.lookAt(0, 0, 0);

    const iconCanvas = document.createElement('canvas');
    this.iconRenderer = new THREE.WebGLRenderer({ canvas: iconCanvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    this.iconRenderer.setPixelRatio(1);
    this.iconRenderer.setSize(96, 64);
    this.iconRenderer.outputColorSpace = THREE.SRGBColorSpace;
    this.iconScene.add(new THREE.HemisphereLight('#fff9e8', '#738b7a', 2.2));
    const iconKey = new THREE.DirectionalLight('#fff5d3', 3);
    iconKey.position.set(-2, 4, 5);
    this.iconScene.add(iconKey);
    this.iconCamera.position.set(0, 0.1, 5);
    this.iconCamera.lookAt(0, 0, 0);
  }

  show(species: FishSpeciesId, weightKg: number): void {
    if (this.previewFish) {
      this.previewScene.remove(this.previewFish);
      disposeGroup(this.previewFish);
    }
    this.previewFish = createFishModel(species, weightKg);
    this.previewScene.add(this.previewFish);
    this.previewVisible = true;
    this.previewEndsAt = performance.now() + 3200;
  }

  iconDataUrl(species: FishSpeciesId, weightKg: number): string {
    const model = createFishModel(species, weightKg);
    this.iconScene.add(model);
    this.iconRenderer.render(this.iconScene, this.iconCamera);
    const image = this.iconRenderer.domElement.toDataURL('image/png');
    this.iconScene.remove(model);
    disposeGroup(model);
    return image;
  }

  render(now: number): boolean {
    if (!this.previewFish || !this.previewVisible) return false;
    if (now >= this.previewEndsAt) {
      this.previewVisible = false;
    } else {
      animateFishModel(this.previewFish, now);
      this.previewFish.rotation.y = Math.sin(now * 0.0012) * 0.48;
      this.previewFish.rotation.x = Math.sin(now * 0.0008) * 0.08;
    }
    this.previewRenderer.render(this.previewScene, this.previewCamera);
    return this.previewVisible;
  }

  dispose(): void {
    if (this.previewFish) disposeGroup(this.previewFish);
    this.previewRenderer.dispose();
    this.iconRenderer.dispose();
  }
}
