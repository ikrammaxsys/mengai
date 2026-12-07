import * as THREE from 'three';

export function createOarfishModel(): THREE.Group {
  const fish = new THREE.Group();
  const silver = new THREE.MeshStandardMaterial({ color: '#b8bfe5', metalness: 0.28, roughness: 0.38 });
  const belly = new THREE.MeshStandardMaterial({ color: '#f5dccf', roughness: 0.55 });
  const red = new THREE.MeshStandardMaterial({ color: '#ec555b', roughness: 0.45, side: THREE.DoubleSide });
  const finRay = new THREE.MeshStandardMaterial({ color: '#ff9a88', roughness: 0.5 });
  const stripe = new THREE.MeshStandardMaterial({ color: '#797db6', roughness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: '#38262f', roughness: 0.24 });
  const gold = new THREE.MeshStandardMaterial({ color: '#e9b277', roughness: 0.35 });
  const white = new THREE.MeshStandardMaterial({ color: '#fff7ef', roughness: 0.2 });
  const sphere = new THREE.SphereGeometry(1, 16, 12);
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, name: string): THREE.Mesh => {
    const part = new THREE.Mesh(geometry, material);
    part.name = name;
    part.castShadow = true;
    fish.add(part);
    return part;
  };
  const oval = (material: THREE.Material, name: string, x: number, y: number, z: number, sx: number, sy: number, sz: number): THREE.Mesh => {
    const part = mesh(sphere, material, name);
    part.position.set(x, y, z);
    part.scale.set(sx, sy, sz);
    return part;
  };
  const center = (t: number): THREE.Vector3 => new THREE.Vector3(-0.95 + t * 2.5, -Math.sin(t * Math.PI * 1.8) * 0.17 - Math.pow(t, 8) * 0.35, 0);
  const radius = (t: number): number => 0.2 * Math.pow(1 - t, 0.65) + 0.008;
  const vertices: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const tint = new THREE.Color();
  for (let ring = 0; ring <= 64; ring++) {
    const t = ring / 64;
    const point = center(t);
    for (let side = 0; side <= 16; side++) {
      const angle = side / 16 * Math.PI * 2;
      vertices.push(point.x, point.y + Math.cos(angle) * radius(t), Math.sin(angle) * radius(t) * 0.55);
      tint.set(Math.cos(angle) < -0.2 ? '#ffe5d7' : '#c0c9fa');
      colors.push(tint.r, tint.g, tint.b);
      if (ring < 64 && side < 16) {
        const a = ring * 17 + side;
        indices.push(a, a + 1, a + 17, a + 1, a + 18, a + 17);
      }
    }
  }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  body.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  body.setIndex(indices);
  body.computeVertexNormals();
  const bodyMaterial = silver.clone();
  bodyMaterial.color.set('#ffffff');
  bodyMaterial.vertexColors = true;
  mesh(body, bodyMaterial, 'oarfish-body');

  const finVertices: number[] = [];
  const finIndices: number[] = [];
  for (let index = 0; index <= 64; index++) {
    const t = index / 64;
    const point = center(t);
    const base = point.y + radius(t) * 0.94;
    const height = (0.16 + 0.008 * Math.sin(t * Math.PI * 24)) * Math.pow(1 - t, 0.4);
    finVertices.push(point.x, base, 0, point.x, base + height, 0);
    if (index % 3 === 0 && index < 63) {
      const ray = new THREE.LineCurve3(new THREE.Vector3(point.x, base, 0.003), new THREE.Vector3(point.x + 0.02, base + height, 0.003));
      mesh(new THREE.TubeGeometry(ray, 1, 0.003, 4, false), finRay, 'oarfish-fin-ray');
    }
    if (index < 64) {
      const a = index * 2;
      finIndices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const dorsal = new THREE.BufferGeometry();
  dorsal.setAttribute('position', new THREE.Float32BufferAttribute(finVertices, 3));
  dorsal.setIndex(finIndices);
  dorsal.computeVertexNormals();
  mesh(dorsal, red, 'oarfish-dorsal-fin');

  oval(silver, 'oarfish-head', -1.03, 0.01, 0, 0.29, 0.23, 0.15);
  oval(belly, 'oarfish-jaw', -1.15, -0.12, 0.025, 0.19, 0.08, 0.12);
  oval(dark, 'oarfish-mouth', -1.245, -0.08, 0, 0.09, 0.025, 0.13);
  oval(silver, 'oarfish-upper-lip', -1.24, -0.035, 0, 0.1, 0.028, 0.13);
  for (const side of [-1, 1]) {
    oval(gold, 'oarfish-eye-rim', -1.12, 0.075, side * 0.128, 0.09, 0.095, 0.035);
    oval(dark, 'oarfish-eye', -1.125, 0.078, side * 0.151, 0.063, 0.071, 0.025);
    oval(white, 'oarfish-eye-highlight', -1.145, 0.105, side * 0.171, 0.019, 0.023, 0.009);
    const gill = mesh(new THREE.TorusGeometry(0.17, 0.012, 6, 24, Math.PI * 0.85), red, 'oarfish-gill');
    gill.position.set(-0.91, 0, side * 0.09);
    gill.rotation.z = -Math.PI * 0.42;
    const pectoral = new THREE.Shape();
    pectoral.moveTo(-0.85, -0.04);
    pectoral.quadraticCurveTo(-0.55, 0.02, -0.55, -0.08);
    pectoral.quadraticCurveTo(-0.64, -0.24, -0.85, -0.04);
    const fin = mesh(new THREE.ShapeGeometry(pectoral, 12), red, 'oarfish-pectoral-fin');
    fin.position.z = side * 0.125;
  }

  for (let index = 0; index < 5; index++) {
    const end = new THREE.Vector3(-0.72 + index * 0.16, 0.66 + Math.sin(index * 0.7) * 0.2, 0);
    const crest = new THREE.CubicBezierCurve3(new THREE.Vector3(-1.02, 0.19, 0),
      new THREE.Vector3(-0.9, 0.44, 0), new THREE.Vector3(end.x - 0.16, end.y + 0.04, 0), end);
    mesh(new THREE.TubeGeometry(crest, 20, 0.011, 6, false), red, 'oarfish-crest-streamer');
    const tip = oval(red, 'oarfish-crest-tip', end.x, end.y, 0, 0.065, 0.016, 0.012);
    tip.rotation.z = 0.1;
  }
  for (let index = 0; index < 4; index++) {
    const end = new THREE.Vector3(-0.63 + index * 0.19, -0.57 - index * 0.045, (index % 2 ? -1 : 1) * 0.1);
    const streamer = new THREE.CubicBezierCurve3(new THREE.Vector3(-0.92, -0.15, end.z),
      new THREE.Vector3(-0.82, -0.36, end.z), new THREE.Vector3(end.x - 0.13, end.y + 0.03, end.z), end);
    mesh(new THREE.TubeGeometry(streamer, 18, 0.01, 6, false), red, 'oarfish-pelvic-streamer');
    oval(red, 'oarfish-pelvic-tip', end.x, end.y, end.z, 0.045, 0.014, 0.01).rotation.z = -0.4;
  }
  const markings = new THREE.InstancedMesh(sphere, stripe, 88);
  markings.name = 'oarfish-markings';
  const transform = new THREE.Object3D();
  for (let index = 0; index < 88; index++) {
    const t = 0.05 + Math.floor(index / 4) / 22 * 0.86;
    const point = center(t);
    const side = index % 2 ? -1 : 1;
    const row = index % 4 < 2 ? 0.35 : -0.42;
    transform.position.set(point.x, point.y + radius(t) * row, side * radius(t) * 0.55 * Math.sqrt(1 - row * row));
    transform.scale.set(0.012 + (index % 3) * 0.003, radius(t) * 0.23, 0.005);
    transform.updateMatrix();
    markings.setMatrixAt(index, transform.matrix);
  }
  fish.add(markings);
  return fish;
}
