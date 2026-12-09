import * as THREE from 'three';

const BODY_PROFILE = [
  { x: -0.49, radius: 0.045 },
  { x: -0.41, radius: 0.22 },
  { x: -0.29, radius: 0.33 },
  { x: -0.12, radius: 0.375 },
  { x: 0.08, radius: 0.36 },
  { x: 0.25, radius: 0.30 },
  { x: 0.38, radius: 0.21 },
  { x: 0.46, radius: 0.11 },
  { x: 0.50, radius: 0.012 },
];

function material(color: string, side: THREE.Side = THREE.FrontSide): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.62,
    flatShading: true,
    side,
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
    new THREE.SphereGeometry(1, segments, Math.max(6, segments - 2)),
    material(color),
  );
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function addFin(group: THREE.Group, shape: THREE.Shape, color: string, depth = 0.045): THREE.Mesh {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.008,
    bevelThickness: 0.006,
    curveSegments: 6,
  });
  geometry.translate(0, 0, -depth / 2);
  const fin = new THREE.Mesh(geometry, material(color, THREE.DoubleSide));
  fin.castShadow = true;
  fin.receiveShadow = true;
  group.add(fin);
  return fin;
}

function bodyRadiusAt(x: number): number {
  for (let index = 1; index < BODY_PROFILE.length; index++) {
    const upper = BODY_PROFILE[index];
    if (x <= upper.x) {
      const lower = BODY_PROFILE[index - 1];
      return THREE.MathUtils.lerp(
        lower.radius,
        upper.radius,
        (x - lower.x) / (upper.x - lower.x),
      );
    }
  }
  return BODY_PROFILE[BODY_PROFILE.length - 1].radius;
}

function flankZ(x: number, y: number, side: -1 | 1): number {
  const radius = bodyRadiusAt(x);
  const normalizedY = THREE.MathUtils.clamp(y / radius, -0.95, 0.95);
  return side * radius * 0.46 * Math.sqrt(1 - normalizedY * normalizedY);
}

function createBody(group: THREE.Group): void {
  const radialSegments = 16;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const back = new THREE.Color('#17495a');
  const flank = new THREE.Color('#83b9cc');
  const belly = new THREE.Color('#eee6cd');
  const bands = [-0.31, -0.19, -0.07, 0.05, 0.17];

  for (const ring of BODY_PROFILE) {
    for (let segment = 0; segment < radialSegments; segment++) {
      const angle = segment / radialSegments * Math.PI * 2;
      const sectionY = Math.cos(angle);
      const y = sectionY * ring.radius * (sectionY < 0 ? 1.08 : 0.92);
      const z = Math.sin(angle) * ring.radius * 0.46;
      positions.push(ring.x, y, z);

      const upperMix = THREE.MathUtils.smoothstep(sectionY, 0.22, 0.92);
      const lowerMix = 1 - THREE.MathUtils.smoothstep(sectionY, -0.88, -0.44);
      const color = flank.clone().lerp(back, upperMix).lerp(belly, lowerMix * 0.92);
      const onFlank = Math.abs(Math.sin(angle)) > 0.72;
      if (onFlank && sectionY > -0.48 && sectionY < 0.64
        && bands.some((band) => Math.abs(ring.x - band) < 0.035)) {
        color.lerp(new THREE.Color('#386d82'), 0.62);
      }
      colors.push(color.r, color.g, color.b);
    }
  }

  for (let ring = 0; ring < BODY_PROFILE.length - 1; ring++) {
    for (let segment = 0; segment < radialSegments; segment++) {
      const next = (segment + 1) % radialSegments;
      const a = ring * radialSegments + segment;
      const b = ring * radialSegments + next;
      const c = (ring + 1) * radialSegments + segment;
      const d = (ring + 1) * radialSegments + next;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const bodyMaterial = material('#ffffff', THREE.DoubleSide);
  bodyMaterial.vertexColors = true;
  const body = new THREE.Mesh(geometry, bodyMaterial);
  body.name = 'bluegill-body';
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
}

function addEyes(group: THREE.Group): void {
  for (const side of [-1, 1] as const) {
    const eye = new THREE.Group();
    eye.position.set(0.315, 0.145, side * 0.142);
    addEllipsoid(eye, '#fff8e9', [0, 0, 0], [0.073, 0.078, 0.041], 10);
    addEllipsoid(eye, '#35708a', [0, 0, side * 0.031], [0.047, 0.051, 0.027], 9);
    addEllipsoid(eye, '#101f2a', [0.006, -0.002, side * 0.051], [0.024, 0.031, 0.015], 8);
    addEllipsoid(eye, '#ffffff', [-0.014, 0.023, side * 0.061], [0.012, 0.014, 0.008], 6);
    group.add(eye);
  }
}

function addGillCovers(group: THREE.Group): void {
  for (const side of [-1, 1] as const) {
    const z = flankZ(0.045, 0.01, side);
    addEllipsoid(group, '#a7ccda', [0.045, 0.005, z], [0.115, 0.205, 0.018], 10);

    const crescent = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.15, 0.19, flankZ(0.15, 0.19, side) + side * 0.012),
      new THREE.Vector3(0.095, 0.08, flankZ(0.095, 0.08, side) + side * 0.018),
      new THREE.Vector3(0.09, -0.09, flankZ(0.09, -0.09, side) + side * 0.018),
      new THREE.Vector3(-0.02, -0.18, flankZ(-0.02, -0.18, side) + side * 0.012),
    ]);
    const rim = new THREE.Mesh(
      new THREE.TubeGeometry(crescent, 12, 0.009, 5, false),
      material('#d5e8e5'),
    );
    rim.castShadow = true;
    group.add(rim);

    const earFlap = addEllipsoid(
      group,
      '#173b57',
      [-0.095, 0.065, flankZ(-0.095, 0.065, side) + side * 0.018],
      [0.058, 0.095, 0.022],
      8,
    );
    earFlap.name = `bluegill-ear-flap-${side}`;
  }
}

function addLateralLinesAndScales(group: THREE.Group): void {
  for (const side of [-1, 1] as const) {
    const points: THREE.Vector3[] = [];
    for (let index = 0; index <= 8; index++) {
      const x = -0.31 + index * 0.075;
      const y = 0.015 + Math.sin(index / 8 * Math.PI) * 0.012;
      points.push(new THREE.Vector3(x, y, flankZ(x, y, side) + side * 0.006));
    }
    const line = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 12, 0.005, 4, false),
      material('#c1d9d9'),
    );
    group.add(line);

    for (const [x, y] of [[-0.21, 0.08], [-0.055, 0.11], [0.105, 0.075]] as const) {
      const diamond = addEllipsoid(
        group,
        '#a9ccd6',
        [x, y, flankZ(x, y, side) + side * 0.007],
        [0.026, 0.017, 0.006],
        5,
      );
      diamond.rotation.z = Math.PI / 4;
    }
  }
}

function createDorsalFin(group: THREE.Group): void {
  const soft = new THREE.Shape();
  soft.moveTo(-0.31, 0.27);
  soft.quadraticCurveTo(-0.24, 0.43, -0.04, 0.39);
  soft.quadraticCurveTo(0.045, 0.36, 0.09, 0.29);
  soft.closePath();
  addFin(group, soft, '#397b98', 0.06);

  const spineMaterial = material('#245d78', THREE.DoubleSide);
  for (let index = 0; index < 6; index++) {
    const x = -0.025 + index * 0.061;
    const height = 0.14 - index * 0.009;
    const spine = new THREE.Mesh(new THREE.ConeGeometry(0.035, height, 4), spineMaterial);
    spine.position.set(x, 0.34 + height * 0.46, 0);
    spine.rotation.z = 0.16;
    spine.castShadow = true;
    group.add(spine);
  }
}

function createPairedFins(group: THREE.Group): { tail: THREE.Group; pectorals: THREE.Group[] } {
  const tail = new THREE.Group();
  tail.position.set(-0.445, 0, 0);
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0.02, 0.095);
  tailShape.lineTo(-0.18, 0.075);
  tailShape.lineTo(-0.31, 0.285);
  tailShape.lineTo(-0.265, 0.035);
  tailShape.lineTo(-0.19, 0);
  tailShape.lineTo(-0.265, -0.035);
  tailShape.lineTo(-0.31, -0.285);
  tailShape.lineTo(-0.18, -0.075);
  tailShape.lineTo(0.02, -0.095);
  tailShape.closePath();
  addFin(tail, tailShape, '#4c91ae', 0.075);
  const tailEdge = new THREE.Shape();
  tailEdge.moveTo(-0.14, 0.12);
  tailEdge.lineTo(-0.265, 0.285);
  tailEdge.lineTo(-0.225, 0.055);
  tailEdge.lineTo(-0.265, -0.285);
  tailEdge.lineTo(-0.14, -0.12);
  tailEdge.lineTo(-0.205, 0);
  tailEdge.closePath();
  addFin(tail, tailEdge, '#285e7b', 0.079);
  group.add(tail);

  const pectorals: THREE.Group[] = [];
  for (const side of [-1, 1] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(-0.015, -0.07, side * 0.14);
    pivot.rotation.y = side * 0.55;
    const shape = new THREE.Shape();
    shape.moveTo(0.045, 0.04);
    shape.quadraticCurveTo(-0.11, 0.035, -0.24, -0.17);
    shape.quadraticCurveTo(-0.12, -0.235, 0.015, -0.08);
    shape.closePath();
    addFin(pivot, shape, '#8fc2d1', 0.035);
    const edge = new THREE.Shape();
    edge.moveTo(-0.22, -0.16);
    edge.quadraticCurveTo(-0.11, -0.21, 0.005, -0.08);
    edge.lineTo(-0.04, -0.035);
    edge.closePath();
    addFin(pivot, edge, '#477f99', 0.039);
    group.add(pivot);
    pectorals.push(pivot);
  }
  return { tail, pectorals };
}

function addPelvicAndAnalFins(group: THREE.Group): void {
  for (const side of [-1, 1] as const) {
    const pelvic = new THREE.Shape();
    pelvic.moveTo(0.19, -0.27);
    pelvic.quadraticCurveTo(0.12, -0.39, -0.015, -0.42);
    pelvic.quadraticCurveTo(0.015, -0.29, 0.19, -0.27);
    const finGroup = new THREE.Group();
    finGroup.position.z = side * 0.07;
    finGroup.rotation.y = side * 0.22;
    addFin(finGroup, pelvic, '#78aec0', 0.035);
    group.add(finGroup);
  }

  const anal = new THREE.Shape();
  anal.moveTo(-0.27, -0.28);
  anal.quadraticCurveTo(-0.19, -0.42, -0.015, -0.39);
  anal.quadraticCurveTo(-0.055, -0.29, -0.27, -0.28);
  addFin(group, anal, '#397b98', 0.06);
}

export function createBluegillModel(): THREE.Group {
  const fish = new THREE.Group();
  fish.name = 'bluegill-model';

  createBody(fish);
  createDorsalFin(fish);
  const { tail, pectorals } = createPairedFins(fish);
  addPelvicAndAnalFins(fish);
  addGillCovers(fish);
  addLateralLinesAndScales(fish);
  addEyes(fish);

  const mouth = new THREE.Group();
  mouth.position.set(0.49, -0.015, 0);
  addEllipsoid(mouth, '#263743', [0, 0, 0], [0.018, 0.014, 0.047], 6);
  addEllipsoid(mouth, '#8db7c5', [0, 0.014, 0], [0.025, 0.009, 0.05], 6);
  addEllipsoid(mouth, '#709baa', [0, -0.012, 0], [0.021, 0.008, 0.043], 6);
  fish.add(mouth);

  fish.userData.animate = (time: number): void => {
    tail.rotation.y = Math.sin(time * 0.006) * 0.16;
    for (let index = 0; index < pectorals.length; index++) {
      const side = index === 0 ? -1 : 1;
      pectorals[index].rotation.y = side * (0.55 + Math.sin(time * 0.008 + index * Math.PI) * 0.08);
      pectorals[index].rotation.x = Math.sin(time * 0.008 + index * Math.PI) * 0.06;
    }
  };
  return fish;
}

export function updateBluegillModel(fish: THREE.Group, time: number): void {
  const animate = fish.userData.animate;
  if (typeof animate === 'function') animate(time);
}
