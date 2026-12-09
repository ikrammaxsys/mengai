import * as THREE from 'three';

const DISC_LENGTH_RADIUS = 0.66;
const DISC_WIDTH_RADIUS = 0.8;
const DISC_DOME_HEIGHT = 0.105;
const DISC_EDGE_HEIGHT = 0.016;

interface DeformableSurface {
  geometry: THREE.BufferGeometry;
  original: Float32Array;
}

function material(
  color: string,
  options: { roughness?: number; metalness?: number; side?: THREE.Side } = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.62,
    metalness: options.metalness ?? 0.06,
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

function discPoint(radius: number, angle: number): THREE.Vector2 {
  const x = radius * DISC_LENGTH_RADIUS * Math.cos(angle) - radius * 0.08 * Math.sin(angle) ** 2;
  const y = radius * DISC_WIDTH_RADIUS * Math.sin(angle);
  return new THREE.Vector2(x, y);
}

function surfaceHeight(x: number, y: number): number {
  const radialDistance = THREE.MathUtils.clamp(
    Math.sqrt((x / DISC_LENGTH_RADIUS) ** 2 + (y / DISC_WIDTH_RADIUS) ** 2),
    0,
    1,
  );
  return DISC_EDGE_HEIGHT + DISC_DOME_HEIGHT * (1 - radialDistance ** 1.8);
}

function addDeformableMesh(
  group: THREE.Group,
  geometry: THREE.BufferGeometry,
  meshMaterial: THREE.Material,
  name: string,
  surfaces: DeformableSurface[],
): THREE.Mesh {
  const mesh = addMesh(group, geometry, meshMaterial, name);
  const positions = geometry.getAttribute('position');
  surfaces.push({
    geometry,
    original: Float32Array.from(positions.array),
  });
  return mesh;
}

function createDiscSurface(
  group: THREE.Group,
  side: -1 | 1,
  surfaces: DeformableSurface[],
): void {
  const rings = 9;
  const segments = 32;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const centerColor = side > 0 ? new THREE.Color('#51565c') : new THREE.Color('#e9deca');
  const edgeColor = side > 0 ? new THREE.Color('#968873') : new THREE.Color('#f7f0e2');

  for (let ring = 0; ring < rings; ring++) {
    const radius = ring / (rings - 1);
    for (let segment = 0; segment < segments; segment++) {
      const angle = segment / segments * Math.PI * 2;
      const point = discPoint(radius, angle);
      const dome = DISC_EDGE_HEIGHT + DISC_DOME_HEIGHT * (1 - radius ** 1.8);
      positions.push(point.x, point.y, side * dome);
      const gradient = side > 0
        ? THREE.MathUtils.smoothstep(radius, 0.08, 0.98)
        : THREE.MathUtils.smoothstep(radius, 0.1, 0.96) * 0.38;
      const color = centerColor.clone().lerp(edgeColor, gradient);
      if (side > 0 && Math.abs(point.y) > 0.52 && point.x < 0.25) {
        color.lerp(new THREE.Color('#aaa08e'), 0.2);
      }
      colors.push(color.r, color.g, color.b);
    }
  }

  for (let ring = 0; ring < rings - 1; ring++) {
    for (let segment = 0; segment < segments; segment++) {
      const next = (segment + 1) % segments;
      const a = ring * segments + segment;
      const b = ring * segments + next;
      const c = (ring + 1) * segments + segment;
      const d = (ring + 1) * segments + next;
      if (side > 0) indices.push(a, c, b, b, c, d);
      else indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const discMaterial = material('#ffffff', {
    roughness: 0.56,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  discMaterial.vertexColors = true;
  addDeformableMesh(group, geometry, discMaterial, side > 0 ? 'stingray-dorsal-disc' : 'stingray-ventral-disc', surfaces);
}

function createDiscRim(group: THREE.Group, side: -1 | 1, surfaces: DeformableSurface[]): void {
  const points: THREE.Vector3[] = [];
  for (let segment = 0; segment <= 48; segment++) {
    const point = discPoint(0.99, segment / 48 * Math.PI * 2);
    points.push(new THREE.Vector3(point.x, point.y, side * (DISC_EDGE_HEIGHT + 0.004)));
  }
  const geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), 56, 0.012, 5, true);
  addDeformableMesh(
    group,
    geometry,
    material(side > 0 ? '#c1b69f' : '#f4ead8'),
    `stingray-wing-rim-${side}`,
    surfaces,
  );
}

function addWingRays(group: THREE.Group, surfaces: DeformableSurface[]): void {
  for (const side of [-1, 1] as const) {
    for (const angle of [0.32, 0.58, 0.86, 1.12]) {
      const points: THREE.Vector3[] = [];
      for (let step = 0; step <= 5; step++) {
        const radius = 0.18 + step * 0.105;
        const point = discPoint(radius, side * angle);
        points.push(new THREE.Vector3(point.x, point.y, surfaceHeight(point.x, point.y) + 0.004));
      }
      const geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 12, 0.0045, 4, false);
      addDeformableMesh(group, geometry, material('#b4a58c'), `stingray-ray-${side}-${angle}`, surfaces);
    }
  }

  const ridgePoints: THREE.Vector3[] = [];
  for (let index = 0; index <= 8; index++) {
    const x = 0.45 - index * 0.11;
    ridgePoints.push(new THREE.Vector3(x, 0, surfaceHeight(x, 0) + 0.005));
  }
  const ridge = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ridgePoints), 18, 0.009, 5, false);
  addDeformableMesh(group, ridge, material('#77776f'), 'stingray-center-ridge', surfaces);
}

function addSpots(group: THREE.Group): void {
  const count = 18;
  const geometry = new THREE.IcosahedronGeometry(1, 0);
  const spots = new THREE.InstancedMesh(
    geometry,
    material('#d8d1bf', { roughness: 0.5 }),
    count,
  );
  spots.name = 'stingray-dorsal-spots';
  spots.castShadow = true;
  const transform = new THREE.Object3D();
  for (let index = 0; index < count; index++) {
    const angle = index * 2.39996;
    const radius = 0.24 + (index % 5) * 0.105;
    const point = discPoint(radius, angle);
    const size = 0.018 + (index % 4) * 0.004;
    const height = surfaceHeight(point.x, point.y);
    transform.position.set(point.x, point.y, height + size * 0.22);
    const normal = new THREE.Vector3(point.x * -0.16, point.y * -0.12, 1).normalize();
    transform.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    transform.scale.set(size, size * 0.78, size * 0.34);
    transform.updateMatrix();
    spots.setMatrixAt(index, transform.matrix);
  }
  group.add(spots);
}

function addHeadFeatures(group: THREE.Group): void {
  const headZ = surfaceHeight(0.39, 0);
  addEllipsoid(group, 'stingray-raised-head', '#77766e',
    [0.39, 0, headZ - 0.015], [0.22, 0.17, 0.07], 10);
  addEllipsoid(group, 'stingray-snout', '#898477',
    [0.61, 0, surfaceHeight(0.61, 0) + 0.01], [0.095, 0.085, 0.045], 8);

  for (const side of [-1, 1] as const) {
    const eyeX = 0.35;
    const eyeY = side * 0.16;
    const eyeZ = surfaceHeight(eyeX, eyeY);
    addEllipsoid(group, `stingray-eye-sclera-${side}`, '#eee7d9',
      [eyeX, eyeY, eyeZ + 0.028], [0.062, 0.058, 0.045], 9);
    addEllipsoid(group, `stingray-eye-pupil-${side}`, '#20262a',
      [eyeX + 0.012, eyeY, eyeZ + 0.063], [0.032, 0.037, 0.023], 8);
    addEllipsoid(group, `stingray-eye-highlight-${side}`, '#ffffff',
      [eyeX + 0.002, eyeY + 0.018, eyeZ + 0.08], [0.01, 0.012, 0.007], 6);

    const spiracleX = 0.12;
    const spiracleY = side * 0.255;
    addEllipsoid(group, `stingray-spiracle-${side}`, '#303438',
      [spiracleX, spiracleY, surfaceHeight(spiracleX, spiracleY) + 0.007],
      [0.047, 0.025, 0.009], 7);
    const undersideZ = -surfaceHeight(0.38, side * 0.15) - 0.006;
    const mouthPoints = [
      new THREE.Vector3(0.46, -side * 0.055, -surfaceHeight(0.46, -side * 0.055) - 0.006),
      new THREE.Vector3(0.4, 0, -surfaceHeight(0.4, 0) - 0.008),
      new THREE.Vector3(0.46, side * 0.055, -surfaceHeight(0.46, side * 0.055) - 0.006),
    ];
    if (side === 1) {
      addMesh(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(mouthPoints), 8, 0.012, 5, false),
        material('#413b35'), 'stingray-ventral-mouth');
    }

    for (let slit = 0; slit < 5; slit++) {
      const x = -0.09 + slit * 0.068;
      const y = side * 0.12;
      const slitPoints = [
        new THREE.Vector3(x - 0.018, y, -surfaceHeight(x - 0.018, y) - 0.008),
        new THREE.Vector3(x, y + side * 0.022, -surfaceHeight(x, y + side * 0.022) - 0.01),
        new THREE.Vector3(x + 0.018, y + side * 0.032, -surfaceHeight(x + 0.018, y + side * 0.032) - 0.008),
      ];
      addMesh(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(slitPoints), 6, 0.006, 4, false),
        material('#736d65'), `stingray-gill-slit-${side}-${slit}`);
    }
    if (side === 1) {
      addEllipsoid(group, 'stingray-belly-mark-left', '#d2c7b3',
        [-0.12, -0.22, undersideZ], [0.04, 0.025, 0.008], 6);
      addEllipsoid(group, 'stingray-belly-mark-right', '#d2c7b3',
        [-0.12, 0.22, undersideZ], [0.04, 0.025, 0.008], 6);
    }
  }
}

function createTaperedTail(): { pivot: THREE.Group; stinger: THREE.Mesh } {
  const pivot = new THREE.Group();
  pivot.name = 'stingray-tail-pivot';
  pivot.position.set(-0.58, 0, 0);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.36, 0.025, 0),
    new THREE.Vector3(-1.0, 0.055, 0),
    new THREE.Vector3(-1.72, -0.035, 0),
  ]);
  const segments = 32;
  const radialSegments = 6;
  const geometry = new THREE.TubeGeometry(curve, segments, 1, radialSegments, false);
  const positions = geometry.getAttribute('position');
  for (let ring = 0; ring <= segments; ring++) {
    const t = ring / segments;
    const center = curve.getPointAt(t);
    const radius = 0.024 * Math.pow(1 - t, 0.86) + 0.002;
    for (let vertex = 0; vertex <= radialSegments; vertex++) {
      const offset = ring * (radialSegments + 1) + vertex;
      positions.setXYZ(
        offset,
        center.x + (positions.getX(offset) - center.x) * radius,
        center.y + (positions.getY(offset) - center.y) * radius,
        center.z + (positions.getZ(offset) - center.z) * radius,
      );
    }
  }
  geometry.computeVertexNormals();
  addMesh(pivot, geometry, material('#514f4b'), 'stingray-whip-tail');

  const band = addEllipsoid(pivot, 'stingray-tail-band', '#81766a',
    [-1.38, -0.005, 0], [0.055, 0.009, 0.009], 6);
  band.rotation.z = -0.05;
  const stinger = addMesh(
    pivot,
    new THREE.ConeGeometry(0.018, 0.12, 5),
    material('#e5dfcf'),
    'stingray-stinger',
  );
  stinger.position.set(-0.13, 0.018, -0.018);
  stinger.rotation.z = Math.PI / 2;
  return { pivot, stinger };
}

function addTailBaseFin(group: THREE.Group): void {
  const finShape = new THREE.Shape();
  finShape.moveTo(-0.53, 0.075);
  finShape.lineTo(-0.84, 0.025);
  finShape.lineTo(-0.91, 0);
  finShape.lineTo(-0.84, -0.025);
  finShape.lineTo(-0.53, -0.075);
  finShape.closePath();
  const geometry = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.04,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.006,
    bevelThickness: 0.005,
    curveSegments: 4,
  });
  geometry.translate(0, 0, -0.02);
  addMesh(group, geometry, material('#777369', { side: THREE.DoubleSide }), 'stingray-tail-base-fin');
}

function createDeformation(surface: DeformableSurface, time: number): void {
  const position = surface.geometry.getAttribute('position');
  for (let index = 0; index < position.count; index++) {
    const offset = index * 3;
    const x = surface.original[offset];
    const y = surface.original[offset + 1];
    const wing = THREE.MathUtils.smoothstep(Math.abs(y) / DISC_WIDTH_RADIUS, 0.24, 0.92);
    const wave = Math.sin(time * 0.00165 - x * 4.2) * 0.035 * wing;
    position.setZ(index, surface.original[offset + 2] + wave);
  }
  position.needsUpdate = true;
  surface.geometry.computeVertexNormals();
}

export function createStingrayModel(): THREE.Group {
  const fish = new THREE.Group();
  fish.name = 'stingray-model';
  const body = new THREE.Group();
  const surfaces: DeformableSurface[] = [];
  fish.add(body);

  createDiscSurface(body, 1, surfaces);
  createDiscSurface(body, -1, surfaces);
  createDiscRim(body, 1, surfaces);
  createDiscRim(body, -1, surfaces);
  addWingRays(body, surfaces);
  addSpots(body);
  addHeadFeatures(body);
  addTailBaseFin(body);
  const { pivot: tail } = createTaperedTail();
  body.add(tail);

  body.userData.animate = (time: number): void => {
    for (const surface of surfaces) createDeformation(surface, time);
    body.rotation.z = Math.sin(time * 0.0012) * 0.006;
    tail.rotation.z = Math.sin(time * 0.0015) * 0.055;
    tail.rotation.y = Math.sin(time * 0.0011 + 0.5) * 0.035;
  };
  fish.userData.animate = (time: number): void => {
    const animate = body.userData.animate;
    if (typeof animate === 'function') animate(time);
  };
  return fish;
}

export function updateStingrayModel(fish: THREE.Group, time: number): void {
  const animate = fish.userData.animate;
  if (typeof animate === 'function') animate(time);
}
