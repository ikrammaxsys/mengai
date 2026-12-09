import { labelOverlaps, type LabelBounds } from './farmPresentation';
import * as THREE from 'three';
import { CROPS } from '../../shared/cropConfig';
import type { FarmPlot } from '../../shared/farmingTypes';

interface PlotLabel {
  root: HTMLDivElement;
  icon: HTMLSpanElement;
  owner: HTMLSpanElement;
  timer: HTMLSpanElement;
}

/** Screen-space labels above planted tiles; countdowns use synchronized server time. */
export class FarmPlotLabels {
  private readonly host = document.createElement('div');
  private readonly labels = new Map<string, PlotLabel>();
  private readonly point = new THREE.Vector3();

  constructor(container: HTMLElement) {
    this.host.className = 'farm-crop-labels';
    container.append(this.host);
  }

  clear(): void { this.labels.clear(); this.host.replaceChildren(); }

  render(plots: Iterable<FarmPlot>, camera: THREE.Camera, now: number, viewer: { x: number; z: number }, selected: string | null = null): void {
    const active = new Set<string>();
    const occupied: LabelBounds[] = [];
    const sorted = [...plots].sort((a, b) => Number(b.id === selected) - Number(a.id === selected) || Math.hypot(viewer.x - a.x, viewer.z - a.z) - Math.hypot(viewer.x - b.x, viewer.z - b.z));
    for (const plot of sorted) {
      if (plot.state !== 'planted' || !plot.cropId) continue;
      active.add(plot.id);
      let label = this.labels.get(plot.id);
      if (!label) {
        const root = document.createElement('div'); root.className = 'farm-crop-label';
        const icon = document.createElement('span'); icon.className = 'farm-crop-label-icon';
        const owner = document.createElement('span'); owner.className = 'farm-crop-label-owner';
        const timer = document.createElement('span'); timer.className = 'farm-crop-label-timer';
        root.append(icon, owner, timer); this.host.append(root);
        label = { root, icon, owner, timer }; this.labels.set(plot.id, label);
      }
      this.point.set(plot.x, 1.45, plot.z).project(camera);
      const distance = Math.hypot(viewer.x - plot.x, viewer.z - plot.z);
      const visible = distance <= 18
        && this.point.z > -1 && this.point.z < 1 && Math.abs(this.point.x) < 1 && Math.abs(this.point.y) < 1;
      label.root.hidden = !visible;
      if (!visible) continue;

      const crop = CROPS.find(value => value.id === plot.cropId);
      const ownerName = plot.ownerName ?? 'Farmer';
      const readyAt = plot.harvestReadyAt;
      const needsWater = plot.firstWateredAt === null || readyAt === null;
      const seconds = readyAt === null ? 0 : Math.max(0, Math.ceil((readyAt - now) / 1000));
      const ready = !needsWater && seconds === 0;
      const text = needsWater ? '💧' : ready ? '🧺' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      const description = needsWater ? 'Needs water' : ready ? 'Ready to harvest' : text;
      const full = distance < 7 || plot.id === selected;
      const icon = needsWater ? '💧' : ready ? '🧺' : crop?.icon ?? '🌱';
      label.root.classList.toggle('is-compact', !full);
      label.root.classList.toggle('is-selected', plot.id === selected);
      label.root.style.opacity = String(plot.id === selected ? 1 : Math.max(.35, 1 - distance / 25));
      const x = (this.point.x + 1) * innerWidth / 2, y = (1 - this.point.y) * innerHeight / 2;
      const width = full ? 76 : 26, height = full ? 28 : 26;
      const bounds = { left: x - width / 2, top: y - height, width, height };
      if (occupied.some(other => labelOverlaps(bounds, other))) { label.root.hidden = true; continue; }
      occupied.push(bounds);
      if (label.icon.textContent !== icon) label.icon.textContent = icon;
      if (label.owner.textContent !== ownerName) label.owner.textContent = ownerName;
      if (label.timer.textContent !== text) label.timer.textContent = text;
      label.root.classList.toggle('is-ready', ready);
      label.root.classList.toggle('needs-water', needsWater);
      label.root.title = `${crop?.name ?? plot.cropId} · ${ownerName} · ${description}`;
      label.timer.setAttribute('aria-label', description);
      label.root.style.left = `${(this.point.x + 1) * innerWidth / 2}px`;
      label.root.style.top = `${(1 - this.point.y) * innerHeight / 2}px`;
    }
    for (const [id, label] of this.labels) if (!active.has(id)) { label.root.remove(); this.labels.delete(id); }
  }
}
