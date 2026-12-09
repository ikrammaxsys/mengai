import * as THREE from 'three';

const BODY_PROFILE = [
  { x: -0.54, radius: 0.43 },
  { x: -0.48, radius: 0.55 },
  { x: -0.3, radius: 0.63 },
  { x: -0.06, radius: 0.66 },
  { x: 0.2, radius: 0.62 },
  { x: 0.42, radius: 0.52 },
  { x: 0.54, radius: 0.34 },
  { x: 0.58, radius: 0.08 },
];

interface AnimatedParts {
  dorsal: THREE.Group;
  anal: THREE.Group;
  pectorals: THREE.Group[];
  clavusLobes: THREE.Group[];
}

const animatedParts = new WeakMap<THREE.Group, AnimatedParts>();

function material(
  color: string,
  options: { roughness?: number; metalness?: number; side?: THREE.Side } = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.58,
    metalness: options.metalness ?? 0.08,
    flatShading: true,
    side: options.side ?? THREE.FrontSide,
  });
}

function addMesh(group: THREE.Group, geometry: THREE.BufferGeometry, meshMaterial: THREE.Material, name: string): THREE.Mesh {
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

function addFin(group: THREE.Group, shape: THREE.Shape, color: string, name: string, depth: number): THREE.Mesh {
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

function profileRadius(x: number): number {
  for (let index = 1; index < BODY_PROFILE.length; index++) {
    const upper = BODY_PROFILE[index];
    if (x <= upper.x) {
      const lower = BODY_PROFILE[index - 1];
      return THREE.MathUtils.lerp(lower.radius, upper.radius, (x - lower.x) / (upper.x - lower.x));
    }
  }
  return BODY_PROFILE[BODY_PROFILE.length - 1].radius;
}

function flankZ(x: number, y: number, side: -1 | 1): number {
  const radius = profileRadius(x);
  const normalizedY = THREE.MathUtils.clamp(y / radius, -0.96, 0.96);
  return side * radius * 0.36 * Math.sqrt(1 - normalizedY * normalizedY);
}

function createBody(group: THREE.Group): void {
  const radialSegments = 20;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const upper = new THREE.Color('#758e9e');
  const flank = new THREE.Color('#a9bdc6');
  const belly = new THREE.Color('#e3e7e5');
  const patches = [
    { x: -0.34, y: 0.24, size: 0.11, color: '#8097a4' },
    { x: -0.14, y: -0.04, size: 0.12, color: '#c4d2d3' },
    { x: 0.02, y: 0.37, size: 0.105, color: '#8096a3' },
    { x: 0.19, y: -0.27, size: 0.12, color: '#c5d3d4' },
    { x: 0.31, y: 0.08, size: 0.09, color: '#8298a4' },
  ];

  for (const ring of BODY_PROFILE) {
    for (let segment = 0; segment < radialSegments; segment++) {
      const angle = segment / radialSegments * Math.PI * 2;
      const y = Math.sin(angle) * ring.radius;
      const z = Math.cos(angle) * ring.radius * 0.36;
      positions.push(ring.x, y, z);

      const bellyMix = 1 - THREE.MathUtils.smoothstep(y, -0.58, -0.16);
      const topMix = THREE.MathUtils.smoothstep(y, 0.28, 0.63);
      const tint = belly.clone().lerp(flank, bellyMix).lerp(upper, topMix * 0.56);
      if (Math.abs(Math.cos(angle)) > 0.7) {
        for (const patch of patches) {
          const distance = Math.hypot((ring.x - patch.x) * 0.8, y - patch.y);
          if (distance < patch.size) {
            tint.lerp(new THREE.Color(patch.color), (1 - distance / patch.size) * 0.42);
          }
        }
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

  const backCenter = positions.length / 3;
  positions.push(BODY_PROFILE[0].x, 0, 0);
  colors.push(flank.r, flank.g, flank.b);
  const frontCenter = positions.length / 3;
  positions.push(BODY_PROFILE[BODY_PROFILE.length - 1].x, 0, 0);
  colors.push(flank.r, flank.g, flank.b);
  for (let segment = 0; segment < radialSegments; segment++) {
    const next = (segment + 1) % radialSegments;
    indices.push(backCenter, segment, next);
    const frontRing = (BODY_PROFILE.length - 1) * radialSegments;
    indices.push(frontCenter, frontRing + next, frontRing + segment);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const bodyMaterial = material('#ffffff', { side: THREE.DoubleSide, metalness: 0.06 });
  bodyMaterial.vertexColors = true;
  addMesh(group, geometry, bodyMaterial, 'ikan-bulan-body');

  for (const side of [-1, 1] as const) {
    const spots = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      material('#ffffff'),
      patches.length,
    );
    spots.name = `ikan-bulan-flank-facets-${side}`;
    spots.castShadow = true;
    const transform = new THREE.Object3D();
    patches.forEach((patch, index) => {
      const z = flankZ(patch.x, patch.y, side);
      const size = patch.size * 0.4;
      transform.position.set(patch.x, patch.y, z + side * 0.006);
      transform.scale.set(size, size * 0.7, 0.009);
      transform.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(0.08, -patch.y * 0.15, side).normalize(),
      );
      transform.updateMatrix();
      spots.setMatrixAt(index, transform.matrix);
      spots.setColorAt(index, new THREE.Color(patch.color));
    });
    if (spots.instanceColor) spots.instanceColor.needsUpdate = true;
    group.add(spots);
  }
}

function createClavus(group: THREE.Group): THREE.Group[] {
  const lobes: THREE.Group[] = [];
  const lobeCount = 7;
  for (let index = 0; index < lobeCount; index++) {
    const y = 0.55 - index * 0.183;
    const lobe = new THREE.Group();
    lobe.name = `ikan-bulan-clavus-lobe-${index + 1}`;
    lobe.position.set(-0.53, y, 0);
    addEllipsoid(lobe, `ikan-bulan-clavus-segment-${index + 1}`, '#718a99', [0, 0, 0],
      [0.12, 0.13, 0.235], 9);
    for (const side of [-1, 1] as const) {
      addEllipsoid(lobe, `ikan-bulan-clavus-rim-${index + 1}-${side}`, '#b8cbd0',
        [-0.065, 0, side * 0.12], [0.052, 0.095, 0.12], 7);
    }
    group.add(lobe);
    lobes.push(lobe);
  }

  const edgePoints: THREE.Vector3[] = [];
  for (let step = 0; step <= 42; step++) {
    const y = 0.64 - step / 42 * 1.28;
    const phase = ((y + 0.64) / 0.183) * Math.PI * 2;
    const x = -0.53 - 0.09 * (0.5 + 0.5 * Math.cos(phase));
    edgePoints.push(new THREE.Vector3(x, y, 0));
  }
  addMesh(
    group,
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edgePoints), 48, 0.018, 6, false),
    material('#cad9da'),
    'ikan-bulan-clavus-edge',
  );
  return lobes;
}

function createVerticalFin(group: THREE.Group, side: -1 | 1, name: string): THREE.Group {
  const finGroup = new THREE.Group();
  finGroup.name = `ikan-bulan-${name}-pivot`;
  finGroup.position.set(-0.28, side * 0.5, 0);
  const fin = new THREE.Shape();
  const point = (x: number, y: number): [number, number] => [x, side * y];
  const [startX, startY] = point(0.12, -0.08);
  fin.moveTo(startX, startY);
  const [curve1X, curve1Y] = point(0.08, 0.2);
  const [curve2X, curve2Y] = point(-0.16, 0.54);
  const [endX, endY] = point(-0.4, 0.76);
  fin.bezierCurveTo(curve1X, curve1Y, curve2X, curve2Y, endX, endY);
  const [curve3X, curve3Y] = point(-0.27, 0.46);
  const [curve4X, curve4Y] = point(-0.23, 0.13);
  const [baseX, baseY] = point(-0.18, -0.08);
  fin.bezierCurveTo(curve3X, curve3Y, curve4X, curve4Y, baseX, baseY);
  fin.closePath();
  addFin(finGroup, fin, '#718b9b', `ikan-bulan-${name}`, 0.14);

  for (const rimSide of [-1, 1] as const) {
    const rimPoints = [
      new THREE.Vector3(endX, endY, rimSide * 0.074),
      new THREE.Vector3(curve2X, curve2Y, rimSide * 0.074),
      new THREE.Vector3(curve1X, curve1Y, rimSide * 0.074),
      new THREE.Vector3(startX, startY, rimSide * 0.074),
    ];
    addMesh(
      finGroup,
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPoints), 24, 0.014, 5, false),
      material('#c4d5d9'),
      `ikan-bulan-${name}-rim-${rimSide}`,
    );
  }
  group.add(finGroup);
  return finGroup;
}

function createPectoralFins(group: THREE.Group): THREE.Group[] {
  const pectorals: THREE.Group[] = [];
  for (const side of [-1, 1] as const) {
    const pivot = new THREE.Group();
    pivot.name = `ikan-bulan-pectoral-pivot-${side}`;
    pivot.position.set(0.08, -0.2, side * 0.19);
    const fin = new THREE.Shape();
    fin.moveTo(0.025, 0.06);
    fin.quadraticCurveTo(-0.11, 0.035, -0.2, -0.055);
    fin.quadraticCurveTo(-0.25, -0.12, -0.17, -0.205);
    fin.quadraticCurveTo(-0.06, -0.21, 0.045, -0.09);
    fin.closePath();
    addFin(pivot, fin, '#7b95a4', `ikan-bulan-pectoral-${side}`, 0.065);
    const edge = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.2, -0.055, side * 0.036),
      new THREE.Vector3(-0.25, -0.12, side * 0.036),
      new THREE.Vector3(-0.17, -0.205, side * 0.036),
      new THREE.Vector3(-0.06, -0.21, side * 0.036),
    ]);
    addMesh(pivot, new THREE.TubeGeometry(edge, 14, 0.01, 5, false),
      material('#c5d7d9'), `ikan-bulan-pectoral-rim-${side}`);
    group.add(pivot);
    pectorals.push(pivot);
  }
  return pectorals;
}

function addFace(group: THREE.Group): void {
  for (const side of [-1, 1] as const) {
    const eyeX = 0.36;
    const eyeY = 0.2;
    const eyeZ = flankZ(eyeX, eyeY, side);
    addEllipsoid(group, `ikan-bulan-eye-sclera-${side}`, '#fff8e9',
      [eyeX, eyeY, eyeZ + side * 0.012], [0.065, 0.07, 0.035], 10);
    addEllipsoid(group, `ikan-bulan-eye-pupil-${side}`, '#33454d',
      [eyeX + 0.006, eyeY - 0.006, eyeZ + side * 0.039], [0.04, 0.046, 0.023], 9);
    addEllipsoid(group, `ikan-bulan-eye-highlight-${side}`, '#ffffff',
      [eyeX - 0.012, eyeY + 0.02, eyeZ + side * 0.059], [0.012, 0.015, 0.008], 6);

    const lidCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(eyeX - 0.06, eyeY + 0.045, eyeZ + side * 0.014),
      new THREE.Vector3(eyeX, eyeY + 0.065, eyeZ + side * 0.025),
      new THREE.Vector3(eyeX + 0.06, eyeY + 0.04, eyeZ + side * 0.014),
    ]);
    addMesh(group, new THREE.TubeGeometry(lidCurve, 8, 0.009, 5, false),
      material('#718795'), `ikan-bulan-upper-lid-${side}`);

    const gillPoints = [
      new THREE.Vector3(0.18, 0.31, flankZ(0.18, 0.31, side) + side * 0.012),
      new THREE.Vector3(0.13, 0.19, flankZ(0.13, 0.19, side) + side * 0.016),
      new THREE.Vector3(0.14, 0.06, flankZ(0.14, 0.06, side) + side * 0.016),
      new THREE.Vector3(0.2, 0, flankZ(0.2, 0, side) + side * 0.012),
    ];
    addMesh(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(gillPoints), 12, 0.012, 5, false),
      material('#526a78'), `ikan-bulan-gill-${side}`);
    const gillRim = gillPoints.map((point) => point.clone().add(new THREE.Vector3(0.018, 0, side * 0.008)));
    addMesh(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(gillRim), 12, 0.006, 4, false),
      material('#c0d0d3'), `ikan-bulan-gill-rim-${side}`);
  }

  addEllipsoid(group, 'ikan-bulan-mouth-gap', '#39484e', [0.555, -0.105, 0], [0.025, 0.034, 0.075], 7);
  for (const side of [-1, 1] as const) {
    addEllipsoid(group, `ikan-bulan-beak-lip-${side}`, '#8fa7b1',
      [0.565, -0.075, side * 0.027], [0.035, 0.025, 0.043], 7);
    addEllipsoid(group, `ikan-bulan-beak-tooth-${side}`, '#e5e8e4',
      [0.59, -0.103, side * 0.018], [0.015, 0.018, 0.017], 6);
  }
}

export function createIkanBulanModel(): THREE.Group {
  const fish = new THREE.Group();
  fish.name = 'ikan-bulan-model';

  createBody(fish);
  const clavusLobes = createClavus(fish);
  const dorsal = createVerticalFin(fish, 1, 'dorsal-fin');
  const anal = createVerticalFin(fish, -1, 'anal-fin');
  const pectorals = createPectoralFins(fish);
  addFace(fish);
  animatedParts.set(fish, { dorsal, anal, pectorals, clavusLobes });
  return fish;
}

export function updateIkanBulanModel(fish: THREE.Group, time: number): void {
  const parts = animatedParts.get(fish);
  if (!parts) return;
  const finSway = Math.sin(time * 0.0015) * 0.045;
  parts.dorsal.rotation.x = finSway;
  parts.anal.rotation.x = finSway;
  parts.pectorals.forEach((fin, index) => {
    const side = index === 0 ? -1 : 1;
    fin.rotation.x = side * (0.1 + Math.sin(time * 0.008 + index * Math.PI) * 0.06);
    fin.rotation.y = Math.sin(time * 0.008 + index * Math.PI) * 0.045;
  });
  parts.clavusLobes.forEach((lobe, index) => {
    lobe.rotation.z = Math.sin(time * 0.002 + index * 0.72) * 0.018;
  });
}
