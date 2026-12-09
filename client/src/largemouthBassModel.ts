import * as THREE from 'three';

const BODY_PROFILE = [
  { x: -0.78, radius: 0.035, flatten: 0.42 },
  { x: -0.68, radius: 0.12, flatten: 0.55 },
  { x: -0.52, radius: 0.2, flatten: 0.67 },
  { x: -0.3, radius: 0.255, flatten: 0.72 },
  { x: -0.02, radius: 0.285, flatten: 0.73 },
  { x: 0.24, radius: 0.28, flatten: 0.72 },
  { x: 0.46, radius: 0.235, flatten: 0.76 },
  { x: 0.61, radius: 0.17, flatten: 0.76 },
  { x: 0.72, radius: 0.075, flatten: 0.68 },
  { x: 0.76, radius: 0.012, flatten: 0.6 },
];

interface AnimatedParts {
  body: THREE.Group;
  tail: THREE.Group;
  pectorals: THREE.Group[];
  lowerJaw: THREE.Group;
}

const animatedParts = new WeakMap<THREE.Group, AnimatedParts>();

function material(
  color: string,
  options: { roughness?: number; metalness?: number; side?: THREE.Side } = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.6,
    metalness: options.metalness ?? 0.04,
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
  depth = 0.085,
): THREE.Mesh {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.012,
    bevelThickness: 0.009,
    curveSegments: 8,
  });
  geometry.translate(0, 0, -depth / 2);
  return addMesh(group, geometry, material(color, { side: THREE.DoubleSide }), name);
}

function addFinEdge(
  group: THREE.Group,
  name: string,
  points: THREE.Vector2[],
  depth: number,
  color = '#465a34',
): void {
  for (const side of [-1, 1] as const) {
    const edge = points.map((point) => new THREE.Vector3(point.x, point.y, side * (depth / 2 + 0.004)));
    addMesh(
      group,
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 16, 0.008, 5, false),
      material(color),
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

function flankZ(x: number, y: number, side: -1 | 1): number {
  const profile = profileAt(x);
  const normalizedY = THREE.MathUtils.clamp(y / profile.radius, -0.96, 0.96);
  return side * profile.radius * profile.flatten * Math.sqrt(1 - normalizedY * normalizedY);
}

function createBody(group: THREE.Group): void {
  const radialSegments = 24;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const back = new THREE.Color('#445c37');
  const flank = new THREE.Color('#91aa5b');
  const belly = new THREE.Color('#e6dfbd');

  for (let ringIndex = 0; ringIndex < BODY_PROFILE.length; ringIndex++) {
    const ring = BODY_PROFILE[ringIndex];
    const centerY = 0.012 * Math.sin(ring.x * 5);
    for (let segment = 0; segment < radialSegments; segment++) {
      const angle = segment / radialSegments * Math.PI * 2;
      const sectionY = Math.sin(angle);
      const y = centerY + sectionY * ring.radius;
      const z = Math.cos(angle) * ring.radius * ring.flatten;
      positions.push(ring.x, y, z);

      const bellyMix = 1 - THREE.MathUtils.smoothstep(sectionY, -0.78, -0.34);
      const backMix = THREE.MathUtils.smoothstep(sectionY, 0.28, 0.96);
      const tint = belly.clone().lerp(flank, bellyMix).lerp(back, backMix * 0.72);
      const stripeY = centerY + 0.025 + Math.sin(ring.x * 5.2) * 0.018;
      if (Math.abs(Math.cos(angle)) > 0.56
        && ring.x > -0.63 && ring.x < 0.3
        && Math.abs(y - stripeY) < 0.055) {
        tint.lerp(new THREE.Color('#36482d'), 0.86);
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
  addMesh(group, geometry, bodyMaterial, 'largemouth-bass-body');

  for (const side of [-1, 1] as const) {
    const stripePoints: THREE.Vector3[] = [];
    for (let index = 0; index <= 12; index++) {
      const x = -0.61 + index * 0.071;
      const centerY = 0.012 * Math.sin(x * 5);
      const y = centerY + 0.025 + Math.sin(x * 5.2) * 0.018;
      stripePoints.push(new THREE.Vector3(x, y, flankZ(x, y, side) + side * 0.006));
    }
    addMesh(
      group,
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(stripePoints), 32, 0.025, 5, false),
      material('#394b2e'),
      `largemouth-bass-lateral-stripe-${side}`,
    );

    const blotches = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      material('#ffffff'),
      8,
    );
    blotches.name = `largemouth-bass-stripe-blotches-${side}`;
    blotches.castShadow = true;
    const transform = new THREE.Object3D();
    for (let index = 0; index < 8; index++) {
      const x = -0.55 + index * 0.105;
      const y = 0.025 + Math.sin(x * 5.2) * 0.018;
      const z = flankZ(x, y, side);
      const normal = new THREE.Vector3(0.12, -y * 0.25, side).normalize();
      transform.position.set(x, y, z + side * 0.008);
      transform.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      transform.scale.set(0.075 + (index % 2) * 0.012, 0.046, 0.009);
      transform.updateMatrix();
      blotches.setMatrixAt(index, transform.matrix);
      blotches.setColorAt(index, new THREE.Color(index % 2 === 0 ? '#33462c' : '#405333'));
    }
    blotches.instanceMatrix.needsUpdate = true;
    if (blotches.instanceColor) blotches.instanceColor.needsUpdate = true;
    group.add(blotches);
  }

  const scales = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    material('#ffffff'),
    24,
  );
  scales.name = 'largemouth-bass-scale-facets';
  scales.castShadow = true;
  const transform = new THREE.Object3D();
  for (let index = 0; index < 24; index++) {
    const side: -1 | 1 = index % 2 === 0 ? -1 : 1;
    const column = Math.floor(index / 4);
    const row = Math.floor(index / 2) % 2 === 0 ? 1 : -1;
    const x = -0.49 + column * 0.105;
    const y = row * 0.14 + Math.sin(x * 5) * 0.01;
    const z = flankZ(x, y, side);
    transform.position.set(x, y, z + side * 0.005);
    transform.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0.08, -y * 0.3, side).normalize(),
    );
    transform.scale.set(0.022, 0.014, 0.006);
    transform.updateMatrix();
    scales.setMatrixAt(index, transform.matrix);
    scales.setColorAt(index, new THREE.Color(index % 3 === 0 ? '#c1ce82' : '#a9bd70'));
  }
  scales.instanceMatrix.needsUpdate = true;
  if (scales.instanceColor) scales.instanceColor.needsUpdate = true;
  group.add(scales);

  const backSpots = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    material('#ffffff'),
    20,
  );
  backSpots.name = 'largemouth-bass-back-mottles';
  backSpots.castShadow = true;
  for (let index = 0; index < 10; index++) {
    const x = -0.5 + index * 0.085;
    const profile = profileAt(x);
    const y = profile.radius * 0.86;
    const zRadius = profile.radius * profile.flatten;
    for (const sideIndex of [0, 1] as const) {
      const side: -1 | 1 = sideIndex === 0 ? -1 : 1;
      const z = side * zRadius * Math.sqrt(1 - 0.86 ** 2);
      const point = new THREE.Vector3(x, y, z);
      const normal = new THREE.Vector3(
        0.04,
        y / (profile.radius * profile.radius),
        z / (zRadius * zRadius),
      ).normalize();
      transform.position.copy(point).addScaledVector(normal, 0.004);
      transform.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      transform.scale.set(0.018, 0.01, 0.008);
      transform.updateMatrix();
      const instance = index * 2 + sideIndex;
      backSpots.setMatrixAt(instance, transform.matrix);
      backSpots.setColorAt(instance, new THREE.Color(index % 3 === 0 ? '#657a43' : '#71884c'));
    }
  }
  backSpots.instanceMatrix.needsUpdate = true;
  if (backSpots.instanceColor) backSpots.instanceColor.needsUpdate = true;
  group.add(backSpots);
}

function createDorsalFins(group: THREE.Group): void {
  const spiny = new THREE.Group();
  spiny.name = 'largemouth-bass-spiny-dorsal-pivot';
  spiny.position.set(-0.06, 0.235, 0);
  const base = new THREE.Shape();
  base.moveTo(-0.34, 0);
  base.lineTo(0.34, 0);
  base.lineTo(0.31, 0.055);
  base.lineTo(-0.29, 0.055);
  base.closePath();
  addFin(spiny, base, 'largemouth-bass-spiny-dorsal-base', '#607b43', 0.105);

  const spineMaterial = material('#4c6539', { side: THREE.DoubleSide });
  for (let index = 0; index < 7; index++) {
    const x = -0.3 + index * 0.095;
    const height = 0.13 + (index % 3) * 0.018;
    const spine = addMesh(
      spiny,
      new THREE.ConeGeometry(0.044, height, 4, 1),
      spineMaterial,
      `largemouth-bass-dorsal-spine-${index + 1}`,
    );
    spine.position.set(x, 0.045 + height * 0.46, 0);
    spine.rotation.z = 0.12;
  }
  group.add(spiny);

  const soft = new THREE.Group();
  soft.name = 'largemouth-bass-soft-dorsal-pivot';
  soft.position.set(-0.48, 0.2, 0);
  const softShape = new THREE.Shape();
  softShape.moveTo(-0.19, 0);
  softShape.quadraticCurveTo(-0.12, 0.19, 0.02, 0.18);
  softShape.quadraticCurveTo(0.18, 0.17, 0.23, 0.015);
  softShape.closePath();
  addFin(soft, softShape, 'largemouth-bass-soft-dorsal-fin', '#71894c', 0.095);
  addFinEdge(soft, 'largemouth-bass-soft-dorsal-edge', [
    new THREE.Vector2(-0.12, 0.19),
    new THREE.Vector2(0.02, 0.18),
    new THREE.Vector2(0.18, 0.14),
    new THREE.Vector2(0.23, 0.015),
  ], 0.095);
  group.add(soft);
}

function createPectoralFins(group: THREE.Group): THREE.Group[] {
  const fins: THREE.Group[] = [];
  for (const side of [-1, 1] as const) {
    const pivot = new THREE.Group();
    pivot.name = `largemouth-bass-pectoral-pivot-${side}`;
    pivot.position.set(0.06, -0.1, side * 0.16);
    const shape = new THREE.Shape();
    shape.moveTo(0.04, 0.055);
    shape.quadraticCurveTo(-0.1, 0.025, -0.22, -0.13);
    shape.quadraticCurveTo(-0.28, -0.23, -0.13, -0.24);
    shape.quadraticCurveTo(0.01, -0.19, 0.12, -0.055);
    shape.closePath();
    addFin(pivot, shape, `largemouth-bass-pectoral-fin-${side}`, '#9bae67', 0.075);
    const rim = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.22, -0.13, side * 0.043),
      new THREE.Vector3(-0.28, -0.23, side * 0.043),
      new THREE.Vector3(-0.13, -0.24, side * 0.043),
      new THREE.Vector3(0.01, -0.19, side * 0.043),
    ]);
    addMesh(pivot, new THREE.TubeGeometry(rim, 16, 0.008, 5, false),
      material('#52663b'), `largemouth-bass-pectoral-rim-${side}`);
    group.add(pivot);
    fins.push(pivot);
  }
  return fins;
}

function createPairedPelvicFins(group: THREE.Group): void {
  for (const side of [-1, 1] as const) {
    const finGroup = new THREE.Group();
    finGroup.name = `largemouth-bass-pelvic-fin-group-${side}`;
    finGroup.position.set(0.2, -0.19, side * 0.09);
    const shape = new THREE.Shape();
    shape.moveTo(0.08, 0.04);
    shape.quadraticCurveTo(0.02, -0.16, -0.16, -0.23);
    shape.quadraticCurveTo(-0.11, -0.04, 0.08, 0.04);
    shape.closePath();
    addFin(finGroup, shape, `largemouth-bass-pelvic-fin-${side}`, '#d5d19b', 0.055);
    group.add(finGroup);
  }
}

function createAnalFin(group: THREE.Group): void {
  const anal = new THREE.Group();
  anal.name = 'largemouth-bass-anal-fin-group';
  anal.position.set(-0.42, -0.19, 0);
  const shape = new THREE.Shape();
  shape.moveTo(-0.22, 0);
  shape.quadraticCurveTo(-0.13, -0.17, 0.04, -0.19);
  shape.quadraticCurveTo(0.16, -0.15, 0.2, -0.015);
  shape.closePath();
  addFin(anal, shape, 'largemouth-bass-anal-fin', '#74894c', 0.09);
  addFinEdge(anal, 'largemouth-bass-anal-fin-edge', [
    new THREE.Vector2(-0.13, -0.17),
    new THREE.Vector2(0.04, -0.19),
    new THREE.Vector2(0.16, -0.15),
  ], 0.09);
  const spine = addMesh(anal, new THREE.ConeGeometry(0.028, 0.12, 4, 1),
    material('#4d6438'), 'largemouth-bass-anal-spine');
  spine.position.set(-0.17, -0.055, 0);
  spine.rotation.z = -0.28;
  group.add(anal);
}

function createTail(group: THREE.Group): THREE.Group {
  const tail = new THREE.Group();
  tail.name = 'largemouth-bass-tail-pivot';
  tail.position.set(-0.7, 0, 0);
  addEllipsoid(tail, 'largemouth-bass-tail-stalk', '#607a42',
    [-0.08, 0, 0], [0.17, 0.09, 0.085], 7);
  const shape = new THREE.Shape();
  shape.moveTo(-0.16, 0.075);
  shape.quadraticCurveTo(-0.3, 0.26, -0.52, 0.24);
  shape.quadraticCurveTo(-0.47, 0.09, -0.38, 0.025);
  shape.quadraticCurveTo(-0.48, -0.08, -0.52, -0.24);
  shape.quadraticCurveTo(-0.3, -0.26, -0.16, -0.075);
  shape.closePath();
  addFin(tail, shape, 'largemouth-bass-tail-fin', '#617b43', 0.12);
  addFinEdge(tail, 'largemouth-bass-tail-fin-edge', [
    new THREE.Vector2(-0.3, 0.26),
    new THREE.Vector2(-0.52, 0.24),
    new THREE.Vector2(-0.47, 0.09),
    new THREE.Vector2(-0.38, 0.025),
  ], 0.12);
  addFinEdge(tail, 'largemouth-bass-tail-fin-edge-lower', [
    new THREE.Vector2(-0.38, -0.025),
    new THREE.Vector2(-0.47, -0.09),
    new THREE.Vector2(-0.52, -0.24),
    new THREE.Vector2(-0.3, -0.26),
  ], 0.12);
  group.add(tail);
  return tail;
}

function addHeadFeatures(group: THREE.Group): THREE.Group {
  const head = new THREE.Group();
  head.name = 'largemouth-bass-head';
  group.add(head);
  addEllipsoid(head, 'largemouth-bass-upper-jaw', '#809652',
    [0.48, 0.08, 0], [0.29, 0.17, 0.19], 10);

  const lowerJaw = new THREE.Group();
  lowerJaw.name = 'largemouth-bass-lower-jaw-pivot';
  lowerJaw.position.set(0.34, -0.105, 0);
  addEllipsoid(lowerJaw, 'largemouth-bass-lower-jaw', '#879e58',
    [0.24, -0.06, 0], [0.3, 0.085, 0.18], 9);
  addEllipsoid(lowerJaw, 'largemouth-bass-jaw-rim', '#c4ce8d',
    [0.25, -0.012, 0], [0.25, 0.018, 0.155], 8);
  head.add(lowerJaw);

  addEllipsoid(head, 'largemouth-bass-mouth-interior', '#302e28',
    [0.55, -0.055, 0], [0.255, 0.105, 0.175], 9);
  addEllipsoid(head, 'largemouth-bass-tongue', '#c08c73',
    [0.57, -0.115, 0], [0.11, 0.018, 0.095], 8);
  for (const side of [-1, 1] as const) {
    for (let index = 0; index < 4; index++) {
      addEllipsoid(head, `largemouth-bass-tooth-ridge-${side}-${index}`,
        '#e3dfc5', [0.4 + index * 0.075, -0.018, side * 0.157],
        [0.018, 0.012, 0.009], 5);
    }
    const lipPoints = [
      new THREE.Vector3(0.76, 0.015, side * 0.168),
      new THREE.Vector3(0.62, 0.065, side * 0.19),
      new THREE.Vector3(0.44, 0.045, side * 0.19),
      new THREE.Vector3(0.28, -0.025, side * 0.165),
    ];
    addMesh(head, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lipPoints), 18, 0.014, 5, false),
      material('#b4c37b'), `largemouth-bass-upper-lip-${side}`);

    const eyeX = 0.43;
    const eyeY = 0.19;
    const eyeZ = flankZ(eyeX, eyeY, side);
    addEllipsoid(head, `largemouth-bass-eye-sclera-${side}`, '#e5c779',
      [eyeX, eyeY, eyeZ + side * 0.035], [0.068, 0.075, 0.04], 10);
    addEllipsoid(head, `largemouth-bass-eye-pupil-${side}`, '#202722',
      [eyeX + 0.01, eyeY - 0.004, eyeZ + side * 0.066], [0.039, 0.046, 0.025], 9);
    addEllipsoid(head, `largemouth-bass-eye-highlight-${side}`, '#fff9e9',
      [eyeX - 0.008, eyeY + 0.023, eyeZ + side * 0.085], [0.012, 0.015, 0.008], 6);

    const eyeStripePoints = [
      new THREE.Vector3(eyeX - 0.02, eyeY - 0.01, eyeZ + side * 0.018),
      new THREE.Vector3(0.36, 0.08, flankZ(0.36, 0.08, side) + side * 0.012),
      new THREE.Vector3(0.3, 0.005, flankZ(0.3, 0.005, side) + side * 0.012),
      new THREE.Vector3(0.24, -0.035, flankZ(0.24, -0.035, side) + side * 0.01),
    ];
    addMesh(head, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(eyeStripePoints), 14, 0.018, 5, false),
      material('#39492f'), `largemouth-bass-eye-mouth-stripe-${side}`);

    const gillCenterX = 0.1;
    const gillCenterY = -0.005;
    const gillZ = flankZ(gillCenterX, gillCenterY, side);
    const plate = addEllipsoid(head, `largemouth-bass-gill-cover-${side}`, '#91a85d',
      [gillCenterX, gillCenterY, gillZ + side * 0.008], [0.105, 0.18, 0.024], 9);
    plate.rotation.z = -0.12;
    const gillPoints = [
      new THREE.Vector3(0.17, 0.17, flankZ(0.17, 0.17, side) + side * 0.02),
      new THREE.Vector3(0.22, 0.08, flankZ(0.22, 0.08, side) + side * 0.025),
      new THREE.Vector3(0.22, -0.07, flankZ(0.22, -0.07, side) + side * 0.025),
      new THREE.Vector3(0.15, -0.17, flankZ(0.15, -0.17, side) + side * 0.02),
    ];
    addMesh(head, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(gillPoints), 16, 0.009, 5, false),
      material('#d0d69b'), `largemouth-bass-gill-rim-${side}`);
    addEllipsoid(head, `largemouth-bass-gill-spot-${side}`, '#536a3d',
      [0.045, 0.005, flankZ(0.045, 0.005, side) + side * 0.018], [0.035, 0.047, 0.012], 7);
  }

  return lowerJaw;
}

export function createLargemouthBassModel(): THREE.Group {
  const fish = new THREE.Group();
  fish.name = 'largemouth-bass-model';
  const body = new THREE.Group();
  body.name = 'largemouth-bass-body-group';
  fish.add(body);

  createBody(body);
  createDorsalFins(body);
  const pectorals = createPectoralFins(body);
  createPairedPelvicFins(body);
  createAnalFin(body);
  const tail = createTail(body);
  const lowerJaw = addHeadFeatures(body);
  animatedParts.set(fish, { body, tail, pectorals, lowerJaw });
  return fish;
}

export function updateLargemouthBassModel(fish: THREE.Group, time: number): void {
  const parts = animatedParts.get(fish);
  if (!parts) return;
  parts.body.position.y = Math.sin(time * 0.0016) * 0.008;
  parts.body.rotation.z = Math.sin(time * 0.0013) * 0.006;
  parts.tail.rotation.y = Math.sin(time * 0.0025) * 0.16;
  parts.pectorals.forEach((fin, index) => {
    const phase = time * 0.004 + index * Math.PI;
    fin.rotation.x = Math.sin(phase) * 0.06;
    fin.rotation.y = Math.cos(phase) * 0.07;
  });
  parts.lowerJaw.rotation.z = 0.025 + Math.sin(time * 0.0017) * 0.018;
}
