import * as THREE from 'three';
const sphere = new THREE.SphereGeometry(1, 8, 6);
const stem = new THREE.CylinderGeometry(0.025, 0.035, 1, 5);
const sparkleGeometry = new THREE.OctahedronGeometry(0.055);
const sparkleMaterial = new THREE.MeshBasicMaterial({ color: '#f6db87' });
const materials = new Map<string, THREE.MeshStandardMaterial>();
function material(color: string) {
  let value = materials.get(color);
  if (!value) { value = new THREE.MeshStandardMaterial({ color, roughness: 0.8 }); materials.set(color, value); }
  return value;
}
function blob(root: THREE.Group, color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number): THREE.Mesh {
  const mesh = new THREE.Mesh(sphere, material(color)); mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz);
  mesh.castShadow = true; root.add(mesh); return mesh;
}
/** Stage-specific geometry; all instances share immutable GPU resources. */
export function createCropModel(id: string, stage: number): THREE.Group {
  const root = new THREE.Group();
  if (stage === 1) { blob(root, '#b9a17c', 0, 0.08, 0, 0.16, 0.07, 0.12); return root; }
  const height = stage === 2 ? 0.18 : stage === 3 ? 0.35 : ['corn', 'wheat'].includes(id) ? 0.85 : 0.52;
  const stalk = new THREE.Mesh(stem, material('#528b35')); stalk.scale.y = height; stalk.position.y = height / 2; root.add(stalk);
  const leaves = stage === 2 ? 2 : stage === 3 ? 4 : 6;
  for (let i = 0; i < leaves; i++) {
    const angle = i * 2.4;
    const leaf = blob(root, i % 2 ? '#85ba46' : '#4b923b', Math.sin(angle) * 0.12, 0.12 + (i % 3) * height * 0.22, Math.cos(angle) * 0.12, 0.08, 0.04, stage === 2 ? 0.1 : 0.19);
    leaf.rotation.y = angle; leaf.rotation.x = -0.3;
  }
  if (stage < 4) return root;
  if (stage === 5) {
    const sparkle = new THREE.Mesh(sparkleGeometry, sparkleMaterial); sparkle.name = 'harvest-sparkle'; sparkle.position.set(0.22, height + 0.15, 0); root.add(sparkle);
  }
  const colors: Record<string, string> = { wheat: '#eac254', carrot: '#f59b35', corn: '#f5ce41', strawberry: '#e44f4a', cabbage: '#a4c957', tomato: '#e86039', eggplant: '#81459f', chili: '#e44734', pumpkin: '#ec9634', watermelon: '#77a644' };
  const color = stage === 4 ? '#94b95c' : colors[id];
  if (id === 'tomato' || id === 'eggplant' || id === 'chili') {
    for (const side of [-1, 1]) { const branch = new THREE.Mesh(stem, material('#528b35')); branch.scale.y = .3; branch.position.set(side * .1, .38, 0); branch.rotation.z = side * .6; root.add(branch); }
  }
  if (id === 'wheat') {
    for (let i = 0; i < 5; i++) blob(root, color, (i % 2 ? -1 : 1) * 0.05, height - i * 0.045, 0, 0.07, 0.09, 0.05);
  } else if (id === 'corn') {
    for (const side of [-1, 1]) {
      const ear = blob(root, color, side * .13, height * .65, 0, .09, .2, .09); ear.rotation.z = side * .2;
      if (stage === 5) for (let row = 0; row < 5; row++) for (let col = 0; col < 3; col++) blob(root, '#ffdd59', side * .13 + (col - 1) * .04, height * .65 + (row - 2) * .055, .075, .026, .033, .025);
    }
  } else if (id === 'cabbage') {
    for (let i = 0; i < 7; i++) { const a = i * 2.4; blob(root, i % 2 ? color : '#7eaa70', Math.sin(a) * 0.1, 0.19 + i * 0.016, Math.cos(a) * 0.1, 0.23, 0.2, 0.21); }
  } else if (id === 'pumpkin' || id === 'watermelon') {
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; blob(root, id === 'watermelon' && i % 2 ? '#547f5e' : color, Math.sin(a) * 0.12, 0.24, Math.cos(a) * 0.12, 0.19, 0.23, 0.19); }
  } else {
    for (let i = 0; i < (id === 'carrot' ? 1 : 3); i++) {
      const a = i * 2.1, slender = id === 'chili' || id === 'eggplant' || id === 'carrot';
      const fruit = blob(root, color, Math.sin(a) * 0.16, id === 'carrot' ? 0.12 : height * 0.65, Math.cos(a) * 0.13, slender ? 0.065 : 0.11, slender ? 0.17 : 0.1, 0.09);
      fruit.rotation.z = id === 'chili' ? 0.4 : 0;
      if (id === 'strawberry') {
        blob(root, '#fff2d1', Math.sin(a) * 0.2, 0.26, Math.cos(a) * 0.23, 0.045, 0.025, 0.045);
        for (let j = 0; j < 3; j++) blob(root, '#f6dfb3', fruit.position.x - 0.04 + j * 0.04, fruit.position.y, fruit.position.z + 0.09, 0.009, 0.013, 0.007);
      }
    }
  }
  return root;
}
