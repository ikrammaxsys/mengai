import * as THREE from 'three';

export function standardMaterial(
  color: THREE.ColorRepresentation,
  options: {
    roughness?: number;
    metalness?: number;
    emissive?: THREE.ColorRepresentation;
    emissiveIntensity?: number;
    side?: THREE.Side;
  } = {},
): THREE.MeshStandardMaterial {
  const parameters: THREE.MeshStandardMaterialParameters = {
    color,
    roughness: options.roughness ?? 0.82,
    metalness: options.metalness ?? 0,
    emissive: options.emissive ?? '#000000',
    emissiveIntensity: options.emissiveIntensity ?? 0,
  };
  if (options.side !== undefined) parameters.side = options.side;
  return new THREE.MeshStandardMaterial(parameters);
}
