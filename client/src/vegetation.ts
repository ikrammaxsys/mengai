import * as THREE from 'three';
import { LIGHTING_CONFIG } from './lightingConfig';

export type VisualQuality = 'low' | 'medium' | 'high';

function randomUnit(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function makeTransform(
  target: THREE.Object3D,
  position: THREE.Vector3,
  scale: THREE.Vector3,
  rotationY = 0,
): THREE.Matrix4 {
  target.position.copy(position);
  target.scale.copy(scale);
  target.rotation.set(0, rotationY, 0);
  target.updateMatrix();
  return target.matrix;
}

export function createRockGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(0.5, 2);
  const position = geometry.getAttribute('position');
  for (let index = 0; index < position.count; index++) {
    const vertex = new THREE.Vector3().fromBufferAttribute(position, index);
    const variation = 1 + Math.sin(vertex.x * 17 + vertex.y * 11 + vertex.z * 13) * 0.075;
    vertex.multiplyScalar(variation);
    position.setXYZ(index, vertex.x, vertex.y, vertex.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export interface Vegetation {
  group: THREE.Group;
  update(timeSeconds: number): void;
  setQuality(quality: VisualQuality): void;
}

export function createVegetation(
  treePositions: readonly (readonly [number, number])[],
  worldRadius: number,
): Vegetation {
  const group = new THREE.Group();
  const helper = new THREE.Object3D();
  const treeScale = treePositions.map((_, index) => 0.82 + randomUnit(index + 1) * 0.38);
  const trunkGeometry = new THREE.CylinderGeometry(0.17, 0.27, 1.35, 10);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: '#8f6849', roughness: 0.93 });
  const trunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, treePositions.length);
  const canopyGeometry = new THREE.SphereGeometry(1, 12, 10);
  const canopyMaterial = new THREE.MeshStandardMaterial({ color: '#5eaa78', roughness: 0.88 });
  const canopies = new THREE.InstancedMesh(canopyGeometry, canopyMaterial, treePositions.length * 3);

  treePositions.forEach(([x, z], index) => {
    const scale = treeScale[index];
    trunks.setMatrixAt(index, makeTransform(
      helper,
      new THREE.Vector3(x, 0.68 * scale, z),
      new THREE.Vector3(scale, scale, scale),
      randomUnit(index + 90) * Math.PI * 2,
    ));

    for (let layer = 0; layer < 3; layer++) {
      const instance = index * 3 + layer;
      const size = (1.03 - layer * 0.18) * scale;
      const offsetX = (randomUnit(index * 3 + layer + 30) - 0.5) * 0.45 * scale;
      const offsetZ = (randomUnit(index * 5 + layer + 45) - 0.5) * 0.45 * scale;
      const layerY = (1.65 + layer * 0.58) * scale;
      canopies.setMatrixAt(instance, makeTransform(
        helper,
        new THREE.Vector3(x + offsetX, layerY, z + offsetZ),
        new THREE.Vector3(size, size * 0.72, size),
        randomUnit(instance + 130) * Math.PI * 2,
      ));
      canopies.setColorAt(instance, new THREE.Color().setHSL(
        0.34 + randomUnit(instance + 230) * 0.035,
        0.31 + randomUnit(instance + 330) * 0.12,
        0.43 + randomUnit(instance + 430) * 0.1,
      ));
    }
  });
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  canopies.castShadow = true;
  canopies.receiveShadow = true;
  group.add(trunks, canopies);

  const bushGeometry = new THREE.SphereGeometry(1, 10, 8);
  const bushMaterial = new THREE.MeshStandardMaterial({ color: '#6aa979', roughness: 0.91 });
  const bushes = new THREE.InstancedMesh(bushGeometry, bushMaterial, 34);
  for (let index = 0; index < bushes.count; index++) {
    const angle = index * 2.399963;
    const radius = 11 + randomUnit(index + 600) * 22;
    const size = 0.36 + randomUnit(index + 700) * 0.5;
    bushes.setMatrixAt(index, makeTransform(
      helper,
      new THREE.Vector3(Math.cos(angle) * radius, size * 0.42, Math.sin(angle) * radius),
      new THREE.Vector3(size * 1.25, size * 0.72, size),
      angle,
    ));
    bushes.setColorAt(index, new THREE.Color().setHSL(0.34, 0.34, 0.42 + randomUnit(index + 800) * 0.12));
  }
  bushes.instanceMatrix.needsUpdate = true;
  bushes.castShadow = true;
  group.add(bushes);

  const grassGeometry = new THREE.ConeGeometry(0.055, 0.27, 4, 1);
  grassGeometry.translate(0, 0.135, 0);
  const wind = { value: 0 };
  const grassMaterial = new THREE.MeshStandardMaterial({
    color: LIGHTING_CONFIG.terrain.grassBladeColor,
    roughness: 0.96,
  });
  grassMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uBreezeTime = wind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uBreezeTime;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n#ifdef USE_INSTANCING\ntransformed.x += sin(uBreezeTime * 1.8 + instanceMatrix[3][0] * 0.21 + instanceMatrix[3][2] * 0.17) * transformed.y * 0.17;\n#endif',
      );
  };
  grassMaterial.customProgramCacheKey = () => 'mengai-instanced-grass-wind-v1';
  const grassCapacity = 690;
  const grass = new THREE.InstancedMesh(grassGeometry, grassMaterial, grassCapacity);
  grass.frustumCulled = false;
  const grassInnerRadius = LIGHTING_CONFIG.terrain.pondEdgeRadius + LIGHTING_CONFIG.terrain.pondEdgeWidth;
  const grassOuterRadius = worldRadius - 3;
  for (let index = 0; index < grassCapacity; index++) {
    const radius = Math.sqrt(THREE.MathUtils.lerp(grassInnerRadius ** 2, grassOuterRadius ** 2, randomUnit(index + 1100)));
    const angle = randomUnit(index + 1200) * Math.PI * 2;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const size = 0.55 + randomUnit(index + 1300) * 0.85;
    grass.setMatrixAt(index, makeTransform(
      helper,
      new THREE.Vector3(x, 0, z),
      new THREE.Vector3(size, size, size),
      randomUnit(index + 1400) * Math.PI * 2,
    ));
    grass.setColorAt(index, new THREE.Color().setHSL(
      0.25 + randomUnit(index + 1500) * 0.08,
      LIGHTING_CONFIG.terrain.grassBladeSaturation,
      THREE.MathUtils.lerp(
        LIGHTING_CONFIG.terrain.grassBladeLightnessMin,
        LIGHTING_CONFIG.terrain.grassBladeLightnessMax,
        randomUnit(index + 1700),
      ),
    ));
  }
  grass.instanceMatrix.needsUpdate = true;
  group.add(grass);

  const flowerStemGeometry = new THREE.CylinderGeometry(0.018, 0.024, 0.28, 5);
  const flowerStemMaterial = new THREE.MeshStandardMaterial({ color: '#679558', roughness: 0.9 });
  const stems = new THREE.InstancedMesh(flowerStemGeometry, flowerStemMaterial, 30);
  const petalGeometry = new THREE.SphereGeometry(0.065, 8, 6);
  const petalMaterial = new THREE.MeshStandardMaterial({ color: '#f5e1a3', roughness: 0.75 });
  const petals = new THREE.InstancedMesh(petalGeometry, petalMaterial, 150);
  const flowerCenterGeometry = new THREE.SphereGeometry(0.043, 8, 6);
  const flowerCenters = new THREE.InstancedMesh(
    flowerCenterGeometry,
    new THREE.MeshStandardMaterial({ color: '#e7aa56', roughness: 0.7 }),
    30,
  );
  const flowerColors = ['#f4e3a8', '#e9a1a0', '#e7d5f0', '#f4f1e4'];
  for (let index = 0; index < 30; index++) {
    const angle = index * 2.4;
    const radius = 7.3 + index % 4;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    stems.setMatrixAt(index, makeTransform(helper, new THREE.Vector3(x, 0.14, z), new THREE.Vector3(1, 1, 1)));
    flowerCenters.setMatrixAt(index, makeTransform(helper, new THREE.Vector3(x, 0.32, z), new THREE.Vector3(1, 1, 1)));
    const petalColor = new THREE.Color(flowerColors[index % flowerColors.length]);
    for (let petal = 0; petal < 5; petal++) {
      const petalAngle = petal * Math.PI * 2 / 5;
      const instance = index * 5 + petal;
      petals.setMatrixAt(instance, makeTransform(
        helper,
        new THREE.Vector3(x + Math.cos(petalAngle) * 0.075, 0.32, z + Math.sin(petalAngle) * 0.075),
        new THREE.Vector3(0.8, 0.8, 0.8),
        petalAngle,
      ));
      petals.setColorAt(instance, petalColor);
    }
  }
  stems.instanceMatrix.needsUpdate = true;
  petals.instanceMatrix.needsUpdate = true;
  flowerCenters.instanceMatrix.needsUpdate = true;
  group.add(stems, petals, flowerCenters);

  return {
    group,
    update(timeSeconds: number): void {
      wind.value = timeSeconds;
    },
    setQuality(quality: VisualQuality): void {
      grass.count = quality === 'low' ? 180 : quality === 'medium' ? 400 : grassCapacity;
    },
  };
}

export function createRockInstances(
  positions: readonly (readonly [number, number])[],
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(
    createRockGeometry(),
    new THREE.MeshStandardMaterial({ color: LIGHTING_CONFIG.rocks.baseColor, roughness: 0.94 }),
    positions.length,
  );
  const helper = new THREE.Object3D();
  positions.forEach(([x, z], index) => {
    const scale = 1.1 + randomUnit(index + 1800) * 0.8;
    mesh.setMatrixAt(index, makeTransform(
      helper,
      new THREE.Vector3(x, 0.22, z),
      new THREE.Vector3(scale, scale * (0.56 + randomUnit(index + 1900) * 0.3), scale * 0.84),
      randomUnit(index + 2000) * Math.PI * 2,
    ));
    mesh.setColorAt(index, new THREE.Color().setHSL(
      0.17,
      LIGHTING_CONFIG.rocks.instanceSaturation,
      THREE.MathUtils.lerp(
        LIGHTING_CONFIG.rocks.instanceLightnessMin,
        LIGHTING_CONFIG.rocks.instanceLightnessMax,
        randomUnit(index + 2100),
      ),
    ));
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
