import { createFlappyState, stepFlappy, flappyDifficulty, type FlappyRequest, type FlappyResponse, type FlappyState } from '../../shared/flappyBird';
import { createSpaceState, stepSpace, spaceDifficulty, type SpaceState, type SpaceRequest, type SpaceResponse } from '../../shared/spaceImpact';
import { createDinosaur, stepDinosaur, dinosaurDifficulty, type DinosaurState, type DinosaurRequest, type DinosaurResponse } from '../../shared/dinosaur';

export class FlappyBirdUI {
  private readonly dialog = document.createElement('dialog');
  private readonly status = document.createElement('p');
  private readonly board = document.createElement('ol');
  private readonly canvas = document.createElement('canvas');
  private readonly play = document.createElement('button');
  private state: FlappyState | SpaceState | DinosaurState | null = null;
  private readonly held = new Set<string>();
  private runId = '';
  private flap = false;
  private last = 0;
  private accumulator = 0;
  private previousFocus: HTMLElement | null = null;
  private pendingTimer = 0;
  private command(action: 'open' | 'start' | 'cancel'): void {
    const types = { flappy: { open: 'flappy:open', start: 'flappy:start', cancel: 'flappy:cancel' }, space: { open: 'space:open', start: 'space:start', cancel: 'space:cancel' }, dino: { open: 'dino:open', start: 'dino:start', cancel: 'dino:cancel' } } as const;
    this.send({ type: types[this.game][action] });
  }
  private createState(seed: number): FlappyState | SpaceState | DinosaurState {
    return this.game === 'dino' ? createDinosaur(seed) : this.game === 'space' ? createSpaceState(seed) : createFlappyState(seed);
  }

  private waitForResponse(): void {
    window.clearTimeout(this.pendingTimer);
    this.pendingTimer = window.setTimeout(() => {
      this.state = null; this.play.disabled = false;
      this.status.textContent = 'Connection interrupted. Reopen the computer to refresh saved records.';
      this.command('cancel');
    }, 10000);
  }

  constructor(private readonly send: (message: FlappyRequest | SpaceRequest | DinosaurRequest) => void, private readonly game: 'flappy' | 'space' | 'dino' = 'flappy') {
    this.dialog.className = 'flappy-dialog';
    const title = document.createElement('h2');
    title.id = `${game}-title`; this.dialog.setAttribute('aria-labelledby', title.id);
    title.textContent = 'Office Arcade · Flappy Bird';
    if (game === 'space') title.textContent = 'Office Arcade · Space Impact 3';
    if (game === 'dino') title.textContent = 'Office Arcade · Dinosaur Runner';
    const help = document.createElement('p');
    help.textContent = 'Enter to play · Esc to close. Space, click or tap to flap. Level up every 5 pipes: faster pipes, smaller gaps. Personal best: +30 coins. Global record: +50 extra.';
    if (game === 'space') help.textContent = 'Enter to play · Esc to close. ↑/↓ or W/S to move; hold Space to shoot. Touch: hold the buttons below. Three lives. Level up every 100 points: faster, more frequent enemies. New personal best +30 coins, global record +50 extra.';
    this.canvas.width = 360; this.canvas.height = 480;
    if (game === 'dino') {
      help.textContent = 'Enter to play · Esc to close. Space/↑/W or tap to jump. Hold ↓/S to duck. Avoid cacti and flying birds. Every 100 points raises the level and speed. New personal best +30 coins, global record +50 extra.';
      this.canvas.width = 720; this.canvas.height = 360;
    }
    this.canvas.setAttribute('aria-label', 'Flappy Bird play area. Press Space or tap to flap.');
    this.play.textContent = 'Play';
    this.play.onclick = () => { this.play.disabled = true; this.status.textContent = 'Starting…'; this.waitForResponse(); this.command('start'); };
    const close = document.createElement('button');
    close.textContent = 'Close'; close.onclick = () => this.close();
    const header = document.createElement('header'); header.className = 'arcade-header';
    header.append(title, help, this.status);
    const stage = document.createElement('div'); stage.className = 'arcade-stage'; stage.append(this.canvas);
    const footer = document.createElement('footer'); footer.className = 'arcade-footer'; footer.append(this.play, close);
    const leaderboard = document.createElement('details'); leaderboard.className = 'arcade-leaderboard';
    leaderboard.open = !matchMedia('(max-width: 640px)').matches;
    const heading = document.createElement('summary'); heading.textContent = 'Global leaderboard';
    leaderboard.append(heading, this.board);
    this.status.setAttribute('aria-live', 'polite');
    const monitor = document.createElement('section'); monitor.className = 'arcade-monitor';
    const chin = document.createElement('div'); chin.className = 'arcade-monitor-chin';
    chin.textContent = 'Mengai'; chin.setAttribute('aria-hidden', 'true');
    monitor.append(header, stage, leaderboard, footer, chin);
    this.dialog.append(monitor);
    if (game !== 'flappy') {
      this.canvas.setAttribute('aria-label', game === 'dino' ? 'Dinosaur Runner play area. Jump over cacti and duck under birds.' : 'Space Impact 3 spaceship play area');
      const controls = document.createElement('div');
      for (const [label, key] of (game === 'dino' ? [['Jump', 'Space'], ['Duck', 'ArrowDown']] : [['Up', 'ArrowUp'], ['Down', 'ArrowDown'], ['Fire', 'Space']])) {
        const button = document.createElement('button'); button.textContent = label;
        button.style.touchAction = 'none';
        button.onpointerdown = event => { event.preventDefault(); button.setPointerCapture(event.pointerId); this.held.add(key); };
        button.onpointerup = button.onpointercancel = () => this.held.delete(key);
        button.onlostpointercapture = () => this.held.delete(key);
        controls.append(button);
      }
      controls.className = 'arcade-touch-controls';
      footer.prepend(controls);
    }
    document.body.append(this.dialog);
    this.dialog.addEventListener('cancel', event => { event.preventDefault(); this.close(); });
    this.canvas.addEventListener('pointerdown', event => { event.preventDefault(); this.flap = true; });
    window.addEventListener('keydown', event => {
      if (!this.isOpen) return;
      this.held.add(event.code);
      if (['ArrowUp', 'ArrowDown', 'KeyW', 'KeyS', 'Space'].includes(event.code)) event.preventDefault();
      if (event.key === 'Enter') {
        event.preventDefault();
        if (!event.repeat && !this.play.disabled) this.play.click();
      }
      if (event.code === 'Space' && !event.repeat) { event.preventDefault(); this.flap = true; }
      if (event.key === 'Escape') { event.preventDefault(); this.close(); }
      event.stopImmediatePropagation();
    }, true);
    window.addEventListener('keyup', event => this.held.delete(event.code), true);
    window.addEventListener('flappy:response', event => {
      const message = (event as CustomEvent<FlappyResponse | SpaceResponse | DinosaurResponse>).detail;
      if (message.type.startsWith(`${game}:`)) this.receive(message);
    });
    window.addEventListener('blur', () => { if (this.state) this.close(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.isOpen) this.close(); });
    window.setInterval(() => {
      if (this.isOpen && !this.state && !this.play.disabled) this.command('open');
    }, 5000);
    requestAnimationFrame(time => this.frame(time));
  }

  get isOpen(): boolean { return this.dialog.open; }
  open(): void {
    if (this.isOpen) return;
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.status.textContent = 'Loading records…';
    this.draw(this.createState(42));
    this.dialog.showModal(); this.play.disabled = true; this.play.focus(); this.waitForResponse(); this.command('open');
  }
  close(): void {
    window.clearTimeout(this.pendingTimer);
    this.held.clear();
    this.state = null; this.runId = ''; this.play.disabled = false;
    this.command('cancel'); this.dialog.close(); this.previousFocus?.focus();
  }
  private receive(message: FlappyResponse | SpaceResponse | DinosaurResponse): void {
    if (!this.isOpen) return;
    window.clearTimeout(this.pendingTimer);
    if (message.type === 'flappy:error' || message.type === 'space:error' || message.type === 'dino:error') {
      this.state = null; this.play.disabled = false; this.status.textContent = message.message; return;
    }
    if (message.type === 'flappy:start' || message.type === 'space:start' || message.type === 'dino:start') {
      this.runId = message.runId; this.state = this.createState(message.seed);
      this.held.clear();
      this.flap = false; this.accumulator = 0; this.last = performance.now();
      this.status.textContent = 'Playing'; return;
    }
    this.board.replaceChildren();
    for (const entry of message.entries) {
      const item = document.createElement('li');
      item.textContent = `${entry.name} · ${entry.room}: ${entry.score}`;
      this.board.append(item);
    }
    if (!message.entries.length) { const item = document.createElement('li'); item.textContent = 'No records yet.'; this.board.append(item); }
    this.status.textContent = message.type === 'flappy:result' || message.type === 'space:result' || message.type === 'dino:result'
      ? `Score ${message.score} · Personal best ${message.best} · Earned ${message.coins} coins`
      : `Personal best ${message.best}`;
    this.state = null; this.play.disabled = false;
    this.play.textContent = message.type.endsWith(':result') ? 'Play Again' : 'Play';
  }
  private frame(time: number): void {
    if (this.state && !this.state.ended) {
      this.accumulator += Math.min(time - this.last, 100);
      while (this.accumulator >= 1000 / 60 && this.state && !this.state.ended) {
        this.accumulator -= 1000 / 60;
        const flap = this.flap; this.flap = false;
        if ('obstacles' in this.state) {
          const jump = flap || this.held.has('Space') || this.held.has('ArrowUp') || this.held.has('KeyW');
          const duck = this.held.has('ArrowDown') || this.held.has('KeyS');
          stepDinosaur(this.state, jump, duck);
          this.send({ type: 'dino:input', runId: this.runId, tick: this.state.tick, jump, duck });
        } else if ('enemies' in this.state) {
          const direction = Number(this.held.has('ArrowDown') || this.held.has('KeyS')) - Number(this.held.has('ArrowUp') || this.held.has('KeyW'));
          const fire = this.held.has('Space') || flap;
          stepSpace(this.state, direction, fire);
          this.send({ type: 'space:input', runId: this.runId, tick: this.state.tick, direction, fire });
        } else {
          stepFlappy(this.state, flap);
          this.send({ type: 'flappy:input', runId: this.runId, tick: this.state.tick, flap });
        }
      }
      this.draw();
      if (this.state?.ended) { this.status.textContent = 'Saving result…'; this.waitForResponse(); }
    }
    this.last = time;
    requestAnimationFrame(next => this.frame(next));
  }
  private draw(state: FlappyState | SpaceState | DinosaurState | null = this.state): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx || !state) return;
    if ('obstacles' in state) {
      ctx.fillStyle = '#f7f5ed'; ctx.fillRect(0, 0, 720, 360);
      ctx.fillStyle = '#d5d2c7';
      for (let i = 0; i < 14; i++) ctx.fillRect((i * 83 - state.tick * 2 % 720 + 720) % 720, 308 + i % 3 * 8, 12, 2);
      ctx.fillStyle = '#454f49'; ctx.fillRect(0, 300, 720, 2);
      for (const obstacle of state.obstacles) {
        ctx.fillRect(obstacle.x, obstacle.bottom - obstacle.height, obstacle.width, obstacle.height);
        if (obstacle.bird) ctx.fillRect(obstacle.x + 10, obstacle.bottom - obstacle.height - (state.tick % 20 < 10 ? 10 : -12), 10, 14);
        else { ctx.fillRect(obstacle.x - 7, obstacle.bottom - obstacle.height + 10, 8, 16); ctx.fillRect(obstacle.x + obstacle.width, obstacle.bottom - obstacle.height + 5, 7, 17); }
      }
      const y = state.y;
      ctx.fillRect(75, y - (state.ducking ? 23 : 30), 26, state.ducking ? 15 : 22);
      ctx.fillRect(state.ducking ? 96 : 91, y - (state.ducking ? 23 : 42), state.ducking ? 15 : 20, 17);
      ctx.fillRect(67, y - 23, 10, 6);
      const stride = state.y === 300 && state.tick % 16 < 8 ? 5 : 0;
      ctx.fillRect(78 + stride, y - 10, 6, 10); ctx.fillRect(94 - stride, y - 10, 6, 10);
      ctx.fillStyle = '#f7f5ed'; ctx.fillRect(104, y - (state.ducking ? 19 : 38), 3, 3);
      ctx.fillStyle = '#28382f'; ctx.font = 'bold 22px sans-serif';
      ctx.fillText(`Level ${dinosaurDifficulty(state.score).level} · Score ${state.score}`, 18, 32);
      return;
    }
    if ('enemies' in state) {
      ctx.fillStyle = '#111e29'; ctx.fillRect(0, 0, 360, 480);
      ctx.fillStyle = '#748792';
      for (let i = 0; i < 28; i++) ctx.fillRect((i * 97 - state.tick % 360 + 360) % 360, i * 53 % 480, 2, 2);
      ctx.fillStyle = '#e9b650';
      for (const enemy of state.enemies) { ctx.beginPath(); ctx.arc(enemy.x, enemy.y, 14, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = '#c9f5ee';
      for (const shot of state.shots) ctx.fillRect(shot.x, shot.y - 2, 12, 4);
      ctx.fillStyle = state.invulnerable > 0 ? '#b2bfc1' : '#68d8bb';
      ctx.beginPath(); ctx.moveTo(90, state.y); ctx.lineTo(52, state.y - 14); ctx.lineTo(60, state.y); ctx.lineTo(52, state.y + 14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 18px sans-serif'; ctx.fillText(`Level ${spaceDifficulty(state.score).level} · ${state.score} points · ${state.lives} lives`, 12, 28);
      return;
    }
    ctx.fillStyle = '#bce3f1'; ctx.fillRect(0, 0, 360, 480);
    ctx.fillStyle = '#27613b';
    for (const pipe of state.pipes) {
      const halfGap = pipe.halfGap ?? 78;
      ctx.fillRect(pipe.x, 0, 48, pipe.gap - halfGap);
      ctx.fillRect(pipe.x, pipe.gap + halfGap, 48, 480 - pipe.gap - halfGap);
    }
    ctx.fillStyle = '#ffd24a'; ctx.beginPath(); ctx.arc(70, state.y, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e99c30'; ctx.beginPath(); ctx.moveTo(81, state.y - 3); ctx.lineTo(91, state.y + 2); ctx.lineTo(81, state.y + 5); ctx.fill();
    ctx.fillStyle = '#172d38'; ctx.beginPath(); ctx.arc(74, state.y - 4, 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#172d38'; ctx.font = 'bold 22px sans-serif'; ctx.fillText(`Level ${flappyDifficulty(state.score).level} · Score ${state.score}`, 16, 32);
  }
}
