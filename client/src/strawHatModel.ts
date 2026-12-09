import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function createRng(seed: number): () => number {
  let value = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  return () => {
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    return ((value >>> 0) % 10_000) / 10_000;
  };
}

function jitterGeometry(geometry: THREE.BufferGeometry, min = 0.01, max = 0.02, seed = 1): THREE.BufferGeometry {
  const rng = createRng(seed);
  const amount = min + (max - min) * rng();
  const position = geometry.attributes.position as THREE.BufferAttribute;
  for (let index = 0; index < position.count; index++) {
    const scale = (rng() * 2 - 1) * amount;
    const x = position.getX(index);
    const y = position.getY(index);
    const z = position.getZ(index);
    position.setXYZ(index, x + scale * 0.8, y + (rng() * 2 - 1) * amount * 0.5, z + (rng() * 2 - 1) * amount * 0.8);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function mergeGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = BufferGeometryUtils.mergeGeometries(geometries, false);
  if (!merged) return geometries[0] ?? new THREE.BufferGeometry();
  merged.computeVertexNormals();
  return merged;
}

function geometryFrom(mesh: THREE.Mesh): THREE.BufferGeometry {
  mesh.updateMatrixWorld(true);
  const geometry = mesh.geometry.clone();
  geometry.applyMatrix4(mesh.matrixWorld);
  return geometry;
}

export function createStrawHat(headWidth = 0.6): { root: THREE.Group; mainMesh: THREE.Mesh; bandMesh: THREE.Mesh } {
  const root = new THREE.Group();
  const strawLight = new THREE.MeshStandardMaterial({ color: '#d9b866', roughness: 0.92, flatShading: true });
  const strawDark = new THREE.MeshStandardMaterial({ color: '#b8964a', roughness: 0.95, flatShading: true });
  const bandMaterial = new THREE.MeshStandardMaterial({ color: '#a63a3a', roughness: 0.8, flatShading: true });
  const accentMaterial = new THREE.MeshStandardMaterial({ color: '#3f5ca8', roughness: 0.75, flatShading: true });
  const crownBottom = headWidth * 0.37;
  const crownTop = crownBottom * 0.5;
  const brimRadius = headWidth * 0.95;
  const partsLight: THREE.BufferGeometry[] = [];
  const partsDark: THREE.BufferGeometry[] = [];

  for (let index = 0; index < 10; index++) {
    const start = index / 10 * Math.PI * 2;
    const end = (index + 1) / 10 * Math.PI * 2;
    const crownPanel = new THREE.Mesh(
      jitterGeometry(new THREE.CylinderGeometry(crownTop, crownBottom, headWidth * 0.28, 1, 1, false, start, end - start), 0.006, 0.012, 100 + index),
    );
    crownPanel.position.y = 0.11;
    (index % 2 ? partsDark : partsLight).push(geometryFrom(crownPanel));
    const topCap = new THREE.Mesh(jitterGeometry(new THREE.CircleGeometry(crownTop * 0.95, 3, start, end - start), 0.004, 0.008, 300 + index));
    topCap.rotation.x = -Math.PI / 2;
    topCap.position.y = 0.11 + headWidth * 0.14;
    (index % 2 ? partsDark : partsLight).push(geometryFrom(topCap));
  }

  for (let index = 0; index < 12; index++) {
    const start = index / 12 * Math.PI * 2;
    const end = (index + 1) / 12 * Math.PI * 2;
    const panel = new THREE.Mesh(jitterGeometry(new THREE.CylinderGeometry(brimRadius * 0.94, brimRadius, headWidth * 0.055, 1, 1, false, start, end - start), 0.006, 0.014, 500 + index));
    panel.position.y = 0.03 - Math.cos((index + 0.5) / 12 * Math.PI * 2) * 0.01;
    (index % 2 ? partsDark : partsLight).push(geometryFrom(panel));
  }

  const rimEdge = new THREE.Mesh(jitterGeometry(new THREE.TorusGeometry(brimRadius, 0.02, 4, 12), 0.002, 0.006, 900));
  rimEdge.rotation.x = Math.PI / 2;
  rimEdge.position.y = 0.002;
  partsDark.push(geometryFrom(rimEdge));

  const crownMesh = new THREE.Mesh(mergeGeometries(partsLight), strawLight);
  const detailMesh = new THREE.Mesh(mergeGeometries(partsDark), strawDark);

  const band = new THREE.Mesh(new THREE.TorusGeometry(crownBottom * 0.92, 0.02, 4, 8), bandMaterial);
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.055;
  const knot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.035, 0.02), bandMaterial);
  knot.position.set(crownBottom * 0.7, 0.055, 0.03);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.012), bandMaterial);
  tail.position.set(crownBottom * 0.75, 0.02, 0.03);
  const lureA = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.05, 6), accentMaterial);
  lureA.position.set(-crownBottom * 0.55, 0.08, 0.02);
  lureA.rotation.z = 0.25;
  const lureB = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 5), new THREE.MeshStandardMaterial({ color: '#e7cf76', roughness: 0.55, flatShading: true }));
  lureB.position.set(-crownBottom * 0.62, 0.04, 0.04);
  root.add(crownMesh, detailMesh, band, knot, tail, lureA, lureB);
  root.rotation.x = -THREE.MathUtils.degToRad(5);
  root.position.y = 1.79;
  return { root, mainMesh: crownMesh, bandMesh: band };
}

