import * as THREE from 'three';
import {
  GARAGE_BOX_COLLIDERS,
  GARAGE_CONFIG,
  GARAGE_TREE_POSITIONS,
} from '../../shared/garageConfig';

export interface GarageMapRig {
  root: THREE.Group;
  exitRing: THREE.Mesh;
  dispose(): void;
}

export function buildGarageMap(): GarageMapRig {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const mat = (color: string, roughness = 0.85, emissive?: string, emissiveIntensity = 0): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness,
      flatShading: true,
      ...(emissive ? { emissive, emissiveIntensity } : {}),
    });
    materials.push(m);
    return m;
  };

  const { minX, maxX, minZ, maxZ } = GARAGE_CONFIG.mapBounds;
  const width = maxX - minX;
  const depth = maxZ - minZ;

  // Grass ground
  const ground = new THREE.Mesh(track(new THREE.PlaneGeometry(width + 40, depth + 40)), mat('#6fb564', 0.95));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  // Roads (asphalt with separated Y layers to avoid z-fighting)
  const roadMat = mat('#3b424d', 0.9);
  const stripeMat = mat('#f3f4f6', 0.7);
  const addRoad = (x: number, z: number, w: number, l: number, horizontalDashed: boolean) => {
    const road = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.05, l)), roadMat);
    road.position.set(x, horizontalDashed ? 0.028 : 0.025, z);
    road.receiveShadow = true;
    root.add(road);

    const span = horizontalDashed ? w : l;
    const count = Math.floor(span / 10);
    for (let i = -count / 2; i <= count / 2; i++) {
      const dash = new THREE.Mesh(
        track(new THREE.BoxGeometry(horizontalDashed ? 3.2 : 0.28, 0.02, horizontalDashed ? 0.28 : 3.2)),
        stripeMat,
      );
      dash.position.set(
        x + (horizontalDashed ? i * 10 : 0),
        0.068,
        z + (horizontalDashed ? 0 : i * 10),
      );
      root.add(dash);
    }
  };

  addRoad(0, 0, 12, 260, false);
  addRoad(0, 0, 260, 12, true);
  addRoad(-75, 0, 12, 162, false);
  addRoad(75, 0, 12, 162, false);
  addRoad(0, -75, 162, 12, true);
  addRoad(0, 75, 162, 12, true);

  // Exit Gate Arch at GARAGE_CONFIG.exitGate
  const gate = GARAGE_CONFIG.exitGate;
  const pillarMat = mat('#1e293b', 0.7);
  for (const px of [-3.4, 3.4]) {
    const pillar = new THREE.Mesh(track(new THREE.BoxGeometry(0.7, 4.4, 0.7)), pillarMat);
    pillar.position.set(gate.x + px, 2.2, gate.z);
    pillar.castShadow = true;
    root.add(pillar);
  }
  const beam = new THREE.Mesh(track(new THREE.BoxGeometry(7.8, 0.9, 0.9)), mat('#e84a5f', 0.6));
  beam.position.set(gate.x, 4.6, gate.z);
  beam.castShadow = true;
  root.add(beam);
  const sign = new THREE.Mesh(track(new THREE.BoxGeometry(6.4, 0.48, 0.96)), mat('#10b981', 0.4, '#34d399', 0.65));
  sign.position.set(gate.x, 4.6, gate.z);
  root.add(sign);

  const exitRing = new THREE.Mesh(
    track(new THREE.RingGeometry(2.6, 3.3, 28)),
    mat('#34d399', 0.4, '#10b981', 0.8),
  );
  exitRing.rotation.x = -Math.PI / 2;
  exitRing.position.set(gate.x, 0.095, gate.z);
  root.add(exitRing);

  // 0: Mini Car Garage Hub (beside avenue)
  {
    const box = GARAGE_BOX_COLLIDERS[0];
    const bw = box.maxX - box.minX;
    const bd = box.maxZ - box.minZ;
    const cx = (box.minX + box.maxX) / 2;
    const cz = (box.minZ + box.maxZ) / 2;
    const hub = new THREE.Mesh(track(new THREE.BoxGeometry(bw, 4.5, bd)), mat('#e6ebf2', 0.82));
    hub.position.set(cx, 2.25, cz);
    hub.castShadow = true;
    hub.receiveShadow = true;
    root.add(hub);
    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(bw + 0.6, 0.5, bd + 0.6)), mat('#2e3846', 0.85));
    roof.position.set(cx, 4.75, cz);
    root.add(roof);
    const stripe = new THREE.Mesh(track(new THREE.BoxGeometry(bw + 0.12, 0.5, bd + 0.12)), mat('#e84a5f', 0.6));
    stripe.position.set(cx, 3.6, cz);
    root.add(stripe);
  }

  // 1: Car Race Register Booth & Starting Grid (x 12..24, z 16..28 + checkered arch on Central Ave)
  {
    const box = GARAGE_BOX_COLLIDERS[1];
    const bw = box.maxX - box.minX;
    const bd = box.maxZ - box.minZ;
    const cx = (box.minX + box.maxX) / 2;
    const cz = (box.minZ + box.maxZ) / 2;

    const booth = new THREE.Mesh(track(new THREE.BoxGeometry(bw, 3.8, bd)), mat('#fef3c7', 0.8));
    booth.position.set(cx, 1.9, cz);
    booth.castShadow = true;
    booth.receiveShadow = true;
    root.add(booth);
    const canopy = new THREE.Mesh(track(new THREE.BoxGeometry(bw + 1.2, 0.45, bd + 1.2)), mat('#dc2626', 0.6));
    canopy.position.set(cx, 4.0, cz);
    canopy.castShadow = true;
    root.add(canopy);
    const signBoard = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.3, 1.2, 7.5)),
      mat('#f59e0b', 0.4, '#fbbf24', 0.55),
    );
    signBoard.position.set(box.minX - 0.15, 3.3, cz);
    root.add(signBoard);

    // Checkered Start/Finish Arch across Central Avenue at z = 22
    for (const px of [-5.8, 5.8]) {
      const p = new THREE.Mesh(track(new THREE.BoxGeometry(0.65, 4.6, 0.65)), mat('#1e293b', 0.7));
      p.position.set(px, 2.3, cz);
      p.castShadow = true;
      root.add(p);
    }
    for (let i = 0; i < 8; i++) {
      const tile = new THREE.Mesh(
        track(new THREE.BoxGeometry(1.5, 0.9, 0.85)),
        mat(i % 2 === 0 ? '#f8fafc' : '#111827', 0.5),
      );
      tile.position.set(-5.25 + i * 1.5, 4.8, cz);
      root.add(tile);
      const groundTile = new THREE.Mesh(
        track(new THREE.BoxGeometry(1.4, 0.02, 1.4)),
        mat(i % 2 === 0 ? '#f8fafc' : '#111827', 0.7),
      );
      groundTile.position.set(-4.9 + i * 1.4, 0.072, cz);
      root.add(groundTile);
    }
  }

  // 2..5: Corner Pavilions
  const pavilionColors = ['#60a5fa', '#f472b6', '#a78bfa', '#34d399'];
  for (let i = 2; i < GARAGE_BOX_COLLIDERS.length; i++) {
    const box = GARAGE_BOX_COLLIDERS[i];
    const bw = box.maxX - box.minX;
    const bd = box.maxZ - box.minZ;
    const cx = (box.minX + box.maxX) / 2;
    const cz = (box.minZ + box.maxZ) / 2;
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(bw, 5.0, bd)), mat(pavilionColors[(i - 2) % pavilionColors.length], 0.82));
    body.position.set(cx, 2.5, cz);
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);
    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(bw + 0.6, 0.5, bd + 0.6)), mat('#2e3846', 0.85));
    roof.position.set(cx, 5.25, cz);
    root.add(roof);
  }

  // Trees
  const trunkMat = mat('#7c5538', 0.9);
  const foliageMat = mat('#3f8f4e', 0.88);
  for (const [tx, tz] of GARAGE_TREE_POSITIONS) {
    const trunk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.35, 0.5, 2.2, 7)), trunkMat);
    trunk.position.set(tx, 1.1, tz);
    trunk.castShadow = true;
    root.add(trunk);

    const crown = new THREE.Mesh(track(new THREE.ConeGeometry(2.0, 4.0, 7)), foliageMat);
    crown.position.set(tx, 3.9, tz);
    crown.castShadow = true;
    root.add(crown);
  }

  // Park boulders
  const rockMat = mat('#87929e', 0.92);
  for (const [rx, rz] of [[-102, -22], [102, 22], [-24, 102], [24, -102]]) {
    const rock = new THREE.Mesh(track(new THREE.DodecahedronGeometry(2.1, 0)), rockMat);
    rock.position.set(rx, 1.2, rz);
    rock.castShadow = true;
    root.add(rock);
  }

  // Outer perimeter guardrails
  const railMat = mat('#cbd5e1', 0.7);
  const postMat = mat('#e84a5f', 0.7);
  const perimeterSegments: [number, number, number, number][] = [
    [0, minZ + 0.4, width, 0.5],
    [0, maxZ - 0.4, width, 0.5],
    [minX + 0.4, 0, 0.5, depth],
    [maxX - 0.4, 0, 0.5, depth],
  ];
  for (const [px, pz, pw, pd] of perimeterSegments) {
    const rail = new THREE.Mesh(track(new THREE.BoxGeometry(pw, 0.9, pd)), railMat);
    rail.position.set(px, 0.55, pz);
    rail.castShadow = true;
    root.add(rail);
  }
  for (let i = minX; i <= maxX; i += 20) {
    for (const pz of [minZ + 0.4, maxZ - 0.4]) {
      const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.7, 1.2, 0.7)), postMat);
      post.position.set(i, 0.6, pz);
      root.add(post);
    }
  }

  return {
    root,
    exitRing,
    dispose() {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
