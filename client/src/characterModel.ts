import * as THREE from 'three';
import { standardMaterial } from './visualMaterials';

export interface CharacterRig {
  root: THREE.Group;
  body: THREE.Mesh;
  bodyMaterial: THREE.MeshStandardMaterial;
  head: THREE.Mesh;
  hat: THREE.Mesh;
  arms: THREE.Group[];
  legs: THREE.Group[];
  walkBlend: number;
}

const bodyGeometry = new THREE.LatheGeometry([
  new THREE.Vector2(0, 0.49),
  new THREE.Vector2(0.31, 0.49),
  new THREE.Vector2(0.37, 0.62),
  new THREE.Vector2(0.39, 0.83),
  new THREE.Vector2(0.37, 1.02),
  new THREE.Vector2(0.29, 1.18),
  new THREE.Vector2(0, 1.18),
], 24);
const headGeometry = new THREE.SphereGeometry(0.325, 20, 16);
const skinGeometry = new THREE.SphereGeometry(1, 12, 10);
const limbGeometry = new THREE.CapsuleGeometry(0.105, 0.32, 4, 10);
const handGeometry = new THREE.SphereGeometry(0.12, 12, 10);
const footGeometry = new THREE.SphereGeometry(0.15, 12, 10);
const hatGeometry = new THREE.LatheGeometry([
  new THREE.Vector2(0, 0),
  new THREE.Vector2(0.28, 0),
  new THREE.Vector2(0.35, 0.035),
  new THREE.Vector2(0.32, 0.09),
  new THREE.Vector2(0.24, 0.13),
  new THREE.Vector2(0.12, 0.27),
  new THREE.Vector2(0, 0.3),
], 24);

function addEye(root: THREE.Group, x: number): void {
  const white = new THREE.Mesh(skinGeometry, standardMaterial('#fff9ec', { roughness: 0.38 }));
  white.position.set(x, 1.57, 0.307);
  white.scale.set(0.065, 0.035, 0.025);
  root.add(white);

  const iris = new THREE.Mesh(skinGeometry, standardMaterial('#415e53', { roughness: 0.32 }));
  iris.position.set(x + 0.008, 1.568, 0.335);
  iris.scale.set(0.027, 0.029, 0.016);
  root.add(iris);

  const pupil = new THREE.Mesh(skinGeometry, standardMaterial('#172c2b', { roughness: 0.23 }));
  pupil.position.set(x + 0.01, 1.568, 0.35);
  pupil.scale.set(0.013, 0.021, 0.009);
  root.add(pupil);

  const highlight = new THREE.Mesh(skinGeometry, new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  highlight.position.set(x - 0.008, 1.592, 0.362);
  highlight.scale.set(0.008, 0.009, 0.005);
  root.add(highlight);
}

function addStroke(root: THREE.Group, points: THREE.Vector3[], radius: number, material: THREE.Material, closed = false): void {
  const curve = new THREE.CatmullRomCurve3(points, closed);
  root.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, radius, 6, closed), material));
}

export function createPlayerCharacter(color: string): CharacterRig {
  const root = new THREE.Group();
  const bodyMaterial = standardMaterial('#f5f1e6', { roughness: 0.9 });
  const skinMaterial = standardMaterial('#dca965', { roughness: 0.86 });
  const darkMaterial = standardMaterial('#292a28', { roughness: 0.9 });
  const frameMaterial = standardMaterial('#b5bbc0', { roughness: 0.4, metalness: 0.55 });
  const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  const chest = new THREE.Mesh(skinGeometry, skinMaterial);
  chest.position.set(0, 1.22, 0.015);
  chest.scale.set(0.25, 0.18, 0.25);
  root.add(chest);
  for (const side of [-1, 1]) {
    const strap = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.12, 4, 10), bodyMaterial);
    strap.position.set(side * 0.225, 1.17, 0.025);
    strap.scale.z = 4;
    root.add(strap);
  }
  addStroke(root, [
    new THREE.Vector3(-0.19, 1.27, 0.19),
    new THREE.Vector3(0, 1.12, 0.3),
    new THREE.Vector3(0.19, 1.27, 0.19),
  ], 0.018, bodyMaterial);

  const hips = new THREE.Mesh(skinGeometry, darkMaterial);
  hips.position.y = 0.45;
  hips.scale.set(0.345, 0.23, 0.325);
  root.add(hips);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.347, 0.335, 0.075, 24), standardMaterial('#171815'));
  belt.position.y = 0.55;
  root.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.075, 0.025), frameMaterial);
  buckle.position.set(0, 0.55, 0.35);
  root.add(buckle);
  const beltInset = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.04, 0.028), darkMaterial);
  beltInset.position.set(0, 0.55, 0.365);
  root.add(beltInset);

  const head = new THREE.Mesh(headGeometry, skinMaterial);
  head.position.set(0, 1.55, 0.035);
  head.castShadow = true;
  root.add(head);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(skinGeometry, skinMaterial);
    ear.position.set(side * 0.315, 1.53, 0.02);
    ear.scale.set(0.075, 0.105, 0.055);
    root.add(ear);
    addEye(root, side * 0.105);

    const x = side * 0.108;
    addStroke(root, [
      new THREE.Vector3(x - 0.079, 1.608, 0.363),
      new THREE.Vector3(x + 0.079, 1.608, 0.363),
      new THREE.Vector3(x + 0.068, 1.527, 0.37),
      new THREE.Vector3(x - 0.068, 1.527, 0.37),
    ], 0.011, frameMaterial, true);
    addStroke(root, [
      new THREE.Vector3(side * 0.18, 1.59, 0.36),
      new THREE.Vector3(side * 0.285, 1.59, 0.22),
      new THREE.Vector3(side * 0.32, 1.57, 0.04),
    ], 0.009, frameMaterial);
    const brow = new THREE.Mesh(skinGeometry, darkMaterial);
    brow.position.set(x, 1.68, 0.325);
    brow.scale.set(0.075, 0.018, 0.018);
    brow.rotation.z = side * -0.12;
    root.add(brow);
    const moustache = new THREE.Mesh(skinGeometry, darkMaterial);
    moustache.position.set(side * 0.043, 1.445, 0.35);
    moustache.scale.set(0.06, 0.027, 0.024);
    moustache.rotation.z = side * 0.23;
    root.add(moustache);
  }
  addStroke(root, [new THREE.Vector3(-0.027, 1.59, 0.37), new THREE.Vector3(0, 1.6, 0.383), new THREE.Vector3(0.027, 1.59, 0.37)], 0.01, frameMaterial);

  const nose = new THREE.Mesh(skinGeometry, skinMaterial);
  nose.position.set(0, 1.48, 0.343);
  nose.scale.set(0.055, 0.04, 0.035);
  root.add(nose);

  const mouthCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.09, 1.39, 0.306),
    new THREE.Vector3(0, 1.375, 0.325),
    new THREE.Vector3(0.09, 1.39, 0.306),
  ]);
  const mouth = new THREE.Mesh(
    new THREE.TubeGeometry(mouthCurve, 8, 0.009, 5, false),
    standardMaterial('#87594e', { roughness: 0.86 }),
  );
  root.add(mouth);

  const hat = new THREE.Mesh(hatGeometry, standardMaterial(color, { roughness: 0.76 }));
  hat.position.y = 1.79;
  hat.castShadow = true;
  root.add(hat);

  const arms: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.37, 1.08, 0.015);
    const upperArm = new THREE.Mesh(limbGeometry, skinMaterial);
    upperArm.position.y = -0.19;
    upperArm.castShadow = true;
    pivot.add(upperArm);

    const hand = new THREE.Mesh(handGeometry, skinMaterial);
    hand.position.set(0, -0.41, 0.025);
    hand.castShadow = true;
    pivot.add(hand);
    for (let finger = 0; finger < 3; finger++) {
      const tip = new THREE.Mesh(skinGeometry, skinMaterial);
      tip.position.set((finger - 1) * 0.052, -0.465, 0.105);
      tip.scale.set(0.023, 0.043, 0.025);
      pivot.add(tip);
    }
    root.add(pivot);
    arms.push(pivot);
  }

  const legs: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.18, 0.47, 0);
    const leg = new THREE.Mesh(limbGeometry, darkMaterial);
    leg.position.y = -0.18;
    leg.castShadow = true;
    pivot.add(leg);

    const foot = new THREE.Mesh(footGeometry, standardMaterial('#171916', { roughness: 0.88 }));
    foot.position.set(0, -0.37, 0.055);
    foot.scale.set(0.86, 0.53, 1.25);
    pivot.add(foot);
    root.add(pivot);
    legs.push(pivot);
  }

  return { root, body, bodyMaterial, head, hat, arms, legs, walkBlend: 0 };
}

export function animatePlayerCharacter(
  rig: CharacterRig,
  timeSeconds: number,
  moving: boolean,
  deltaSeconds: number,
  mounted = false,
): void {
  if (mounted) {
    rig.walkBlend = 0;
    for (const limb of [...rig.legs, ...rig.arms]) limb.rotation.x = 0;
    rig.root.position.y = 0;
    return;
  }
  const targetBlend = moving ? 1 : 0;
  rig.walkBlend += (targetBlend - rig.walkBlend) * (1 - Math.exp(-Math.max(0, deltaSeconds) / 0.12));
  const phase = timeSeconds * 8.5;
  const stride = Math.sin(phase) * 0.48 * rig.walkBlend;
  rig.legs[0].rotation.x = stride;
  rig.legs[1].rotation.x = -stride;
  rig.arms[0].rotation.x = -stride * 0.72 + Math.sin(timeSeconds * 2.3) * 0.035 * (1 - rig.walkBlend);
  rig.arms[1].rotation.x = stride * 0.72 + Math.cos(timeSeconds * 2.1) * 0.035 * (1 - rig.walkBlend);
  rig.root.position.y = Math.abs(Math.sin(phase)) * 0.035 * rig.walkBlend
    + Math.sin(timeSeconds * 1.8) * 0.012 * (1 - rig.walkBlend);
}
