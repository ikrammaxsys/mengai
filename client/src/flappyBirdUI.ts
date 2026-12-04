import { createFlappyState, stepFlappy, flappyDifficulty, type FlappyEntry, type FlappyRequest, type FlappyResponse, type FlappyState } from '../../shared/flappyBird';
import { createSpaceState, stepSpace, spaceDifficulty, type SpaceState, type SpaceRequest, type SpaceResponse } from '../../shared/spaceImpact';
import { createDinosaur, stepDinosaur, dinosaurDifficulty, type DinosaurState, type DinosaurRequest, type DinosaurResponse } from '../../shared/dinosaur';

type ArcadeGame = 'flappy' | 'space' | 'dino';
type ArcadeState = FlappyState | SpaceState | DinosaurState;
type ArcadeResponse = FlappyResponse | SpaceResponse | DinosaurResponse;
type ArcadeRequest = FlappyRequest | SpaceRequest | DinosaurRequest;

interface ArcadeCallbacks {
  enterCamera?(): void;
  exitCamera?(onComplete: () => void): void;
  updateMonitor?(canvas: HTMLCanvasElement | null): void;
  getScreenRect?(): { left: number; top: number; width: number; height: number } | null;
  playerName?(): string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface ArcadeResult {
  score: number;
  best: number;
  coins: number;
  personalBest: boolean;
  globalRecord: boolean;
}

const STEP_MS = 1000 / 60;
const SCREEN_WIDTH = 768;
const SCREEN_HEIGHT = 480;

export class FlappyBirdUI {
  private readonly dialog = document.createElement('dialog');
  private readonly screenUi = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly status = document.createElement('span');
  private readonly scoreEl = document.createElement('strong');
  private readonly levelEl = document.createElement('span');
  private readonly bestEl = document.createElement('span');
  private readonly board = document.createElement('ol');
  private readonly centerState = document.createElement('section');
  private readonly stateTitle = document.createElement('h2');
  private readonly stateDescription = document.createElement('p');
  private readonly stateBadges = document.createElement('div');
  private readonly rewardEl = document.createElement('strong');
  private readonly hint = document.createElement('div');
  private readonly play = document.createElement('button');
  private readonly closeButton = document.createElement('button');
  private readonly held = new Set<string>();
  private readonly particles: Particle[] = [];
  private state: ArcadeState | null = null;
  private readonly attractState: ArcadeState;
  private result: ArcadeResult | null = null;
  private mode: 'ready' | 'playing' | 'paused' | 'saving' | 'over' = 'ready';
  private resumeMode: 'playing' | 'saving' = 'playing';
  private runId = '';
  private flap = false;
  private last = 0;
  private accumulator = 0;
  private best = 0;
  private pendingTimer = 0;
  private refreshTimer = 0;
  private raf = 0;
  private shakeTimer = 0;
  private previousFocus: HTMLElement | null = null;
  private closing = false;
  private playingBeforeBlur = false;
  private countUpStarted = 0;
  private scoreShown = -1;

  private command(action: 'open' | 'start' | 'cancel'): void {
    const types = {
      flappy: { open: 'flappy:open', start: 'flappy:start', cancel: 'flappy:cancel' },
      space: { open: 'space:open', start: 'space:start', cancel: 'space:cancel' },
      dino: { open: 'dino:open', start: 'dino:start', cancel: 'dino:cancel' },
    } as const;
    this.send({ type: types[this.game][action] });
  }

  private createState(seed: number): ArcadeState {
    return this.game === 'dino' ? createDinosaur(seed) : this.game === 'space' ? createSpaceState(seed) : createFlappyState(seed);
  }

  constructor(
    private readonly send: (message: ArcadeRequest) => void,
    private readonly game: ArcadeGame = 'flappy',
    private readonly callbacks: ArcadeCallbacks = {},
  ) {
    this.attractState = this.createState(0);
    this.dialog.className = 'flappy-dialog';
    this.dialog.setAttribute('aria-label', this.gameTitle);
    this.canvas.className = 'arcade-canvas';
    this.canvas.setAttribute('aria-label', `${this.gameTitle} play area`);
    this.canvas.addEventListener('pointerdown', this.onCanvasPointer);

    const shell = document.createElement('div');
    shell.className = 'arcade-shell';
    const hud = document.createElement('section');
    hud.className = 'arcade-hud arcade-glass';
    const scoreGroup = document.createElement('div');
    scoreGroup.className = 'arcade-score';
    const scoreLabel = document.createElement('span');
    scoreLabel.textContent = 'SCORE';
    this.scoreEl.textContent = '0';
    scoreGroup.append(scoreLabel, this.scoreEl);
    const stats = document.createElement('div');
    stats.className = 'arcade-stats';
    this.levelEl.textContent = 'LEVEL 1';
    this.bestEl.textContent = 'BEST 0';
    stats.append(this.levelEl, this.bestEl);
    this.status.className = 'arcade-status';
    this.status.setAttribute('aria-live', 'polite');
    hud.append(scoreGroup, stats, this.status);

    this.closeButton.className = 'arcade-close';
    this.closeButton.type = 'button';
    this.closeButton.textContent = '×';
    this.closeButton.title = 'Exit arcade (Esc)';
    this.closeButton.setAttribute('aria-label', 'Exit arcade');
    this.closeButton.addEventListener('click', () => this.close());

    const leaderboard = document.createElement('details');
    leaderboard.className = 'arcade-leaderboard arcade-glass';
    leaderboard.open = !matchMedia('(max-width: 700px)').matches;
    const summary = document.createElement('summary');
    summary.textContent = 'Leaderboard';
    this.board.className = 'arcade-board-list';
    leaderboard.append(summary, this.board);

    this.centerState.className = 'arcade-state arcade-glass';
    this.stateTitle.textContent = 'Office Arcade';
    this.stateDescription.textContent = this.startHint;
    this.stateBadges.className = 'arcade-badges';
    this.rewardEl.className = 'arcade-reward';
    this.play.className = 'arcade-primary';
    this.play.type = 'button';
    this.play.textContent = 'Start game';
    this.play.addEventListener('click', () => {
      if (this.mode === 'paused') this.onFocus();
      else this.startRun();
    });
    const exit = document.createElement('button');
    exit.className = 'arcade-secondary';
    exit.type = 'button';
    exit.textContent = 'Exit';
    exit.addEventListener('click', () => this.close());
    const actions = document.createElement('div');
    actions.className = 'arcade-state-actions';
    actions.append(this.play, exit);
    this.centerState.append(this.stateTitle, this.stateDescription, this.stateBadges, this.rewardEl, actions);

    this.hint.className = 'arcade-hint arcade-glass';
    this.hint.textContent = this.game === 'flappy'
      ? 'Space / click / tap to flap · Esc to exit'
      : this.game === 'space'
        ? '↑ / ↓ to move · Space to fire · Esc to exit'
        : 'Space / tap to jump · ↓ to duck · Esc to exit';

    const crt = document.createElement('div');
    crt.className = 'arcade-crt';
    crt.setAttribute('aria-hidden', 'true');
    this.screenUi.className = 'arcade-screen-ui';
    this.screenUi.append(this.canvas, crt, hud, leaderboard, this.centerState, this.hint);
    shell.append(this.screenUi, this.closeButton);
    this.dialog.append(shell);
    document.body.append(this.dialog);
    this.dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      this.close();
    });
  }

  private get gameTitle(): string {
    return this.game === 'dino' ? 'Dinosaur Runner' : this.game === 'space' ? 'Space Impact 3' : 'Flappy Bird';
  }

  private get startHint(): string {
    return this.game === 'flappy' ? 'Press Space or tap to start' : this.game === 'space' ? 'Press Enter or Space to launch' : 'Press Enter or Space to run';
  }

  get isOpen(): boolean {
    return this.dialog.open;
  }

  open(): void {
    if (this.isOpen || this.closing) return;
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.mode = 'ready';
    this.result = null;
    this.state = null;
    this.closing = false;
    this.status.textContent = 'Loading records…';
    this.updateStateCard();
    this.resizeCanvas();
    this.updateScreenLayout();
    this.draw(performance.now());
    this.hint.style.animation = 'none';
    void this.hint.offsetWidth;
    this.hint.style.animation = '';
    this.dialog.showModal();
    document.body.classList.add('arcade-active');
    this.callbacks.enterCamera?.();
    this.play.focus({ preventScroll: true });
    this.attachInput();
    this.waitForResponse();
    this.command('open');
    this.refreshTimer = window.setInterval(() => {
      if (this.isOpen && this.mode !== 'playing' && this.mode !== 'saving') this.command('open');
    }, 15000);
    this.raf = requestAnimationFrame(this.frame);
  }

  close(): void {
    if (!this.isOpen || this.closing) return;
    this.closing = true;
    this.mode = 'ready';
    this.state = null;
    this.held.clear();
    this.command('cancel');
    window.clearTimeout(this.pendingTimer);
    window.clearInterval(this.refreshTimer);
    window.clearTimeout(this.shakeTimer);
    cancelAnimationFrame(this.raf);
    this.callbacks.exitCamera?.(() => this.finishClose());
    if (!this.callbacks.exitCamera) this.finishClose();
  }

  private finishClose(): void {
    if (!this.dialog.open) return;
    this.detachInput();
    this.dialog.close();
    document.body.classList.remove('arcade-active');
    this.closing = false;
    this.result = null;
    this.mode = 'ready';
    this.draw(performance.now());
    this.callbacks.updateMonitor?.(null);
    this.previousFocus?.focus({ preventScroll: true });
    this.previousFocus = null;
  }

  private attachInput(): void {
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('flappy:response', this.onResponse);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('focus', this.onFocus);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private detachInput(): void {
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('flappy:response', this.onResponse);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('focus', this.onFocus);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.isOpen) return;
    event.stopImmediatePropagation();
    if (this.closing) {
      event.preventDefault();
      return;
    }
    if (['Space', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS', 'Enter', 'Escape'].includes(event.code)) event.preventDefault();
    if (event.key === 'Escape') {
      this.close();
      return;
    }
    if (event.code === 'Enter' && !event.repeat) {
      if (this.mode === 'ready' || this.mode === 'over') this.startRun();
      return;
    }
    if (event.code === 'Space' && !event.repeat) {
      if (this.mode === 'ready' || this.mode === 'over') this.startRun(true);
      else if (this.mode === 'playing') this.flap = true;
    }
    this.held.add(event.code);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.held.delete(event.code);
    if (this.isOpen) event.stopImmediatePropagation();
  };

  private readonly onCanvasPointer = (event: PointerEvent): void => {
    event.preventDefault();
    if (this.mode === 'ready' || this.mode === 'over') this.startRun(true);
    else if (this.mode === 'playing') this.flap = true;
  };

  private readonly onBlur = (): void => {
    if (!this.isOpen) return;
    this.held.clear();
    this.playingBeforeBlur = this.mode === 'playing';
    if (this.playingBeforeBlur) {
      this.resumeMode = 'playing';
      this.mode = 'paused';
      this.updateStateCard();
    }
    this.last = 0;
  };

  private readonly onFocus = (): void => {
    if (!this.isOpen || !this.playingBeforeBlur) return;
    this.playingBeforeBlur = false;
    this.mode = this.resumeMode;
    this.last = performance.now();
    this.updateStateCard();
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) this.onBlur();
    else this.onFocus();
  };

  private readonly onResponse = (event: Event): void => {
    const message = (event as CustomEvent<ArcadeResponse>).detail;
    if (message.type.startsWith(`${this.game}:`)) this.receive(message);
  };

  private resizeCanvas = (): void => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1200, Math.min(2560, Math.round(window.innerWidth * 0.72 * ratio)));
    const height = Math.round(width * SCREEN_HEIGHT / SCREEN_WIDTH);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  };

  private readonly onResize = (): void => {
    this.resizeCanvas();
    this.updateScreenLayout();
  };

  private updateScreenLayout(): void {
    const rect = this.callbacks.getScreenRect?.();
    if (!rect || rect.width < 2 || rect.height < 2) {
      this.screenUi.style.visibility = 'hidden';
      return;
    }
    this.screenUi.style.visibility = 'visible';
    this.screenUi.style.left = `${rect.left}px`;
    this.screenUi.style.top = `${rect.top}px`;
    this.screenUi.style.width = `${rect.width}px`;
    this.screenUi.style.height = `${rect.height}px`;
  }

  private waitForResponse(): void {
    window.clearTimeout(this.pendingTimer);
    this.pendingTimer = window.setTimeout(() => {
      this.state = null;
      this.mode = 'ready';
      this.status.textContent = 'Connection interrupted. Reopen to refresh records.';
      this.command('cancel');
      this.updateStateCard();
    }, 10000);
  }

  private startRun(initialFlap = false): void {
    if (this.mode !== 'ready' && this.mode !== 'over') return;
    this.play.disabled = true;
    this.status.textContent = 'Starting…';
    this.mode = 'saving';
    this.result = null;
    this.state = null;
    this.flap = initialFlap;
    this.updateStateCard();
    this.waitForResponse();
    this.command('start');
  }

  private receive(message: ArcadeResponse): void {
    window.clearTimeout(this.pendingTimer);
    if ('message' in message) {
      this.state = null;
      this.mode = 'ready';
      this.play.disabled = false;
      this.status.textContent = message.message;
      this.updateStateCard();
      return;
    }
    if ('runId' in message) {
      if (!('runId' in message)) return;
      this.runId = message.runId;
      this.state = this.createState(message.seed);
      this.mode = 'playing';
      this.held.clear();
      this.accumulator = 0;
      this.last = performance.now();
      this.particles.length = 0;
      this.status.textContent = 'Playing';
      this.play.disabled = false;
      this.updateStateCard();
      return;
    }
    if (!('entries' in message) || !('best' in message)) return;
    this.updateLeaderboard(message.entries);
    if ('score' in message) {
      const personalBest = message.score > this.best;
      this.best = message.best;
      this.result = {
        score: message.score,
        best: message.best,
        coins: message.coins,
        personalBest,
        globalRecord: message.coins >= 80,
      };
      this.countUpStarted = performance.now();
      this.mode = 'over';
      this.status.textContent = 'Run complete';
      this.shakeTimer = window.setTimeout(() => this.dialog.classList.remove('arcade-shake'), 480);
    } else {
      this.best = message.best;
      this.mode = 'ready';
      this.status.textContent = `Personal best ${this.best}`;
    }
    this.state = null;
    this.play.disabled = false;
    this.updateStateCard();
  }

  private updateLeaderboard(entries: FlappyEntry[]): void {
    this.board.replaceChildren();
    entries.forEach((entry, index) => {
      const row = document.createElement('li');
      const rank = document.createElement('span');
      rank.className = 'arcade-rank';
      rank.textContent = `${index + 1}`;
      const name = document.createElement('strong');
      name.textContent = entry.name;
      const detail = document.createElement('span');
      detail.className = 'arcade-entry-detail';
      detail.textContent = `${entry.room} · ${entry.score}`;
      const own = (this.callbacks.playerName?.() ?? '').trim().toLocaleLowerCase() === entry.name.toLocaleLowerCase();
      row.className = `arcade-entry${own ? ' is-player' : ''}`;
      row.append(rank, name, detail);
      this.board.append(row);
    });
    if (!entries.length) {
      const empty = document.createElement('li');
      empty.className = 'arcade-empty';
      empty.textContent = 'No records yet';
      this.board.append(empty);
    }
  }

  private readonly frame = (time: number): void => {
    if (!this.isOpen || this.closing) return;
    if (this.mode === 'playing' && this.state) {
      if (!this.last) this.last = time;
      this.accumulator += Math.min(time - this.last, 100);
      while (this.accumulator >= STEP_MS && this.mode === 'playing' && this.state && !this.state.ended) {
        this.accumulator -= STEP_MS;
        const flap = this.flap;
        this.flap = false;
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
          if (flap) this.spawnParticles(70, this.state.y, 7, '#ecf7d8');
        }
        this.updateParticles();
      }
      if (this.state.ended && this.mode === 'playing') {
        this.mode = 'saving';
        this.status.textContent = 'Saving result…';
        if ('y' in this.state) this.spawnParticles(70, this.state.y, 24, '#ffd27c');
        this.dialog.classList.add('arcade-shake');
        this.waitForResponse();
      }
    }
    this.last = time;
    this.updateScreenLayout();
    this.draw(time);
    if (this.result) this.updateReward();
    this.callbacks.updateMonitor?.(this.canvas);
    this.raf = requestAnimationFrame(this.frame);
  };

  private updateParticles(): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const particle = this.particles[i];
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.vy += 0.06;
      particle.life--;
      if (particle.life <= 0) this.particles.splice(i, 1);
    }
  }

  private spawnParticles(x: number, y: number, count: number, color: string): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.4 + Math.random() * (count > 10 ? 2.7 : 1.5);
      const life = 18 + Math.floor(Math.random() * 22);
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        color,
        size: 1.5 + Math.random() * 3.5,
      });
    }
  }

  private draw(time: number): void {
    const context = this.canvas.getContext('2d');
    if (!context) return;
    context.setTransform(this.canvas.width / SCREEN_WIDTH, 0, 0, this.canvas.height / SCREEN_HEIGHT, 0, 0);
    context.clearRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
    const spaceState = this.state && 'enemies' in this.state ? this.state : null;
    const sky = context.createLinearGradient(0, 0, 0, SCREEN_HEIGHT);
    if (spaceState) {
      sky.addColorStop(0, '#0f253e');
      sky.addColorStop(1, '#26536a');
    } else {
      sky.addColorStop(0, '#357a89');
      sky.addColorStop(0.52, '#83bdad');
      sky.addColorStop(1, '#e8c78b');
    }
    context.fillStyle = sky;
    context.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

    if (spaceState) {
      context.fillStyle = '#b7f4df';
      for (let i = 0; i < 64; i++) {
        context.globalAlpha = 0.4 + Math.sin(time * 0.003 + i) * 0.3;
        const x = (i * 97 - spaceState.tick * (1 + i % 3) % SCREEN_WIDTH + SCREEN_WIDTH) % SCREEN_WIDTH;
        context.fillRect(x, i * 53 % SCREEN_HEIGHT, 2, 2);
      }
      context.globalAlpha = 1;
    } else {
      const drift = time * 0.008;
      context.fillStyle = 'rgba(255,255,255,.2)';
      for (let i = 0; i < 9; i++) {
        const x = ((i * 197 + drift * (i % 3 + 0.45)) % (SCREEN_WIDTH + 180)) - 90;
        const y = SCREEN_HEIGHT * (0.12 + (i % 4) * 0.1);
        context.beginPath();
        context.ellipse(x, y, 34 + i % 3 * 9, 10 + i % 2 * 4, 0, 0, Math.PI * 2);
        context.fill();
        context.beginPath();
        context.ellipse(x + 24, y + 3, 25, 8, 0, 0, Math.PI * 2);
        context.fill();
      }
      context.fillStyle = '#739d82';
      context.beginPath();
      context.moveTo(0, SCREEN_HEIGHT * 0.78);
      for (let x = 0; x <= SCREEN_WIDTH + 40; x += 40) context.lineTo(x, SCREEN_HEIGHT * (0.7 + Math.sin(x * 0.008 + time * 0.00015) * 0.045));
      context.lineTo(SCREEN_WIDTH, SCREEN_HEIGHT); context.lineTo(0, SCREEN_HEIGHT); context.closePath(); context.fill();
      context.fillStyle = '#47795e';
      context.beginPath();
      context.moveTo(0, SCREEN_HEIGHT * 0.87);
      for (let x = 0; x <= SCREEN_WIDTH + 36; x += 36) context.lineTo(x, SCREEN_HEIGHT * (0.82 + Math.sin(x * 0.01 + time * 0.00025) * 0.035));
      context.lineTo(SCREEN_WIDTH, SCREEN_HEIGHT); context.lineTo(0, SCREEN_HEIGHT); context.closePath(); context.fill();
    }

    const renderState = this.state ?? this.attractState;
    const logicalWidth = 'obstacles' in renderState ? 760 : 360;
    const gameScaleX = SCREEN_WIDTH / logicalWidth;
    context.save();
    context.scale(gameScaleX, 1);
    if ('obstacles' in renderState) this.drawDinosaur(context, renderState);
    else if ('enemies' in renderState) this.drawSpace(context, renderState, gameScaleX);
    else this.drawFlappy(context, renderState, time);
    for (const particle of this.particles) {
      context.globalAlpha = particle.life / particle.maxLife;
      context.fillStyle = particle.color;
      context.save();
      context.translate(particle.x, particle.y);
      context.scale(1 / gameScaleX, 1);
      context.beginPath();
      context.arc(0, 0, particle.size, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    context.globalAlpha = 1;
    context.restore();

    const score = this.state?.score ?? this.result?.score ?? 0;
    if (this.scoreShown !== score) {
      this.scoreShown = score;
      this.scoreEl.textContent = String(score);
      this.scoreEl.classList.remove('arcade-score-pop');
      void this.scoreEl.offsetWidth;
      this.scoreEl.classList.add('arcade-score-pop');
    }
    const level = this.game === 'dino'
      ? dinosaurDifficulty(score).level
      : this.game === 'space'
        ? spaceDifficulty(score).level
        : flappyDifficulty(score).level;
    this.levelEl.textContent = `LEVEL ${level}`;
    this.bestEl.textContent = `BEST ${this.best}`;
  }

  private drawFlappy(context: CanvasRenderingContext2D, state: FlappyState | null, time: number): void {
    const tick = state?.tick ?? time * 0.06;
    const birdY = state?.y ?? 240 + Math.sin(time * 0.002) * 28;
    const velocity = state?.velocity ?? Math.cos(time * 0.002) * 1.5;
    const ground = context.createLinearGradient(0, 410, 0, 480);
    ground.addColorStop(0, '#b7c977'); ground.addColorStop(1, '#6d995c');
    context.fillStyle = ground; context.fillRect(0, 410, 360, 70);
    context.fillStyle = '#f3e8b3';
    for (let i = 0; i < 16; i++) {
      const x = (i * 47 - tick * 2.6 % 752 + 752) % 752 - 20;
      context.fillRect(x, 414, 18, 3);
    }
    if (state) {
      for (const pipe of state.pipes) {
        const halfGap = pipe.halfGap ?? 78;
        const drawPipe = (x: number, y: number, h: number, capY: number): void => {
          const gradient = context.createLinearGradient(x, 0, x + 48, 0);
          gradient.addColorStop(0, '#28664c'); gradient.addColorStop(0.18, '#68ba78'); gradient.addColorStop(0.55, '#3c9561'); gradient.addColorStop(1, '#236345');
          context.fillStyle = gradient; context.fillRect(x, y, 48, h);
          context.fillStyle = 'rgba(255,255,255,.24)'; context.fillRect(x + 8, y, 5, h);
          context.fillStyle = '#28664c'; context.fillRect(x - 5, capY, 58, 18);
          context.fillStyle = '#78ca84'; context.fillRect(x - 3, capY + 2, 5, 14);
        };
        drawPipe(pipe.x, 0, pipe.gap - halfGap, pipe.gap - halfGap - 18);
        drawPipe(pipe.x, pipe.gap + halfGap, 480 - pipe.gap - halfGap, pipe.gap + halfGap);
      }
    }
    context.save();
    context.translate(70, birdY);
    context.scale(360 / SCREEN_WIDTH, 1);
    context.rotate(Math.max(-0.45, Math.min(0.65, velocity * 0.065)));
    context.fillStyle = '#f4bd46';
    context.beginPath(); context.ellipse(0, 0, 18, 14, 0, 0, Math.PI * 2); context.fill();
    context.fillStyle = '#fff0bb';
    context.beginPath(); context.ellipse(-4, 3 + Math.sin(time * 0.025) * 2, 9, 6, -0.3, 0, Math.PI * 2); context.fill();
    context.fillStyle = '#e9823b';
    context.beginPath(); context.moveTo(15, -2); context.lineTo(27, 2); context.lineTo(15, 6); context.closePath(); context.fill();
    context.fillStyle = '#fff'; context.beginPath(); context.arc(8, -7, 5, 0, Math.PI * 2); context.fill();
    context.fillStyle = '#263d45'; context.beginPath(); context.arc(10, -7, 2, 0, Math.PI * 2); context.fill();
    context.restore();
  }

  private drawDinosaur(context: CanvasRenderingContext2D, state: DinosaurState): void {
    context.fillStyle = '#f3f4ea'; context.fillRect(0, 0, 760, 480);
    context.fillStyle = '#a4bca3';
    for (let i = 0; i < 16; i++) context.fillRect((i * 83 - state.tick * 2 % 760 + 760) % 760, 308 + i % 3 * 8, 12, 2);
    context.fillStyle = '#4f7662'; context.fillRect(0, 300, 760, 3);
    for (const obstacle of state.obstacles) {
      context.fillStyle = obstacle.bird ? '#5d8e74' : '#71975c';
      context.fillRect(obstacle.x, obstacle.bottom - obstacle.height, obstacle.width, obstacle.height);
      if (obstacle.bird) {
        context.beginPath(); context.ellipse(obstacle.x + 17, obstacle.bottom - obstacle.height - (state.tick % 20 < 10 ? 8 : -8), 18, 8, 0, 0, Math.PI * 2); context.fill();
      } else {
        context.fillRect(obstacle.x - 6, obstacle.bottom - obstacle.height + 8, 7, 20);
        context.fillRect(obstacle.x + obstacle.width, obstacle.bottom - obstacle.height + 5, 7, 18);
      }
    }
    const y = state.y;
    context.fillStyle = '#4d7964';
    context.fillRect(69, y - (state.ducking ? 23 : 31), 27, state.ducking ? 15 : 23);
    context.fillRect(state.ducking ? 94 : 89, y - (state.ducking ? 22 : 42), state.ducking ? 16 : 20, 17);
    const stride = state.y === 300 && state.tick % 16 < 8 ? 5 : 0;
    context.fillRect(76 + stride, y - 10, 7, 11); context.fillRect(92 - stride, y - 10, 7, 11);
    context.fillStyle = '#263d45'; context.fillRect(104, y - 38, 3, 3);
  }

  private drawSpace(context: CanvasRenderingContext2D, state: SpaceState, gameScaleX: number): void {
    context.fillStyle = '#e9b650';
    for (const enemy of state.enemies) {
      context.save();
      context.translate(enemy.x, enemy.y);
      context.scale(1 / gameScaleX, 1);
      context.beginPath(); context.arc(0, 0, 14, 0, Math.PI * 2); context.fill();
      context.restore();
    }
    context.fillStyle = '#c9f5ee';
    for (const shot of state.shots) context.fillRect(shot.x, shot.y - 2, 12, 4);
    context.fillStyle = state.invulnerable > 0 ? '#b2bfc1' : '#68d8bb';
    context.save();
    context.translate(70, state.y);
    context.scale(1 / gameScaleX, 1);
    context.beginPath(); context.moveTo(26, 0); context.lineTo(-12, -15); context.lineTo(-2, 0); context.lineTo(-12, 15); context.closePath(); context.fill();
    context.restore();
  }

  private updateStateCard(): void {
    const visible = this.mode !== 'playing';
    this.centerState.classList.toggle('is-hidden', !visible);
    this.centerState.classList.toggle('is-over', this.mode === 'over');
    this.stateBadges.replaceChildren();
    this.rewardEl.textContent = '';
    this.play.disabled = this.mode === 'saving';
    if (this.mode === 'over' && this.result) {
      this.stateTitle.textContent = 'Game over';
      this.stateDescription.textContent = `Score ${this.result.score} · Best ${this.result.best}`;
      this.play.textContent = 'Retry';
      if (this.result.personalBest) this.addBadge('New personal best');
      if (this.result.globalRecord) this.addBadge('New global record');
      this.updateReward();
    } else if (this.mode === 'paused') {
      this.stateTitle.textContent = 'Paused';
      this.stateDescription.textContent = 'Return to the game to continue';
      this.play.textContent = 'Resume';
      this.rewardEl.textContent = '';
    } else if (this.mode === 'saving') {
      this.stateTitle.textContent = 'One more flight';
      this.stateDescription.textContent = this.status.textContent || 'Starting…';
      this.play.textContent = 'Starting…';
    } else {
      this.stateTitle.textContent = this.mode === 'ready' ? this.gameTitle : 'Ready?';
      this.stateDescription.textContent = this.startHint;
      this.play.textContent = 'Start game';
    }
  }

  private updateReward(): void {
    if (!this.result) return;
    const duration = Math.min(1, Math.max(0, (performance.now() - this.countUpStarted) / 700));
    const eased = 1 - (1 - duration) * (1 - duration);
    const coins = Math.round(this.result.coins * eased);
    const detail = this.result.globalRecord
      ? ' · +30 personal best · +50 global record'
      : this.result.personalBest ? ' · +30 personal best' : '';
    this.rewardEl.textContent = `+${coins} coins${duration === 1 ? detail : ''}`;
  }

  private addBadge(text: string): void {
    const badge = document.createElement('span');
    badge.className = 'arcade-badge';
    badge.textContent = text;
    this.stateBadges.append(badge);
  }
}
