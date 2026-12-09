import { ANIMAL_PRODUCTS, LIVESTOCK, LIVESTOCK_RULES, animalHungry, animalStage, livestockLimit } from '../../shared/livestockConfig';
import type { LivestockAnimal } from '../../shared/livestockTypes';
import type { FarmRequest, FarmingState } from '../../shared/farmingTypes';
import { farmingLevel } from '../../shared/farmingProgression';
import { FARMING_RULES } from '../../shared/cropConfig';
import { livestockPreview } from './livestockModels';

function text(parent: HTMLElement, value: string, tag = 'p'): HTMLElement { const n = document.createElement(tag); n.textContent = value; parent.append(n); return n; }
function button(parent: HTMLElement, label: string, action: () => void, disabled = false): HTMLButtonElement {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.disabled = disabled; b.addEventListener('click', action); parent.append(b); return b;
}
function illustratedCard(host: HTMLElement, id: string, name: string, detail: string): HTMLElement {
  const c = document.createElement('article'); c.className = 'farm-product';
  const art = document.createElement('div'); art.className = 'farm-product-art'; const img = document.createElement('img'); img.src = livestockPreview(id); img.alt = name; img.width = 400; img.height = 260; art.append(img); c.append(art);
  text(c, name, 'h3'); text(c, detail); host.append(c); return c;
}
export type LivestockModal = 'animals' | 'livestock' | 'animal-market';
export class LivestockUi {
  animals: LivestockAnimal[] = [];
  positions = new Map<string, { x: number; z: number }>();
  state!: FarmingState;
  now = 0;
  pose = { x: 0, z: 0 };
  located: string | null = null;
  private filter = 'My Animals';
  private quantity = 1;
  signature(): string { return this.animals.map(a => `${a.id}:${animalStage(a, this.now)}:${this.ready(a)}:${animalHungry(a, this.now)}`).join('|'); }
  direction(host: HTMLElement): void {
    const a = this.animals.find(a => a.id === this.located), pos = a && this.positions.get(a.id);
    if (!a || !pos) return; const dx = pos.x - this.pose.x, dz = pos.z - this.pose.z;
    text(host, `Located ${a.name}: ${Math.round(Math.hypot(dx, dz))}m ${Math.abs(dx) > Math.abs(dz) ? dx > 0 ? 'east' : 'west' : dz > 0 ? 'south' : 'north'} · Follow the arrow above your animal.`);
  }
  constructor(private readonly send: (request: Partial<FarmRequest> & Pick<FarmRequest, 'type'>) => void, private readonly open: (mode: LivestockModal) => void) {}
  nearest(): LivestockAnimal | undefined {
    return this.animals.map(a => ({ animal: a, position: this.positions.get(a.id) })).filter(a => a.position && Math.hypot(this.pose.x - a.position.x, this.pose.z - a.position.z) <= FARMING_RULES.interactionDistance).sort((a, b) => Math.hypot(this.pose.x - a.position!.x, this.pose.z - a.position!.z) - Math.hypot(this.pose.x - b.position!.x, this.pose.z - b.position!.z))[0]?.animal;
  }
  collect(a: LivestockAnimal): void { this.send({ type: a.kind === 'chicken' ? 'farmCollectEgg' : 'farmCollectMilk', animalId: a.id }); }
  private ready(a: LivestockAnimal): boolean { return a.productionReadyAt !== null && this.now >= a.productionReadyAt; }
  private status(a: LivestockAnimal): string {
    const config = LIVESTOCK[a.kind], stage = animalStage(a, this.now);
    const end = stage !== 'adult' && a.growthStartedAt !== null ? a.growthStartedAt + config.maturityMs : a.productionReadyAt;
    const remaining = end === null ? 0 : Math.max(0, Math.ceil((end - this.now) / 1000));
    return `${stage} · ${animalHungry(a, this.now) ? 'Needs feeding' : this.ready(a) ? 'Ready to collect ✦' : 'Fed'}${end === null ? '' : ` · ${Math.floor(remaining / 60)}m ${remaining % 60}s`}`;
  }
  context(host: HTMLElement): boolean {
    const a = this.nearest();
    if (!a) return false;
    host.replaceChildren(); text(host, `${LIVESTOCK[a.kind].icon} ${a.name}`, 'strong');
    text(host, `Owner: ${a.ownerName} · ${this.status(a)}`);
    this.actions(host, a); return true;
  }
  private actions(host: HTMLElement, a: LivestockAnimal): void {
    const config = LIVESTOCK[a.kind], own = a.ownerPlayerKey === this.state.playerKey;
    const nearby = this.positions.get(a.id);
    const near = !!nearby && Math.hypot(this.pose.x - nearby.x, this.pose.z - nearby.z) <= FARMING_RULES.interactionDistance;
    if (animalHungry(a, this.now)) {
      for (const feed of [config.feed, ...config.crops]) {
        const count = feed === config.feed ? this.state.player.livestock?.feed[feed] ?? 0 : this.state.player.produce[feed] ?? 0;
        button(host, `Feed ${feed.replaceAll('-', ' ')} (${count})`, () => this.send({ type: 'farmFeedAnimal', animalId: a.id, feedId: feed }), !near || !count);
      }
    }
    button(host, 'Pet', () => this.send({ type: 'farmPetAnimal', animalId: a.id }), !near);
    if (!own) return;
    if (this.ready(a)) button(host, `Collect ${config.product} [E]`, () => this.collect(a), !near);
    button(host, 'Rename', () => { const name = prompt('Animal name (1–32 characters)', a.name); if (name !== null) this.send({ type: 'farmRenameAnimal', animalId: a.id, name }); }, !near);
    if (animalStage(a, this.now) === 'adult' && farmingLevel(this.state.player.xp) >= config.meatLevel) button(host, `Harvest ${config.name}`, () => {
      if (confirm(`Harvest this ${a.kind}? The ${a.kind} will be removed from your livestock and converted into ${a.kind === 'chicken' ? 'Chicken Meat' : 'Cow Meat'}.`)) this.send({ type: 'farmHarvestAnimal', animalId: a.id, confirmed: true });
    }, !near);
  }
  inventory(host: HTMLElement): void {
    text(host, 'Animal Feed', 'h3');
    const feed = document.createElement('div'); feed.className = 'livestock-inventory-grid'; host.append(feed);
    for (const config of Object.values(LIVESTOCK)) illustratedCard(feed, config.feed, `${config.name} Feed`, `Owned ${this.state.player.livestock?.feed[config.feed] ?? 0} · ${config.feedCost} coins each`);
    text(host, 'Animal Products', 'h3');
    const products = document.createElement('div'); products.className = 'livestock-inventory-grid'; host.append(products);
    for (const p of ANIMAL_PRODUCTS) illustratedCard(products, p.id, p.name, `Owned ${this.state.player.livestock?.products[p.id] ?? 0} · ${p.price} coins each`);
  }
  tick(host: HTMLElement): void {
    for (const c of host.querySelectorAll<HTMLElement>('[data-animal-status]')) {
      const a = this.animals.find(a => a.id === c.dataset.animalStatus); if (!a) continue;
      const status = c.querySelector('p'); if (status) status.textContent = `${this.status(a)} · Products: ${LIVESTOCK[a.kind].product}, ${LIVESTOCK[a.kind].meat} · Collected: ${a.totalCollected}`;
      const config = LIVESTOCK[a.kind], adult = animalStage(a, this.now) === 'adult';
      const end = !adult && a.growthStartedAt !== null ? a.growthStartedAt + config.maturityMs : a.productionReadyAt;
      const bar = c.querySelector('progress'); if (bar) bar.value = end === null ? 0 : Math.max(0, Math.min(1, 1 - (end - this.now) / (adult ? config.productionMs : config.maturityMs)));
    }
  }
  render(mode: LivestockModal, close: () => void): HTMLElement {
    const panel = document.createElement('section'); panel.className = 'farm-shop livestock-shop';
    const header = document.createElement('header'); header.className = 'farm-shop-header';
    text(header, mode === 'animals' ? 'Animal Shop' : mode === 'animal-market' ? 'Animal Products' : 'My Livestock', 'h2').id = 'farm-shop-title';
    button(header, 'Close ×', close); panel.append(header);
    const level = farmingLevel(this.state.player.xp), mine = this.animals.filter(a => a.ownerPlayerKey === this.state.playerKey);
    const toolbar = document.createElement('nav'); toolbar.className = 'farm-shop-toolbar';
    text(toolbar, `${this.state.coins} coins · Farming ${level} · Chickens ${mine.filter(a => a.kind === 'chicken').length}/${livestockLimit(level, 'chicken')} · Cows ${mine.filter(a => a.kind === 'cow').length}/${livestockLimit(level, 'cow')}`);
    if (mode === 'livestock') for (const tab of ['My Animals', 'Chickens', 'Cows', 'Ready to Collect', 'Needs Feeding']) button(toolbar, tab, () => { this.filter = tab; this.open(mode); }).classList.toggle('selected', this.filter === tab);
    else {
      for (const count of [1, 5, 10]) button(toolbar, String(count), () => { this.quantity = count; this.open(mode); });
      const label = document.createElement('label'); label.textContent = 'Quantity '; const input = document.createElement('input'); input.type = 'number'; input.min = '1'; input.max = '999'; input.value = String(this.quantity); input.setAttribute('aria-label', 'Livestock transaction quantity');
      input.addEventListener('change', () => { this.quantity = input.valueAsNumber; this.open(mode); }); label.append(input); toolbar.append(label);
    }
    panel.append(toolbar);
    const grid = document.createElement('div'); grid.className = 'farm-shop-grid'; panel.append(grid);
    const card = (id: string, name: string, detail: string): HTMLElement => illustratedCard(grid, id, name, detail);
    const valid = Number.isSafeInteger(this.quantity) && this.quantity > 0 && this.quantity <= 999;
    if (mode === 'animals') for (const kind of ['chicken', 'cow'] as const) {
      const config = LIVESTOCK[kind], count = mine.filter(a => a.kind === kind).length, limit = livestockLimit(level, kind), locked = level < config.level;
      const c = card(kind, `Baby ${config.name}`, `Level ${config.level} · ${config.cost} coins · ${config.maturityMs / 60_000}m maturity · Products: ${config.product}, meat (Lv ${config.meatLevel}) · Owned ${count}/${limit}`);
      button(c, locked ? `Requires Level ${config.level}` : 'Buy animal', () => this.send({ type: 'farmBuyAnimal', kind }), locked || count >= limit || this.state.coins < config.cost);
      const f = card(config.feed, `${config.name} Feed`, `${config.feedCost} coins each · Owned ${this.state.player.livestock?.feed[config.feed] ?? 0} · Alternative crops: ${config.crops.join(', ')}`);
      button(f, valid ? `Buy ${this.quantity} · ${this.quantity * config.feedCost} coins` : 'Choose 1–999 bags', () => this.send({ type: 'farmBuyFeed', kind, quantity: this.quantity }), locked || !valid || this.state.coins < this.quantity * config.feedCost);
    }
    if (mode === 'animal-market') for (const p of ANIMAL_PRODUCTS) {
      const owned = this.state.player.livestock?.products[p.id] ?? 0, c = card(p.id, p.name, `Owned ${owned} · ${p.price} coins each · Total ${owned * p.price} coins`);
      const sell = (quantity: number | 'all') => { const count = quantity === 'all' ? owned : quantity; if (confirm(`Sell ${count} ${p.name} for ${count * p.price} coins?`)) this.send({ type: 'farmSellAnimalProduct', productId: p.id, quantity }); };
      button(c, `Sell ${this.quantity} · ${this.quantity * p.price} coins`, () => sell(this.quantity), !valid || owned < this.quantity);
      button(c, `Sell All · ${owned * p.price} coins`, () => sell('all'), !owned);
    }
    if (mode === 'livestock') {
      const list = mine.filter(a => this.filter === 'My Animals' || this.filter === 'Chickens' && a.kind === 'chicken' || this.filter === 'Cows' && a.kind === 'cow' || this.filter === 'Ready to Collect' && this.ready(a) || this.filter === 'Needs Feeding' && animalHungry(a, this.now));
      for (const a of list) {
        const config = LIVESTOCK[a.kind], c = card(`${a.kind}:${animalStage(a, this.now)}`, a.name, `${this.status(a)} · Products: ${config.product}, ${config.meat} · Collected: ${a.totalCollected}`);
        c.dataset.animalStatus = a.id;
        const end = animalStage(a, this.now) !== 'adult' && a.growthStartedAt !== null ? a.growthStartedAt + config.maturityMs : a.productionReadyAt;
        const bar = document.createElement('progress'); bar.max = 1; bar.value = end === null ? 0 : Math.max(0, Math.min(1, 1 - (end - this.now) / (animalStage(a, this.now) === 'adult' ? config.productionMs : config.maturityMs))); bar.setAttribute('aria-label', `${a.name} cycle progress`); c.append(bar);
        button(c, 'Locate Animal', () => { this.located = a.id; close(); }); this.actions(c, a);
      }
      if (!list.length) text(grid, 'No animals in this view. Visit the Animal Shop to start.');
    }
    const footer = document.createElement('footer'); footer.className = 'farm-shop-footer'; text(footer, 'Feed to start growth or production. Walk close to care for animals.'); panel.append(footer);
    return panel;
  }
}
