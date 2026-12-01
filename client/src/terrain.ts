import * as THREE from 'three';
import { LIGHTING_CONFIG } from './lightingConfig';

function terrainHeight(x: number, z: number, radius: number): number {
  const distance = Math.hypot(x, z) / radius;
  const fade = Math.max(0, 1 - distance * distance);
  return fade * (
    Math.sin(x * 0.19 + z * 0.08) * 0.11
    + Math.cos(z * 0.16 - x * 0.07) * 0.08
    + Math.sin((x + z) * 0.31) * 0.035
  );
}

export function createTerrainGeometry(
  radius: number,
  treePositions: readonly (readonly [number, number])[] = [],
): THREE.BufferGeometry {
  const radialSegments = 36;
  const angularSegments = 112;
  const positions: number[] = [0, terrainHeight(0, 0, radius), 0];
  const colors: number[] = [];
  const indices: number[] = [];
  const grass = new THREE.Color(LIGHTING_CONFIG.terrain.grassColor);
  const meadow = new THREE.Color(LIGHTING_CONFIG.terrain.meadowColor);
  const shore = new THREE.Color(LIGHTING_CONFIG.terrain.shoreColor);
  const centerColor = grass.clone().lerp(meadow, 0.45);
  colors.push(centerColor.r, centerColor.g, centerColor.b);

  for (let ring = 1; ring <= radialSegments; ring++) {
    const r = ring / radialSegments;
    for (let segment = 0; segment < angularSegments; segment++) {
      const angle = segment / angularSegments * Math.PI * 2;
      const x = Math.cos(angle) * radius * r;
      const z = Math.sin(angle) * radius * r;
      positions.push(x, terrainHeight(x, z, radius), z);

      const color = r > 0.88
        ? meadow.clone().lerp(shore, THREE.MathUtils.smoothstep(r, 0.88, 1))
        : grass.clone().lerp(meadow, 0.2 + 0.24 * Math.sin(x * 0.12 + z * 0.09));
      const patch = (
        Math.sin(x * 0.12 + Math.cos(z * 0.07)) * 0.55
        + Math.cos(z * 0.1 - x * 0.055) * 0.45
      ) * LIGHTING_CONFIG.terrain.patchStrength;
      color.multiplyScalar(1 + patch);

      const distanceFromPond = Math.hypot(x, z);
      const pondEdge = 1 - THREE.MathUtils.smoothstep(
        Math.abs(distanceFromPond - LIGHTING_CONFIG.terrain.pondEdgeRadius),
        0,
        LIGHTING_CONFIG.terrain.pondEdgeWidth,
      );
      let treeShade = 0;
      for (const [treeX, treeZ] of treePositions) {
        const distance = Math.hypot(x - treeX, z - treeZ);
        treeShade = Math.max(
          treeShade,
          1 - THREE.MathUtils.smoothstep(distance, 0.25, LIGHTING_CONFIG.terrain.treeBaseRadius),
        );
      }
      color.multiplyScalar(
        1
        - pondEdge * LIGHTING_CONFIG.terrain.pondEdgeShade
        - treeShade * LIGHTING_CONFIG.terrain.treeBaseShade,
      );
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

export function createTerrainMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.92 });
}
