import * as THREE from 'three';
import { LIGHTING_CONFIG, type LightingQuality } from './lightingConfig';

export interface OutdoorLighting {
  ambient: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
}

const contactShadowTexture = createContactShadowTexture();
const contactShadowGeometry = new THREE.PlaneGeometry(
  LIGHTING_CONFIG.contactShadow.width,
  LIGHTING_CONFIG.contactShadow.depth,
);
const contactShadowMaterial = new THREE.MeshBasicMaterial({
  color: LIGHTING_CONFIG.contactShadow.tint,
  map: contactShadowTexture,
  transparent: true,
  opacity: LIGHTING_CONFIG.contactShadow.opacity,
  depthWrite: false,
  toneMapped: false,
});
const shadowFocus = new THREE.Vector3();

function createContactShadowTexture(): THREE.DataTexture {
  const size = 48;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size * 2 - 1;
      const dy = (y + 0.5) / size * 2 - 1;
      const distance = Math.sqrt(dx * dx + dy * dy);
      const alpha = Math.pow(Math.max(0, 1 - distance), 2) * 255;
      const offset = (y * size + x) * 4;
      data[offset] = 255;
      data[offset + 1] = 255;
      data[offset + 2] = 255;
      data[offset + 3] = Math.round(alpha);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

export function createContactShadow(): THREE.Mesh {
  const shadow = new THREE.Mesh(contactShadowGeometry, contactShadowMaterial);
  shadow.userData.contactShadow = true;
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.026;
  shadow.renderOrder = 1;
  shadow.frustumCulled = false;
  return shadow;
}

export function configureShadowQuality(light: THREE.DirectionalLight, quality: LightingQuality): void {
  const shadow = light.shadow;
  const size = LIGHTING_CONFIG.shadows.resolution[quality];
  if (shadow.mapSize.x !== size || shadow.mapSize.y !== size) {
    shadow.mapSize.set(size, size);
    shadow.map?.dispose();
    shadow.map = null;
  }
  light.castShadow = quality !== 'low';
  shadow.intensity = LIGHTING_CONFIG.shadows.intensity;
  shadow.bias = LIGHTING_CONFIG.shadows.bias;
  shadow.normalBias = LIGHTING_CONFIG.shadows.normalBias;
  shadow.radius = LIGHTING_CONFIG.shadows.radius;
  const halfExtent = LIGHTING_CONFIG.shadows.halfExtent;
  const camera = shadow.camera as THREE.OrthographicCamera;
  camera.left = -halfExtent;
  camera.right = halfExtent;
  camera.top = halfExtent;
  camera.bottom = -halfExtent;
  camera.near = LIGHTING_CONFIG.shadows.near;
  camera.far = LIGHTING_CONFIG.shadows.far;
  camera.updateProjectionMatrix();
}

export function updateShadowFocus(
  light: THREE.DirectionalLight,
  focus: THREE.Vector3,
): void {
  const texelSize = (LIGHTING_CONFIG.shadows.halfExtent * 2) / light.shadow.mapSize.x;
  shadowFocus.set(
    Math.round(focus.x / texelSize) * texelSize,
    0,
    Math.round(focus.z / texelSize) * texelSize,
  );
  light.target.position.copy(shadowFocus);
  light.position.set(
    shadowFocus.x + LIGHTING_CONFIG.sun.offset[0],
    shadowFocus.y + LIGHTING_CONFIG.sun.offset[1],
    shadowFocus.z + LIGHTING_CONFIG.sun.offset[2],
  );
  light.target.updateMatrixWorld();
  light.updateMatrixWorld();
}

export function createEnvironmentMap(): THREE.DataTexture {
  const width = 64;
  const height = 32;
  const data = new Uint8Array(width * height * 4);
  const sky = new THREE.Color('#bfe8ed');
  const horizon = new THREE.Color('#f5e8ca');
  const ground = new THREE.Color('#819d82');

  for (let y = 0; y < height; y++) {
    const vertical = y / (height - 1);
    const upperHalf = vertical > 0.5;
    const t = upperHalf ? (vertical - 0.5) * 2 : (0.5 - vertical) * 2;
    const color = (upperHalf ? horizon.clone().lerp(sky, t) : horizon.clone().lerp(ground, t))
      .convertLinearToSRGB();
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      data[offset] = Math.round(color.r * 255);
      data[offset + 1] = Math.round(color.g * 255);
      data[offset + 2] = Math.round(color.b * 255);
      data[offset + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function addOutdoorLighting(scene: THREE.Scene): OutdoorLighting {
  const ambient = new THREE.HemisphereLight(
    LIGHTING_CONFIG.hemisphere.skyColor,
    LIGHTING_CONFIG.hemisphere.groundColor,
    LIGHTING_CONFIG.hemisphere.intensity,
  );
  scene.add(ambient);

  const sun = new THREE.DirectionalLight(LIGHTING_CONFIG.sun.color, LIGHTING_CONFIG.sun.intensity);
  scene.add(sun);
  scene.add(sun.target);
  configureShadowQuality(sun, 'high');

  const rim = new THREE.DirectionalLight(LIGHTING_CONFIG.rim.color, LIGHTING_CONFIG.rim.intensity);
  rim.position.set(...LIGHTING_CONFIG.rim.position);
  rim.target.position.set(0, 0, 0);
  scene.add(rim, rim.target);

  scene.environment = createEnvironmentMap();
  scene.environmentIntensity = 0.35;
  return { ambient, sun };
}

export function addArenaLighting(scene: THREE.Scene): THREE.DirectionalLight {
  const ambient = new THREE.HemisphereLight(
    LIGHTING_CONFIG.hemisphere.skyColor,
    LIGHTING_CONFIG.hemisphere.groundColor,
    LIGHTING_CONFIG.hemisphere.intensity,
  );
  scene.add(ambient);

  const sun = new THREE.DirectionalLight(LIGHTING_CONFIG.sun.color, LIGHTING_CONFIG.sun.intensity);
  scene.add(sun);
  scene.add(sun.target);
  configureShadowQuality(sun, 'high');

  const rim = new THREE.DirectionalLight(LIGHTING_CONFIG.rim.color, LIGHTING_CONFIG.rim.intensity);
  rim.position.set(...LIGHTING_CONFIG.rim.position);
  rim.target.position.set(0, 0, 0);
  scene.add(rim, rim.target);
  scene.environment = createEnvironmentMap();
  scene.environmentIntensity = 0.35;
  return sun;
}
