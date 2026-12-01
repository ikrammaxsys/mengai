import * as THREE from 'three';

let renderer: THREE.WebGLRenderer | undefined;
let unavailable = false;

export function disposeShopModel(model: THREE.Object3D): void {
  model.traverse((part) => {
    if (part instanceof THREE.Mesh && !part.userData.sharedShopGeometry) part.geometry.dispose();
    if (part instanceof THREE.Mesh || part instanceof THREE.Sprite) {
      const materials: THREE.Material[] = Array.isArray(part.material) ? part.material : [part.material];
      materials.forEach((material) => material.dispose());
    }
  });
}

export class WardrobePreview {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(34, 1, 0.01, 100);
  private readonly pivot = new THREE.Group();
  private readonly shadow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; void main() { float edge = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(0.28, 0.39, 0.29, (1.0 - smoothstep(0.05, 1.0, edge)) * 0.29); }',
  }));
  private model: THREE.Group | null = null;
  private fitPoints: THREE.Vector3[] = [];
  private angle = 0;
  private scale = 1;

  constructor() {
    const sun = new THREE.DirectionalLight(0xffefd8, 2.5);
    sun.position.set(-3, 5, 4);
    this.shadow.rotation.x = -Math.PI / 2;
    this.scene.add(new THREE.HemisphereLight(0xfffaf1, 0xb3c6b0, 2.2), sun, this.shadow, this.pivot);
  }

  show(model: THREE.Group): void {
    this.clear();
    this.model = model;
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3();
    const points: THREE.Vector3[] = [];
    model.traverseVisible((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
      const box = part.geometry.boundingBox;
      if (!box) return;
      for (const x of [box.min.x, box.max.x]) {
        for (const y of [box.min.y, box.max.y]) {
          for (const z of [box.min.z, box.max.z]) {
            const point = new THREE.Vector3(x, y, z).applyMatrix4(part.matrixWorld);
            points.push(point);
            bounds.expandByPoint(point);
          }
        }
      }
    });
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const radius = Math.max(0.12, size.length() / 2);
    this.fitPoints = points.map((point) => point.sub(center));
    model.position.sub(center);
    this.shadow.position.y = -size.y / 2 - 0.015;
    this.shadow.scale.set(radius * 0.75, radius * 0.55, 1);
    this.pivot.add(model);
  }

  clear(): void {
    if (!this.model) return;
    this.model.removeFromParent();
    disposeShopModel(this.model);
    this.model = null;
    this.fitPoints = [];
  }

  rotate(delta: number): void { this.angle += delta; }
  zoom(delta: number): void { this.scale = THREE.MathUtils.clamp(this.scale + delta, 0.7, 1.15); }
  reset(): void { this.angle = 0; this.scale = 1; }

  draw(size: number): HTMLCanvasElement | undefined {
    if (!this.model || unavailable) return;
    if (!renderer) {
      try {
        renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
      } catch {
        unavailable = true;
        return;
      }
    }
    renderer.setSize(size, size, false);
    const azimuth = 0.65 + this.angle;
    const view = new THREE.Vector3(Math.sin(azimuth), 0.25, Math.cos(azimuth)).normalize();
    const right = new THREE.Vector3(view.z, 0, -view.x).normalize();
    const up = new THREE.Vector3().crossVectors(view, right);
    const tangent = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    let fit = 0.12;
    for (const point of this.fitPoints) {
      const spread = Math.max(Math.abs(point.dot(right)), Math.abs(point.dot(up)));
      fit = Math.max(fit, point.dot(view) + spread / tangent * 1.24);
    }
    this.camera.position.copy(view).multiplyScalar(fit / this.scale);
    this.camera.lookAt(0, 0, 0);
    renderer.render(this.scene, this.camera);
    return renderer.domElement;
  }
}
