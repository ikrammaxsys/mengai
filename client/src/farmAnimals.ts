import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { shortestAngleDelta } from '../../shared/movement';
import type { FarmAnimalSnapshot } from '../../shared/farmConfig';
import { ChickenFlock } from './chickenFlock';
import { createContactShadow } from './lighting';

export interface FarmCowRig { root: THREE.Group; legs: THREE.Group[]; head: THREE.Group; tail: THREE.Group }

export function createFarmCow(color: string): FarmCowRig {
  const root = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true });
  const patch = new THREE.MeshStandardMaterial({ color: '#3f443c', roughness: 0.95, flatShading: true });
  const pink = new THREE.MeshStandardMaterial({ color: '#e6aaa0', roughness: 0.95, flatShading: true });
  const horn = new THREE.MeshStandardMaterial({ color: '#dacdb2', roughness: 0.95, flatShading: true });
  function rounded(parent: THREE.Object3D, material: THREE.Material, size: [number, number, number], position: [number, number, number]) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(...size, 1, Math.min(0.12, ...size.map(value => value * 0.2))), material);
    mesh.position.set(...position); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh);
    return mesh;
  }
  rounded(root, coat, [0.95, 0.83, 1.6], [0, 1.04, 0]);
  for (const side of [-1, 1]) for (const z of [-0.35, 0.4]) {
    const spot = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), patch);
    spot.scale.set(0.025, z < 0 ? 0.31 : 0.2, z < 0 ? 0.38 : 0.23);
    spot.position.set(side * 0.475, 1.08, z); spot.rotation.x = side * 0.4; root.add(spot);
  }
  const legs: THREE.Group[] = [];
  for (const x of [-0.3, 0.3]) for (const z of [-0.52, 0.52]) {
    const leg = new THREE.Group(); leg.position.set(x, 0.67, z); root.add(leg); legs.push(leg);
    rounded(leg, coat, [0.2, 0.52, 0.22], [0, -0.24, 0]);
    rounded(leg, patch, [0.23, 0.16, 0.27], [0, -0.57, 0.02]);
  }
  const head = new THREE.Group(); head.position.set(0, 1.35, 0.65); root.add(head);
  rounded(head, coat, [0.53, 0.63, 0.53], [0, 0.08, 0.13]);
  rounded(head, pink, [0.56, 0.28, 0.35], [0, -0.12, 0.42]);
  for (const side of [-1, 1]) {
    const ear = rounded(head, coat, [0.31, 0.12, 0.19], [side * 0.36, 0.24, 0.08]); ear.rotation.z = side * 0.2;
    rounded(head, pink, [0.18, 0.025, 0.12], [side * 0.37, 0.305, 0.08]);
    const white = new THREE.Mesh(new THREE.SphereGeometry(.065, 8, 6), new THREE.MeshStandardMaterial({ color: '#fff6e3' })); white.position.set(side * .24, .13, .34); head.add(white);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 7, 5), patch);
    eye.position.set(side * 0.24, 0.13, 0.36); head.add(eye);
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 4), patch);
    nostril.position.set(side * 0.14, -0.08, 0.59); head.add(nostril);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.23, 5), horn);
    tip.position.set(side * 0.19, 0.48, 0.05); tip.rotation.z = -side * 0.35; head.add(tip);
  }
  rounded(root, pink, [0.35, 0.19, 0.4], [0, 0.6, -0.37]);
  const tail = new THREE.Group(); tail.position.set(0, 1.18, -0.8); root.add(tail);
  rounded(tail, coat, [0.07, 0.43, 0.07], [0, -0.18, -0.05]);
  rounded(tail, patch, [0.12, 0.17, 0.13], [0, -0.43, -0.05]);
  root.add(createContactShadow());
  return { root, legs, head, tail };
}

export class FarmAnimalsView {
  private readonly chickens: ChickenFlock;
  private readonly cows = new Map<string, { rig: FarmCowRig; target: FarmAnimalSnapshot }>();

  constructor(private readonly scene: THREE.Scene, labels: HTMLElement) {
    this.chickens = new ChickenFlock(scene, labels);
  }

  receive(animals: FarmAnimalSnapshot[], serverTime: number): void {
    this.chickens.setSnapshots(animals.filter(animal => animal.kind === 'chicken').map(animal => ({
      id: animal.id, x: animal.x, z: animal.z, facing: animal.facing,
      state: animal.moving ? 'wander' : 'idle', bodyColor: animal.color,
    })), serverTime);
    const present = new Set<string>();
    for (const animal of animals) {
      if (animal.kind !== 'cow') continue;
      present.add(animal.id);
      let cow = this.cows.get(animal.id);
      if (!cow) {
        const rig = createFarmCow(animal.color);
        rig.root.position.set(animal.x, 0, animal.z); rig.root.rotation.y = animal.facing;
        this.scene.add(rig.root); cow = { rig, target: animal }; this.cows.set(animal.id, cow);
      }
      cow.target = animal;
    }
    for (const id of this.cows.keys()) if (!present.has(id)) this.removeCow(id);
  }

  clear(): void {
    this.chickens.setSnapshots([], 0);
    for (const id of this.cows.keys()) this.removeCow(id);
  }

  private removeCow(id: string): void {
    const cow = this.cows.get(id);
    if (!cow) return;
    const materials = new Set<THREE.Material>();
    cow.rig.root.traverse(part => {
      if (!(part instanceof THREE.Mesh) || part.userData.contactShadow) return;
      part.geometry.dispose();
      for (const material of Array.isArray(part.material) ? part.material : [part.material]) materials.add(material);
    });
    materials.forEach(material => material.dispose());
    this.scene.remove(cow.rig.root); this.cows.delete(id);
  }

  render(now: number, camera: THREE.Camera, delta: number): void {
    this.chickens.render(now, camera);
    const blend = 1 - Math.exp(-12 * delta);
    for (const [id, { rig, target }] of this.cows) {
      rig.root.position.x += (target.x - rig.root.position.x) * blend;
      rig.root.position.z += (target.z - rig.root.position.z) * blend;
      rig.root.rotation.y += shortestAngleDelta(rig.root.rotation.y, target.facing) * blend;
      const phase = now / 1000 * 4 + Number(id.split('-').at(-1));
      for (const [index, leg] of rig.legs.entries()) leg.rotation.x = target.moving ? Math.sin(phase + (index === 0 || index === 3 ? 0 : Math.PI)) * 0.3 : 0;
      rig.head.rotation.x = target.moving ? Math.sin(phase) * 0.025 : 0.08 + Math.sin(now / 1800) * 0.06;
      rig.tail.rotation.z = Math.sin(now / 900 + phase * 0.1) * 0.18;
    }
  }
}
