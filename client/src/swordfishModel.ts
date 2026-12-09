import * as THREE from 'three';

const BODY_PROFILE = [
  { x: -1.2, radius: 0.035 },
  { x: -1.08, radius: 0.12 },
  { x: -0.88, radius: 0.19 },
  { x: -0.62, radius: 0.235 },
  { x: -0.32, radius: 0.27 },
  { x: 0.02, radius: 0.275 },
  { x: 0.34, radius: 0.235 },
  { x: 0.62, radius: 0.18 },
  { x: 0.84, radius: 0.12 },
  { x: 1.02, radius: 0.065 },
  { x: 1.15, radius: 0.018 },
];

function material(
  color: string,
  options: { metalness?: number; roughness?: number; side?: THREE.Side } = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: options.metalness ?? 0.14,
    roughness: options.roughness ?? 0.52,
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
  segments = 10,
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

function addFin(group: THREE.Group, shape: THREE.Shape, color: string, name: string, depth = 0.065): THREE.Mesh {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.01,
    bevelThickness: 0.008,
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
  const radius = profileRadius(x);
  const normalizedY = THREE.MathUtils.clamp(y / radius, -0.96, 0.96);
  return side * radius * 0.9 * Math.sqrt(1 - normalizedY * normalizedY);
}

function createBody(group: THREE.Group): void {
  const radialSegments = 16;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const back = new THREE.Color('#253d59');
  const flank = new THREE.Color('#88aebd');
  const belly = new THREE.Color('#d9e1de');

  for (const ring of BODY_PROFILE) {
    for (let segment = 0; segment < radialSegments; segment++) {
      const angle = segment / radialSegments * Math.PI * 2;
      const sectionY = Math.cos(angle);
      positions.push(ring.x, sectionY * ring.radius, Math.sin(angle) * ring.radius * 0.9);

      let tint: THREE.Color;
      if (sectionY > 0.44) tint = back.clone().lerp(flank, 0.15);
      else if (sectionY < -0.54) tint = flank.clone().lerp(belly, 0.88);
      else tint = flank.clone();

      if (Math.abs(Math.sin(angle)) > 0.82 && sectionY > -0.2 && sectionY < 0.34) {
        tint.lerp(new THREE.Color('#466b82'), 0.35);
      }
      if (Math.abs(Math.sin(angle)) > 0.86
        && (ring.x === -0.62 || ring.x === -0.32 || ring.x === 0.02 || ring.x === 0.34 || ring.x === 0.62)) {
        tint.lerp(new THREE.Color('#c1d5da'), 0.48);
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
  const bodyMaterial = material('#ffffff', { metalness: 0.22, roughness: 0.42, side: THREE.DoubleSide });
  bodyMaterial.vertexColors = true;
  addMesh(group, geometry, bodyMaterial, 'swordfish-tapered-body');
}

function createBill(group: THREE.Group): void {
  const stations = 12;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const top = new THREE.Color('#354b61');
  const edge = new THREE.Color('#93aeb9');
  const underside = new THREE.Color('#d2dddc');

  for (let station = 0; station <= stations; station++) {
    const t = station / stations;
    const x = 0.94 + t * 1.08;
    const width = 0.12 * Math.pow(1 - t, 0.92) + 0.0015;
    const thickness = 0.061 * Math.pow(1 - t, 0.82) + 0.0015;
    const crossSection = [
      [thickness, 0],
      [0, width],
      [-thickness * 0.58, 0],
      [0, -width],
    ];
    for (let vertex = 0; vertex < crossSection.length; vertex++) {
      const [y, z] = crossSection[vertex];
      positions.push(x, y, z);
      const tint = vertex === 0
        ? top.clone()
        : vertex === 2
          ? underside.clone()
          : edge.clone();
      colors.push(tint.r, tint.g, tint.b);
    }
  }

  for (let station = 0; station < stations; station++) {
    for (let vertex = 0; vertex < 4; vertex++) {
      const next = (vertex + 1) % 4;
      const a = station * 4 + vertex;
      const b = station * 4 + next;
      const c = (station + 1) * 4 + vertex;
      const d = (station + 1) * 4 + next;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const bladeMaterial = material('#ffffff', {
    metalness: 0.28,
    roughness: 0.36,
    side: THREE.DoubleSide,
  });
  bladeMaterial.vertexColors = true;
  addMesh(group, geometry, bladeMaterial, 'swordfish-diamond-bill');

  for (const side of [-1, 1] as const) {
    const points: THREE.Vector3[] = [];
    for (let station = 0; station <= stations; station++) {
      const t = station / stations;
      const x = 0.95 + t * 1.06;
      const width = 0.12 * Math.pow(1 - t, 0.92) + 0.0015;
      points.push(new THREE.Vector3(x, 0.003, side * width * 0.72));
    }
    addMesh(
      group,
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, 0.006, 5, false),
      material('#c2d5d9', { metalness: 0.24, roughness: 0.38 }),
      `swordfish-bill-edge-${side}`,
    );
  }
}

function createHeadAndGillCovers(group: THREE.Group): void {
  addEllipsoid(group, 'swordfish-head', '#7798a9', [0.83, 0.015, 0], [0.32, 0.15, 0.145], 12);
  addEllipsoid(group, 'swordfish-mouth-gap', '#243544', [0.985, -0.045, 0], [0.16, 0.035, 0.095], 8);
  addEllipsoid(group, 'swordfish-lower-jaw', '#c4d2d3', [0.96, -0.102, 0], [0.16, 0.052, 0.09], 9);

  for (const side of [-1, 1] as const) {
    const eyeX = 0.68;
    const eyeY = 0.135;
    const eyeZ = flankZ(eyeX, eyeY, side);
    addEllipsoid(group, `swordfish-eye-rim-${side}`, '#263c50',
      [eyeX, eyeY, eyeZ], [0.116, 0.122, 0.042], 12);
    addEllipsoid(group, `swordfish-eye-sclera-${side}`, '#e5ece8',
      [eyeX, eyeY, eyeZ + side * 0.025], [0.085, 0.09, 0.043], 12);
    addEllipsoid(group, `swordfish-eye-pupil-${side}`, '#172430',
      [eyeX + 0.008, eyeY - 0.003, eyeZ + side * 0.061], [0.052, 0.057, 0.03], 10);
    addEllipsoid(group, `swordfish-eye-highlight-${side}`, '#ffffff',
      [eyeX - 0.019, eyeY + 0.03, eyeZ + side * 0.083], [0.014, 0.017, 0.009], 7);

    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.57, 0.235, flankZ(0.57, 0.235, side)),
      new THREE.Vector3(0.66, 0.265, flankZ(0.66, 0.265, side) + side * 0.01),
      new THREE.Vector3(0.78, 0.235, flankZ(0.78, 0.235, side)),
    ]);
    addMesh(group, new THREE.TubeGeometry(browCurve, 8, 0.015, 5, false),
      material('#486b80'), `swordfish-brow-${side}`);

    const gillX = 0.39;
    const gillZ = flankZ(gillX, 0, side);
    addEllipsoid(group, `swordfish-gill-plate-${side}`, '#7598a8',
      [gillX, 0, gillZ], [0.085, 0.17, 0.022], 10);
    const crescent = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.48, 0.15, flankZ(0.48, 0.15, side) + side * 0.008),
      new THREE.Vector3(0.43, 0.055, flankZ(0.43, 0.055, side) + side * 0.017),
      new THREE.Vector3(0.42, -0.07, flankZ(0.42, -0.07, side) + side * 0.017),
      new THREE.Vector3(0.34, -0.15, flankZ(0.34, -0.15, side) + side * 0.009),
    ]);
    addMesh(group, new THREE.TubeGeometry(crescent, 10, 0.008, 5, false),
      material('#cad9d9'), `swordfish-gill-crescent-${side}`);
  }
}

function createFins(body: THREE.Group): { tail: THREE.Group; pectorals: THREE.Group[]; dorsal: THREE.Group } {
  const dorsal = new THREE.Group();
  const sail = new THREE.Shape();
  sail.moveTo(-0.77, 0.205);
  sail.bezierCurveTo(-0.52, 0.36, -0.19, 0.67, 0.105, 0.69);
  sail.bezierCurveTo(0.34, 0.67, 0.48, 0.39, 0.57, 0.19);
  sail.quadraticCurveTo(0.08, 0.28, -0.42, 0.205);
  sail.closePath();
  addFin(dorsal, sail, '#315673', 'swordfish-tall-dorsal-fin', 0.09);
  const dorsalEdge = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.73, 0.22, 0.053),
    new THREE.Vector3(-0.43, 0.39, 0.053),
    new THREE.Vector3(-0.12, 0.62, 0.053),
    new THREE.Vector3(0.105, 0.66, 0.053),
  ]);
  addMesh(dorsal, new THREE.TubeGeometry(dorsalEdge, 14, 0.009, 5, false),
    material('#7f9eae'), 'swordfish-dorsal-fin-edge');
  body.add(dorsal);

  const secondDorsal = new THREE.Shape();
  secondDorsal.moveTo(-0.98, 0.09);
  secondDorsal.lineTo(-0.83, 0.24);
  secondDorsal.lineTo(-0.68, 0.09);
  secondDorsal.closePath();
  addFin(body, secondDorsal, '#365d78', 'swordfish-rear-dorsal-fin', 0.05);

  const pectorals: THREE.Group[] = [];
  for (const side of [-1, 1] as const) {
    const finGroup = new THREE.Group();
    finGroup.position.set(0.34, -0.115, side * flankZ(0.34, -0.115, side));
    finGroup.rotation.y = side * 0.5;
    const pectoral = new THREE.Shape();
    pectoral.moveTo(0.035, 0.035);
    pectoral.quadraticCurveTo(-0.28, 0.055, -0.72, -0.055);
    pectoral.quadraticCurveTo(-0.47, -0.16, -0.08, -0.09);
    pectoral.closePath();
    addFin(finGroup, pectoral, '#547a92', `swordfish-pectoral-fin-${side}`, 0.045);
    const edge = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.68, -0.065, side * 0.018),
      new THREE.Vector3(-0.38, -0.135, side * 0.018),
      new THREE.Vector3(-0.08, -0.09, side * 0.018),
    ]);
    addMesh(finGroup, new THREE.TubeGeometry(edge, 8, 0.006, 4, false),
      material('#9fb9c2'), `swordfish-pectoral-edge-${side}`);
    body.add(finGroup);
    pectorals.push(finGroup);
  }

  const pelvic = new THREE.Shape();
  pelvic.moveTo(0.16, -0.22);
  pelvic.lineTo(-0.05, -0.38);
  pelvic.lineTo(-0.11, -0.2);
  pelvic.closePath();
  for (const side of [-1, 1] as const) {
    const pelvicGroup = new THREE.Group();
    pelvicGroup.position.z = side * 0.09;
    addFin(pelvicGroup, pelvic, '#547990', `swordfish-pelvic-fin-${side}`, 0.04);
    body.add(pelvicGroup);
  }

  const anal = new THREE.Shape();
  anal.moveTo(-0.53, -0.21);
  anal.lineTo(-0.32, -0.38);
  anal.lineTo(-0.17, -0.2);
  anal.closePath();
  addFin(body, anal, '#3c627b', 'swordfish-anal-fin', 0.055);

  const tail = new THREE.Group();
  tail.position.set(-1.12, 0, 0);
  const caudal = new THREE.Shape();
  caudal.moveTo(0.035, 0.105);
  caudal.quadraticCurveTo(-0.23, 0.16, -0.46, 0.405);
  caudal.quadraticCurveTo(-0.37, 0.18, -0.285, 0.035);
  caudal.lineTo(-0.285, -0.035);
  caudal.quadraticCurveTo(-0.37, -0.18, -0.46, -0.405);
  caudal.quadraticCurveTo(-0.23, -0.16, 0.035, -0.105);
  caudal.closePath();
  addFin(tail, caudal, '#426b84', 'swordfish-lunate-tail', 0.08);

  for (const side of [-1, 1] as const) {
    const edgeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.04, 0.11, side * 0.043),
      new THREE.Vector3(-0.23, 0.17, side * 0.043),
      new THREE.Vector3(-0.45, 0.405, side * 0.043),
    ]);
    addMesh(tail, new THREE.TubeGeometry(edgeCurve, 10, 0.007, 4, false),
      material('#a8c0c8'), `swordfish-tail-edge-${side}`);
  }
  body.add(tail);

  for (const side of [-1, 1] as const) {
    for (const y of [-0.045, 0.045]) {
      const keel = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.82, y, side * flankZ(-0.82, y, side) * 0.88),
        new THREE.Vector3(-0.98, y * 0.72, side * flankZ(-0.98, y * 0.72, side) * 0.95),
        new THREE.Vector3(-1.12, 0, side * 0.023),
      ]);
      addMesh(body, new THREE.TubeGeometry(keel, 8, 0.012, 5, false),
        material('#607f91'), `swordfish-tail-keel-${side}-${y}`);
    }
  }
  return { tail, pectorals, dorsal };
}

function addSideDetails(group: THREE.Group): void {
  for (const side of [-1, 1] as const) {
    const lateralPoints: THREE.Vector3[] = [];
    for (let index = 0; index <= 12; index++) {
      const x = -0.72 + index * 0.118;
      const y = 0.01;
      lateralPoints.push(new THREE.Vector3(x, y, flankZ(x, y, side) + side * 0.005));
    }
    addMesh(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lateralPoints), 18, 0.0055, 4, false),
      material('#405f76'), `swordfish-lateral-stripe-${side}`);

    for (const [x, y] of [[-0.42, 0.10], [-0.12, 0.14], [0.18, 0.12], [0.46, 0.08]] as const) {
      const facet = addEllipsoid(group, `swordfish-flank-facet-${side}-${x}`, '#acc3cb',
        [x, y, flankZ(x, y, side) + side * 0.005], [0.035, 0.018, 0.006], 5);
      facet.rotation.z = Math.PI / 5;
    }
  }
}

export function createSwordfishModel(): THREE.Group {
  const fish = new THREE.Group();
  fish.name = 'swordfish-model';
  const body = new THREE.Group();
  fish.add(body);

  createBody(body);
  createHeadAndGillCovers(body);
  createBill(body);
  addSideDetails(body);
  const { tail, pectorals, dorsal } = createFins(body);

  body.userData.animate = (time: number): void => {
    body.rotation.z = Math.sin(time * 0.0017) * 0.008;
    body.rotation.y = Math.sin(time * 0.0013) * 0.012;
    tail.rotation.y = Math.sin(time * 0.0022) * 0.14;
    dorsal.rotation.z = Math.sin(time * 0.0015 + 0.8) * 0.008;
    for (let index = 0; index < pectorals.length; index++) {
      const side = index === 0 ? -1 : 1;
      pectorals[index].rotation.y = side * (0.5 + Math.sin(time * 0.003 + index * Math.PI) * 0.045);
      pectorals[index].rotation.x = Math.sin(time * 0.003 + index * Math.PI) * 0.025;
    }
  };
  fish.userData.animate = (time: number): void => {
    const animate = body.userData.animate;
    if (typeof animate === 'function') animate(time);
  };
  return fish;
}

export function updateSwordfishModel(fish: THREE.Group, time: number): void {
  const animate = fish.userData.animate;
  if (typeof animate === 'function') animate(time);
}
