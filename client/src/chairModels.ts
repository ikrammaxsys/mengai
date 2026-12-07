import * as THREE from 'three';

const seatGeometry = new THREE.BoxGeometry(0.75, 0.12, 0.65);
const backGeometry = new THREE.BoxGeometry(0.75, 0.7, 0.12);
const fabricSeatGeometry = new THREE.BoxGeometry(0.72, 0.045, 0.65);
const fabricBackGeometry = new THREE.BoxGeometry(0.72, 0.63, 0.045);
const armrestGeometry = new THREE.BoxGeometry(0.12, 0.045, 0.68);
const tubeGeometry = new THREE.CylinderGeometry(0.024, 0.024, 1, 8);
const footGeometry = new THREE.SphereGeometry(0.046, 8, 6);

export function createShopChair(id: string | null | undefined): THREE.Group | null {
  if (id !== 'fishing-chair' && id !== 'camping-chair') return null;
  const root = new THREE.Group();
  root.userData.shopItemId = id;
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.sharedShopGeometry = true;
    root.add(mesh);
    return mesh;
  };
  if (id === 'fishing-chair') {
    const wood = new THREE.MeshStandardMaterial({ color: '#8d6747' });
    add(seatGeometry, wood, 0, 0.42, 0);
    add(backGeometry, wood, 0, 0.75, -0.32);
    return root;
  }
  const fabric = new THREE.MeshStandardMaterial({ color: '#476f59', roughness: 0.92 });
  const frame = new THREE.MeshStandardMaterial({ color: '#434b4b', roughness: 0.48, metalness: 0.5 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#242c29', roughness: 0.95 });
  const tube = (from: THREE.Vector3, to: THREE.Vector3): void => {
    const direction = to.clone().sub(from);
    const midpoint = from.clone().add(to).multiplyScalar(0.5);
    const mesh = add(tubeGeometry, frame, midpoint.x, midpoint.y, midpoint.z);
    mesh.scale.y = direction.length();
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  };
  add(fabricSeatGeometry, fabric, 0, 0.44, 0).name = 'camping-chair-seat';
  const back = add(fabricBackGeometry, fabric, 0, 0.77, -0.36);
  back.rotation.x = -0.12;
  back.name = 'camping-chair-back';
  for (const side of [-1, 1]) {
    const x = side * 0.4;
    tube(new THREE.Vector3(x, 0.045, -0.38), new THREE.Vector3(x, 0.46, 0.32));
    tube(new THREE.Vector3(x, 0.045, 0.38), new THREE.Vector3(x, 0.46, -0.32));
    tube(new THREE.Vector3(x, 0.43, -0.32), new THREE.Vector3(x, 1.1, -0.4));
    tube(new THREE.Vector3(x, 0.43, 0.26), new THREE.Vector3(x, 0.68, 0.26));
    add(armrestGeometry, fabric, x, 0.69, -0.02);
    for (const z of [-0.38, 0.38]) add(footGeometry, rubber, x, 0.046, z);
  }
  tube(new THREE.Vector3(-0.4, 0.43, 0.32), new THREE.Vector3(0.4, 0.43, 0.32));
  tube(new THREE.Vector3(-0.4, 1.1, -0.4), new THREE.Vector3(0.4, 1.1, -0.4));
  return root;
}
