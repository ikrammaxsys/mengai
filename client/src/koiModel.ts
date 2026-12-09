import * as THREE from 'three';

const BODY_PROFILE = [
  { x: -0.73, radius: 0.025 },
  { x: -0.62, radius: 0.105 },
  { x: -0.44, radius: 0.185 },
  { x: -0.22, radius: 0.235 },
  { x: 0.02, radius: 0.255 },
  { x: 0.24, radius: 0.23 },
  { x: 0.43, radius: 0.18 },
  { x: 0.58, radius: 0.115 },
  { x: 0.68, radius: 0.06 },
  { x: 0.72, radius: 0.012 },
];

function material(
  color: string,
  options: { metalness?: number; roughness?: number; side?: THREE.Side; emissive?: string; emissiveIntensity?: number } = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: options.metalness ?? 0.12,
    roughness: options.roughness ?? 0.5,
    flatShading: true,
    side: options.side ?? THREE.FrontSide,
    emissive: options.emissive ?? '#000000',
    emissiveIntensity: options.emissiveIntensity ?? 0,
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

function addFin(group: THREE.Group, shape: THREE.Shape, color: string, name: string, depth = 0.045): THREE.Mesh {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.008,
    bevelThickness: 0.006,
    curveSegments: 8,
  });
  geometry.translate(0, 0, -depth / 2);
  return addMesh(group, geometry, material(color, { side: THREE.DoubleSide }), name);
}

function addCurve(
  group: THREE.Group,
  points: THREE.Vector3[],
  radius: number,
  color: string,
  name: string,
): THREE.Mesh {
  return addMesh(
    group,
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), Math.max(6, points.length * 3), radius, 5, false),
    material(color),
    name,
  );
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
  return side * radius * 0.88 * Math.sqrt(1 - normalizedY * normalizedY);
}

function createBody(group: THREE.Group): void {
  const radialSegments = 24;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const gold = new THREE.Color('#edbd3c');
  const amber = new THREE.Color('#b8791d');
  const creamGold = new THREE.Color('#f6e5ad');
  const whitePatch = new THREE.Color('#fff0cb');
  const redPatch = new THREE.Color('#d95831');
  const patches = [
    { x: -0.39, y: 0.04, width: 0.18, height: 0.48, color: whitePatch },
    { x: -0.08, y: 0.15, width: 0.15, height: 0.43, color: redPatch },
    { x: 0.28, y: -0.02, width: 0.17, height: 0.40, color: redPatch },
  ];

  for (const ring of BODY_PROFILE) {
    for (let segment = 0; segment < radialSegments; segment++) {
      const angle = segment / radialSegments * Math.PI * 2;
      const sectionY = Math.cos(angle);
      positions.push(ring.x, sectionY * ring.radius, Math.sin(angle) * ring.radius * 0.88);

      let tint = sectionY > 0.55
        ? gold.clone().lerp(amber, THREE.MathUtils.smoothstep(sectionY, 0.55, 1) * 0.82)
        : sectionY < -0.48
          ? gold.clone().lerp(creamGold, THREE.MathUtils.smoothstep(-sectionY, 0.48, 1) * 0.9)
          : gold.clone();

      const onFlankOrBack = Math.abs(Math.sin(angle)) > 0.58 || sectionY > 0.68;
      if (onFlankOrBack) {
        const irregularity = Math.sin(ring.x * 31 + angle * 5) * 0.11
          + Math.sin(ring.x * 17 - angle * 7) * 0.07;
        const patch = patches.find((marking) => {
          const dx = (ring.x - marking.x) / marking.width;
          const dy = (sectionY - marking.y) / marking.height;
          return dx * dx + dy * dy < 1 + irregularity;
        });
        if (patch) tint = patch.color.clone();
      }
      if (sectionY > 0.76 && ring.x > 0.4 && ring.x < 0.61) {
        tint = redPatch.clone();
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
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const bodyMaterial = material('#ffffff', {
    metalness: 0.28,
    roughness: 0.4,
    side: THREE.DoubleSide,
    emissive: '#6f4308',
    emissiveIntensity: 0.09,
  });
  bodyMaterial.vertexColors = true;
  addMesh(group, geometry, bodyMaterial, 'golden-koi-body');
}

function addScaleFacets(group: THREE.Group): void {
  const geometry = new THREE.OctahedronGeometry(1, 0);
  const scales = new THREE.InstancedMesh(
    geometry,
    material('#ffe29a', { metalness: 0.3, roughness: 0.34, emissive: '#8b590d', emissiveIntensity: 0.08 }),
    20,
  );
  scales.name = 'golden-koi-scale-facets';
  scales.castShadow = true;
  const transform = new THREE.Object3D();
  const outward = new THREE.Vector3(0, 0, 1);
  for (let index = 0; index < 20; index++) {
    const side: -1 | 1 = index % 2 === 0 ? -1 : 1;
    const column = Math.floor(index / 2);
    const x = -0.48 + column * 0.103;
    const y = column % 2 === 0 ? 0.105 : -0.015;
    const z = flankZ(x, y, side);
    const normal = new THREE.Vector3(0.12, y / bodyRadiusAt(x), side).normalize();
    transform.position.set(x, y, z + side * 0.006);
    transform.quaternion.setFromUnitVectors(outward, normal);
    transform.scale.set(0.018, 0.014, 0.006);
    transform.updateMatrix();
    scales.setMatrixAt(index, transform.matrix);
  }
  group.add(scales);
}

function createHead(group: THREE.Group, barbels: THREE.Group[]): void {
  addEllipsoid(group, 'golden-koi-head', '#edbd3c', [0.49, 0.005, 0], [0.245, 0.17, 0.19], 11);
  addEllipsoid(group, 'golden-koi-tancho-crown', '#d95831', [0.51, 0.155, 0], [0.09, 0.022, 0.105], 8);

  addEllipsoid(group, 'golden-koi-mouth-gap', '#493426', [0.69, -0.072, 0], [0.043, 0.023, 0.068], 7);
  addEllipsoid(group, 'golden-koi-upper-lip', '#e9bd57', [0.695, -0.052, 0], [0.044, 0.014, 0.065], 7);
  addEllipsoid(group, 'golden-koi-lower-lip', '#d9a83b', [0.692, -0.092, 0], [0.04, 0.012, 0.058], 7);

  for (const side of [-1, 1] as const) {
    const eyeX = 0.485;
    const eyeY = 0.115;
    const eyeZ = flankZ(eyeX, eyeY, side);
    addEllipsoid(group, `golden-koi-eye-ring-${side}`, '#a56a1e',
      [eyeX, eyeY, eyeZ], [0.074, 0.078, 0.035], 10);
    addEllipsoid(group, `golden-koi-eye-sclera-${side}`, '#fff3d4',
      [eyeX, eyeY, eyeZ + side * 0.022], [0.055, 0.06, 0.032], 10);
    addEllipsoid(group, `golden-koi-eye-pupil-${side}`, '#292a2a',
      [eyeX + 0.005, eyeY - 0.004, eyeZ + side * 0.045], [0.031, 0.037, 0.02], 8);
    addEllipsoid(group, `golden-koi-eye-highlight-${side}`, '#ffffff',
      [eyeX - 0.012, eyeY + 0.018, eyeZ + side * 0.058], [0.009, 0.011, 0.006], 6);

    const gillX = 0.275;
    const gillZ = flankZ(gillX, 0, side);
    addEllipsoid(group, `golden-koi-gill-cover-${side}`, '#e1ae42',
      [gillX, 0, gillZ], [0.09, 0.15, 0.02], 9);
    addCurve(group, [
      new THREE.Vector3(0.35, 0.14, flankZ(0.35, 0.14, side) + side * 0.01),
      new THREE.Vector3(0.32, 0.055, flankZ(0.32, 0.055, side) + side * 0.018),
      new THREE.Vector3(0.31, -0.06, flankZ(0.31, -0.06, side) + side * 0.018),
      new THREE.Vector3(0.23, -0.135, flankZ(0.23, -0.135, side) + side * 0.01),
    ], 0.007, '#fff0bd', `golden-koi-gill-crescent-${side}`);

    const barbel = new THREE.Group();
    barbel.position.set(0.665, -0.073, side * 0.045);
    addCurve(barbel, [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.055, -0.045, side * 0.025),
      new THREE.Vector3(-0.13, -0.052, side * 0.065),
    ], 0.009, '#b47a27', `golden-koi-barbel-${side}`);
    group.add(barbel);
    barbels.push(barbel);
  }
}

function createFins(body: THREE.Group): { tail: THREE.Group; pectorals: THREE.Group[]; dorsal: THREE.Group } {
  const dorsal = new THREE.Group();
  const dorsalShape = new THREE.Shape();
  dorsalShape.moveTo(-0.52, 0.19);
  dorsalShape.quadraticCurveTo(-0.34, 0.38, -0.04, 0.43);
  dorsalShape.quadraticCurveTo(0.18, 0.4, 0.32, 0.19);
  dorsalShape.quadraticCurveTo(0.02, 0.25, -0.52, 0.19);
  addFin(dorsal, dorsalShape, '#d89d2c', 'golden-koi-dorsal-fin', 0.055);
  addCurve(dorsal, [
    new THREE.Vector3(-0.49, 0.205, 0.032),
    new THREE.Vector3(-0.29, 0.34, 0.032),
    new THREE.Vector3(-0.04, 0.405, 0.032),
    new THREE.Vector3(0.28, 0.205, 0.032),
  ], 0.007, '#a86920', 'golden-koi-dorsal-edge');
  body.add(dorsal);

  const pectorals: THREE.Group[] = [];
  for (const side of [-1, 1] as const) {
    const finGroup = new THREE.Group();
    finGroup.position.set(0.19, -0.065, side * flankZ(0.19, -0.065, side));
    finGroup.rotation.y = side * 0.52;
    const pectoral = new THREE.Shape();
    pectoral.moveTo(0.025, 0.045);
    pectoral.quadraticCurveTo(-0.045, 0.12, -0.19, 0.13);
    pectoral.quadraticCurveTo(-0.31, 0.08, -0.34, -0.065);
    pectoral.quadraticCurveTo(-0.22, -0.2, -0.045, -0.16);
    pectoral.quadraticCurveTo(0.035, -0.095, 0.025, 0.045);
    addFin(finGroup, pectoral, '#e8b749', `golden-koi-pectoral-fin-${side}`, 0.05);
    addCurve(finGroup, [
      new THREE.Vector3(0, 0.015, side * 0.027),
      new THREE.Vector3(-0.13, 0.035, side * 0.027),
      new THREE.Vector3(-0.29, -0.05, side * 0.027),
    ], 0.005, '#f8dfa0', `golden-koi-pectoral-ray-${side}`);
    body.add(finGroup);
    pectorals.push(finGroup);
  }

  const pelvic = new THREE.Shape();
  pelvic.moveTo(0.08, -0.205);
  pelvic.quadraticCurveTo(-0.005, -0.315, -0.14, -0.31);
  pelvic.quadraticCurveTo(-0.08, -0.205, 0.08, -0.205);
  for (const side of [-1, 1] as const) {
    const finGroup = new THREE.Group();
    finGroup.position.z = side * 0.075;
    finGroup.rotation.y = side * 0.22;
    addFin(finGroup, pelvic, '#d89d35', `golden-koi-pelvic-fin-${side}`, 0.035);
    body.add(finGroup);
  }

  const anal = new THREE.Shape();
  anal.moveTo(-0.44, -0.17);
  anal.quadraticCurveTo(-0.29, -0.31, -0.12, -0.22);
  anal.quadraticCurveTo(-0.2, -0.16, -0.44, -0.17);
  addFin(body, anal, '#d29a32', 'golden-koi-anal-fin', 0.045);

  const tail = new THREE.Group();
  tail.position.set(-0.65, 0, 0);
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0.035, 0.085);
  tailShape.quadraticCurveTo(-0.18, 0.14, -0.4, 0.315);
  tailShape.quadraticCurveTo(-0.36, 0.14, -0.235, 0.035);
  tailShape.lineTo(-0.22, 0);
  tailShape.lineTo(-0.235, -0.035);
  tailShape.quadraticCurveTo(-0.36, -0.14, -0.4, -0.315);
  tailShape.quadraticCurveTo(-0.18, -0.14, 0.035, -0.085);
  tailShape.closePath();
  addFin(tail, tailShape, '#dca73a', 'golden-koi-flowing-tail', 0.06);

  const upperTip = new THREE.Shape();
  upperTip.moveTo(-0.245, 0.085);
  upperTip.quadraticCurveTo(-0.34, 0.2, -0.4, 0.315);
  upperTip.quadraticCurveTo(-0.31, 0.2, -0.19, 0.13);
  upperTip.closePath();
  addFin(tail, upperTip, '#f7e8bc', 'golden-koi-tail-tip-upper', 0.064);
  const lowerTip = new THREE.Shape();
  lowerTip.moveTo(-0.245, -0.085);
  lowerTip.quadraticCurveTo(-0.34, -0.2, -0.4, -0.315);
  lowerTip.quadraticCurveTo(-0.31, -0.2, -0.19, -0.13);
  lowerTip.closePath();
  addFin(tail, lowerTip, '#f7e8bc', 'golden-koi-tail-tip-lower', 0.064);
  body.add(tail);

  return { tail, pectorals, dorsal };
}

export function createGoldenKoiModel(): THREE.Group {
  const fish = new THREE.Group();
  fish.name = 'golden-koi-model';
  const body = new THREE.Group();
  const barbels: THREE.Group[] = [];
  fish.add(body);

  createBody(body);
  createHead(body, barbels);
  addScaleFacets(body);
  const { tail, pectorals, dorsal } = createFins(body);

  body.userData.animate = (time: number): void => {
    body.rotation.z = Math.sin(time * 0.0015) * 0.007;
    body.rotation.y = Math.sin(time * 0.0012) * 0.009;
    tail.rotation.y = Math.sin(time * 0.002) * 0.13;
    dorsal.rotation.z = Math.sin(time * 0.0014 + 0.6) * 0.006;
    for (let index = 0; index < pectorals.length; index++) {
      const phase = time * 0.0028 + index * Math.PI;
      const side = index === 0 ? -1 : 1;
      pectorals[index].rotation.y = side * (0.52 + Math.sin(phase) * 0.055);
      pectorals[index].rotation.x = Math.sin(phase) * 0.04;
    }
    for (let index = 0; index < barbels.length; index++) {
      barbels[index].rotation.z = Math.sin(time * 0.0024 + index * Math.PI) * 0.055;
      barbels[index].rotation.y = (index === 0 ? -1 : 1) * Math.sin(time * 0.002 + index) * 0.045;
    }
  };
  fish.userData.animate = (time: number): void => {
    const animate = body.userData.animate;
    if (typeof animate === 'function') animate(time);
  };
  return fish;
}

export function updateGoldenKoiModel(fish: THREE.Group, time: number): void {
  const animate = fish.userData.animate;
  if (typeof animate === 'function') animate(time);
}
