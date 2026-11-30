import * as THREE from 'three';

export const EASEL_CONFIG = {
  interactionRadius: 2.5,
  placementDistance: 3.0,
  placementHeight: 0.4,
  canvasWidth: 1.6,
  canvasHeight: 1.2,
  canvasOffsetZ: 0.15,
} as const;

export interface EaselSnapshot {
  id: string;
  ownerPlayerId: string;
  x: number;
  z: number;
  facing: number;
  canvasTextureUrl?: string;
}

/** Procedurally generates and manages 3D easel meshes. */
export class EaselMesh {
  private group = new THREE.Group();
  private standGroup = new THREE.Group();

  constructor(config: { x: number; z: number; facing: number } = { x: 0, z: 0, facing: 0 }) {
    this.group.position.set(config.x, 0, config.z);
    this.group.rotation.y = config.facing;
    this.standGroup.name = 'painting-easel-stand';
    this.group.add(this.standGroup);
    this.buildEasel();
  }

  private buildEasel(): void {
    const materials = {
      wood: new THREE.MeshStandardMaterial({ color: '#6b4423', roughness: 0.8, flatShading: true }),
      white: new THREE.MeshStandardMaterial({ color: '#f5f1e8', roughness: 0.6, flatShading: true }),
      linen: new THREE.MeshStandardMaterial({ color: '#f9f7f1', roughness: 0.95, flatShading: true }),
    };

    const addStandBeam = (
      name: string,
      bottom: THREE.Vector3,
      top: THREE.Vector3,
      thickness = 0.08,
    ): THREE.Mesh => {
      const direction = top.clone().sub(bottom);
      const length = direction.length();
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(thickness, length, thickness),
        materials.wood,
      );
      beam.name = name;
      beam.position.copy(bottom).add(top).multiplyScalar(0.5);
      beam.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        direction.normalize(),
      );
      beam.castShadow = true;
      beam.receiveShadow = true;
      this.standGroup.add(beam);
      return beam;
    };

    // Front legs lean slightly away from the board and end at ground level.
    addStandBeam(
      'easel-front-leg-left',
      new THREE.Vector3(-0.35, 0, 0.12),
      new THREE.Vector3(-0.35, 1.2, -0.02),
    );
    addStandBeam(
      'easel-front-leg-right',
      new THREE.Vector3(0.35, 0, 0.12),
      new THREE.Vector3(0.35, 1.2, -0.02),
    );

    // Cross brace (back)
    const brace = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, 0.6),
      materials.wood
    );
    brace.position.set(0, 0.5, -0.05);
    brace.castShadow = true;
    brace.receiveShadow = true;
    this.standGroup.add(brace);

    // Horizontal brace between the two front legs.
    const frontBrace = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.08, 0.08),
      materials.wood,
    );
    frontBrace.name = 'easel-front-horizontal-brace';
    frontBrace.position.set(0, 0.32, 0.02);
    frontBrace.castShadow = true;
    frontBrace.receiveShadow = true;
    this.standGroup.add(frontBrace);

    // Rear tripod leg: attached at roughly 65% of the board height and
    // reaches the ground behind the easel.
    addStandBeam(
      'easel-rear-leg',
      new THREE.Vector3(0, 0, -0.58),
      new THREE.Vector3(0, 1.18, -0.02),
    );

    // Top horizontal beam
    const topBeam = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.08, 0.08),
      materials.wood
    );
    topBeam.position.set(0, 1.3, -0.02);
    topBeam.castShadow = true;
    topBeam.receiveShadow = true;
    this.standGroup.add(topBeam);

    // Canvas frame
    const frameThickness = 0.04;
    const frameColor = materials.wood;

    // Frame edges
    const edgeThickness = 0.025;
    const canvasW = EASEL_CONFIG.canvasWidth;
    const canvasH = EASEL_CONFIG.canvasHeight;

    // Left frame edge
    const leftFrame = new THREE.Mesh(
      new THREE.BoxGeometry(edgeThickness, canvasH, edgeThickness),
      frameColor
    );
    leftFrame.position.set(-canvasW / 2, canvasH / 2 + 0.4, EASEL_CONFIG.canvasOffsetZ);
    leftFrame.castShadow = true;
    leftFrame.receiveShadow = true;
    this.group.add(leftFrame);

    // Right frame edge
    const rightFrame = leftFrame.clone();
    rightFrame.position.x = canvasW / 2;
    rightFrame.castShadow = true;
    rightFrame.receiveShadow = true;
    this.group.add(rightFrame);

    // Top frame edge
    const topFrame = new THREE.Mesh(
      new THREE.BoxGeometry(canvasW, edgeThickness, edgeThickness),
      frameColor
    );
    topFrame.position.set(0, canvasH + 0.4, EASEL_CONFIG.canvasOffsetZ);
    topFrame.castShadow = true;
    topFrame.receiveShadow = true;
    this.group.add(topFrame);

    // Bottom frame edge
    const bottomFrame = topFrame.clone();
    bottomFrame.position.y = 0.4;
    bottomFrame.castShadow = true;
    bottomFrame.receiveShadow = true;
    this.group.add(bottomFrame);

    // Canvas mesh itself is added separately by the caller using setCanvasTexture
  }

  addCanvasMesh(texture: THREE.Texture): THREE.Mesh {
    const canvasMaterial = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.85,
      metalness: 0,
      flatShading: true,
      side: THREE.DoubleSide,
      transparent: false,
      depthWrite: true,
      depthTest: true,
    });
    canvasMaterial.depthTest = true;
    canvasMaterial.depthWrite = true;
    canvasMaterial.transparent = false;

    const canvasMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(EASEL_CONFIG.canvasWidth, EASEL_CONFIG.canvasHeight),
      canvasMaterial
    );
    canvasMesh.position.set(0, EASEL_CONFIG.canvasHeight / 2 + 0.4, EASEL_CONFIG.canvasOffsetZ + 0.035);
    canvasMesh.castShadow = true;
    canvasMesh.receiveShadow = true;
    canvasMesh.renderOrder = 10;
    this.group.add(canvasMesh);

    return canvasMesh;
  }

  getGroup(): THREE.Group {
    return this.group;
  }

  getStandGroup(): THREE.Group {
    return this.standGroup;
  }

  dispose(): void {
    // Cleanup is handled by caller
  }
}
