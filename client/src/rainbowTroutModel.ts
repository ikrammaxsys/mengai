import * as THREE from 'three';

const BODY_PROFILE = [
  { x: -0.78, radius: 0.025, flatten: 0.48 },
  { x: -0.68, radius: 0.09, flatten: 0.58 },
  { x: -0.5, radius: 0.155, flatten: 0.7 },
  { x: -0.28, radius: 0.2, flatten: 0.76 },
  { x: -0.02, radius: 0.22, flatten: 0.78 },
  { x: 0.24, radius: 0.21, flatten: 0.79 },
  { x: 0.45, radius: 0.18, flatten: 0.76 },
  { x: 0.61, radius: 0.12, flatten: 0.72 },
  { x: 0.72, radius: 0.05, flatten: 0.65 },
  { x: 0.75, radius: 0.01, flatten: 0.6 },
];

interface AnimatedParts {
  body: THREE.Group;
  tail: THREE.Group;
  pectorals: THREE.Group[];
}

const animatedParts = new WeakMap<THREE.Group, AnimatedParts>();

function material(
  color: string,
  options: { roughness?: number; metalness?: number; side?: THREE.Side } = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.58,
    metalness: options.metalness ?? 0.05,
    flatShading: true,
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
  segments = 8,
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
  color: string,
  depth = 0.07,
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

function addFinEdge(group: THREE.Group, name: string, points: THREE.Vector2[], depth: number): void {
  for (const side of [-1, 1] as const) {
    const edge = points.map((point) => new THREE.Vector3(point.x, point.y, side * (depth / 2 + 0.004)));
    addMesh(
      group,
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 16, 0.007, 5, false),
      material('#485e47'),
      `${name}-${side}`,
    );
  }
}

function profileAt(x: number): (typeof BODY_PROFILE)[number] {
  for (let index = 1; index < BODY_PROFILE.length; index++) {
    const upper = BODY_PROFILE[index];
    if (x <= upper.x) {
      const lower = BODY_PROFILE[index - 1];
      const mix = (x - lower.x) / (upper.x - lower.x);
      return {
        x,
        radius: THREE.MathUtils.lerp(lower.radius, upper.radius, mix),
        flatten: THREE.MathUtils.lerp(lower.flatten, upper.flatten, mix),
      };
    }
  }
  return BODY_PROFILE[BODY_PROFILE.length - 1];
}

function centerYAt(x: number): number {
  return 0.008 * Math.sin(x * 4);
}

function flankZ(x: number, y: number, side: -1 | 1): number {
  const profile = profileAt(x);
  const normalizedY = THREE.MathUtils.clamp((y - centerYAt(x)) / profile.radius, -0.96, 0.96);
  return side * profile.radius * profile.flatten * Math.sqrt(1 - normalizedY * normalizedY);
}

function stripeYAt(x: number): number {
  return centerYAt(x) + 0.012 + Math.sin(x * 4.5) * 0.012;
}

function createBody(group: THREE.Group): void {
  const radialSegments = 24;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const back = new THREE.Color('#50725e');
  const flank = new THREE.Color('#a9c0bd');
  const belly = new THREE.Color('#e6e5d8');
  const stripeTop = new THREE.Color('#d76599');
  const stripeBottom = new THREE.Color('#7f86bd');

  for (const ring of BODY_PROFILE) {
    const centerY = centerYAt(ring.x);
    for (let segment = 0; segment < radialSegments; segment++) {
      const angle = segment / radialSegments * Math.PI * 2;
      const sectionY = Math.sin(angle);
      const y = centerY + sectionY * ring.radius;
      const z = Math.cos(angle) * ring.radius * ring.flatten;
      positions.push(ring.x, y, z);

      const bellyMix = 1 - THREE.MathUtils.smoothstep(sectionY, -0.78, -0.32);
      const backMix = THREE.MathUtils.smoothstep(sectionY, 0.3, 0.96);
      const tint = belly.clone().lerp(flank, bellyMix).lerp(back, backMix * 0.76);
      const visibleSide = Math.abs(Math.cos(angle)) > 0.54;
      const stripeDistance = Math.abs(y - stripeYAt(ring.x));
      if (visibleSide && ring.x > -0.68 && ring.x < 0.36 && stripeDistance < 0.045) {
        const stripeMix = THREE.MathUtils.smoothstep(stripeDistance, 0.045, 0.005);
        tint.lerp(stripeTop.clone().lerp(stripeBottom, sectionY < 0 ? 0.78 : 0.12), stripeMix * 0.88);
      }
      colors.push(tint.r, tint.g, tint.b);
    }
  }

  for (let ring = 0; ring < BODY_PROFILE.length - 1; ring++) {
    for (let segment = 0; segment < radialSegments; segment++) {
      const next = (segment + 1) % radialSegments;
      const a = ring * radialSegments + segment;
      const b = ring * radialSegments + next;
      const c = (ring + 1) * radialSegments + segment;
      const d = (ring + 1) * radialSegments + next;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const bodyMaterial = material('#ffffff', { side: THREE.DoubleSide });
  bodyMaterial.vertexColors = true;
  addMesh(group, geometry, bodyMaterial, 'rainbow-trout-body');
}

function createRainbowBand(group: THREE.Group): void {
  const segments = 28;
  const rowCount = 3;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const bandColors = [
    new THREE.Color('#d85f98'),
    new THREE.Color('#bc75b1'),
    new THREE.Color('#7885c1'),
  ];

  for (const side of [-1, 1] as const) {
    positions.length = 0;
    colors.length = 0;
    indices.length = 0;
    for (let step = 0; step <= segments; step++) {
      const progress = step / segments;
      const x = THREE.MathUtils.lerp(-0.68, 0.34, progress);
      const centerY = stripeYAt(x);
      const taper = Math.sin(progress * Math.PI) ** 0.65;
      const halfHeight = 0.004 + taper * 0.039;
      for (let row = 0; row < rowCount; row++) {
        const vertical = 1 - row;
        const y = centerY + vertical * halfHeight;
        const z = flankZ(x, y, side) + side * 0.012;
        positions.push(x, y, z);
        const color = bandColors[row];
        colors.push(color.r, color.g, color.b);
      }
    }

    for (let step = 0; step < segments; step++) {
      for (let row = 0; row < rowCount - 1; row++) {
        const a = step * rowCount + row;
        const b = a + 1;
        const c = (step + 1) * rowCount + row;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const bandMaterial = material('#ffffff', {
      roughness: 0.42,
      metalness: 0.16,
      side: THREE.DoubleSide,
    });
    bandMaterial.vertexColors = true;
    addMesh(group, geometry, bandMaterial, `rainbow-trout-rainbow-band-${side}`);
  }
}

function addBodySpots(group: THREE.Group): void {
  const spots = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    material('#ffffff'),
    32,
  );
  spots.name = 'rainbow-trout-body-spots';
  spots.castShadow = true;
  const transform = new THREE.Object3D();

  for (let index = 0; index < 32; index++) {
    const column = index % 11;
    const row = Math.floor(index / 11);
    const x = -0.63 + column * 0.083;
    const profile = profileAt(x);
    const side: -1 | 1 = index % 2 === 0 ? -1 : 1;
    const normalizedY = [0.38, 0.66, 0.88][row] + (column % 3) * 0.018;
    const y = centerYAt(x) + profile.radius * normalizedY;
    const z = flankZ(x, y, side);
    const normal = new THREE.Vector3(0.1, y / (profile.radius * profile.radius), side / (profile.radius * profile.flatten)).normalize();
    transform.position.set(x, y, z + side * 0.004);
    transform.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    const size = 0.012 + (index % 3) * 0.003;
    transform.scale.set(size, size * 0.8, 0.006);
    transform.updateMatrix();
    spots.setMatrixAt(index, transform.matrix);
    spots.setColorAt(index, new THREE.Color(index % 4 === 0 ? '#263c36' : '#344840'));
  }
  spots.instanceMatrix.needsUpdate = true;
  if (spots.instanceColor) spots.instanceColor.needsUpdate = true;
  group.add(spots);
}

function addScaleFacets(group: THREE.Group): void {
  const scales = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    material('#ffffff'),
    24,
  );
  scales.name = 'rainbow-trout-scale-facets';
  for (let index = 0; index < 24; index++) {
    const x = -0.53 + Math.floor(index / 4) * 0.105;
    const side: -1 | 1 = index % 2 === 0 ? -1 : 1;
    const row = Math.floor(index / 2) % 2 === 0 ? 1 : -1;
    const y = centerYAt(x) + row * 0.105;
    const z = flankZ(x, y, side);
    const transform = new THREE.Object3D();
    transform.position.set(x, y, z + side * 0.004);
    transform.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0.08, -y * 0.35, side).normalize(),
    );
    transform.scale.set(0.018, 0.012, 0.005);
    transform.updateMatrix();
    scales.setMatrixAt(index, transform.matrix);
    scales.setColorAt(index, new THREE.Color(index % 3 === 0 ? '#d7dfd0' : '#c1d0c8'));
  }
  scales.instanceMatrix.needsUpdate = true;
  if (scales.instanceColor) scales.instanceColor.needsUpdate = true;
  group.add(scales);
}

function addFinSpots(group: THREE.Group, name: string, points: THREE.Vector2[], depth: number): void {
  const spots = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    material('#263b35'),
    points.length * 2,
  );
  spots.name = name;
  spots.castShadow = true;
  const transform = new THREE.Object3D();
  points.forEach((point, index) => {
    for (const sideIndex of [0, 1] as const) {
      const side: -1 | 1 = sideIndex === 0 ? -1 : 1;
      transform.position.set(point.x, point.y, side * (depth / 2 + 0.002));
      transform.scale.set(0.012, 0.01, 0.006);
      transform.updateMatrix();
      spots.setMatrixAt(index * 2 + sideIndex, transform.matrix);
    }
  });
  spots.instanceMatrix.needsUpdate = true;
  group.add(spots);
}

function createDorsalFin(group: THREE.Group): void {
  const dorsal = new THREE.Group();
  dorsal.name = 'rainbow-trout-dorsal-fin-pivot';
  dorsal.position.set(-0.08, 0.195, 0);
  const shape = new THREE.Shape();
  shape.moveTo(-0.24, 0);
  shape.quadraticCurveTo(-0.08, 0.22, 0.05, 0.24);
  shape.quadraticCurveTo(0.18, 0.22, 0.24, 0.02);
  shape.closePath();
  const depth = 0.085;
  addFin(dorsal, shape, 'rainbow-trout-dorsal-fin', '#657e50', depth);
  addFinEdge(dorsal, 'rainbow-trout-dorsal-edge', [
    new THREE.Vector2(-0.08, 0.22),
    new THREE.Vector2(0.05, 0.24),
    new THREE.Vector2(0.18, 0.2),
    new THREE.Vector2(0.24, 0.02),
  ], depth);
  addFinSpots(dorsal, 'rainbow-trout-dorsal-spots', [
    new THREE.Vector2(-0.12, 0.11),
    new THREE.Vector2(-0.02, 0.16),
    new THREE.Vector2(0.09, 0.16),
    new THREE.Vector2(0.17, 0.11),
  ], depth);
  group.add(dorsal);
}

function createAdiposeFin(group: THREE.Group): void {
  const adipose = new THREE.Group();
  adipose.name = 'rainbow-trout-adipose-fin';
  adipose.position.set(-0.48, 0.125, 0);
  const shape = new THREE.Shape();
  shape.moveTo(-0.07, 0);
  shape.quadraticCurveTo(-0.015, 0.095, 0.045, 0.055);
  shape.quadraticCurveTo(0.085, 0.015, 0.075, 0);
  shape.closePath();
  addFin(adipose, shape, 'rainbow-trout-adipose-fin-surface', '#81906a', 0.055);
  group.add(adipose);
}

function createPectoralFins(group: THREE.Group): THREE.Group[] {
  const pectorals: THREE.Group[] = [];
  for (const side of [-1, 1] as const) {
    const pivot = new THREE.Group();
    pivot.name = `rainbow-trout-pectoral-pivot-${side}`;
    pivot.position.set(0.2, -0.065, side * 0.135);
    const shape = new THREE.Shape();
    shape.moveTo(0.04, 0.06);
    shape.quadraticCurveTo(-0.1, 0.025, -0.23, -0.11);
    shape.quadraticCurveTo(-0.28, -0.2, -0.13, -0.22);
    shape.quadraticCurveTo(0.01, -0.18, 0.1, -0.045);
    shape.closePath();
    const depth = 0.07;
    addFin(pivot, shape, `rainbow-trout-pectoral-fin-${side}`, '#d5b6b8', depth);
    addFinEdge(pivot, `rainbow-trout-pectoral-edge-${side}`, [
      new THREE.Vector2(-0.23, -0.11),
      new THREE.Vector2(-0.28, -0.2),
      new THREE.Vector2(-0.13, -0.22),
      new THREE.Vector2(0.01, -0.18),
    ], depth);
    group.add(pivot);
    pectorals.push(pivot);
  }
  return pectorals;
}

function createPelvicFins(group: THREE.Group): void {
  for (const side of [-1, 1] as const) {
    const pelvic = new THREE.Group();
    pelvic.name = `rainbow-trout-pelvic-fin-group-${side}`;
    pelvic.position.set(0.05, -0.17, side * 0.075);
    const shape = new THREE.Shape();
    shape.moveTo(0.07, 0.035);
    shape.quadraticCurveTo(-0.01, -0.11, -0.14, -0.15);
    shape.quadraticCurveTo(-0.105, -0.035, 0.07, 0.035);
    shape.closePath();
    addFin(pelvic, shape, `rainbow-trout-pelvic-fin-${side}`, '#d9c6c4', 0.05);
    group.add(pelvic);
  }
}

function createAnalFin(group: THREE.Group): void {
  const anal = new THREE.Group();
  anal.name = 'rainbow-trout-anal-fin-group';
  anal.position.set(-0.42, -0.13, 0);
  const shape = new THREE.Shape();
  shape.moveTo(-0.15, 0);
  shape.quadraticCurveTo(-0.08, -0.14, 0.08, -0.16);
  shape.quadraticCurveTo(0.18, -0.12, 0.2, -0.015);
  shape.closePath();
  addFin(anal, shape, 'rainbow-trout-anal-fin', '#8e9b77', 0.075);
  group.add(anal);
}

function createTail(group: THREE.Group): THREE.Group {
  const tail = new THREE.Group();
  tail.name = 'rainbow-trout-tail-pivot';
  tail.position.set(-0.69, 0, 0);
  addEllipsoid(tail, 'rainbow-trout-tail-stalk', '#71866e',
    [-0.065, 0, 0], [0.15, 0.055, 0.055], 7);
  const shape = new THREE.Shape();
  shape.moveTo(-0.12, 0.06);
  shape.quadraticCurveTo(-0.25, 0.22, -0.43, 0.2);
  shape.quadraticCurveTo(-0.38, 0.07, -0.28, 0.015);
  shape.quadraticCurveTo(-0.38, -0.07, -0.43, -0.2);
  shape.quadraticCurveTo(-0.24, -0.22, -0.12, -0.06);
  shape.closePath();
  const depth = 0.105;
  addFin(tail, shape, 'rainbow-trout-tail-fin', '#657f52', depth);
  addFinEdge(tail, 'rainbow-trout-tail-edge', [
    new THREE.Vector2(-0.25, 0.22),
    new THREE.Vector2(-0.43, 0.2),
    new THREE.Vector2(-0.38, 0.07),
    new THREE.Vector2(-0.28, 0.015),
  ], depth);
  addFinEdge(tail, 'rainbow-trout-tail-edge-lower', [
    new THREE.Vector2(-0.28, -0.015),
    new THREE.Vector2(-0.38, -0.07),
    new THREE.Vector2(-0.43, -0.2),
    new THREE.Vector2(-0.24, -0.22),
  ], depth);
  addFinSpots(tail, 'rainbow-trout-tail-spots', [
    new THREE.Vector2(-0.2, 0.11),
    new THREE.Vector2(-0.3, 0.14),
    new THREE.Vector2(-0.33, 0.07),
    new THREE.Vector2(-0.2, -0.11),
    new THREE.Vector2(-0.3, -0.14),
    new THREE.Vector2(-0.33, -0.07),
  ], depth);
  group.add(tail);
  return tail;
}

function addHeadFeatures(group: THREE.Group): void {
  const head = new THREE.Group();
  head.name = 'rainbow-trout-head';
  group.add(head);
  addEllipsoid(head, 'rainbow-trout-head-volume', '#8ca99a',
    [0.57, 0.025, 0], [0.17, 0.13, 0.125], 9);

  addEllipsoid(head, 'rainbow-trout-mouth-gap', '#34342f',
    [0.76, -0.057, 0], [0.095, 0.034, 0.085], 8);
  const lowerJaw = new THREE.Group();
  lowerJaw.name = 'rainbow-trout-lower-jaw';
  lowerJaw.position.set(0.59, -0.075, 0);
  addEllipsoid(lowerJaw, 'rainbow-trout-lower-jaw-volume', '#a8b7a0',
    [0.12, -0.025, 0], [0.15, 0.038, 0.105], 8);
  addEllipsoid(lowerJaw, 'rainbow-trout-jaw-line', '#d2c1c0',
    [0.14, 0.002, 0], [0.14, 0.009, 0.085], 7);
  head.add(lowerJaw);

  for (const side of [-1, 1] as const) {
    const lip = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.88, -0.05, side * 0.083),
      new THREE.Vector3(0.78, 0.005, side * 0.11),
      new THREE.Vector3(0.62, 0.025, side * 0.12),
      new THREE.Vector3(0.49, -0.035, side * 0.11),
    ]);
    addMesh(head, new THREE.TubeGeometry(lip, 14, 0.009, 5, false),
      material('#b4c5bb'), `rainbow-trout-upper-lip-${side}`);

    const eyeX = 0.49;
    const eyeY = 0.12;
    const eyeZ = flankZ(eyeX, eyeY, side);
    addEllipsoid(head, `rainbow-trout-eye-sclera-${side}`, '#e4dfc9',
      [eyeX, eyeY, eyeZ + side * 0.018], [0.061, 0.066, 0.034], 10);
    addEllipsoid(head, `rainbow-trout-eye-pupil-${side}`, '#202b29',
      [eyeX + 0.008, eyeY - 0.004, eyeZ + side * 0.043], [0.034, 0.04, 0.022], 9);
    addEllipsoid(head, `rainbow-trout-eye-highlight-${side}`, '#ffffff',
      [eyeX - 0.009, eyeY + 0.02, eyeZ + side * 0.06], [0.011, 0.014, 0.008], 6);

    const gillX = 0.25;
    const gillY = -0.005;
    const gillZ = flankZ(gillX, gillY, side);
    const plate = addEllipsoid(head, `rainbow-trout-gill-cover-${side}`, '#aabdb2',
      [gillX, gillY, gillZ + side * 0.007], [0.075, 0.13, 0.02], 9);
    plate.rotation.z = -0.1;
    addEllipsoid(head, `rainbow-trout-gill-blush-${side}`, '#bc829a',
      [gillX - 0.025, gillY, gillZ + side * 0.023], [0.036, 0.075, 0.011], 8);
    const gillRim = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.31, 0.12, flankZ(0.31, 0.12, side) + side * 0.018),
      new THREE.Vector3(0.34, 0.045, flankZ(0.34, 0.045, side) + side * 0.022),
      new THREE.Vector3(0.33, -0.05, flankZ(0.33, -0.05, side) + side * 0.022),
      new THREE.Vector3(0.27, -0.12, flankZ(0.27, -0.12, side) + side * 0.018),
    ]);
    addMesh(head, new THREE.TubeGeometry(gillRim, 14, 0.008, 5, false),
      material('#e0d5cf'), `rainbow-trout-gill-rim-${side}`);
  }
}

export function createRainbowTroutModel(): THREE.Group {
  const fish = new THREE.Group();
  fish.name = 'rainbow-trout-model';
  const body = new THREE.Group();
  body.name = 'rainbow-trout-body-group';
  fish.add(body);

  createBody(body);
  createRainbowBand(body);
  addBodySpots(body);
  addScaleFacets(body);
  createDorsalFin(body);
  createAdiposeFin(body);
  const pectorals = createPectoralFins(body);
  createPelvicFins(body);
  createAnalFin(body);
  const tail = createTail(body);
  addHeadFeatures(body);
  animatedParts.set(fish, { body, tail, pectorals });
  return fish;
}

export function updateRainbowTroutModel(fish: THREE.Group, time: number): void {
  const parts = animatedParts.get(fish);
  if (!parts) return;
  parts.body.position.y = Math.sin(time * 0.0034) * 0.008;
  parts.body.rotation.z = Math.sin(time * 0.0025) * 0.009;
  parts.tail.rotation.y = Math.sin(time * 0.0048) * 0.19;
  parts.pectorals.forEach((fin, index) => {
    const phase = time * 0.009 + index * Math.PI;
    fin.rotation.x = Math.sin(phase) * 0.075;
    fin.rotation.y = Math.cos(phase) * 0.055;
  });
}
