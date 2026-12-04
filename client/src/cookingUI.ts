import { BURN_WINDOW, COOKING_DURATION, COOK_TIMES, FOOD_LABELS, FOODS, cookingLevel, stationStatus,
  type Food, type CookingAction, type CookingRequest, type CookingResponse, type CookingState } from '../../shared/cooking';

const FOOD_ART: Record<Food, string> = {
  burger: '<path fill="#e8ae58" d="M8 26a24 22 0 0148 0z"/><path stroke="#fff0c9" stroke-width="3" d="M22 15h3m12-3h3m7 7h3"/><rect x="7" y="29" width="50" height="8" rx="4" fill="#487b43"/><path fill="#f5d56c" d="M9 36h46L43 46z"/><rect x="8" y="40" width="48" height="9" rx="4" fill="#70472e"/><path fill="#e8ae58" d="M8 51h48v4a8 8 0 01-8 8H16a8 8 0 01-8-8z"/>',
  fries: '<path stroke="#e9ba50" stroke-width="7" d="M19 9l2 31m12-34v34m12-30l-2 30m11-22l-4 26"/><path fill="#d36649" d="M12 29h44l-6 33H18z"/><path stroke="#fff0c9" stroke-width="3" fill="none" d="M25 40v12h14V40"/>',
  drink: '<path fill="#e9f3e5" stroke="#396e70" stroke-width="2" d="M14 22h38l-5 40H19z"/><path stroke="#d36649" stroke-width="4" fill="none" d="M33 37l6-28h13"/><path fill="#60b2b7" d="M17 32h32l-3 26H21z"/><path stroke="#fff" stroke-width="3" d="M25 38l-1 13"/>',
};
function art(content: string, className: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 64 72'); svg.setAttribute('aria-hidden', 'true'); svg.classList.add(className);
  svg.innerHTML = content;
  return svg;
}
function creature(index: number): SVGSVGElement {
  const bodies = [
    '<path fill="#d97761" d="M15 44V28a18 18 0 0136 0v16l8 18-10-3-7 8-8-8-8 8-7-8-10 3z"/>',
    '<path fill="#e1b35c" d="M12 37L1 21v31l12-10c10 18 37 17 48-5-11-22-38-23-49 0z"/>',
    '<path stroke="#cc755a" stroke-width="7" fill="none" d="M18 41L6 54m40-13l12 13M17 35L4 20m43 15l13-15"/><ellipse fill="#d78160" cx="32" cy="40" rx="23" ry="18"/>',
    '<path fill="#79adab" d="M10 36a22 27 0 0144 0l-8 5-7-5-7 5-8-5-7 5z"/><path fill="none" stroke="#79adab" stroke-width="5" d="M20 40v20m12-20v25m12-25v20"/>',
  ];
  return art(`${bodies[index % 4]}<circle cx="26" cy="29" r="5" fill="white"/><circle cx="40" cy="29" r="5" fill="white"/><circle cx="27" cy="30" r="2.5" fill="#173f46"/><circle cx="41" cy="30" r="2.5" fill="#173f46"/><path d="M29 42q5 5 10 0" fill="none" stroke="#173f46" stroke-width="2"/>`, 'diner-creature');
}
function button(label: string, action: () => void): HTMLButtonElement {
  const element = document.createElement('button'); element.type = 'button'; element.textContent = label; element.onclick = action; return element;
}
interface CustomerView { root: HTMLButtonElement; portrait: HTMLElement; order: HTMLElement; patience: HTMLProgressElement; label: HTMLElement }
export class CookingUI {
  private readonly dialog = document.createElement('dialog');
  private readonly clock = document.createElement('strong');
  private readonly score = document.createElement('strong');
  private readonly message = document.createElement('p');
  private readonly play = button('Start shift · Enter', () => this.start());
  private readonly board = document.createElement('ol');
  private readonly customerViews: CustomerView[] = [];
  private readonly stationViews = new Map<Food, { root: HTMLButtonElement; label: HTMLElement; progress: HTMLProgressElement }>();
  private readonly trayViews = new Map<Food, HTMLElement>();
  private state: CookingState | null = null;
  private runId = '';
  private sequence = 0;
  private previousFocus: HTMLElement | null = null;
  private pendingTimer = 0;
  private lastStateAt = 0;
  private best = 0;
  private completed = false;
  private expectingStart = false;

  constructor(private readonly send: (request: CookingRequest) => void) {
    this.dialog.className = 'flappy-dialog cooking-dialog';
    this.dialog.setAttribute('aria-labelledby', 'cooking-title');
    const monitor = document.createElement('section'); monitor.className = 'arcade-monitor cooking-monitor';
    const header = document.createElement('header'); header.className = 'arcade-header';
    const title = document.createElement('h2'); title.id = 'cooking-title'; title.textContent = 'Underwater Diner';
    const help = document.createElement('p'); help.textContent = 'Cook, collect, serve. 1–3: stations · Q/W/E: customers · Enter: replay · Esc: close';
    header.append(title, help);
    const scene = document.createElement('section'); scene.className = 'arcade-stage diner-scene'; scene.setAttribute('aria-label', 'Restaurant cooking area');
    const scoreboard = document.createElement('div'); scoreboard.className = 'diner-scoreboard'; scoreboard.append(this.clock, this.score);
    const customers = document.createElement('div'); customers.className = 'diner-customers';
    for (let slot = 0; slot < 3; slot++) {
      const root = button('', () => { const customer = this.state?.customers[slot]; if (customer) this.act({ kind: 'serve', customerId: customer.id }); });
      root.className = 'diner-customer';
      const portrait = document.createElement('div'); const order = document.createElement('div'); order.className = 'diner-order';
      const patience = document.createElement('progress'); patience.max = 1; patience.setAttribute('aria-label', `Customer ${slot + 1} patience`);
      const label = document.createElement('span'); label.className = 'diner-customer-label';
      root.append(portrait, order, patience, label); customers.append(root);
      this.customerViews.push({ root, portrait, order, patience, label });
    }
    const tray = document.createElement('section'); tray.className = 'diner-tray'; tray.setAttribute('aria-label', 'Ready food tray');
    const trayTitle = document.createElement('span'); trayTitle.textContent = 'Ready tray'; tray.append(trayTitle);
    for (const food of FOODS) {
      const item = document.createElement('div'); item.className = 'diner-tray-item';
      const count = document.createElement('span'); item.append(art(FOOD_ART[food], 'diner-food'), count); tray.append(item); this.trayViews.set(food, count);
    }
    const stations = document.createElement('div'); stations.className = 'diner-stations';
    for (const [index, food] of FOODS.entries()) {
      const root = button('', () => this.act({ kind: 'station', food })); root.className = 'diner-station';
      const name = document.createElement('strong'); name.textContent = `${index + 1} · ${food === 'burger' ? 'Grill' : food === 'fries' ? 'Fryer' : 'Drinks'}`;
      const label = document.createElement('span'); const progress = document.createElement('progress'); progress.max = 1;
      progress.setAttribute('aria-label', `${FOOD_LABELS[food]} cooking progress`);
      root.append(name, art(FOOD_ART[food], 'diner-food'), label, progress); stations.append(root);
      this.stationViews.set(food, { root, label, progress });
    }
    const instructions = document.createElement('p'); instructions.className = 'diner-instructions';
    instructions.textContent = 'Tap a station to cook, then collect when ready. Tap a customer to serve their whole order. Burnt food? Tap it to discard.';
    scene.append(scoreboard, customers, tray, stations, instructions);
    const leaderboard = document.createElement('details'); leaderboard.className = 'arcade-leaderboard'; leaderboard.open = !matchMedia('(max-width: 640px)').matches;
    const summary = document.createElement('summary'); summary.textContent = 'Diner leaderboard';
    const reward = document.createElement('p'); reward.textContent = 'Personal best +30 coins · Global record +50 extra';
    leaderboard.append(summary, reward, this.board);
    const footer = document.createElement('footer'); footer.className = 'arcade-footer';
    this.message.className = 'diner-message'; this.message.setAttribute('aria-live', 'polite');
    footer.append(this.play, button('Close · Esc', () => this.close()), this.message);
    const chin = document.createElement('div'); chin.className = 'arcade-monitor-chin'; chin.textContent = 'Mengai'; chin.setAttribute('aria-hidden', 'true');
    monitor.append(header, scene, leaderboard, footer, chin); this.dialog.append(monitor); document.body.append(this.dialog);
    this.dialog.addEventListener('cancel', event => { event.preventDefault(); this.close(); });
    window.addEventListener('keydown', event => {
      if (!this.isOpen) return;
      event.stopImmediatePropagation();
      if (event.key === 'Escape') { event.preventDefault(); this.close(); return; }
      if (event.repeat) return;
      if (event.key === 'Enter' && !this.state) { event.preventDefault(); if (!this.play.disabled) this.start(); return; }
      const index = ['1', '2', '3'].indexOf(event.key);
      const customerIndex = ['q', 'w', 'e'].indexOf(event.key.toLowerCase());
      if (index >= 0) { event.preventDefault(); this.act({ kind: 'station', food: FOODS[index] }); }
      else if (customerIndex >= 0) { event.preventDefault(); this.customerViews[customerIndex].root.click(); }
    }, true);
    window.addEventListener('cooking:response', event => this.receive((event as CustomEvent<CookingResponse>).detail));
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.isOpen) this.close(); });
    window.addEventListener('blur', () => { if (this.state) this.close(); });
    window.setInterval(() => {
      if (!this.isOpen) return;
      if (this.state && performance.now() - this.lastStateAt > 8000) { this.state = null; this.play.disabled = false; this.message.textContent = 'Connection interrupted. Reopen the computer to refresh your saved result.'; this.send({ type: 'cooking:cancel' }); this.render(); }
      else if (!this.state && !this.play.disabled) this.send({ type: 'cooking:open' });
    }, 4000);
    this.render();
  }
  get isOpen(): boolean { return this.dialog.open; }
  open(): void {
    if (this.isOpen) return;
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.state = null; this.runId = ''; this.expectingStart = false; this.completed = false; this.message.textContent = 'Loading diner records…'; this.play.disabled = true;
    this.dialog.showModal(); this.send({ type: 'cooking:open' }); this.wait(); this.render();
  }
  close(): void {
    window.clearTimeout(this.pendingTimer); this.state = null; this.runId = ''; this.expectingStart = false; this.send({ type: 'cooking:cancel' });
    this.dialog.close(); this.previousFocus?.focus();
  }
  private wait(): void {
    window.clearTimeout(this.pendingTimer);
    this.pendingTimer = window.setTimeout(() => { if (this.isOpen) { this.state = null; this.play.disabled = false; this.message.textContent = 'No response from the kitchen. Reopen the computer and try again.'; this.render(); } }, 10000);
  }
  private start(): void {
    if (this.play.disabled || this.state) return;
    this.completed = false;
    this.expectingStart = true;
    this.play.disabled = true; this.message.textContent = 'Starting your 60-second shift…'; this.sequence = 0; this.runId = '';
    this.send({ type: 'cooking:start' }); this.wait();
  }
  private act(action: CookingAction): void {
    if (!this.state || this.state.ended) return;
    this.message.textContent = 'Keep an eye on food and customer patience.';
    this.send({ type: 'cooking:action', runId: this.runId, sequence: ++this.sequence, action });
  }
  private receive(message: CookingResponse): void {
    if (!this.isOpen) return;
    if (message.type === 'cooking:result' && (!this.runId || this.runId !== message.runId)) return;
    if (message.type === 'cooking:error') {
      this.message.textContent = message.message;
      if (!message.runId) { this.state = null; this.play.disabled = false; window.clearTimeout(this.pendingTimer); this.render(); }
      return;
    }
    window.clearTimeout(this.pendingTimer);
    if (message.type === 'cooking:state') {
      if ((!this.state && !this.expectingStart) || (this.runId && this.runId !== message.runId)) return;
      this.expectingStart = false;
      if (!this.state) this.message.textContent = 'Your shift is running. Cook, collect, and serve!';
      this.runId = message.runId; this.state = message.state; this.lastStateAt = performance.now(); this.play.disabled = true; this.render(); return;
    }
    this.best = message.best;
    this.board.replaceChildren();
    for (const entry of message.entries) {
      const row = document.createElement('li'); row.textContent = `${entry.name} · ${entry.room}: ${entry.score}`; this.board.append(row);
    }
    if (!message.entries.length) { const row = document.createElement('li'); row.textContent = 'No diner records yet.'; this.board.append(row); }
    if (message.type === 'cooking:result') {
      if (this.runId && this.runId !== message.runId) return;
      this.state = null; this.completed = true; this.play.textContent = 'Play again · Enter';
      this.clock.textContent = 'Shift complete'; this.score.textContent = `Score ${message.state.score}`;
      this.message.textContent = `Served ${message.state.served} · Missed ${message.state.missed} · Best ${message.best} · Earned ${message.coins} coins`;
    } else if (!this.state && !this.completed) this.message.textContent = `Best ${this.best} · Complete a 60-second shift to set a record.`;
    this.play.disabled = false;
    if (!this.state && !this.completed && message.type !== 'cooking:result') this.render();
    if (message.type === 'cooking:result') this.disableActions();
  }
  private disableActions(): void {
    for (const view of this.customerViews) view.root.disabled = true;
    for (const view of this.stationViews.values()) view.root.disabled = true;
  }
  private render(): void {
    const state = this.state;
    this.clock.textContent = `${state ? Math.ceil((COOKING_DURATION - state.elapsed) / 1000) : 60}s · Level ${cookingLevel(state?.elapsed ?? 0)}`;
    this.score.textContent = `Score ${state?.score ?? 0}`;
    for (const [slot, view] of this.customerViews.entries()) {
      const customer = state?.customers[slot];
      view.root.disabled = !customer;
      view.root.setAttribute('aria-label', customer ? `Serve customer ${slot + 1}: ${customer.orders.map(food => FOOD_LABELS[food]).join(', ')}. Shortcut ${['Q', 'W', 'E'][slot]}` : `Customer slot ${slot + 1} empty`);
      const portraitId = String(customer?.id ?? 0);
      if (view.portrait.dataset.customer !== portraitId) {
        view.portrait.replaceChildren(); view.order.replaceChildren(); view.portrait.dataset.customer = portraitId;
        if (customer) { view.portrait.append(creature(customer.character)); for (const food of customer.orders) view.order.append(art(FOOD_ART[food], 'diner-order-food')); }
      }
      view.patience.hidden = !customer;
      if (customer && state) {
        const patience = (customer.leavesAt - state.elapsed) / (customer.leavesAt - customer.arrivedAt);
        view.patience.value = patience; view.root.dataset.urgent = String(patience <= 0.5);
        view.label.textContent = `${['Q', 'W', 'E'][slot]} · Serve · ${Math.ceil((customer.leavesAt - state.elapsed) / 1000)}s`;
      } else view.label.textContent = 'Next customer soon';
    }
    for (const food of FOODS) {
      this.trayViews.get(food)!.textContent = `${FOOD_LABELS[food]} ${state?.tray[food] ?? 0}/2`;
      const view = this.stationViews.get(food)!; view.root.disabled = !state || state.ended;
      const status = state ? stationStatus(state, food) : 'idle'; view.root.dataset.status = status;
      const started = state?.stations[food];
      const age = started == null || !state ? 0 : state.elapsed - started;
      view.progress.value = status === 'cooking' ? age / COOK_TIMES[food] : status === 'ready' ? 1 : 0;
      view.label.textContent = status === 'idle' ? 'Tap to cook' : status === 'cooking' ? `Cooking ${Math.ceil((COOK_TIMES[food] - age) / 1000)}s`
        : status === 'burnt' ? 'Burnt · Tap to discard' : food === 'drink' ? 'Ready · Collect' : `Ready · Collect! ${Math.ceil((COOK_TIMES[food] + BURN_WINDOW - age) / 1000)}s`;
      view.root.setAttribute('aria-label', `${FOOD_LABELS[food]}: ${view.label.textContent}`);
    }
  }
}
