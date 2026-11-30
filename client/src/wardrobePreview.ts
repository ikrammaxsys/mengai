import * as THREE from 'three';
import { VISUAL_THEME } from '../../shared/visualTheme';

export class WardrobePreview {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(35, 4 / 5, 0.1, 16);
  private model: THREE.Group | null = null;
  private angle = -0.35;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setSize(240, 300, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.camera.position.set(0, 2.25, 4.7);
    this.camera.lookAt(0, 1.12, 0);
    const ambient = new THREE.HemisphereLight(VISUAL_THEME.ambientSky, VISUAL_THEME.ambientGround, 2);
    const sun = new THREE.DirectionalLight(VISUAL_THEME.sunlight, 2.6);
    sun.position.set(-2, 4, 3);
    const platform = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.9, 0.2, 14), new THREE.MeshStandardMaterial({ color: VISUAL_THEME.grassEdge, flatShading: true }));
    platform.position.y = -0.08;
    this.scene.add(ambient, sun, platform);
  }

  show(model: THREE.Group): void {
    if (this.model) {
      this.model.removeFromParent();
      this.model.traverse((part) => {
        if (part instanceof THREE.Mesh) (part.material as THREE.Material).dispose();
      });
    }
    this.model = model;
    this.scene.add(model);
    this.rotate(0);
  }

  rotate(delta: number): void {
    this.angle += delta;
    if (this.model) this.model.rotation.y = this.angle;
    this.renderer.render(this.scene, this.camera);
  }
}
