import * as THREE from 'three';
import { animalHungry, animalStage, LIVESTOCK } from '../../shared/livestockConfig';
import type { LivestockAnimal } from '../../shared/livestockTypes';
import { shortestAngleDelta } from '../../shared/movement';

const sphere = new THREE.IcosahedronGeometry(1, 2);
const cube = new THREE.BoxGeometry(1, 1, 1);
const cylinder = new THREE.CylinderGeometry(1, 1, 1, 10);
const materials = new Map<string, THREE.MeshStandardMaterial>();
function part(parent: THREE.Object3D, color: string, size: [number, number, number], at: [number, number, number], squared = false): THREE.Mesh {
  let material = materials.get(color); if (!material) { material = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9 }); materials.set(color, material); }
  const mesh = new THREE.Mesh(squared ? cube : sphere, material); mesh.scale.set(...size); mesh.position.set(...at); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
}
export function createLivestockModel(kind: 'chicken' | 'cow', stage: 'baby' | 'young' | 'adult'): THREE.Group {
  const root = new THREE.Group(), baby = stage === 'baby', young = stage === 'young';
  const head = new THREE.Group(); head.name = 'head'; root.add(head);
  if (kind === 'chicken') {
    const color = baby ? '#f3d277' : young ? '#ead6a1' : '#f0e9d4';
    const width = baby ? 0.22 : young ? 0.32 : 0.42, height = baby ? 0.38 : young ? 0.54 : 0.7;
    part(root, color, [width, width, width * 1.2], [0, height, 0]);
    head.position.set(0, height + width * 0.75, width * 0.7);
    part(head, color, [width * 0.8, width * 0.85, width * 0.8], [0, 0, 0]);
    part(head, '#df9c47', [0.09, 0.055, 0.13], [0, -0.02, width * 0.8]);
    for (const side of [-1, 1]) {
      part(head, '#383e35', [0.035, 0.04, 0.035], [side * width * 0.65, 0.06, width * 0.45]);
      const wing = part(root, baby ? '#eac66e' : '#e6d9b9', [0.09, width * 0.65, width * 0.75], [side * width, height, 0]); wing.name = `wing${side}`;
      const foot = part(root, '#dba047', [0.06, 0.05, 0.12], [side * width * 0.5, 0.08, 0.06]); foot.name = `leg${side}`;
      part(root, '#dba047', [0.035, height / 2, 0.035], [side * width * 0.5, height / 2, 0]);
    }
    if (!baby) {
      part(head, '#d9503e', [young ? 0.06 : 0.09, young ? 0.08 : 0.16, 0.12], [0, width * 0.9, 0]);
      for (let i = 0; i < (young ? 2 : 4); i++) { const tail = part(root, '#acaa88', [0.07, width * 0.8, 0.11], [(i - 1) * 0.08, height + 0.12, -width]); tail.rotation.x = -0.5; }
    }
  } else {
    const width = baby ? 0.32 : young ? 0.43 : 0.55, height = baby ? 0.65 : young ? 0.95 : 1.2, length = baby ? 0.5 : young ? 0.7 : 0.9;
    part(root, '#f9efdb', [width, height * 0.43, length], [0, height, 0]);
    for (const side of [-1, 1]) {
      part(root, '#3f443c', [0.04, height * 0.23, length * 0.35], [side * width * 0.95, height, -0.15]);
      for (const z of [-length * 0.65, length * 0.65]) { const leg = part(root, '#d8cfb9', [width * 0.2, height * 0.38, 0.1], [side * width * 0.65, height * 0.4, z]); leg.name = `leg${side}${z}`; }
    }
    head.position.set(0, height + (baby ? 0.17 : 0.26), length * 0.8);
    part(head, '#e9e0cb', [baby ? 0.29 : 0.34, baby ? 0.28 : 0.4, 0.3], [0, 0, 0]);
    part(head, '#e6aaa0', [baby ? 0.25 : 0.32, 0.14, 0.19], [0, -0.13, 0.25]);
    for (const side of [-1, 1]) {
      part(head, '#fff9e9', [0.073, 0.077, 0.045], [side * 0.22, 0.06, 0.22]);
      part(head, '#343a33', [baby ? 0.055 : 0.045, 0.055, 0.04], [side * 0.22, 0.06, 0.23]);
      part(head, '#aa7068', [.035, .025, .025], [side * .12, -.12, .43]);
      const ear = part(head, '#c8b99b', [baby ? 0.19 : 0.16, 0.06, 0.1], [side * 0.36, 0.13, 0]); ear.name = `ear${side}`;
      if (!baby) part(head, '#c6b58e', [0.05, young ? 0.09 : 0.19, 0.05], [side * 0.18, 0.38, 0]);
    }
    const tail = part(root, '#a2987f', [0.05, height * 0.24, 0.05], [0, height * 0.8, -length]); tail.name = 'tail';
    if (!baby && !young) part(root, '#d9b3a6', [0.22, 0.13, 0.25], [0, 0.7, -0.35]);
  }
  return root;
}
const previews = new Map<string, string>();
let thumbnailRenderer: THREE.WebGLRenderer | undefined;
export function livestockPreview(id: string): string {
  const cached = previews.get(id); if (cached) return cached;
  // One renderer is shared by the entire catalog, never one renderer per card.
  thumbnailRenderer ??= new THREE.WebGLRenderer({ antialias: true, alpha: true });
  thumbnailRenderer.setSize(400, 260); thumbnailRenderer.setPixelRatio(1);
  const scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight('#fff9e6', '#8d9c78', 3));
  const light = new THREE.DirectionalLight('#fff7db', 3); light.position.set(4, 6, 5); scene.add(light);
  const [kind, stage] = id.split(':');
  const model = kind === 'chicken' || kind === 'cow' ? createLivestockModel(kind, stage === 'young' || stage === 'adult' ? stage : 'baby') : new THREE.Group();
  if (id.includes('feed')) {
    part(model, '#d6bd83', [0.5, 0.6, 0.33], [0, 0.65, 0]);
    part(model, '#b49864', [0.16, 0.13, 0.16], [0, 1.23, 0]);
    part(model, id === 'cow-feed' ? '#9e7958' : '#79906e', [0.6, 0.3, 0.02], [0, 0.7, 0.34], true);
    for (let i = 0; i < 5; i++) part(model, '#eddb9c', [0.07, 0.05, 0.12], [(i - 2) * 0.16, 0.1, 0.4]);
  } else if (id === 'egg') { part(model, '#f3e6cb', [0.35, 0.5, 0.35], [0, 0.5, 0]); }
  else if (id === 'milk') {
    const body = part(model, '#edf0de', [0.25, 0.8, 0.25], [0, 0.5, 0]); body.geometry = cylinder;
    part(model, '#edf0de', [0.25, 0.18, 0.25], [0, 0.9, 0]);
    const neck = part(model, '#e3ead9', [0.13, 0.24, 0.13], [0, 1.07, 0]); neck.geometry = cylinder;
    const cap = part(model, '#839f9a', [0.16, 0.08, 0.16], [0, 1.22, 0]); cap.geometry = cylinder;
    part(model, '#a5b9a2', [0.3, 0.2, 0.02], [0, 0.55, 0.245], true);
  } else if (id === 'chicken-meat') {
    part(model, '#d4a273', [0.42, 0.27, 0.37], [-0.13, 0.4, 0]);
    part(model, '#f0dfbe', [0.28, 0.08, 0.09], [0.3, 0.4, 0]);
    for (const z of [-0.08, 0.08]) part(model, '#f5e8cf', [0.1, 0.1, 0.08], [0.56, 0.4, z]);
  } else if (id === 'beef') {
    part(model, '#e7c9ae', [0.57, 0.2, 0.4], [0, 0.35, 0]);
    part(model, '#b97d68', [0.5, 0.21, 0.34], [0, 0.38, 0]);
    part(model, '#ead0b5', [0.05, 0.015, 0.22], [0.12, 0.59, 0.05]);
  }
  scene.add(model);
  const camera = new THREE.PerspectiveCamera(36, 400 / 260, 0.1, 20);
  const bounds = new THREE.Box3().setFromObject(model), center = bounds.getCenter(new THREE.Vector3()), radius = bounds.getSize(new THREE.Vector3()).length() / 2;
  camera.position.copy(center).add(new THREE.Vector3(2.7, 1.5, 3.2).normalize().multiplyScalar(Math.max(1.5, radius * 3.7))); camera.lookAt(center);
  thumbnailRenderer.render(scene, camera); const url = thumbnailRenderer.domElement.toDataURL(); previews.set(id, url); return url;
}
export class LivestockModels {
  private animals: LivestockAnimal[] = [];
  private readonly rigs = new Map<string, { root: THREE.Group; stage: string; indicator: THREE.Sprite; label: HTMLDivElement }>();
  private readonly departing: { root: THREE.Group; until: number }[] = [];
  private positions = new Map<string, { x: number; z: number; facing: number; moving: boolean }>();
  private readonly icons = new Map<string, THREE.SpriteMaterial>();
  constructor(private readonly scene: THREE.Scene, private readonly labels: HTMLElement) {}
  receive(animals: LivestockAnimal[]): void { this.animals = animals; }
  move(positions: { id: string; x: number; z: number; facing: number; moving: boolean }[]): void { this.positions = new Map(positions.map(p => [p.id, p])); }
  private icon(value: string): THREE.SpriteMaterial {
    let material = this.icons.get(value); if (material) return material;
    const c = document.createElement('canvas'); c.width = c.height = 96; const ctx = c.getContext('2d')!; ctx.font = '64px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(value, 48, 72);
    material = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }); this.icons.set(value, material); return material;
  }
  render(now: number, camera: THREE.Camera, delta: number, located: string | null): void {
    for (let i = this.departing.length - 1; i >= 0; i--) {
      const departing = this.departing[i], left = Math.max(0, (departing.until - now) / 800);
      departing.root.scale.setScalar(left); departing.root.position.y += delta * 0.5;
      if (!left) { this.scene.remove(departing.root); this.departing.splice(i, 1); }
    }
    const present = new Set(this.animals.map(a => a.id));
    for (const [id, rig] of this.rigs) if (!present.has(id)) { this.departing.push({ root: rig.root, until: now + 800 }); rig.indicator.visible = false; rig.label.remove(); this.rigs.delete(id); }
    for (const animal of this.animals) {
      const position = this.positions.get(animal.id); if (!position) continue;
      const stage = animalStage(animal, now); let rig = this.rigs.get(animal.id);
      if (rig && rig.stage !== stage) { this.scene.remove(rig.root); rig.label.remove(); this.rigs.delete(animal.id); rig = undefined; }
      if (!rig) {
        const root = createLivestockModel(animal.kind, stage), indicator = new THREE.Sprite(this.icon('🌾'));
        indicator.position.y = animal.kind === 'cow' ? 2.4 : 1.8; indicator.scale.set(0.6, 0.6, 1); root.add(indicator); this.scene.add(root); root.position.set(position.x, 0, position.z);
        const label = document.createElement('div'); label.className = 'name-label livestock-label'; this.labels.append(label);
        rig = { root, stage, indicator, label }; this.rigs.set(animal.id, rig);
      }
      const blend = 1 - Math.exp(-10 * delta); rig.root.position.x += (position.x - rig.root.position.x) * blend; rig.root.position.z += (position.z - rig.root.position.z) * blend;
      rig.root.rotation.y += shortestAngleDelta(rig.root.rotation.y, position.facing) * blend;
      const recent = now - animal.animationAt < 1500, ready = animal.productionReadyAt !== null && now >= animal.productionReadyAt;
      rig.indicator.visible = ready || animalHungry(animal, now) || located === animal.id;
      rig.indicator.material = this.icon(located === animal.id ? '⬇️' : ready ? animal.kind === 'chicken' ? '🥚' : '🥛' : '🌾');
      if (ready) rig.indicator.scale.setScalar(0.6 + Math.sin(now / 250) * 0.04);
      const p = rig.root.position.clone(); p.y += animal.kind === 'cow' ? 2.8 : 2.1; const distance = p.distanceTo(camera.position); p.project(camera);
      rig.label.textContent = `${LIVESTOCK[animal.kind].icon} ${animal.name} · ${animal.ownerName}`;
      rig.label.style.display = p.z < 1 && (distance < 8 || located === animal.id) ? '' : 'none'; rig.label.style.left = `${(p.x * 0.5 + 0.5) * innerWidth}px`; rig.label.style.top = `${(-p.y * 0.5 + 0.5) * innerHeight}px`;
      if (distance > 25) continue;
      rig.root.position.y = animal.kind === 'chicken' && !position.moving && ready ? -0.12 : recent && animal.animation === 'farmPetAnimal' ? Math.abs(Math.sin(now / 120)) * 0.12 : Math.sin(now / 1500) * 0.008;
      const head = rig.root.getObjectByName('head'); if (head) head.rotation.x = !position.moving && Math.floor(now / 4000) % 3 === 0 ? 0.45 + Math.sin(now / 240) * 0.12 : recent && animal.animation === 'farmFeedAnimal' ? 0.35 : !position.moving ? 0.15 + Math.sin(now / 800) * 0.1 : 0;
      rig.root.traverse(part => { if (part.name.startsWith('leg')) part.rotation.x = position.moving ? Math.sin(now / 170 + part.position.x * 10) * 0.25 : 0; if (part.name === 'tail' || part.name.startsWith('wing') || part.name.startsWith('ear')) part.rotation.z = Math.sin(now / 500) * 0.08; });
    }
  }
  clear(): void { for (const rig of this.rigs.values()) { this.scene.remove(rig.root); rig.label.remove(); } this.rigs.clear(); for (const departing of this.departing) this.scene.remove(departing.root); this.departing.length = 0; }
}
