import * as THREE from 'three';

const bucketCrown = new THREE.CylinderGeometry(0.24, 0.32, 0.22, 12);
const bucketBrim = new THREE.CylinderGeometry(0.325, 0.43, 0.09, 12, 1, true);
const capBand = new THREE.CylinderGeometry(0.305, 0.329, 0.06, 12);
const dome = new THREE.SphereGeometry(0.33, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const badge = new THREE.SphereGeometry(0.075, 8, 6);
const visor = new THREE.SphereGeometry(1, 10, 6);

function piece(root: THREE.Group, geometry: THREE.BufferGeometry, color: string, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.92, flatShading: true, side: THREE.DoubleSide }));
  mesh.userData.sharedShopGeometry = true;
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  root.add(mesh);
  return mesh;
}

export function createHeadAccessory(id: string): THREE.Group | null {
  const root = new THREE.Group();
  root.position.set(0, 1.72, 0.04);
  switch (id) {
    case 'tide-bucket-hat':
      piece(root, bucketCrown, '#668fae', 0, 0.16, 0);
      piece(root, bucketBrim, '#4c7897', 0, 0.02, 0);
      piece(root, capBand, '#cbba8e', 0, 0.07, 0);
      break;
    case 'coral-beanie':
      piece(root, dome, '#cb7a6d', 0, 0.025, 0).scale.y = 0.86;
      piece(root, capBand, '#aa5f55', 0, 0.035, 0);
      piece(root, badge, '#ead5ab', 0, 0.32, 0);
      break;
    case 'buaya-cap':
      piece(root, dome, '#79a284', 0, 0.025, 0).scale.y = 0.66;
      piece(root, visor, '#4c8167', 0, 0.037, 0.27).scale.set(0.29, 0.04, 0.26);
      for (const x of [-0.13, 0.13]) {
        piece(root, badge, '#b8d2a5', x, 0.2, 0.17);
        piece(root, badge, '#284941', x, 0.22, 0.225).scale.setScalar(0.37);
      }
      break;
    default:
      return null;
  }
  return root;
}
