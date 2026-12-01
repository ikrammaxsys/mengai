import * as THREE from 'three';
import type { TransportSpec } from '../../shared/transport';

const sphere = new THREE.SphereGeometry(1, 12, 8);
const box = new THREE.BoxGeometry(1, 1, 1);
const tyre = new THREE.CylinderGeometry(1, 1, 1, 14);

export function createTransportModel(spec: TransportSpec, color: number) {
  const root = new THREE.Group();
  const animated = new THREE.Group();
  root.add(animated);
  const body = new THREE.MeshStandardMaterial({ color: spec.colors[color] ?? spec.colors[0], roughness: 0.87 });
  const dark = new THREE.MeshStandardMaterial({ color: '#4b4949', roughness: 0.86 });
  const leather = new THREE.MeshStandardMaterial({ color: '#81604e', roughness: 0.94 });
  const light = new THREE.MeshStandardMaterial({ color: '#fff0be', roughness: 0.55, emissive: '#ffd881', emissiveIntensity: 0.12 });
  const metal = new THREE.MeshStandardMaterial({ color: '#9ca6a1', roughness: 0.7 });
  const materials = [body, dark, leather, light, metal];
  function part(parent: THREE.Object3D, material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, geometry: THREE.BufferGeometry = sphere): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.sharedShopGeometry = true;
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const joints: THREE.Group[] = [];
  let phase = 0;
  let tail: THREE.Mesh | undefined;
  if (spec.model === 'horse') {
    part(animated, body, 0, 1.12, 0, 0.39, 0.48, 0.82);
    part(animated, body, 0, 1.48, 0.58, 0.25, 0.61, 0.29).rotation.x = 0.46;
    part(animated, body, 0, 1.91, 0.83, 0.27, 0.31, 0.42);
    part(animated, leather, 0, 1.77, 1.1, 0.22, 0.17, 0.21);
    part(animated, dark, 0, 1.59, 0.46, 0.15, 0.53, 0.19).rotation.x = 0.42;
    part(animated, leather, 0, spec.seatHeight, -0.13, 0.38, 0.11, 0.44);
    tail = part(animated, dark, 0, 0.99, -0.84, 0.13, 0.38, 0.15);
    tail.rotation.x = 0.33;
    for (const x of [-0.23, 0.23]) {
      part(animated, body, x * 0.72, 2.17, 0.7, 0.075, 0.18, 0.08).rotation.z = -x;
      part(animated, dark, x, 1.96, 0.99, 0.045, 0.048, 0.042);
      part(animated, leather, x * 1.2, 1.6, 0.53, 0.025, 0.035, 0.5).rotation.x = -0.29;
      for (const z of [-0.53, 0.53]) {
        const pivot = new THREE.Group();
        pivot.position.set(x, 0.98, z);
        animated.add(pivot);
        joints.push(pivot);
        part(pivot, body, 0, -0.37, 0, 0.12, 0.49, 0.14);
        part(pivot, dark, 0, -0.85, 0.018, 0.13, 0.12, 0.15);
      }
    }
  } else {
    const scooter = spec.model === 'scooter';
    const tall = spec.model === 'scrambler';
    const radius = tall ? 0.39 : 0.32;
    for (const z of [-0.71, 0.71]) {
      const pivot = new THREE.Group();
      pivot.position.set(0, radius, z);
      animated.add(pivot);
      joints.push(pivot);
      part(pivot, dark, 0, 0, 0, radius, 0.24, radius, tyre).rotation.z = Math.PI / 2;
      part(pivot, metal, 0, 0, 0, radius * 0.57, 0.26, radius * 0.57, tyre).rotation.z = Math.PI / 2;
      part(pivot, dark, 0, radius * 0.3, 0, 0.137, 0.028, radius * 0.58, box);
      part(animated, body, 0, radius * 1.85, z, 0.16, 0.09, radius * 0.98);
    }
    part(animated, body, 0, 0.65, -0.34, scooter ? 0.32 : 0.23, 0.23, 0.59);
    part(animated, body, 0, 0.84, scooter ? 0.49 : 0.17, scooter ? 0.27 : 0.24, scooter ? 0.38 : 0.21, 0.32);
    part(animated, dark, 0, spec.seatHeight, -0.27, 0.22, 0.09, 0.37);
    part(animated, metal, 0, 0.83, 0.62, 0.075, 0.54, 0.07).rotation.x = -0.19;
    part(animated, dark, 0, 1.34, 0.53, 0.37, 0.06, 0.07);
    part(animated, light, 0, 1.13, 0.74, 0.14, 0.14, 0.09);
    part(animated, metal, 0.23, 0.43, -0.43, 0.066, 0.068, 0.35);
    part(animated, dark, 0, 0.45, 0.04, 0.37, 0.065, 0.19);
    if (scooter) {
      for (const x of [-0.3, 0.3]) {
        part(animated, metal, x, 1.47, 0.54, 0.028, 0.18, 0.024).rotation.z = -x;
        part(animated, metal, x * 1.13, 1.62, 0.54, 0.08, 0.048, 0.039);
      }
    }
  }
  return {
    root,
    update(speed: number, delta: number, turn: number, movingEffects: boolean, headlights: boolean) {
      if (spec.model === 'horse') {
        phase += Math.abs(speed) * delta * 1.65;
        joints.forEach((joint, index) => { joint.rotation.x = Math.sin(phase + (index === 0 || index === 3 ? 0 : Math.PI)) * Math.min(0.68, Math.abs(speed) * 0.13); });
        animated.position.y = movingEffects ? Math.sin(Math.abs(speed) > 0.1 ? phase * 2 : performance.now() * 0.0018) * 0.025 : 0;
        if (tail) tail.rotation.z = movingEffects ? Math.sin(performance.now() * 0.004) * 0.24 : 0;
      } else {
        for (const wheel of joints) wheel.rotation.x += speed * delta / 0.35;
        joints[1].rotation.y = THREE.MathUtils.clamp(turn, -0.4, 0.4);
        animated.rotation.z = movingEffects ? THREE.MathUtils.clamp(turn * Math.abs(speed) * 0.05, -0.26, 0.26) : 0;
        light.emissiveIntensity = headlights ? 0.95 : 0.12;
      }
    },
    dispose() { root.removeFromParent(); materials.forEach((material) => material.dispose()); },
  };
}
