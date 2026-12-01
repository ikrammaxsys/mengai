import * as THREE from 'three';
import { LIGHTING_CONFIG } from './lightingConfig';

const waterEdgeColor = new THREE.Color(LIGHTING_CONFIG.water.edgeColor);
const sunHighlightColor = new THREE.Color(LIGHTING_CONFIG.water.sunHighlightColor);
const sunDirection = new THREE.Vector3(...LIGHTING_CONFIG.water.sunDirection).normalize();

export function createPondGeometry(radius: number): THREE.BufferGeometry {
  const radialSegments = 28;
  const angularSegments = 64;
  const positions: number[] = [0, 0, 0];
  const colors: number[] = [0.72, 0.92, 0.91];
  const indices: number[] = [];

  for (let ring = 1; ring <= radialSegments; ring++) {
    const radiusRatio = ring / radialSegments;
    const color = new THREE.Color('#54bac0').lerp(
      new THREE.Color('#d4eee1'),
      THREE.MathUtils.smoothstep(radiusRatio, 0.9, 1),
    );
    for (let segment = 0; segment < angularSegments; segment++) {
      const angle = segment / angularSegments * Math.PI * 2;
      positions.push(Math.cos(angle) * radius * radiusRatio, 0, Math.sin(angle) * radius * radiusRatio);
      colors.push(color.r, color.g, color.b);
    }
  }

  for (let segment = 0; segment < angularSegments; segment++) {
    const next = (segment + 1) % angularSegments;
    indices.push(0, 1 + next, 1 + segment);
  }
  for (let ring = 1; ring < radialSegments; ring++) {
    const innerStart = 1 + (ring - 1) * angularSegments;
    const outerStart = 1 + ring * angularSegments;
    for (let segment = 0; segment < angularSegments; segment++) {
      const next = (segment + 1) % angularSegments;
      const inner = innerStart + segment;
      const innerNext = innerStart + next;
      const outer = outerStart + segment;
      const outerNext = outerStart + next;
      indices.push(inner, innerNext, outer, innerNext, outerNext, outer);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createPondMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: LIGHTING_CONFIG.water.roughness,
    metalness: LIGHTING_CONFIG.water.metalness,
    emissive: '#073d47',
    emissiveIntensity: LIGHTING_CONFIG.water.emissiveIntensity,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMengaiWaterEdgeColor = { value: waterEdgeColor };
    shader.uniforms.uMengaiWaterFresnelStrength = { value: LIGHTING_CONFIG.water.fresnelStrength };
    shader.uniforms.uMengaiWaterFresnelExponent = { value: LIGHTING_CONFIG.water.fresnelExponent };
    shader.uniforms.uMengaiWaterSunDirection = { value: sunDirection };
    shader.uniforms.uMengaiWaterSunHighlightStrength = { value: LIGHTING_CONFIG.water.sunHighlightStrength };
    shader.uniforms.uMengaiWaterSunHighlightColor = { value: sunHighlightColor };
    shader.uniforms.uMengaiWaterSunHighlightExponent = { value: LIGHTING_CONFIG.water.sunHighlightExponent };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uMengaiWaterEdgeColor;\nuniform float uMengaiWaterFresnelStrength;\nuniform float uMengaiWaterFresnelExponent;\nuniform vec3 uMengaiWaterSunDirection;\nuniform float uMengaiWaterSunHighlightStrength;\nuniform vec3 uMengaiWaterSunHighlightColor;\nuniform float uMengaiWaterSunHighlightExponent;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float mengaiFresnel = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), uMengaiWaterFresnelExponent);
        vec3 mengaiSunView = normalize(mat3(viewMatrix) * uMengaiWaterSunDirection);
        float mengaiSunSpecular = pow(max(dot(reflect(-mengaiSunView, normalize(normal)), normalize(vViewPosition)), 0.0), uMengaiWaterSunHighlightExponent);
        totalEmissiveRadiance += uMengaiWaterEdgeColor * mengaiFresnel * uMengaiWaterFresnelStrength;
        totalEmissiveRadiance += uMengaiWaterSunHighlightColor * mengaiSunSpecular * uMengaiWaterSunHighlightStrength;`,
      );
  };
  material.customProgramCacheKey = () => 'mengai-water-fresnel-sun-v1';
  return material;
}
