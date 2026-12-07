import * as THREE from 'three';

export function createGiantSquidModel(): THREE.Group {
  const squid = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: '#df605b', roughness: 0.55 });
  const finSkin = new THREE.MeshStandardMaterial({ color: '#ef8573', roughness: 0.65, side: THREE.DoubleSide });
  const cream = new THREE.MeshStandardMaterial({ color: '#ffdbb0', roughness: 0.7 });
  const dark = new THREE.MeshStandardMaterial({ color: '#38212b', roughness: 0.22 });
  const white = new THREE.MeshStandardMaterial({ color: '#fff6e4', roughness: 0.15 });
  const spots = new THREE.MeshStandardMaterial({ color: '#f58e7d', roughness: 0.65 });
  const sphere = new THREE.SphereGeometry(1, 16, 12);
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, name: string): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = true;
    squid.add(mesh);
    return mesh;
  };
  const ellipsoid = (material: THREE.Material, name: string, position: THREE.Vector3, scale: THREE.Vector3): THREE.Mesh => {
    const mesh = add(sphere, material, name);
    mesh.position.copy(position);
    mesh.scale.copy(scale);
    return mesh;
  };

  const mantleProfile = [
    new THREE.Vector2(0, 0.02), new THREE.Vector2(0.24, 0.02),
    new THREE.Vector2(0.29, 0.08), new THREE.Vector2(0.28, 0.28),
    new THREE.Vector2(0.24, 0.6), new THREE.Vector2(0.18, 0.95),
    new THREE.Vector2(0.1, 1.24), new THREE.Vector2(0, 1.48),
  ];
  add(new THREE.LatheGeometry(mantleProfile, 32), skin, 'squid-mantle');
  ellipsoid(skin, 'squid-head', new THREE.Vector3(0, -0.12, 0), new THREE.Vector3(0.24, 0.26, 0.23));

  for (const side of [-1, 1]) {
    const fin = new THREE.Shape();
    fin.moveTo(side * 0.02, 1.45);
    fin.bezierCurveTo(side * 0.24, 1.2, side * 0.75, 1.03, side * 0.64, 0.82);
    fin.bezierCurveTo(side * 0.56, 0.67, side * 0.3, 0.6, side * 0.22, 0.42);
    fin.quadraticCurveTo(side * 0.16, 0.92, side * 0.02, 1.45);
    const finMesh = add(new THREE.ShapeGeometry(fin, 16), finSkin, `squid-fin-${side}`);
    finMesh.position.z = -0.065;
    const rimCurve = new THREE.CurvePath<THREE.Vector3>();
    rimCurve.add(new THREE.CubicBezierCurve3(
      new THREE.Vector3(side * 0.02, 1.45, -0.06), new THREE.Vector3(side * 0.24, 1.2, -0.06),
      new THREE.Vector3(side * 0.75, 1.03, -0.06), new THREE.Vector3(side * 0.64, 0.82, -0.06),
    ));
    rimCurve.add(new THREE.CubicBezierCurve3(
      new THREE.Vector3(side * 0.64, 0.82, -0.06), new THREE.Vector3(side * 0.56, 0.67, -0.06),
      new THREE.Vector3(side * 0.3, 0.6, -0.06), new THREE.Vector3(side * 0.22, 0.42, -0.06),
    ));
    add(new THREE.TubeGeometry(rimCurve, 28, 0.012, 6, false), cream, `squid-fin-rim-${side}`);
    const eyePosition = new THREE.Vector3(side * 0.19, -0.12, 0.19);
    ellipsoid(cream, `squid-eye-rim-${side}`, eyePosition, new THREE.Vector3(0.13, 0.155, 0.095));
    ellipsoid(dark, `squid-eye-${side}`, eyePosition.clone().add(new THREE.Vector3(0, 0, 0.055)), new THREE.Vector3(0.099, 0.125, 0.065));
    ellipsoid(white, `squid-eye-highlight-${side}`, eyePosition.clone().add(new THREE.Vector3(-0.025, 0.045, 0.11)), new THREE.Vector3(0.028, 0.035, 0.018));
  }

  for (let index = 0; index < 24; index++) {
    const scatter = Math.sin((index + 1) * 12.9898) * 43758.5453;
    const y = 0.15 + (scatter - Math.floor(scatter)) * 1.05;
    const angle = index * 2.39996;
    const upperIndex = mantleProfile.findIndex((point) => point.y > y);
    const lower = mantleProfile[upperIndex - 1];
    const upper = mantleProfile[upperIndex];
    const radius = THREE.MathUtils.lerp(lower.x, upper.x, (y - lower.y) / (upper.y - lower.y));
    const spot = ellipsoid(spots, 'squid-mantle-spot', new THREE.Vector3(Math.sin(angle) * radius, y, Math.cos(angle) * radius),
      new THREE.Vector3(0.026 + (index % 3) * 0.009, 0.04 + (index % 4) * 0.01, 0.008));
    const normal = new THREE.Vector3(Math.sin(angle), -(upper.x - lower.x) / (upper.y - lower.y), Math.cos(angle)).normalize();
    spot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  }

  const suckerTransforms: THREE.Matrix4[] = [];
  const transform = new THREE.Object3D();
  for (let index = 0; index < 10; index++) {
    const long = index >= 8;
    const angle = index / 8 * Math.PI * 2;
    const side = index === 8 ? -1 : 1;
    const start = new THREE.Vector3(long ? side * 0.15 : Math.cos(angle) * 0.15, -0.25, long ? 0.04 : Math.sin(angle) * 0.13);
    const end = new THREE.Vector3(long ? side * 0.99 : Math.cos(angle) * 0.38, long ? -1.12 : -0.93 - (index % 3) * 0.1, long ? 0.07 : Math.sin(angle) * 0.28);
    const curve = new THREE.CatmullRomCurve3([
      start,
      new THREE.Vector3(start.x * 1.8, -0.48, start.z * 1.7),
      new THREE.Vector3(long ? side * 0.69 : Math.cos(angle) * 0.51, -0.8, long ? 0.03 : Math.sin(angle) * 0.34),
      end,
    ]);
    const geometry = new THREE.TubeGeometry(curve, 28, 1, 8, false);
    const positions = geometry.getAttribute('position');
    for (let ring = 0; ring <= 28; ring++) {
      const t = ring / 28;
      const center = curve.getPointAt(t);
      const radius = (long ? 0.055 : 0.07) * Math.pow(1 - t, 0.75) + 0.003;
      for (let vertex = 0; vertex <= 8; vertex++) {
        const offset = ring * 9 + vertex;
        positions.setXYZ(offset,
          center.x + (positions.getX(offset) - center.x) * radius,
          center.y + (positions.getY(offset) - center.y) * radius,
          center.z + (positions.getZ(offset) - center.z) * radius);
      }
    }
    geometry.computeVertexNormals();
    add(geometry, skin, long ? 'squid-long-tentacle' : 'squid-arm');
    if (long) {
      const club = ellipsoid(skin, 'squid-tentacle-club', end, new THREE.Vector3(0.075, 0.17, 0.04));
      club.rotation.z = side * 0.65;
    }
    for (let sucker = 0; sucker < 9; sucker++) {
      const t = 0.15 + sucker * 0.075;
      const point = curve.getPointAt(t);
      const radius = (long ? 0.055 : 0.07) * Math.pow(1 - t, 0.75) + 0.003;
      transform.position.copy(point).add(new THREE.Vector3(0, 0, radius));
      transform.scale.set(radius * 0.6, radius * 0.75, radius * 0.32);
      transform.updateMatrix();
      suckerTransforms.push(transform.matrix.clone());
    }
  }
  const suckers = new THREE.InstancedMesh(sphere, cream, suckerTransforms.length);
  suckers.name = 'squid-suckers';
  suckerTransforms.forEach((matrix, index) => suckers.setMatrixAt(index, matrix));
  squid.add(suckers);
  squid.rotation.z = -Math.PI / 2;
  return squid;
}
