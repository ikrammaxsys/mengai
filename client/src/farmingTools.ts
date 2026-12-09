import * as THREE from 'three';
import type { FarmTool } from './farmingUi';
const wood = new THREE.MeshStandardMaterial({ color: '#bc9b70', roughness: 0.9 });
const metal = new THREE.MeshStandardMaterial({ color: '#9dafab', roughness: 0.7 });
const straw = new THREE.MeshStandardMaterial({ color: '#d7bd83', roughness: 0.9 });
const handleGeometry = new THREE.CylinderGeometry(0.025, 0.025, 0.65, 6);
const headGeometry = new THREE.BoxGeometry(0.24, 0.05, 0.16);
const canGeometry = new THREE.CylinderGeometry(0.11, 0.13, 0.25, 10);
const basketGeometry = new THREE.CylinderGeometry(0.18, 0.13, 0.2, 10, 1, true);
export function createFarmTool(tool: FarmTool): THREE.Group {
  const root = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number, z = 0) => { const mesh = new THREE.Mesh(geometry, material); mesh.position.set(0, y, z); mesh.userData.farmingSharedResource = true; root.add(mesh); return mesh; };
  if (tool === 'hoe') { add(handleGeometry, wood, -0.05); add(headGeometry, metal, -0.35, 0.05); }
  else if (tool === 'water') { add(canGeometry, metal, -0.2); const spout = add(handleGeometry, metal, -0.18, 0.17); spout.scale.set(1, 0.4, 1); spout.rotation.x = 0.9; }
  else if (tool === 'harvest') add(basketGeometry, straw, -0.22);
  else { const sack = add(canGeometry, straw, -0.18); sack.scale.setScalar(0.7); }
  root.position.set(0, -0.23, 0.13); return root;
}
export function createMilkBucket(): THREE.Group {
  const root = new THREE.Group();
  const bucket = new THREE.Mesh(basketGeometry, metal); bucket.userData.farmingSharedResource = true; root.add(bucket);
  const handle = new THREE.Mesh(handleGeometry, metal); handle.userData.farmingSharedResource = true; handle.rotation.z = Math.PI / 2; handle.scale.y = 0.55; handle.position.y = 0.16; root.add(handle);
  root.position.set(0, -0.4, 0.15); return root;
}
let audio: AudioContext | null = null;
/** Initialize while entering the map, before any accepted action's animation frame. */
export function prepareFarmingAudio(volume: number): void {
  if (volume <= 0 || audio) return;
  try { audio = new AudioContext(); } catch { /* Audio is optional. */ }
}
export function playFarmingSound(action: string, volume: number): void {
  if (volume <= 0) return;
  try {
    prepareFarmingAudio(volume);
    if (!audio) return;
    if (audio.state === 'suspended') void audio.resume();
    const oscillator = audio.createOscillator(), gain = audio.createGain(), at = audio.currentTime;
    const frequency = action === 'farmWater' ? 580 : action === 'farmHarvest' ? 780 : action === 'farmTill' ? 160 : action === 'level' ? 1046 : 440;
    oscillator.type = 'sine'; oscillator.frequency.setValueAtTime(frequency, at); oscillator.frequency.exponentialRampToValueAtTime(frequency * 1.35, at + 0.15);
    gain.gain.setValueAtTime(0.001, at); gain.gain.linearRampToValueAtTime(Math.min(1, volume) * 0.12, at + 0.02); gain.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
    oscillator.connect(gain); gain.connect(audio.destination); oscillator.start(at); oscillator.stop(at + 0.22);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  } catch { /* Browser audio may remain locked until a user gesture. */ }
}
