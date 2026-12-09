import * as THREE from 'three';
import { farmActionPresentation } from './farmPresentation';
import { LivestockUi, type LivestockModal } from './livestockUi';
import { LIVESTOCK_RULES } from '../../shared/livestockConfig';
import type { LivestockAnimal } from '../../shared/livestockTypes';
import { CROPS, FARMING_RULES } from '../../shared/cropConfig';
import { FARM_STATIONS, newFarmingPlayer } from '../../shared/farmingConfig';
import { cropLimit, cropProgress, farmingLevel, farmingThreshold } from '../../shared/farmingProgression';
import type { FarmAction, FarmPlot, FarmRequest, FarmingState } from '../../shared/farmingTypes';
import { farmShopPreview } from './farmShopPreviews';

const shopIcons: Record<string, string> = {
  coin: '<circle cx="12" cy="12" r="9"/><path d="M15 8h-4a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4H9m3-10v12"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  sprout: '<path d="M12 21V11C4 12 2 7 3 3c7 0 10 4 9 8 0-7 5-9 10-8 0 6-4 10-10 8M7 21h10"/>',
  box: '<path d="m3 7 9-4 9 4v11l-9 4-9-4Zm0 0 9 4 9-4M12 11v11M7 5l10 4"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V6a4 4 0 0 1 8 0v4m-4 4v3"/>',
  hoe: '<path d="M5 21 16 5M10 3l10 6-3 4-10-6Z"/>',
  water: '<path d="M7 8h10v12H5V8Zm10 3 5-5v5l-5 5M7 8V5a3 3 0 0 1 6 0v3"/>',
  basket: '<path d="m3 10 3 11h12l3-11ZM7 10l5-8 5 8M9 14v4m6-4v4"/>',
  backpack: '<rect x="5" y="6" width="14" height="16" rx="4"/><path d="M9 6V4a3 3 0 0 1 6 0v2M5 13h14M9 16v3m6-3v3"/>',
  animal: '<path d="M5 7 2 3l6 1m11 3 3-4-6 1M5 7v9a7 6 0 0 0 14 0V7Z"/><ellipse cx="12" cy="17" rx="5" ry="3"/><path d="M8 9v2m8-2v2m-6 5v1m4-1v1"/>',
  book: '<path d="M4 3h14a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2Zm0 14h16M8 3v14m4-4V7m0 3 4-3"/>',
  stall: '<path d="M3 10h18L19 3H5Zm2 0v11h14V10M3 16h18M8 3l-1 7m9-7 1 7"/>',
};
function shopIcon(name: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round'); svg.innerHTML = shopIcons[name] ?? shopIcons.sprout;
  return svg;
}
const shopNumber = (value: number): string => value.toLocaleString('en-US');

export type FarmTool = 'hoe' | 'seeds' | 'water' | 'harvest';
function button(label: string, action: () => void): HTMLButtonElement {
  const result = document.createElement('button'); result.type = 'button'; result.textContent = label; result.addEventListener('click', action); return result;
}
function line(parent: HTMLElement, text: string, tag = 'p'): HTMLElement { const node = document.createElement(tag); node.textContent = text; parent.append(node); return node; }
export class FarmingUi {
  readonly livestock: LivestockUi;
  tool: FarmTool = 'hoe';
  seed = 'wheat';
  selected: string | null = null;
  selectionPinnedUntil = 0;
  readonly root = document.createElement('div');
  private readonly stats = document.createElement('div');
  private readonly wallet = document.createElement('div');
  private readonly info = document.createElement('div');
  private readonly cropInfo = document.createElement('div');
  private readonly cropPoint = new THREE.Vector3();
  private readonly xpBar = document.createElement('div');
  private readonly xpTitle = document.createElement('strong');
  private readonly xpDetail = document.createElement('small');
  private readonly hotbar = document.createElement('div');
  private readonly catalog = document.createElement('details');
  private readonly catalogBody = document.createElement('div');
  private readonly dialog = document.createElement('div');
  private readonly toast = document.createElement('div');
  private readonly tools: HTMLButtonElement[] = [];
  private state: FarmingState = { plots: [], player: newFarmingPlayer(), playerKey: '', coins: 0, serverTime: 0 };
  private tab = 'All Crops';
  private modal: 'seeds' | 'market' | 'picker' | LivestockModal | null = null;
  private quantity = 1;
  private shopFilter = 'all';
  private shopSearch = '';
  private shopSort = 'level';
  private shopGrid = document.createElement('div');
  private shopFooter = document.createElement('footer');
  private shopOpener: HTMLElement | null = null;
  private now = 0;
  private pose = { x: 0, z: 15 };
  private refreshAt = 0;
  private livestockSignature = '';
  private toastUntil = 0;
  private readonly ready = new Set<string>();
  private readonly requestSession = Math.random().toString(36).slice(2);
  private requestSequence = 0;
  private hasProgress = false;
  constructor(host: HTMLElement, private readonly send: (request: FarmRequest) => void, private readonly openBackpack: () => void, private readonly sound: (action: string) => void = () => {}) {
    this.livestock = new LivestockUi(request => this.action(request.type, request), mode => { this.modal = mode; this.renderModal(); });
    this.livestock.state = this.state;

    this.root.className = 'farming-ui'; this.stats.className = 'farming-stats'; this.wallet.className = 'farming-wallet'; this.info.className = 'farming-info';
    this.hotbar.className = 'farming-hotbar'; this.dialog.className = 'farming-dialog hidden'; this.toast.className = 'farming-toast hidden';
    this.toast.setAttribute('role', 'status');
    this.dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.stopPropagation(); this.close(); return; }
      if (this.modal === 'picker' && !event.altKey && !event.ctrlKey && !event.metaKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault(); event.stopPropagation();
        const choices = Array.from(this.dialog.querySelectorAll<HTMLButtonElement>('.farm-seed-choice:not(:disabled)'));
        if (!choices.length) return;
        const current = choices.findIndex(choice => choice === document.activeElement);
        const next = current < 0 ? (event.key === 'ArrowRight' ? 0 : choices.length - 1) : (current + (event.key === 'ArrowRight' ? 1 : -1) + choices.length) % choices.length;
        choices[next].focus({ preventScroll: true });
        choices[next].scrollIntoView({ block: 'nearest', inline: 'nearest' });
        return;
      }
      if (this.modal === 'picker' && event.key === 'Enter' && event.target instanceof HTMLButtonElement && event.target.classList.contains('farm-seed-choice')) {
        event.preventDefault(); event.stopPropagation();
        if (!event.repeat) event.target.click();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = Array.from(this.dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, [tabindex="0"]'));
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    });
    ['Seeds', 'Backpack', 'Livestock'].forEach((label, i) => {
      const b = button('', () => this.key(String(i + 1)));
      const key = document.createElement('kbd'); key.textContent = String(i + 1);
      const name = document.createElement('span'); name.className = 'farm-shortcut-name'; name.textContent = label;
      b.append(key, shopIcon(['sprout', 'backpack', 'animal'][i]), name); b.title = ['Change selected seed', 'Open Backpack', 'Open My Livestock'][i];
      this.tools.push(b); this.hotbar.append(b);
    });
    const summary = document.createElement('summary'); summary.append(shopIcon('book'), document.createTextNode('Plant Catalog'));
    this.catalog.append(summary);
    this.cropInfo.className = 'farm-selected-crop'; this.cropInfo.hidden = true;
    this.xpBar.className = 'farm-xp-fill'; const track = document.createElement('div'); track.className = 'farm-xp-track'; track.append(this.xpBar);
    this.stats.append(this.xpTitle, track, this.xpDetail);
    const help = document.createElement('details'); help.className = 'farm-help';
    const helpTitle = document.createElement('summary'); helpTitle.textContent = 'ⓘ Farming Controls'; help.append(helpTitle);
    for (const text of ['E · Next Action', '1 · Change Seed', '2 · Backpack', '3 · My Livestock', 'Esc · Close Panel']) line(help, text);
    this.root.append(help);
    const tabs = document.createElement('nav'); for (const name of ['All Crops', 'My Crops', 'Ready', 'Needs Water']) tabs.append(button(name, () => { this.tab = name; this.renderCatalog(); }));
    this.catalog.className = 'farming-catalog'; this.catalog.append(tabs, this.catalogBody);
    this.root.append(this.stats, this.wallet, this.info, this.hotbar, this.catalog, this.cropInfo, this.dialog, this.toast); host.append(this.root);
    this.renderHotbar();
  }
  receive(message: Record<string, unknown>): void {
    if ((message.type === 'farmLivestockSnapshot' || message.type === 'farmPlotSnapshot') && Array.isArray(message.animals)) this.livestock.animals = message.animals as LivestockAnimal[];
    if (message.type === 'farmLivestockAnimation') { this.sound('harvest'); }
    if (message.type === 'farmLivestockSnapshot' && this.modal) this.renderModal();
    if (message.type === 'farmPlotSnapshot' || message.type === 'farmPlayerProgress') {
      const oldLevel = farmingLevel(this.state.player.xp);
      this.state = { ...this.state, ...message, plots: Array.isArray(message.plots) ? message.plots : this.state.plots } as unknown as FarmingState;
      if (this.hasProgress && farmingLevel(this.state.player.xp) > oldLevel) {
        const level = farmingLevel(this.state.player.xp);
        this.sound('level');
        this.celebrate();
        this.notify(`🌟 Farming level ${level}! ${CROPS.filter(c => c.requiredLevel === level).map(c => c.name).join(', ') || 'Keep growing!'} 🌿`);
      }
      this.livestock.state = this.state;
      this.hasProgress = true;
      if (this.modal) this.renderModal(); this.renderCatalog();
    }
    if (message.type === 'farmActionResult' || message.type === 'farmNotification') {
      this.notify(String(message.message ?? ''));
      if (message.ok && String(message.message).startsWith('Sold')) this.sound('coins');
    }
  }
  notify(text: string): void { this.toast.textContent = text; this.toast.classList.remove('hidden'); this.toastUntil = performance.now() + 4500; }
  private celebrate(): void {
    const leaves = document.createElement('div'); leaves.className = 'farming-celebration'; leaves.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 12; i++) { const leaf = document.createElement('span'); leaf.textContent = i % 2 ? '🌿' : '✦'; leaf.style.left = `${35 + i * 2.5}%`; leaf.style.animationDelay = `${i % 4 * 0.06}s`; leaves.append(leaf); }
    this.root.append(leaves); window.setTimeout(() => leaves.remove(), 1600);
  }
  key(key: string): boolean {
    const index = Number(key) - 1;
    if (index >= 0 && index < 5 && Number.isInteger(index)) {
      if (index === 0) {
        this.tool = 'seeds';
        if (this.modal === 'picker') this.close();
        else if (!this.modal) { this.modal = 'picker'; this.renderModal(); }
        this.renderHotbar();
        return true;
      }
      if (this.modal === 'picker') this.close();
      if (index === 1) this.openBackpack();
      else if (index === 2) { this.modal = 'livestock'; this.renderModal(); }
      return true;
    }
    return false;
  }
  close(): void { this.modal = null; this.dialog.classList.add('hidden'); this.catalog.open = false; this.shopOpener?.focus(); this.shopOpener = null; this.renderHotbar(); }
  get isModalOpen(): boolean { return this.modal !== null; }
  private renderHotbar(): void {
    this.tools.forEach(b => { b.classList.remove('selected'); b.setAttribute('aria-pressed', 'false'); });
    const crop = CROPS.find(c => c.id === this.seed), owned = this.state.player.seeds[this.seed] ?? 0;
    const name = this.tools[0].querySelector('.farm-shortcut-name')!;
    name.replaceChildren(); const label = document.createElement('strong'); label.textContent = 'Seeds';
    const detail = document.createElement('small'); detail.textContent = `${crop?.name ?? 'Seed'} × ${owned} ▾`; name.append(label, detail);
    const image = this.tools[0].querySelector('img') ?? document.createElement('img');
    const preview = farmShopPreview(this.seed, true);
    if (preview) { if (image.getAttribute('src') !== preview) image.src = preview; image.alt = ''; if (!image.parentElement) { this.tools[0].querySelector('svg')?.remove(); this.tools[0].insertBefore(image, name); } }
    this.tools[0].classList.toggle('selected', this.modal === 'picker');
    this.tools[2].classList.toggle('selected', this.modal === 'livestock');
    this.tools[0].setAttribute('aria-pressed', String(this.modal === 'picker'));
    this.tools[2].setAttribute('aria-pressed', String(this.modal === 'livestock'));
    this.tools[0].title = `${crop?.name ?? 'Selected'} seeds: ${owned} owned. Press 1 or tap to change seed.`;
    this.tools[0].setAttribute('aria-label', `Change seed: ${crop?.name ?? this.seed}, ${owned} owned`);
    this.tools[0].setAttribute('aria-haspopup', 'dialog');
    this.tools[0].setAttribute('aria-expanded', String(this.modal === 'picker'));
  }
  private action(type: FarmAction, extra: Partial<FarmRequest> = {}): void {
    this.send({ type, requestId: `${this.requestSession}-${++this.requestSequence}`, ...extra });
  }
  private nearbyStation(): 'seeds' | 'market' | null {
    for (const name of ['seeds', 'market'] as const) if (Math.hypot(this.pose.x - FARM_STATIONS[name].x, this.pose.z - FARM_STATIONS[name].z) <= FARMING_RULES.interactionDistance) return name;
    return null;
  }
  interact(): void {
    if (this.modal) return;
    if (Math.hypot(this.pose.x - LIVESTOCK_RULES.shop.x, this.pose.z - LIVESTOCK_RULES.shop.z) <= FARMING_RULES.interactionDistance) { this.modal = 'animals'; this.renderModal(); return; }
    const animal = this.livestock.nearest();
    if (animal) {
      if (animal.ownerPlayerKey === this.state.playerKey && animal.productionReadyAt !== null && this.now >= animal.productionReadyAt) this.livestock.collect(animal);
      return;
    }
    const station = this.nearbyStation();
    if (station) { this.modal = station; this.shopFilter = 'all'; this.shopSearch = ''; this.shopSort = 'level'; this.renderModal(); return; }
    if (!this.selected) { this.notify('Choose a tile or walk to a farm stall.'); return; }
    const plot = this.state.plots.find(candidate => candidate.id === this.selected);
    if (!plot || Math.hypot(this.pose.x - plot.x, this.pose.z - plot.z) > FARMING_RULES.interactionDistance) { this.notify('Move closer to the selected tile.'); return; }
    if (plot.state === 'grass') this.action('farmTill', { plotId: plot.id });
    else if (!plot.cropId) {
      if ((this.state.player.seeds[this.seed] ?? 0) <= 0) { this.modal = 'picker'; this.renderModal(); return; }
      this.action('farmPlant', { plotId: plot.id, cropId: this.seed });
    } else if (plot.firstWateredAt === null) this.action('farmWater', { plotId: plot.id });
    else if (cropProgress(plot, this.now) >= 1 && plot.ownerPlayerKey === this.state.playerKey) this.action('farmHarvest', { plotId: plot.id });
    else if (cropProgress(plot, this.now) < 1 && plot.ownerPlayerKey !== this.state.playerKey && plot.firstWateredBy !== this.state.playerKey && !plot.helpers.some(helper => helper.playerKey === this.state.playerKey) && plot.helpers.length < FARMING_RULES.maxHelpers) this.action('farmWater', { plotId: plot.id });
  }
  selectionColor(plot: FarmPlot | undefined): string {
    return farmActionPresentation(plot, this.state, this.seed, this.pose, this.now).color;
  }
  anchorCrop(camera: THREE.Camera): void {
    const plot = this.state.plots.find(p => p.id === this.selected);
    if (!plot?.cropId) { this.cropInfo.hidden = true; return; }
    this.cropPoint.set(plot.x, 1.15, plot.z).project(camera);
    this.cropInfo.hidden = this.cropPoint.z < -1 || this.cropPoint.z > 1 || Math.abs(this.cropPoint.x) > 1 || Math.abs(this.cropPoint.y) > 1;
    const x = (this.cropPoint.x + 1) * innerWidth / 2, y = (1 - this.cropPoint.y) * innerHeight / 2;
    this.cropInfo.style.left = `${Math.max(12, Math.min(innerWidth - 244, x + 28))}px`;
    this.cropInfo.style.top = `${Math.max(150, Math.min(innerHeight - 275, y - 170))}px`;
  }
  update(plots: FarmPlot[], pose: { x: number; z: number }, now: number): void {
    this.state.plots = plots; this.pose = pose; this.now = now;
    this.livestock.pose = pose; this.livestock.now = now; this.livestock.tick(this.dialog);
    if (performance.now() > this.toastUntil) this.toast.classList.add('hidden');
    for (const plot of plots) if (plot.ownerPlayerKey === this.state.playerKey && cropProgress(plot, now) === 1 && !this.ready.has(plot.id + ':' + plot.plantedAt)) {
      this.ready.add(plot.id + ':' + plot.plantedAt); this.notify(`✨ Your ${plot.cropId} is ready to harvest!`);
    }
    if (now < this.refreshAt) return; this.refreshAt = now + 500;
    const signature = this.livestock.signature();
    if (this.modal === 'livestock' && signature !== this.livestockSignature) this.renderModal();
    this.livestockSignature = signature;
    const level = farmingLevel(this.state.player.xp), base = farmingThreshold(level), next = farmingThreshold(level + 1);
    const mine = plots.filter(p => p.ownerPlayerKey === this.state.playerKey);
    this.xpTitle.textContent = `Farming Lv. ${level} · ${shopNumber(this.state.player.xp)} / ${shopNumber(next)} XP`;
    this.xpBar.style.width = `${Math.min(100, (this.state.player.xp - base) / (next - base) * 100)}%`;
    this.xpBar.parentElement!.setAttribute('role', 'progressbar');
    this.xpBar.parentElement!.setAttribute('aria-label', 'Farming experience');
    this.xpBar.parentElement!.setAttribute('aria-valuenow', String(this.state.player.xp - base));
    this.xpBar.parentElement!.setAttribute('aria-valuemax', String(next - base));
    this.xpDetail.textContent = `${CROPS.filter(c => c.requiredLevel <= level).length} / ${CROPS.length} crops unlocked · ${shopNumber(this.state.player.harvested)} harvested`;
    this.wallet.replaceChildren();
    const ready = mine.filter(p => p.cropId && cropProgress(p, now) === 1).length, active = mine.filter(p => p.cropId).length;
    for (const [icon, value, className] of [['coin', shopNumber(this.state.coins), 'coin'], ['sprout', `${active} / ${cropLimit(level)} Active`, active >= cropLimit(level) ? 'limit' : ''], ['basket', `${ready} Ready`, ready ? 'ready' : '']]) {
      const card = document.createElement('div'); card.className = `farm-resource ${className}`; card.append(shopIcon(icon), document.createTextNode(value)); this.wallet.append(card);
    }
    const cropOptionsOpen = this.cropInfo.querySelector('details')?.open ?? false;
    const mobileOptionsOpen = this.info.querySelector('details')?.open ?? false;
    this.info.replaceChildren(); this.cropInfo.replaceChildren();
    const station = this.nearbyStation(), plot = plots.find(p => p.id === this.selected);
    const presentation = farmActionPresentation(plot, this.state, this.seed, pose, now);
    const heading = document.createElement('strong'); heading.className = 'farm-action-title';
    heading.append(shopIcon(station ? 'stall' : presentation.icon), document.createTextNode(station ? (station === 'seeds' ? 'Seed Shop' : 'Produce Market') : presentation.title)); this.info.append(heading);
    if (plot?.cropId && !station) {
      const crop = CROPS.find(c => c.id === plot.cropId)!, fraction = cropProgress(plot, now);
      const title = line(this.cropInfo, `${crop.icon} ${crop.name}`, 'strong');
      const badge = line(title, `Lv. ${crop.requiredLevel}`, 'small'); badge.className = 'farm-level-badge';
      line(this.cropInfo, `Owner: ${plot.ownerPlayerKey === this.state.playerKey ? 'You' : plot.ownerName ?? 'Farmer'}`);
      line(this.cropInfo, plot.firstWateredAt === null ? 'Needs Water' : fraction === 1 ? 'Ready to harvest' : `Growing · ${Math.floor(fraction * 100)}%`);
      const bar = document.createElement('progress'); bar.max = 1; bar.value = fraction; this.cropInfo.append(bar);
      const duration = plot.firstWateredAt === null ? 'Water to start growing' : fraction === 1 ? 'Your harvest is ready' : `${this.duration(Math.max(0, plot.harvestReadyAt! - now))} remaining`;
      line(this.cropInfo, duration);
      const helpers = plot.helpers.length;
      const reduction = plot.firstWateredAt !== null && plot.harvestReadyAt !== null ? Math.max(0, Math.min(FARMING_RULES.maxGrowthReduction, 1 - (plot.harvestReadyAt - plot.firstWateredAt) / crop.growthMs)) * 100 : 0;
      line(this.cropInfo, `${helpers} helper${helpers === 1 ? '' : 's'} · −${Math.round(reduction)}% growth duration`);
      const compact = line(this.info, duration); compact.className = 'farm-action-duration';
      const mobile = line(this.info, `Lv. ${crop.requiredLevel} · ${Math.floor(fraction * 100)}% · Owner: ${plot.ownerPlayerKey === this.state.playerKey ? 'You' : plot.ownerName} · ${helpers} helpers · −${Math.round(reduction)}%`); mobile.className = 'farm-mobile-detail';
      if (plot.ownerPlayerKey === this.state.playerKey) {
        const remove = button('Remove crop', () => { if (confirm('Remove this crop? Its seed will not be refunded.')) this.action('farmRemoveCrop', { plotId: plot.id }); });
        remove.disabled = Math.hypot(pose.x - plot.x, pose.z - plot.z) > FARMING_RULES.interactionDistance;
        const more = document.createElement('details'); more.open = cropOptionsOpen; const summary = document.createElement('summary'); summary.textContent = 'Crop options'; more.append(summary, remove); this.cropInfo.append(more);
        const mobileOptions = document.createElement('details'); mobileOptions.className = 'farm-mobile-options'; mobileOptions.open = mobileOptionsOpen;
        const mobileSummary = document.createElement('summary'); mobileSummary.textContent = 'Crop options';
        const mobileRemove = remove.cloneNode(true) as HTMLButtonElement; mobileRemove.addEventListener('click', () => remove.click());
        mobileOptions.append(mobileSummary, mobileRemove); this.info.append(mobileOptions);
      }
    }
    const act = button(station ? 'Open Stall' : presentation.label, () => this.interact());
    act.className = 'farm-context-action'; act.disabled = !station && !presentation.enabled;
    const shortcut = document.createElement('kbd'); shortcut.textContent = 'E'; act.prepend(shortcut); this.info.append(act);
    const mobileOptions = this.info.querySelector('.farm-mobile-options'); if (mobileOptions) this.info.append(mobileOptions);
    if (!station && this.livestock.nearest()) { this.info.replaceChildren(); this.livestock.context(this.info); }
    if (Math.hypot(pose.x - LIVESTOCK_RULES.shop.x, pose.z - LIVESTOCK_RULES.shop.z) <= FARMING_RULES.interactionDistance) { this.info.replaceChildren(); this.info.append(button('E · Animal Shop', () => { this.modal = 'animals'; this.renderModal(); })); }
    this.livestock.direction(this.info);
    this.renderHotbar(); if (this.catalog.open && this.tab !== 'All Crops') this.renderCatalog();
  }
  private duration(ms: number): string { const seconds = Math.ceil(ms / 1000); return `${Math.floor(seconds / 60)}m ${seconds % 60}s`; }
  private renderCatalog(): void {
    this.catalogBody.replaceChildren(); const level = farmingLevel(this.state.player.xp);
    if (this.tab === 'All Crops') for (const crop of CROPS) {
      const row = document.createElement('div'); line(row, `${crop.icon} ${crop.name} · Lv ${crop.requiredLevel}`, 'strong');
      line(row, `${this.duration(crop.growthMs)} · ${crop.seedCost} coins · ${level < crop.requiredLevel ? 'Locked' : 'Unlocked'}`);
      const select = button('Select seed', () => { this.seed = crop.id; this.tool = 'seeds'; this.renderHotbar(); }); select.disabled = level < crop.requiredLevel; row.append(select); this.catalogBody.append(row);
    } else {
      const plots = this.state.plots.filter(p => p.cropId && (this.tab === 'My Crops' ? p.ownerPlayerKey === this.state.playerKey : this.tab === 'Ready' ? p.ownerPlayerKey === this.state.playerKey && cropProgress(p, this.now) === 1 : p.firstWateredAt === null));
      if (!plots.length) line(this.catalogBody, 'No crops in this view yet.');
      for (const plot of plots) this.catalogBody.append(button(`${plot.cropId} · ${plot.ownerName} · ${plot.firstWateredAt === null ? 'Needs water' : this.duration(Math.max(0, plot.harvestReadyAt! - this.now))}`, () => { this.selected = plot.id; this.selectionPinnedUntil = performance.now() + 8000; }));
    }
  }
  inventoryContent(): HTMLElement {
    const content = document.createElement('div'); content.className = 'farming-inventory';
    line(content, 'Farming tools: ⛏ Hoe · 💧 Watering can · 🧺 Harvest basket');
    line(content, 'Seeds', 'h3');
    for (const crop of CROPS) {
      const count = this.state.player.seeds[crop.id] ?? 0;
      const select = button(`${crop.icon} ${crop.name} × ${count} · Lv ${crop.requiredLevel} · ${crop.seedCost} coins`, () => { this.seed = crop.id; this.tool = 'seeds'; this.renderHotbar(); document.querySelector<HTMLButtonElement>('#backpack-close')?.click(); });
      select.disabled = count === 0; content.append(select);
    }
    line(content, 'Harvested crops', 'h3');
    for (const crop of CROPS) line(content, `${crop.icon} ${crop.name} × ${this.state.player.produce[crop.id] ?? 0} · ${crop.salePrice} coins each`);
    this.livestock.inventory(content);
    return content;
  }
  private renderSeedPicker(opening: boolean, focused: string | undefined, scroll: number): void {
    const panel = document.createElement('section'); panel.className = 'farm-shop farm-seed-picker';
    const header = document.createElement('header'); header.className = 'farm-shop-header';
    const title = document.createElement('div'); title.className = 'farm-shop-title';
    line(title, 'Choose a seed', 'h2').id = 'farm-shop-title';
    line(title, 'Pick an owned seed to plant.');
    const close = button('×', () => this.close()); close.className = 'farm-shop-close'; close.dataset.shopFocus = 'close'; close.setAttribute('aria-label', 'Close seed picker');
    header.append(title, close);
    this.shopGrid = document.createElement('div'); this.shopGrid.className = 'farm-shop-grid'; this.shopGrid.tabIndex = 0; this.shopGrid.dataset.shopFocus = 'products'; this.shopGrid.setAttribute('aria-label', 'Owned seeds');
    const ownedCrops = CROPS.filter(crop => (this.state.player.seeds[crop.id] ?? 0) > 0);
    for (const crop of ownedCrops) {
      const owned = this.state.player.seeds[crop.id] ?? 0, selected = crop.id === this.seed;
      const choice = button('', () => {
        this.seed = crop.id; this.tool = 'seeds'; this.close();
        this.notify(`${crop.name} selected. Use E or the Plant seed button on prepared soil.`);
      });
      choice.className = 'farm-seed-choice'; choice.dataset.shopFocus = `seed-${crop.id}`;
      choice.setAttribute('aria-pressed', String(selected)); choice.setAttribute('aria-label', `${crop.name}, ${shopNumber(owned)} seeds owned${selected ? ', selected' : ''}`);
      const art = document.createElement('div'); art.className = 'farm-product-art';
      const preview = farmShopPreview(crop.id, true);
      if (preview) { const image = document.createElement('img'); image.src = preview; image.alt = ''; image.width = 400; image.height = 260; art.append(image); }
      else art.append(shopIcon('sprout'));
      choice.append(art);
      line(choice, crop.name, 'strong'); line(choice, `Owned: ${shopNumber(owned)}`, 'small');
      line(choice, selected ? 'Selected' : 'Select seed', 'small'); this.shopGrid.append(choice);
    }
    if (!ownedCrops.length) line(this.shopGrid, 'No seeds in your backpack. Visit the Seed Shop to buy some.').className = 'farm-shop-empty';
    const footer = document.createElement('footer'); footer.className = 'farm-shop-footer'; line(footer, '← / → choose · Enter select · 1 / Escape close. Then use E to plant on prepared soil.');
    panel.append(header, this.shopGrid, footer); this.dialog.append(panel); this.shopGrid.scrollTop = scroll;
    if (opening) (this.dialog.querySelector<HTMLElement>(`[data-shop-focus="seed-${this.seed}"]`) ?? close).focus({ preventScroll: true });
    else if (focused) (this.dialog.querySelector<HTMLElement>(`[data-shop-focus="${focused}"]`) ?? close).focus({ preventScroll: true });
  }
  private renderModal(): void {
    if (!this.modal) return;
    const opening = this.dialog.classList.contains('hidden');
    const focused = this.dialog.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.shopFocus : undefined;
    const selection = document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'search' ? document.activeElement.selectionStart : null;
    const scroll = this.shopGrid.scrollTop;
    if (opening) this.shopOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.dialog.classList.remove('hidden'); this.dialog.replaceChildren();
    const seeds = this.modal === 'seeds', level = farmingLevel(this.state.player.xp);
    this.dialog.setAttribute('role', 'dialog'); this.dialog.setAttribute('aria-modal', 'true'); this.dialog.setAttribute('aria-labelledby', 'farm-shop-title');
    if (this.modal === 'animals' || this.modal === 'livestock' || this.modal === 'animal-market') { this.dialog.append(this.livestock.render(this.modal, () => this.close())); if (opening) this.dialog.querySelector('button')?.focus(); return; }
    if (this.modal === 'picker') { this.renderSeedPicker(opening, focused, scroll); return; }
    const panel = document.createElement('section'); panel.className = 'farm-shop';
    const header = document.createElement('header'); header.className = 'farm-shop-header';
    const emblem = document.createElement('div'); emblem.className = 'farm-shop-emblem'; emblem.append(shopIcon(seeds ? 'sprout' : 'stall'));
    const title = document.createElement('div'); title.className = 'farm-shop-title';
    line(title, seeds ? 'Seed Shop' : 'Produce Market', 'h2').id = 'farm-shop-title';
    line(title, seeds ? 'Buy seeds and grow your farm.' : 'Sell your harvested crops for coins.');
    const account = document.createElement('div'); account.className = 'farm-shop-account';
    const balance = document.createElement('strong'); balance.className = 'farm-shop-balance'; balance.append(shopIcon('coin'), document.createTextNode(`${shopNumber(this.state.coins)} coins`));
    const badge = line(account, `Farming level ${level}`, 'span'); badge.className = 'farm-shop-level'; account.prepend(balance);
    const base = farmingThreshold(level), next = farmingThreshold(level + 1);
    const xp = document.createElement('progress'); xp.max = next - base; xp.value = this.state.player.xp - base;
    xp.setAttribute('aria-label', `Farming XP: ${this.state.player.xp - base} of ${next - base}`); xp.title = `${shopNumber(this.state.player.xp - base)} / ${shopNumber(next - base)} XP`; account.append(xp);
    const close = button('×', () => this.close()); close.className = 'farm-shop-close'; close.setAttribute('aria-label', 'Close shop'); close.dataset.shopFocus = 'close';
    header.append(emblem, title, account, close);
    const toolbar = document.createElement('div'); toolbar.className = 'farm-shop-toolbar';
    const quantities = document.createElement('div'); quantities.className = 'farm-shop-quantities'; quantities.setAttribute('role', 'group'); quantities.setAttribute('aria-label', 'Transaction quantity');
    line(quantities, 'Quantity', 'strong');
    for (const value of [1, 5, 10]) {
      const choice = button(String(value), () => { this.quantity = value; this.renderModal(); });
      choice.classList.toggle('selected', this.quantity === value); choice.setAttribute('aria-pressed', String(this.quantity === value)); choice.dataset.shopFocus = `quantity-${value}`; quantities.append(choice);
    }
    const customLabel = document.createElement('label'); customLabel.textContent = 'Custom';
    const quantity = document.createElement('input'); quantity.type = 'number'; quantity.min = '1'; quantity.max = String(seeds ? 999 : Number.MAX_SAFE_INTEGER); quantity.step = '1'; quantity.inputMode = 'numeric'; quantity.value = String(this.quantity);
    quantity.setAttribute('aria-label', seeds ? 'Custom quantity, 1 to 999' : 'Custom quantity'); quantity.dataset.shopFocus = 'quantity';
    quantity.addEventListener('input', () => {
      this.quantity = quantity.valueAsNumber;
      quantity.setAttribute('aria-invalid', String(!this.validShopQuantity()));
      quantities.querySelectorAll('button').forEach(b => { const active = Number(b.textContent) === this.quantity; b.classList.toggle('selected', active); b.setAttribute('aria-pressed', String(active)); });
      this.renderShopProducts();
    });
    customLabel.append(quantity); quantities.append(customLabel);
    const search = document.createElement('input'); search.type = 'search'; search.placeholder = 'Find a crop…'; search.value = this.shopSearch; search.setAttribute('aria-label', 'Search crop names'); search.dataset.shopFocus = 'search';
    search.addEventListener('input', () => { this.shopSearch = search.value; this.renderShopProducts(); });
    const sort = document.createElement('select'); sort.setAttribute('aria-label', 'Sort crops'); sort.dataset.shopFocus = 'sort';
    for (const [value, label] of [['level', 'Farming level'], ['price', 'Price: low to high'], ['price-desc', 'Price: high to low'], ['growth', 'Growth duration'], ['owned', 'Owned quantity']]) {
      const option = document.createElement('option'); option.value = value; option.textContent = label; sort.append(option);
    }
    sort.value = this.shopSort; sort.addEventListener('change', () => { this.shopSort = sort.value; this.renderShopProducts(); });
    toolbar.append(quantities, search, sort);
    const filters = document.createElement('nav'); filters.className = 'farm-shop-filters'; filters.setAttribute('aria-label', 'Filter crops');
    const choices = seeds ? [['all', 'All Seeds'], ['available', 'Available'], ['locked', 'Locked'], ['owned', 'Owned']] : [['all', 'All Crops'], ['owned', 'In Stock'], ['empty', 'Out of Stock']];
    for (const [value, label] of choices) {
      const filter = button(label, () => { this.shopFilter = value; this.renderModal(); }); filter.classList.toggle('selected', this.shopFilter === value);
      filter.setAttribute('aria-pressed', String(this.shopFilter === value)); filter.dataset.shopFocus = `filter-${value}`; filters.append(filter);
    }
    this.shopGrid = document.createElement('div'); this.shopGrid.className = 'farm-shop-grid'; this.shopGrid.tabIndex = 0; this.shopGrid.setAttribute('aria-label', 'Crop products'); this.shopGrid.dataset.shopFocus = 'products';
    this.shopFooter = document.createElement('footer'); this.shopFooter.className = 'farm-shop-footer';
    if (!seeds) filters.append(button('Animal Products', () => { this.modal = 'animal-market'; this.renderModal(); }));
    panel.append(header, toolbar, filters, this.shopGrid, this.shopFooter); this.dialog.append(panel); this.renderShopProducts(); this.shopGrid.scrollTop = scroll;
    if (opening) close.focus();
    else if (focused) {
      this.dialog.querySelector<HTMLElement>(`[data-shop-focus="${focused}"]`)?.focus({ preventScroll: true });
      const input = this.dialog.querySelector<HTMLInputElement>('[data-shop-focus="search"]');
      if (focused === 'search' && input && selection !== null) input.setSelectionRange(selection, selection);
    }
  }
  private validShopQuantity(): boolean {
    return Number.isSafeInteger(this.quantity) && this.quantity > 0 && (this.modal !== 'seeds' || this.quantity <= 999);
  }
  private renderShopProducts(): void {
    const seeds = this.modal === 'seeds', level = farmingLevel(this.state.player.xp), valid = this.validShopQuantity();
    const inventory = seeds ? this.state.player.seeds : this.state.player.produce;
    const price = (crop: typeof CROPS[number]): number => seeds ? crop.seedCost : crop.salePrice;
    const crops = CROPS.filter(crop => {
      const owned = inventory[crop.id] ?? 0, unlocked = crop.requiredLevel <= level;
      return crop.name.toLowerCase().includes(this.shopSearch.trim().toLowerCase()) && (this.shopFilter === 'all' || this.shopFilter === 'available' && unlocked || this.shopFilter === 'locked' && !unlocked || this.shopFilter === 'owned' && owned > 0 || this.shopFilter === 'empty' && owned === 0);
    }).sort((a, b) => {
      if (this.shopSort === 'price') return price(a) - price(b);
      if (this.shopSort === 'price-desc') return price(b) - price(a);
      if (this.shopSort === 'growth') return a.growthMs - b.growthMs;
      if (this.shopSort === 'owned') return (inventory[b.id] ?? 0) - (inventory[a.id] ?? 0);
      return a.requiredLevel - b.requiredLevel;
    });
    this.shopGrid.replaceChildren();
    for (const crop of crops) {
      const owned = inventory[crop.id] ?? 0, locked = seeds && level < crop.requiredLevel;
      const card = document.createElement('article'); card.className = `farm-product${locked ? ' is-locked' : ''}${!seeds && !owned ? ' is-empty' : ''}`;
      const art = document.createElement('div'); art.className = 'farm-product-art';
      const preview = farmShopPreview(crop.id, seeds);
      if (preview) { const image = document.createElement('img'); image.src = preview; image.alt = seeds ? `${crop.name} seed bag and mature crop` : `Harvested ${crop.name.toLowerCase()}`; image.width = 400; image.height = 260; art.append(image); }
      else { art.append(shopIcon('sprout')); art.setAttribute('aria-label', crop.name); }
      const badge = line(art, `Lv ${crop.requiredLevel}`, 'span'); badge.className = 'farm-product-level';
      if (locked) { const lock = shopIcon('lock'); lock.classList.add('farm-product-lock'); art.append(lock); }
      card.append(art); line(card, `${crop.name}${seeds ? ' Seed' : ''}`, 'h3');
      const details = document.createElement('dl'); details.className = 'farm-product-details';
      const detail = (icon: string, label: string, value: string, className = '') => { const term = document.createElement('dt'); term.className = className; term.append(shopIcon(icon), document.createTextNode(label)); const description = document.createElement('dd'); description.className = className; description.textContent = value; details.append(term, description); };
      detail('coin', seeds ? 'Per seed' : 'Sell price', `${shopNumber(price(crop))} coins`);
      if (seeds) { detail('clock', 'Growth', this.duration(crop.growthMs)); detail('sprout', 'Harvest value', `${shopNumber(crop.salePrice)} coins`); }
      detail('box', 'Owned', shopNumber(owned), seeds ? 'farm-product-owned' : '');
      if (!seeds) detail('coin', 'Total value', `${shopNumber(owned * crop.salePrice)} coins`);
      card.append(details);
      const actions = document.createElement('div'); actions.className = 'farm-product-actions';
      const total = valid ? price(crop) * this.quantity : 0;
      const status = line(actions, locked ? `Unlock at farming level ${crop.requiredLevel}` : !valid ? (seeds ? 'Enter a quantity from 1–999' : 'Enter a positive whole quantity') : seeds && this.state.coins < total ? 'Not enough coins' : !seeds && !owned ? 'No crops available' : !seeds && owned < this.quantity ? `Only ${shopNumber(owned)} available` : seeds ? `${shopNumber(this.quantity)} seeds for your next harvest` : `Sell ${shopNumber(this.quantity)} from your harvest`, 'span');
      status.className = 'farm-product-status';
      if (seeds) {
        const buy = button(locked ? `Requires Level ${crop.requiredLevel}` : valid ? `Buy ${shopNumber(this.quantity)} · ${shopNumber(total)} coins` : 'Choose quantity', () => this.action('farmBuySeed', { cropId: crop.id, quantity: this.quantity }));
        buy.disabled = locked || !valid || this.state.coins < total; buy.className = 'farm-shop-primary'; buy.dataset.shopFocus = `buy-${crop.id}`;
        if (locked) buy.prepend(shopIcon('lock')); actions.append(buy);
      } else {
        const sell = (count: number | 'all') => {
          const amount = count === 'all' ? this.state.player.produce[crop.id] ?? 0 : count;
          if (confirm(`Sell ${shopNumber(amount)} ${crop.name} for ${shopNumber(amount * crop.salePrice)} coins?`)) this.action('farmSellCrop', { cropId: crop.id, quantity: count });
        };
        const sale = button(valid ? `Sell ${shopNumber(this.quantity)} · ${shopNumber(total)} coins` : 'Choose quantity', () => sell(this.quantity)); sale.disabled = !valid || owned < this.quantity; sale.className = 'farm-shop-primary'; sale.dataset.shopFocus = `sell-${crop.id}`;
        const all = button(`Sell All · ${shopNumber(owned * crop.salePrice)} coins`, () => sell('all')); all.disabled = !owned; all.className = 'farm-shop-secondary'; all.dataset.shopFocus = `all-${crop.id}`; actions.append(sale, all);
      }
      card.append(actions); this.shopGrid.append(card);
    }
    if (!crops.length) { const empty = line(this.shopGrid, 'No crops match this view. Try another filter or crop name.'); empty.className = 'farm-shop-empty'; }
    this.shopFooter.replaceChildren();
    const summary = line(this.shopFooter, valid ? `${crops.length} / ${CROPS.length} crops · Quantity ${shopNumber(this.quantity)}` : seeds ? 'Choose a whole quantity from 1 to 999.' : 'Choose a positive whole quantity.'); summary.setAttribute('role', 'status');
    if (!seeds) {
      const total = CROPS.reduce((sum, crop) => sum + crop.salePrice * (this.state.player.produce[crop.id] ?? 0), 0);
      const all = button(`Sell all produce · ${shopNumber(total)} coins`, () => { if (confirm(`Sell all harvested crops for ${shopNumber(total)} coins?`)) this.action('farmSellCrop', { cropId: 'all', quantity: 'all' }); }); all.disabled = !total; all.className = 'farm-shop-secondary'; all.dataset.shopFocus = 'sell-everything'; this.shopFooter.append(all);
    } else line(this.shopFooter, 'A little seed, a new beginning.', 'span');
  }
}
