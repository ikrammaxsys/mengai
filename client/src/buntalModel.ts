import * as THREE from 'three';

const BODY_RADII = new THREE.Vector3(0.52, 0.48, 0.48);
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

interface AnimatedParts {
  body: THREE.Group;
  pectorals: THREE.Group[];
  tail: THREE.Group;
}

const animatedParts = new WeakMap<THREE.Group, AnimatedParts>();

function material(
  color: string,
  options: { roughness?: number; metalness?: number; side?: THREE.Side; flatShading?: boolean } = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.62,
    metalness: options.metalness ?? 0.03,
    flatShading: options.flatShading ?? true,
    side: options.side ?? THREE.FrontSide,
  });
}

function addMesh(
  group: THREE.Group,
  geometry: THREE.BufferGeometry,
  meshMaterial: THREE.Material,
  name: string,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, meshMaterial);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function addEllipsoid(
  group: THREE.Group,
  name: string,
  color: string,
  position: [number, number, number],
  scale: [number, number, number],
  segments = 9,
): THREE.Mesh {
  const mesh = addMesh(
    group,
    new THREE.SphereGeometry(1, segments, Math.max(6, segments - 2)),
    material(color),
    name,
  );
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  return mesh;
}

function addFin(
  group: THREE.Group,
  shape: THREE.Shape,
  name: string,
  color = '#d7c98e',
  depth = 0.055,
): THREE.Mesh {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.01,
    bevelThickness: 0.008,
    curveSegments: 7,
  });
  geometry.translate(0, 0, -depth / 2);
  return addMesh(group, geometry, material(color, { side: THREE.DoubleSide }), name);
}

function surfacePoint(direction: THREE.Vector3): THREE.Vector3 {
  return new THREE.Vector3(
    direction.x * BODY_RADII.x,
    direction.y * BODY_RADII.y,
    direction.z * BODY_RADII.z,
  );
}

function surfaceNormal(point: THREE.Vector3): THREE.Vector3 {
  return new THREE.Vector3(
    point.x / (BODY_RADII.x * BODY_RADII.x),
    point.y / (BODY_RADII.y * BODY_RADII.y),
    point.z / (BODY_RADII.z * BODY_RADII.z),
  ).normalize();
}

function sphereDirections(count: number): THREE.Vector3[] {
  const directions: THREE.Vector3[] = [];
  for (let index = 0; index < count; index++) {
    const y = 1 - 2 * (index + 0.5) / count;
    const ringRadius = Math.sqrt(1 - y * y);
    const angle = index * GOLDEN_ANGLE;
    directions.push(new THREE.Vector3(
      Math.cos(angle) * ringRadius,
      y,
      Math.sin(angle) * ringRadius,
    ));
  }
  return directions;
}

function createBody(group: THREE.Group): void {
  const geometry = new THREE.IcosahedronGeometry(1, 2);
  geometry.scale(BODY_RADII.x, BODY_RADII.y, BODY_RADII.z);
  const positions = geometry.getAttribute('position');
  const colors: number[] = [];
  const back = new THREE.Color('#87934f');
  const flank = new THREE.Color('#bdba79');
  const belly = new THREE.Color('#f0e4c5');

  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index);
    const y = positions.getY(index);
    const z = positions.getZ(index);
    const angle = Math.atan2(z, x);
    const bellyLine = -0.095 + Math.sin(angle * 3) * 0.025 + Math.sin(angle * 7) * 0.01;
    const bellyMix = THREE.MathUtils.smoothstep(y - bellyLine, -0.035, 0.045);
    const topMix = THREE.MathUtils.smoothstep(y, 0.12, 0.45);
    const color = belly.clone().lerp(flank, bellyMix).lerp(back, topMix * 0.78);
    colors.push(color.r, color.g, color.b);
  }

  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const bodyMaterial = material('#ffffff', { flatShading: true });
  bodyMaterial.vertexColors = true;
  addMesh(group, geometry, bodyMaterial, 'buntal-body');
}

function addSpots(group: THREE.Group): void {
  const candidates = sphereDirections(54).filter((direction) =>
    !(direction.x > 0.72 && Math.abs(direction.y) < 0.72)
    && direction.x > -0.94);
  const spotDirections = Array.from({ length: 10 }, (_, index) =>
    candidates[Math.floor((index + 0.5) / 10 * candidates.length)]);
  const smallDirections = Array.from({ length: 18 }, (_, index) =>
    candidates[Math.floor((index + 0.5) / 18 * candidates.length)]);
  const transform = new THREE.Object3D();

  const largeSpots = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    material('#ffffff'),
    spotDirections.length,
  );
  largeSpots.name = 'buntal-back-blotches';
  largeSpots.castShadow = true;
  spotDirections.forEach((direction, index) => {
    const point = surfacePoint(direction);
    const normal = surfaceNormal(point);
    transform.position.copy(point).addScaledVector(normal, 0.006);
    transform.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    const size = 0.035 + (index % 3) * 0.008;
    transform.scale.set(size, size * 0.68, 0.012);
    transform.updateMatrix();
    largeSpots.setMatrixAt(index, transform.matrix);
    largeSpots.setColorAt(index, new THREE.Color(index % 3 === 0 ? '#777f43' : '#858b4b'));
  });
  largeSpots.instanceMatrix.needsUpdate = true;
  if (largeSpots.instanceColor) largeSpots.instanceColor.needsUpdate = true;
  group.add(largeSpots);

  const smallSpots = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    material('#ffffff'),
    smallDirections.length,
  );
  smallSpots.name = 'buntal-small-spots';
  smallSpots.castShadow = true;
  smallDirections.forEach((direction, index) => {
    const point = surfacePoint(direction);
    const normal = surfaceNormal(point);
    transform.position.copy(point).addScaledVector(normal, 0.004);
    transform.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    const size = 0.014 + (index % 3) * 0.003;
    transform.scale.set(size, size * 0.8, 0.007);
    transform.updateMatrix();
    smallSpots.setMatrixAt(index, transform.matrix);
    smallSpots.setColorAt(index, new THREE.Color(index % 4 === 0 ? '#a09a5e' : '#8f9352'));
  });
  smallSpots.instanceMatrix.needsUpdate = true;
  if (smallSpots.instanceColor) smallSpots.instanceColor.needsUpdate = true;
  group.add(smallSpots);

  for (let index = 0; index < 5; index++) {
    const direction = new THREE.Vector3(
      -0.2 + index * 0.1,
      -0.85,
      -0.45 + index * 0.2,
    ).normalize();
    const point = surfacePoint(direction);
    const normal = surfaceNormal(point);
    transform.position.copy(point).addScaledVector(normal, 0.004);
    transform.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    transform.scale.set(0.012, 0.009, 0.006);
    transform.updateMatrix();
    smallSpots.setMatrixAt(index, transform.matrix);
    smallSpots.setColorAt(index, new THREE.Color('#c2b995'));
  }
  smallSpots.instanceMatrix.needsUpdate = true;
  if (smallSpots.instanceColor) smallSpots.instanceColor.needsUpdate = true;
}

function addSpikes(group: THREE.Group): void {
  const candidates = sphereDirections(72).filter((direction) =>
    !(direction.x > 0.7 && Math.abs(direction.y) < 0.7)
    && direction.x > -0.94);
  const directions = Array.from({ length: 30 }, (_, index) =>
    candidates[Math.floor((index + 0.5) / 30 * candidates.length)]);
  const transform = new THREE.Object3D();
  const spikeHeight = 0.12;
  const spikeGeometry = new THREE.ConeGeometry(0.036, spikeHeight, 5, 1);
  const spikes = new THREE.InstancedMesh(
    spikeGeometry,
    material('#ffffff'),
    directions.length,
  );
  spikes.name = 'buntal-spikes';
  spikes.castShadow = true;

  const tips = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.018, 0.035, 5, 1),
    material('#ffffff'),
    directions.length,
  );
  tips.name = 'buntal-spike-tips';
  tips.castShadow = true;

  directions.forEach((direction, index) => {
    const point = surfacePoint(direction);
    const normal = surfaceNormal(point);
    transform.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    transform.position.copy(point).addScaledVector(normal, spikeHeight / 2);
    transform.scale.set(1, 1, 1);
    transform.updateMatrix();
    spikes.setMatrixAt(index, transform.matrix);
    spikes.setColorAt(index, new THREE.Color(index % 4 === 0 ? '#d9ca8d' : '#cbbd7e'));

    transform.position.copy(point).addScaledVector(normal, spikeHeight - 0.0175);
    transform.updateMatrix();
    tips.setMatrixAt(index, transform.matrix);
    tips.setColorAt(index, new THREE.Color('#f1e2b2'));
  });
  spikes.instanceMatrix.needsUpdate = true;
  tips.instanceMatrix.needsUpdate = true;
  if (spikes.instanceColor) spikes.instanceColor.needsUpdate = true;
  if (tips.instanceColor) tips.instanceColor.needsUpdate = true;
  group.add(spikes, tips);
}

function createPectoralFins(group: THREE.Group): THREE.Group[] {
  const pectorals: THREE.Group[] = [];
  for (const side of [-1, 1] as const) {
    const pivot = new THREE.Group();
    pivot.name = `buntal-pectoral-pivot-${side}`;
    pivot.position.set(0.02, -0.17, side * 0.39);
    const fin = new THREE.Shape();
    fin.moveTo(0.045, 0.065);
    fin.quadraticCurveTo(-0.09, 0.06, -0.17, -0.015);
    fin.quadraticCurveTo(-0.26, -0.1, -0.2, -0.19);
    fin.quadraticCurveTo(-0.08, -0.2, 0.055, -0.09);
    fin.closePath();
    addFin(pivot, fin, `buntal-pectoral-fin-${side}`, '#e1d49a', 0.06);

    const edge = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.17, -0.015, side * 0.034),
      new THREE.Vector3(-0.26, -0.1, side * 0.034),
      new THREE.Vector3(-0.2, -0.19, side * 0.034),
      new THREE.Vector3(-0.08, -0.2, side * 0.034),
    ]);
    addMesh(
      pivot,
      new THREE.TubeGeometry(edge, 14, 0.009, 5, false),
      material('#95894f'),
      `buntal-pectoral-edge-${side}`,
    );
    group.add(pivot);
    pectorals.push(pivot);
  }
  return pectorals;
}

function createVerticalFin(group: THREE.Group, side: -1 | 1, name: string): void {
  const pivot = new THREE.Group();
  pivot.name = `buntal-${name}-pivot`;
  pivot.position.set(-0.27, side * 0.36, 0);
  const point = (x: number, y: number): [number, number] => [x, side * y];
  const fin = new THREE.Shape();
  fin.moveTo(...point(0.08, 0));
  fin.quadraticCurveTo(...point(0.07, 0.12), ...point(-0.08, 0.2));
  fin.quadraticCurveTo(...point(-0.21, 0.17), ...point(-0.24, 0.04));
  fin.quadraticCurveTo(...point(-0.1, -0.02), ...point(0.08, 0));
  fin.closePath();
  addFin(pivot, fin, `buntal-${name}`, '#dfd29a', 0.065);
  for (const face of [-1, 1] as const) {
    const edge = new THREE.CatmullRomCurve3([
      new THREE.Vector3(...point(-0.08, 0.2), face * 0.035),
      new THREE.Vector3(...point(-0.21, 0.17), face * 0.035),
      new THREE.Vector3(...point(-0.24, 0.04), face * 0.035),
    ]);
    addMesh(pivot, new THREE.TubeGeometry(edge, 10, 0.008, 5, false),
      material('#a49a5e'), `buntal-${name}-edge-${face}`);
  }
  group.add(pivot);
}

function createTail(group: THREE.Group): THREE.Group {
  const tail = new THREE.Group();
  tail.name = 'buntal-tail-pivot';
  tail.position.set(-0.47, 0, 0);
  addEllipsoid(tail, 'buntal-tail-stalk', '#a8a35f', [-0.105, 0, 0], [0.16, 0.065, 0.065], 7);

  const fin = new THREE.Shape();
  fin.moveTo(-0.19, 0);
  fin.quadraticCurveTo(-0.31, 0.12, -0.43, 0.1);
  fin.quadraticCurveTo(-0.38, 0.015, -0.43, 0);
  fin.quadraticCurveTo(-0.38, -0.015, -0.43, -0.1);
  fin.quadraticCurveTo(-0.31, -0.12, -0.19, 0);
  fin.closePath();
  addFin(tail, fin, 'buntal-tail-fin', '#dfd29a', 0.075);
  const tailEdgePoints = [
    new THREE.Vector3(-0.31, 0.12, 0),
    new THREE.Vector3(-0.43, 0.1, 0),
    new THREE.Vector3(-0.38, 0.015, 0),
    new THREE.Vector3(-0.43, 0, 0),
    new THREE.Vector3(-0.38, -0.015, 0),
    new THREE.Vector3(-0.43, -0.1, 0),
    new THREE.Vector3(-0.31, -0.12, 0),
  ];
  for (const face of [-1, 1] as const) {
    const edge = tailEdgePoints.map((point) => point.clone().setZ(face * 0.04));
    addMesh(tail, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 20, 0.008, 5, false),
      material('#a49a5e'), `buntal-tail-edge-${face}`);
  }
  group.add(tail);
  return tail;
}

function addFace(group: THREE.Group): void {
  for (const side of [-1, 1] as const) {
    const eyeX = 0.24;
    const eyeY = 0.13;
    const eyeSurface = BODY_RADII.z * Math.sqrt(
      1 - (eyeX / BODY_RADII.x) ** 2 - (eyeY / BODY_RADII.y) ** 2,
    );
    addEllipsoid(group, `buntal-eye-sclera-${side}`, '#fff8e9',
      [eyeX, eyeY, side * (eyeSurface + 0.018)], [0.105, 0.112, 0.065], 10);
    addEllipsoid(group, `buntal-eye-ring-${side}`, '#c4a64b',
      [eyeX + 0.012, eyeY - 0.006, side * (eyeSurface + 0.068)], [0.072, 0.078, 0.033], 9);
    addEllipsoid(group, `buntal-eye-pupil-${side}`, '#202a29',
      [eyeX + 0.018, eyeY - 0.009, side * (eyeSurface + 0.091)], [0.05, 0.057, 0.026], 9);
    addEllipsoid(group, `buntal-eye-highlight-${side}`, '#ffffff',
      [eyeX - 0.005, eyeY + 0.02, side * (eyeSurface + 0.112)], [0.015, 0.018, 0.01], 6);

    const browPoints = [
      new THREE.Vector3(eyeX - 0.1, eyeY + 0.09, side * (eyeSurface + 0.032)),
      new THREE.Vector3(eyeX - 0.025, eyeY + 0.12, side * (eyeSurface + 0.052)),
      new THREE.Vector3(eyeX + 0.085, eyeY + 0.07, side * (eyeSurface + 0.035)),
    ];
    addMesh(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(browPoints), 10, 0.013, 5, false),
      material('#747b42'), `buntal-grumpy-brow-${side}`);

    const gillPoints = [
      new THREE.Vector3(0.015, 0.12, side * 0.475),
      new THREE.Vector3(-0.035, 0.06, side * 0.48),
      new THREE.Vector3(-0.025, -0.015, side * 0.48),
      new THREE.Vector3(0.025, -0.055, side * 0.47),
    ];
    addMesh(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(gillPoints), 10, 0.011, 5, false),
      material('#5b6240'), `buntal-gill-slit-${side}`);
  }

  const lipRing = addMesh(
    group,
    new THREE.TorusGeometry(0.057, 0.012, 6, 14),
    material('#f4e6c6'),
    'buntal-mouth-lip-ring',
  );
  lipRing.position.set(0.515, -0.13, 0);
  lipRing.rotation.y = Math.PI / 2;
  addEllipsoid(group, 'buntal-mouth-gap', '#413b32', [0.526, -0.13, 0], [0.025, 0.038, 0.049], 7);
  for (const side of [-1, 1] as const) {
    addEllipsoid(group, `buntal-beak-plate-${side}`, '#f0e3c4',
      [0.552, -0.105, side * 0.019], [0.028, 0.025, 0.025], 7);
  }
}

export function createBuntalModel(): THREE.Group {
  const fish = new THREE.Group();
  fish.name = 'buntal-model';
  const body = new THREE.Group();
  body.name = 'buntal-body-group';
  fish.add(body);

  createBody(body);
  addSpots(body);
  addSpikes(body);
  const pectorals = createPectoralFins(body);
  createVerticalFin(body, 1, 'dorsal-fin');
  createVerticalFin(body, -1, 'anal-fin');
  const tail = createTail(body);
  addFace(body);
  animatedParts.set(fish, { body, pectorals, tail });
  return fish;
}

export function updateBuntalModel(fish: THREE.Group, time: number): void {
  const parts = animatedParts.get(fish);
  if (!parts) return;
  parts.body.position.y = Math.sin(time * 0.0022) * 0.012;
  parts.pectorals.forEach((fin, index) => {
    const phase = time * 0.012 + index * Math.PI;
    fin.rotation.x = Math.sin(phase) * 0.16;
    fin.rotation.y = Math.cos(phase) * 0.08;
  });
  parts.tail.rotation.y = Math.sin(time * 0.006) * 0.16;
}
