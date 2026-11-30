import * as THREE from 'three';

export interface CrocodileModelParts {
  bodyMaterial: THREE.MeshStandardMaterial;
  tail: THREE.Group;
  jaw: THREE.Group;
  legs: THREE.Mesh[];
}

function createScaleTextures(): { color: THREE.DataTexture; normal: THREE.DataTexture } {
  const size = 96;
  const heights = new Float32Array(size * size);
  const colorData = new Uint8Array(size * size * 4);
  const cellWidth = 12;
  const cellHeight = 10;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const row = Math.round(y / cellHeight);
      const centerX = Math.round((x - (row % 2) * cellWidth * 0.5) / cellWidth) * cellWidth
        + (row % 2) * cellWidth * 0.5;
      const centerY = row * cellHeight;
      const dx = (x - centerX) / (cellWidth * 0.5);
      const dy = (y - centerY) / (cellHeight * 0.58);
      const distance = Math.sqrt(dx * dx + dy * dy);
      const height = THREE.MathUtils.smoothstep(1 - distance, 0, 0.26);
      const index = y * size + x;
      heights[index] = height;
      const tone = 0.83 + height * 0.12 + ((x * 17 + y * 31) % 7) * 0.004;
      const offset = index * 4;
      colorData[offset] = Math.round(74 * tone);
      colorData[offset + 1] = Math.round(119 * tone);
      colorData[offset + 2] = Math.round(62 * tone);
      colorData[offset + 3] = 255;
    }
  }

  const normalData = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const left = heights[y * size + (x + size - 1) % size];
      const right = heights[y * size + (x + 1) % size];
      const up = heights[((y + size - 1) % size) * size + x];
      const down = heights[((y + 1) % size) * size + x];
      const normal = new THREE.Vector3((left - right) * 1.7, (up - down) * 1.7, 1).normalize();
      const offset = (y * size + x) * 4;
      normalData[offset] = Math.round((normal.x * 0.5 + 0.5) * 255);
      normalData[offset + 1] = Math.round((normal.y * 0.5 + 0.5) * 255);
      normalData[offset + 2] = Math.round((normal.z * 0.5 + 0.5) * 255);
      normalData[offset + 3] = 255;
    }
  }

  const color = new THREE.DataTexture(colorData, size, size, THREE.RGBAFormat);
  color.colorSpace = THREE.SRGBColorSpace;
  color.wrapS = THREE.RepeatWrapping;
  color.wrapT = THREE.RepeatWrapping;
  color.repeat.set(2.4, 1.5);
  color.needsUpdate = true;

  const normal = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  normal.wrapS = THREE.RepeatWrapping;
  normal.wrapT = THREE.RepeatWrapping;
  normal.repeat.copy(color.repeat);
  normal.needsUpdate = true;
  return { color, normal };
}

const scaleTextures = createScaleTextures();

function makeScaleMaterial(color: string, roughness: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    map: scaleTextures.color,
    normalMap: scaleTextures.normal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness,
  });
}

function addScaleRidges(group: THREE.Group, ridgeMaterial: THREE.MeshStandardMaterial): void {
  const ridgeGeometry = new THREE.ConeGeometry(0.12, 0.28, 8, 1);
  const ridge = new THREE.InstancedMesh(ridgeGeometry, ridgeMaterial, 9);
  const helper = new THREE.Object3D();
  for (let index = 0; index < ridge.count; index++) {
    const z = 1.08 - index * 0.43;
    const size = 1 - index * 0.055;
    helper.position.set(0, 1.16 - Math.abs(index - 4) * 0.025, z);
    helper.scale.set(size, size, size);
    helper.rotation.set(0, Math.PI, 0);
    helper.updateMatrix();
    ridge.setMatrixAt(index, helper.matrix);
  }
  ridge.instanceMatrix.needsUpdate = true;
  ridge.castShadow = true;
  group.add(ridge);
}

export function populateCrocodileModel(group: THREE.Group, tail: THREE.Group): CrocodileModelParts {
  const green = makeScaleMaterial('#ffffff', 0.72);
  const belly = new THREE.MeshStandardMaterial({ color: '#c4aa78', roughness: 0.84 });
  const ridgeMaterial = makeScaleMaterial('#426c3c', 0.78);
  const darkGreen = new THREE.MeshStandardMaterial({ color: '#2c4831', roughness: 0.56 });
  const torso = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), green);
  torso.position.set(0, 0.78, -0.05);
  torso.scale.set(0.95, 0.55, 2.0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  group.add(torso);

  const bellyPlate = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), belly);
  bellyPlate.position.set(0, 0.39, 0.05);
  bellyPlate.scale.set(0.78, 0.19, 1.52);
  group.add(bellyPlate);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), green);
  skull.position.set(0, 0.89, 1.72);
  skull.scale.set(0.69, 0.48, 0.72);
  skull.castShadow = true;
  group.add(skull);

  const upperSnout = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), green);
  upperSnout.position.set(0, 0.66, 2.45);
  upperSnout.scale.set(0.67, 0.27, 0.95);
  upperSnout.castShadow = true;
  group.add(upperSnout);

  const jaw = new THREE.Group();
  jaw.position.set(0, 0.51, 1.95);
  const lowerJaw = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), belly);
  lowerJaw.position.set(0, -0.045, 0.56);
  lowerJaw.scale.set(0.59, 0.14, 0.86);
  lowerJaw.castShadow = true;
  jaw.add(lowerJaw);
  for (let index = 0; index < 7; index++) {
    const tooth = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.16, 8),
      new THREE.MeshStandardMaterial({ color: '#f4e8cc', roughness: 0.44 }),
    );
    tooth.position.set(-0.45 + index * 0.15, 0.03, 0.3 + (index % 2) * 0.42);
    tooth.rotation.x = Math.PI;
    jaw.add(tooth);
  }
  group.add(jaw);

  for (const side of [-1, 1]) {
    const eyeBrow = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), ridgeMaterial);
    eyeBrow.position.set(side * 0.48, 1.23, 1.95);
    eyeBrow.scale.set(0.28, 0.23, 0.32);
    group.add(eyeBrow);

    const eye = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 16, 12),
      new THREE.MeshStandardMaterial({ color: '#f2c94c', emissive: '#35260a', roughness: 0.34 }),
    );
    eye.position.set(side * 0.51, 1.29, 2.0);
    eye.scale.set(1, 1, 0.8);
    group.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), darkGreen);
    pupil.position.set(side * 0.53, 1.3, 2.13);
    group.add(pupil);
    const glint = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 8, 6),
      new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    );
    glint.position.set(side * 0.55, 1.34, 2.17);
    group.add(glint);

    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), darkGreen);
    nostril.position.set(side * 0.35, 0.88, 3.18);
    nostril.scale.set(0.72, 0.66, 0.55);
    group.add(nostril);
  }

  const legs: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    for (const z of [-1.25, 0.92]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.28, 5, 10), green);
      leg.position.set(side * 0.78, 0.38, z);
      leg.rotation.z = side * -0.18;
      leg.castShadow = true;
      group.add(leg);

      for (let toe = 0; toe < 3; toe++) {
        const claw = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), belly);
        claw.position.set(side * 0.78 + (toe - 1) * 0.15, 0.22, z + 0.2);
        claw.scale.set(0.76, 0.62, 1.15);
        group.add(claw);
      }
      legs.push(leg);
    }
  }

  addScaleRidges(group, ridgeMaterial);

  tail.position.set(0, 0.65, -1.72);
  const tailShape = new THREE.LatheGeometry([
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.55, 0.08),
    new THREE.Vector2(0.5, 0.34),
    new THREE.Vector2(0.38, 0.72),
    new THREE.Vector2(0.27, 1.12),
    new THREE.Vector2(0.15, 1.48),
    new THREE.Vector2(0.015, 1.82),
    new THREE.Vector2(0, 1.86),
  ], 20);
  const tailMesh = new THREE.Mesh(tailShape, green);
  tailMesh.rotation.x = -Math.PI / 2;
  tailMesh.position.z = 0.15;
  tailMesh.castShadow = true;
  tail.add(tailMesh);
  const tailRidge = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.28, 10, 4), ridgeMaterial);
  tailRidge.rotation.x = -Math.PI / 2;
  tailRidge.position.set(0, 0.15, -0.9);
  tailRidge.scale.set(0.55, 1, 0.7);
  tail.add(tailRidge);
  group.add(tail);

  group.traverse((part) => {
    if (part instanceof THREE.Mesh) {
      part.castShadow = true;
      part.receiveShadow = true;
    }
  });
  return { bodyMaterial: green, tail, jaw, legs };
}

export function animateCrocodileWalk(legs: THREE.Mesh[], time: number, walking: boolean): void {
  const blend = walking ? 1 : 0;
  for (let index = 0; index < legs.length; index++) {
    const stride = Math.sin(time * 0.008 + (index % 2) * Math.PI) * 0.32;
    legs[index].rotation.x += (stride * blend - legs[index].rotation.x) * 0.18;
  }
}
