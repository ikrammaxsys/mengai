import * as THREE from 'three';

const BODY_PROFILE = [
  { x: -0.78, radius: 0.025, flatten: 0.46 },
  { x: -0.66, radius: 0.13, flatten: 0.58 },
  { x: -0.48, radius: 0.235, flatten: 0.67 },
  { x: -0.26, radius: 0.29, flatten: 0.72 },
  { x: -0.04, radius: 0.305, flatten: 0.74 },
  { x: 0.18, radius: 0.275, flatten: 0.75 },
  { x: 0.38, radius: 0.225, flatten: 0.75 },
  { x: 0.54, radius: 0.16, flatten: 0.72 },
  { x: 0.67, radius: 0.075, flatten: 0.65 },
  { x: 0.72, radius: 0.012, flatten: 0.58 },
];

interface AnimatedParts {
  body: THREE.Group;
  tail: THREE.Group;
  pectorals: THREE.Group[];
  barbels: THREE.Group[];
}

const animatedParts = new WeakMap<THREE.Group, AnimatedParts>();

function material(
  color: string,
  options: { roughness?: number; metalness?: number; side?: THREE.Side } = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.58,
    metalness: options.metalness ?? 0.06,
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

function addFinEdge(group: THREE.Group, name: string, points: THREE.Vector2[], depth: number): void {
  for (const side of [-1, 1] as const) {
    const edge = points.map((point) => new THREE.Vector3(point.x, point.y, side * (depth / 2 + 0.004)));
    addMesh(
      group,
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 16, 0.008, 5, false),
      material('#59492e'),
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
  const hump = (x + 0.24) / 0.34;
  return 0.018 + 0.055 * Math.exp(-(hump * hump));
}

function flankZ(x: number, y: number, side: -1 | 1): number {
  const profile = profileAt(x);
  const normalizedY = THREE.MathUtils.clamp((y - centerYAt(x)) / profile.radius, -0.96, 0.96);
  return side * profile.radius * profile.flatten * Math.sqrt(1 - normalizedY * normalizedY);
}

function createBody(group: THREE.Group): void {
  const radialSegments = 24;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const back = new THREE.Color('#625c3d');
  const flank = new THREE.Color('#a58a56');
  const belly = new THREE.Color('#e0d19d');

  for (const ring of BODY_PROFILE) {
    const centerY = centerYAt(ring.x);
    for (let segment = 0; segment < radialSegments; segment++) {
      const angle = segment / radialSegments * Math.PI * 2;
      const sectionY = Math.sin(angle);
      const upperBulge = sectionY > 0 ? 1 + THREE.MathUtils.smoothstep(sectionY, 0.05, 0.9) * 0.06 : 1;
      const lowerBulge = sectionY < 0 ? 1 + Math.abs(sectionY) * 0.025 : 1;
      const y = centerY + sectionY * ring.radius * (sectionY > 0 ? upperBulge : lowerBulge);
      const z = Math.cos(angle) * ring.radius * ring.flatten;
      positions.push(ring.x, y, z);

      const bellyMix = 1 - THREE.MathUtils.smoothstep(sectionY, -0.78, -0.32);
      const backMix = THREE.MathUtils.smoothstep(sectionY, 0.24, 0.94);
      const tint = belly.clone().lerp(flank, bellyMix).lerp(back, backMix * 0.74);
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
  const bodyMaterial = material('#ffffff', {
    roughness: 0.56,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  bodyMaterial.vertexColors = true;
  addMesh(group, geometry, bodyMaterial, 'common-carp-body');
}

function addScaleFacets(group: THREE.Group): void {
  const facetGeometry = new THREE.IcosahedronGeometry(1, 0);
  const scaleCount = 42;
  const outer = new THREE.InstancedMesh(
    facetGeometry,
    material('#ffffff', { roughness: 0.62, metalness: 0.04 }),
    scaleCount,
  );
  outer.name = 'common-carp-scale-edges';
  outer.castShadow = true;
  const centers = new THREE.InstancedMesh(
    facetGeometry,
    material('#ffffff', { roughness: 0.56, metalness: 0.07 }),
    scaleCount,
  );
  centers.name = 'common-carp-scale-centers';
  centers.castShadow = true;
  const transform = new THREE.Object3D();

  let index = 0;
  for (let column = 0; column < 7; column++) {
    const x = -0.55 + column * 0.135;
    const profile = profileAt(x);
    for (const level of [0.58, 0.08, -0.43]) {
      const y = centerYAt(x) + profile.radius * level;
      for (const side of [-1, 1] as const) {
        const z = flankZ(x, y, side);
        const normal = new THREE.Vector3(0.12, (y - centerYAt(x)) / profile.radius, side).normalize();
        transform.position.set(x, y, z + side * 0.006);
        transform.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
        transform.scale.set(0.074, 0.079, 0.012);
        transform.updateMatrix();
        outer.setMatrixAt(index, transform.matrix);
        outer.setColorAt(index, new THREE.Color(index % 3 === 0 ? '#796847' : '#806d4b'));

        transform.position.set(x, y, z + side * 0.015);
        transform.scale.set(0.055, 0.058, 0.011);
        transform.updateMatrix();
        centers.setMatrixAt(index, transform.matrix);
        centers.setColorAt(index, new THREE.Color(index % 3 === 0 ? '#b79a61' : '#ad9059'));
        index++;
      }
    }
  }
  outer.instanceMatrix.needsUpdate = true;
  centers.instanceMatrix.needsUpdate = true;
  if (outer.instanceColor) outer.instanceColor.needsUpdate = true;
  if (centers.instanceColor) centers.instanceColor.needsUpdate = true;
  group.add(outer, centers);
}

function addTaperedBarbel(group: THREE.Group, name: string, points: THREE.Vector3[], radius: number): void {
  const curve = new THREE.CatmullRomCurve3(points);
  const tubularSegments = 12;
  const radialSegments = 5;
  const geometry = new THREE.TubeGeometry(curve, tubularSegments, 1, radialSegments, false);
  const positions = geometry.getAttribute('position');
  for (let ring = 0; ring <= tubularSegments; ring++) {
    const t = ring / tubularSegments;
    const center = curve.getPointAt(t);
    const taper = radius * Math.pow(1 - t, 0.8) + 0.0015;
    for (let vertex = 0; vertex <= radialSegments; vertex++) {
      const offset = ring * (radialSegments + 1) + vertex;
      positions.setXYZ(
        offset,
        center.x + (positions.getX(offset) - center.x) * taper,
        center.y + (positions.getY(offset) - center.y) * taper,
        center.z + (positions.getZ(offset) - center.z) * taper,
      );
    }
  }
  geometry.computeVertexNormals();
  addMesh(group, geometry, material('#796342'), name);
}

function createDorsalFin(group: THREE.Group): void {
  const dorsal = new THREE.Group();
  dorsal.name = 'common-carp-dorsal-fin-group';
  dorsal.position.set(-0.08, 0.17, 0);
  const shape = new THREE.Shape();
  shape.moveTo(-0.58, 0);
  shape.quadraticCurveTo(-0.43, 0.17, -0.22, 0.22);
  shape.quadraticCurveTo(-0.06, 0.24, 0.08, 0.21);
  shape.quadraticCurveTo(0.28, 0.15, 0.47, 0.025);
  shape.lineTo(0.42, 0);
  shape.closePath();
  const depth = 0.1;
  addFin(dorsal, shape, 'common-carp-dorsal-fin', '#7d7149', depth);
  addFinEdge(dorsal, 'common-carp-dorsal-edge', [
    new THREE.Vector2(-0.43, 0.17),
    new THREE.Vector2(-0.22, 0.22),
    new THREE.Vector2(-0.06, 0.24),
    new THREE.Vector2(0.08, 0.21),
    new THREE.Vector2(0.28, 0.15),
    new THREE.Vector2(0.47, 0.025),
  ], depth);
  const spine = addMesh(dorsal, new THREE.ConeGeometry(0.035, 0.14, 4, 1),
    material('#5e5739'), 'common-carp-dorsal-leading-spine');
  spine.position.set(0.39, 0.055, 0);
  spine.rotation.z = 0.18;
  group.add(dorsal);
}

function createAdiposeFin(group: THREE.Group): void {
  const adipose = new THREE.Group();
  adipose.name = 'common-carp-adipose-fin';
  adipose.position.set(-0.52, 0.26, 0);
  const shape = new THREE.Shape();
  shape.moveTo(-0.075, 0);
  shape.quadraticCurveTo(-0.02, 0.085, 0.045, 0.052);
  shape.quadraticCurveTo(0.08, 0.015, 0.07, 0);
  shape.closePath();
  addFin(adipose, shape, 'common-carp-adipose-fin-surface', '#81764e', 0.05);
  group.add(adipose);
}

function createPectoralFins(body: THREE.Group): THREE.Group[] {
  const pectorals: THREE.Group[] = [];
  for (const side of [-1, 1] as const) {
    const pivot = new THREE.Group();
    pivot.name = `common-carp-pectoral-pivot-${side}`;
    pivot.position.set(0.16, -0.09, side * flankZ(0.16, -0.09, 1));
    pivot.rotation.y = side * 0.42;
    const shape = new THREE.Shape();
    shape.moveTo(0.045, 0.07);
    shape.quadraticCurveTo(-0.1, 0.04, -0.23, -0.11);
    shape.quadraticCurveTo(-0.29, -0.21, -0.14, -0.24);
    shape.quadraticCurveTo(0.025, -0.2, 0.12, -0.045);
    shape.closePath();
    const depth = 0.075;
    addFin(pivot, shape, `common-carp-pectoral-fin-${side}`, '#a7824c', depth);
    addFinEdge(pivot, `common-carp-pectoral-edge-${side}`, [
      new THREE.Vector2(-0.23, -0.11),
      new THREE.Vector2(-0.29, -0.21),
      new THREE.Vector2(-0.14, -0.24),
      new THREE.Vector2(0.025, -0.2),
    ], depth);
    body.add(pivot);
    pectorals.push(pivot);
  }
  return pectorals;
}

function createPelvicFins(group: THREE.Group): void {
  for (const side of [-1, 1] as const) {
    const pelvic = new THREE.Group();
    pelvic.name = `common-carp-pelvic-fin-group-${side}`;
    pelvic.position.set(0.06, -0.19, side * 0.075);
    const shape = new THREE.Shape();
    shape.moveTo(0.07, 0.045);
    shape.quadraticCurveTo(-0.015, -0.11, -0.16, -0.15);
    shape.quadraticCurveTo(-0.11, -0.035, 0.07, 0.045);
    shape.closePath();
    addFin(pelvic, shape, `common-carp-pelvic-fin-${side}`, '#c4a66a', 0.055);
    group.add(pelvic);
  }
}

function createAnalFin(group: THREE.Group): void {
  const anal = new THREE.Group();
  anal.name = 'common-carp-anal-fin-group';
  anal.position.set(-0.42, -0.15, 0);
  const shape = new THREE.Shape();
  shape.moveTo(-0.16, 0);
  shape.quadraticCurveTo(-0.08, -0.14, 0.08, -0.15);
  shape.quadraticCurveTo(0.18, -0.11, 0.2, -0.01);
  shape.closePath();
  addFin(anal, shape, 'common-carp-anal-fin', '#a88550', 0.085);
  const spine = addMesh(anal, new THREE.ConeGeometry(0.025, 0.09, 4, 1),
    material('#705a3a'), 'common-carp-anal-spine');
  spine.position.set(-0.12, -0.045, 0);
  spine.rotation.z = -0.25;
  group.add(anal);
}

function createTail(group: THREE.Group): THREE.Group {
  const tail = new THREE.Group();
  tail.name = 'common-carp-tail-pivot';
  tail.position.set(-0.68, 0, 0);
  addEllipsoid(tail, 'common-carp-tail-stalk', '#837049',
    [-0.075, 0, 0], [0.17, 0.085, 0.09], 7);
  const shape = new THREE.Shape();
  shape.moveTo(-0.12, 0.075);
  shape.quadraticCurveTo(-0.26, 0.23, -0.43, 0.21);
  shape.quadraticCurveTo(-0.38, 0.08, -0.28, 0.015);
  shape.quadraticCurveTo(-0.37, -0.07, -0.43, -0.21);
  shape.quadraticCurveTo(-0.24, -0.23, -0.12, -0.075);
  shape.closePath();
  const depth = 0.12;
  addFin(tail, shape, 'common-carp-tail-fin', '#80643b', depth);
  addFinEdge(tail, 'common-carp-tail-edge', [
    new THREE.Vector2(-0.26, 0.23),
    new THREE.Vector2(-0.43, 0.21),
    new THREE.Vector2(-0.38, 0.08),
    new THREE.Vector2(-0.28, 0.015),
  ], depth);
  addFinEdge(tail, 'common-carp-tail-edge-lower', [
    new THREE.Vector2(-0.28, -0.015),
    new THREE.Vector2(-0.38, -0.07),
    new THREE.Vector2(-0.43, -0.21),
    new THREE.Vector2(-0.24, -0.23),
  ], depth);
  group.add(tail);
  return tail;
}

function createHead(group: THREE.Group, barbels: THREE.Group[]): void {
  const head = new THREE.Group();
  head.name = 'common-carp-head';
  group.add(head);
  addEllipsoid(head, 'common-carp-head-volume', '#9c8452',
    [0.48, 0.015, 0], [0.215, 0.16, 0.15], 9);

  addEllipsoid(head, 'common-carp-mouth-gap', '#45392b',
    [0.68, -0.12, 0], [0.065, 0.027, 0.07], 7);
  addEllipsoid(head, 'common-carp-upper-lip', '#b69b63',
    [0.68, -0.095, 0], [0.075, 0.026, 0.078], 8);
  const lowerLip = new THREE.Group();
  lowerLip.name = 'common-carp-lower-lip';
  lowerLip.position.set(0.64, -0.13, 0);
  addEllipsoid(lowerLip, 'common-carp-lower-lip-volume', '#a88954',
    [0.035, -0.025, 0], [0.07, 0.028, 0.075], 8);
  head.add(lowerLip);

  for (const side of [-1, 1] as const) {
    const eyeX = 0.48;
    const eyeY = 0.12;
    const eyeZ = flankZ(eyeX, eyeY, side);
    addEllipsoid(head, `common-carp-eye-ring-${side}`, '#554a33',
      [eyeX, eyeY, eyeZ + side * 0.008], [0.057, 0.061, 0.034], 9);
    addEllipsoid(head, `common-carp-eye-sclera-${side}`, '#d9c27d',
      [eyeX, eyeY, eyeZ + side * 0.025], [0.044, 0.048, 0.028], 9);
    addEllipsoid(head, `common-carp-eye-pupil-${side}`, '#252722',
      [eyeX + 0.006, eyeY - 0.003, eyeZ + side * 0.045], [0.025, 0.03, 0.018], 8);
    addEllipsoid(head, `common-carp-eye-highlight-${side}`, '#fff7df',
      [eyeX - 0.008, eyeY + 0.014, eyeZ + side * 0.059], [0.008, 0.01, 0.006], 6);

    const gillX = 0.245;
    const gillY = -0.005;
    const gillZ = flankZ(gillX, gillY, side);
    const plate = addEllipsoid(head, `common-carp-gill-cover-${side}`, '#b19660',
      [gillX, gillY, gillZ + side * 0.006], [0.085, 0.145, 0.02], 9);
    plate.rotation.z = -0.12;
    const crescent = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.31, 0.14, flankZ(0.31, 0.14, side) + side * 0.016),
      new THREE.Vector3(0.34, 0.065, flankZ(0.34, 0.065, side) + side * 0.022),
      new THREE.Vector3(0.33, -0.05, flankZ(0.33, -0.05, side) + side * 0.022),
      new THREE.Vector3(0.26, -0.14, flankZ(0.26, -0.14, side) + side * 0.016),
    ]);
    addMesh(head, new THREE.TubeGeometry(crescent, 14, 0.008, 5, false),
      material('#dac792'), `common-carp-gill-crescent-${side}`);

    for (const [kind, origin, length] of [
      ['mouth-corner', [0.68, -0.12, side * 0.055], 0.13],
      ['upper-lip', [0.72, -0.09, side * 0.045], 0.075],
    ] as const) {
      const barbel = new THREE.Group();
      barbel.name = `common-carp-barbel-${kind}-${side}`;
      barbel.position.set(origin[0], origin[1], origin[2]);
      addTaperedBarbel(barbel, `common-carp-barbel-thread-${kind}-${side}`, [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(length * 0.4, -length * 0.28, side * 0.014),
        new THREE.Vector3(length, -length * 0.48, side * 0.03),
      ], kind === 'mouth-corner' ? 0.008 : 0.006);
      head.add(barbel);
      barbels.push(barbel);
    }
  }
}

export function createCommonCarpModel(): THREE.Group {
  const fish = new THREE.Group();
  fish.name = 'common-carp-model';
  const body = new THREE.Group();
  body.name = 'common-carp-body-group';
  fish.add(body);
  const barbels: THREE.Group[] = [];

  createBody(body);
  addScaleFacets(body);
  createDorsalFin(body);
  createAdiposeFin(body);
  const pectorals = createPectoralFins(body);
  createPelvicFins(body);
  createAnalFin(body);
  const tail = createTail(body);
  createHead(body, barbels);
  animatedParts.set(fish, { body, tail, pectorals, barbels });
  return fish;
}

export function updateCommonCarpModel(fish: THREE.Group, time: number): void {
  const parts = animatedParts.get(fish);
  if (!parts) return;
  parts.body.position.y = Math.sin(time * 0.0015) * 0.008;
  parts.body.rotation.z = Math.sin(time * 0.0012) * 0.006;
  parts.tail.rotation.y = Math.sin(time * 0.0018) * 0.12;
  parts.pectorals.forEach((fin, index) => {
    const phase = time * 0.0026 + index * Math.PI;
    fin.rotation.x = Math.sin(phase) * 0.045;
    fin.rotation.y = Math.cos(phase) * 0.05;
  });
  parts.barbels.forEach((barbel, index) => {
    barbel.rotation.z = Math.sin(time * 0.002 + index * 0.8) * 0.035;
    barbel.rotation.y = Math.sin(time * 0.0017 + index) * 0.025;
  });
}
