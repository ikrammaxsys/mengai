import * as THREE from 'three';
import { CROPS } from '../../shared/cropConfig';
import { createCropModel } from './cropModels';

const previews = new Map<string, string>();
let initialized = false;

/** Render once, reuse ordinary images, and release the single temporary WebGL context. */
export function farmShopPreview(id: string, seeds: boolean): string | undefined {
  if (!initialized) {
    initialized = true;
    let renderer: THREE.WebGLRenderer | undefined;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.setSize(320, 240);
      renderer.setClearColor(0, 0);
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight('#fff4dc', '#9caa7b', 2.8));
      const light = new THREE.DirectionalLight('#fff1ce', 3.5);
      light.position.set(-3, 5, 4); scene.add(light);
      const camera = new THREE.OrthographicCamera(-0.7, 0.7, 0.525, -0.525, 0.01, 20);
      camera.position.set(1.4, 1, 2.8); camera.lookAt(0, 0.42, 0);
      for (const crop of CROPS) {
        const model = createCropModel(crop.id, 5);
        model.getObjectByName('harvest-sparkle')?.removeFromParent();
        const bounds = new THREE.Box3().setFromObject(model);
        const size = bounds.getSize(new THREE.Vector3());
        const scale = 0.85 / Math.max(size.x, size.y, size.z);
        model.scale.setScalar(scale);
        const center = bounds.getCenter(new THREE.Vector3());
        model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
        scene.add(model); renderer.render(scene, camera);
        for (const seeds of [false, true]) {
          const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 260;
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;
          const shadow = ctx.createRadialGradient(200, 226, 4, 200, 226, 145);
          shadow.addColorStop(0, '#72532930'); shadow.addColorStop(1, '#72532900');
          ctx.fillStyle = shadow; ctx.fillRect(0, 190, 400, 70);
          if (seeds) {
            const bag = ctx.createLinearGradient(65, 60, 220, 220);
            bag.addColorStop(0, '#f8e5bc'); bag.addColorStop(0.6, '#dfc292'); bag.addColorStop(1, '#b99969');
            ctx.fillStyle = bag; ctx.strokeStyle = '#ae895b'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.moveTo(106, 69); ctx.bezierCurveTo(103, 105, 56, 150, 68, 212);
            ctx.bezierCurveTo(90, 237, 193, 237, 214, 210); ctx.bezierCurveTo(226, 153, 181, 105, 177, 69); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#f3deb4'; ctx.beginPath(); ctx.ellipse(142, 68, 43, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.strokeStyle = '#9d784c'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(104, 87); ctx.quadraticCurveTo(141, 100, 182, 86); ctx.stroke();
            ctx.save(); ctx.globalAlpha = 0.85; ctx.drawImage(renderer.domElement, 90, 115, 110, 90); ctx.restore();
            ctx.drawImage(renderer.domElement, 154, 8, 260, 228);
          } else ctx.drawImage(renderer.domElement, 40, 0, 320, 240);
          previews.set(`${crop.id}:${seeds}`, canvas.toDataURL('image/png'));
        }
        scene.remove(model);
      }
    } catch {
      // A lost/unavailable WebGL context must never prevent buying or selling.
    } finally {
      renderer?.dispose(); renderer?.forceContextLoss();
    }
  }
  return previews.get(`${id}:${seeds}`);
}
