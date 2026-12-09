import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createFarmPlots } from '../../shared/farmingConfig';
import { cropStage } from '../../shared/farmingProgression';
import type { FarmPlot } from '../../shared/farmingTypes';
import { createCropModel } from './cropModels';
const soilGeometry = new RoundedBoxGeometry(1, 0.075, 1, 2, 0.035);
const soils = { grass: new THREE.MeshStandardMaterial({ color: '#91b951' }), tilled: new THREE.MeshStandardMaterial({ color: '#946036' }), wet: new THREE.MeshStandardMaterial({ color: '#624126' }) };
export class FarmPlots {
  readonly root = new THREE.Group();
  readonly tiles: THREE.Mesh[] = [];
  readonly plots = new Map<string, FarmPlot>();
  private readonly crops = new Map<string, { key: string; model: THREE.Group }>();
  private readonly outline = new THREE.Mesh(new THREE.ShapeGeometry((() => { const outer = new THREE.Shape(); outer.moveTo(-.52,-.52); outer.lineTo(.52,-.52); outer.lineTo(.52,.52); outer.lineTo(-.52,.52); outer.closePath(); const hole = new THREE.Path(); hole.moveTo(-.48,-.48); hole.lineTo(-.48,.48); hole.lineTo(.48,.48); hole.lineTo(.48,-.48); hole.closePath(); outer.holes.push(hole); return outer; })()), new THREE.MeshBasicMaterial({ color: '#eed284', side: THREE.DoubleSide, transparent: true, opacity: .9, depthWrite: false }));
  private readonly effects: { mesh: THREE.Mesh; until: number; started: number }[] = [];
  private readonly particleGeometry = new THREE.IcosahedronGeometry(0.045, 0);
  private readonly waterMaterial = new THREE.MeshBasicMaterial({ color: '#a1d9ed' });
  private readonly leafMaterial = new THREE.MeshBasicMaterial({ color: '#d5bb77' });
  private readonly ridges = new THREE.InstancedMesh(new RoundedBoxGeometry(0.75, 0.035, 0.065, 1, 0.015), soils.tilled, 300);
  private readonly soilStates = new Map<string, string>();
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly transform = new THREE.Object3D();
  constructor(scene: THREE.Scene) {
    for (const plot of createFarmPlots()) {
      this.plots.set(plot.id, plot);
      const tile = new THREE.Mesh(soilGeometry, soils.grass); tile.position.set(plot.x, 0.025, plot.z);
      tile.receiveShadow = true; tile.userData.plotId = plot.id; this.tiles.push(tile); this.root.add(tile);
    }
    this.outline.rotation.x = -Math.PI / 2; this.outline.renderOrder = 2; this.outline.visible = false;
    this.root.add(this.outline); scene.add(this.root);
    this.ridges.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.ridges.receiveShadow = true; this.root.add(this.ridges);
    // Instances are updated only when soil changes; the tiles themselves remain the raycast targets.
    this.ridges.frustumCulled = false;
  }
  receive(plots: FarmPlot[], full = false): void {
    for (const plot of plots) if (full || (this.plots.get(plot.id)?.revision ?? -1) <= plot.revision) this.plots.set(plot.id, plot);
  }
  select(id: string | null, color: string): void {
    const plot = id ? this.plots.get(id) : null; this.outline.visible = !!plot;
    if (plot) this.outline.position.set(plot.x, 0.16, plot.z);
    this.outline.material.color.set(color);
  }
  effect(plotId: string, water: boolean, now: number): void {
    const plot = this.plots.get(plotId); if (!plot) return;
    for (let i = 0; i < 8; i++) {
      // Reuse a bounded pool rather than allocating geometry per action.
      let slot = this.effects.find(e => e.until <= now);
      if (!slot && this.effects.length < 48) { const mesh = new THREE.Mesh(this.particleGeometry, this.waterMaterial); this.root.add(mesh); slot = { mesh, until: 0, started: 0 }; this.effects.push(slot); }
      if (!slot) continue;
      slot.mesh.material = water ? this.waterMaterial : this.leafMaterial;
      slot.mesh.position.set(plot.x + (Math.random() - 0.5) * 0.7, 0.7 + Math.random() * 0.4, plot.z + (Math.random() - 0.5) * 0.7);
      slot.started = now; slot.until = now + 700; slot.mesh.visible = true;
    }
  }
  render(now: number, viewer: { x: number; z: number }): void {
    this.outline.material.opacity = this.reducedMotion.matches ? .9 : .78 + Math.sin(now / 300) * .18;
    for (const [index, tile] of this.tiles.entries()) {
      const plot = this.plots.get(String(tile.userData.plotId))!;
      tile.scale.y = plot.state === 'grass' ? .4 : 1;
      tile.material = plot.state === 'grass' ? soils.grass : plot.firstWateredAt === null ? soils.tilled : soils.wet;
      if (this.soilStates.get(plot.id) !== plot.state) {
        this.soilStates.set(plot.id, plot.state);
        for (let row = 0; row < 3; row++) {
          this.transform.position.set(plot.x, 0.14, plot.z + (row - 1) * 0.25); this.transform.scale.setScalar(plot.state === 'grass' ? 0 : 1); this.transform.updateMatrix();
          this.ridges.setMatrixAt(index * 3 + row, this.transform.matrix);
        }
        this.ridges.instanceMatrix.needsUpdate = true;
      }
      const stage = cropStage(plot, now), key = `${plot.cropId}:${stage}`;
      let current = this.crops.get(plot.id);
      if (current?.key !== key) {
        if (current) this.root.remove(current.model);
        this.crops.delete(plot.id);
        if (plot.cropId) { const model = createCropModel(plot.cropId, stage); model.position.set(plot.x, 0.13, plot.z); current = { key, model }; this.crops.set(plot.id, current); this.root.add(model); }
      }
      if (current && !this.reducedMotion.matches && Math.hypot(viewer.x - plot.x, viewer.z - plot.z) < 12) current.model.rotation.z = Math.sin(now / 900 + plot.x) * 0.025;
      const sparkle = current?.model.getObjectByName('harvest-sparkle');
      if (sparkle && !this.reducedMotion.matches) { sparkle.rotation.y = now / 700; sparkle.scale.setScalar(0.8 + Math.sin(now / 500 + plot.x) * 0.25); }
    }
    for (const effect of this.effects) { effect.mesh.visible = now < effect.until; if (effect.mesh.visible) effect.mesh.position.y = 1 - (now - effect.started) / 750; }
  }
}
