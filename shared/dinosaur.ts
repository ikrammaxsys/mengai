import type { FlappyEntry } from './flappyBird.js';
export const DINO_COMPUTER = { x: -2.95, z: -10.85, radius: 1 };
export interface DinosaurState {
  tick: number; y: number; velocity: number; score: number; ended: boolean; seed: number;
  jumpHeld: boolean; ducking: boolean; nextObstacle: number;
  obstacles: { x: number; width: number; height: number; bottom: number; bird: boolean }[];
}
export function dinosaurDifficulty(score: number): { level: number; speed: number; spacing: number } {
  const level = 1 + Math.floor(Math.max(0, score) / 100);
  return { level, speed: Math.min(14, 6 + (level - 1) * 0.7), spacing: Math.max(48, 95 - (level - 1) * 5) };
}
export function createDinosaur(seed: number): DinosaurState {
  return { tick: 0, y: 300, velocity: 0, score: 0, ended: false, seed: seed >>> 0,
    jumpHeld: false, ducking: false, nextObstacle: 80, obstacles: [] };
}
export function stepDinosaur(state: DinosaurState, jump: boolean, duck: boolean): void {
  if (state.ended) return;
  state.tick++;
  const difficulty = dinosaurDifficulty(state.score);
  state.ducking = duck && state.y === 300;
  if (jump && !state.jumpHeld && state.y === 300 && !state.ducking) state.velocity = -10.5;
  state.jumpHeld = jump;
  state.velocity += duck && state.y < 300 ? 1.1 : 0.55;
  state.y = Math.min(300, state.y + state.velocity);
  if (state.y === 300) state.velocity = 0;
  if (--state.nextObstacle <= 0) {
    state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
    const bird = difficulty.level >= 3 && state.seed % 3 === 0;
    state.obstacles.push({ x: 760, width: bird ? 34 : 18 + state.seed % 18,
      height: bird ? 20 : 30 + state.seed % 19, bottom: bird ? (state.seed % 2 ? 270 : 235) : 300, bird });
    state.nextObstacle = difficulty.spacing + state.seed % 35;
  }
  for (const obstacle of state.obstacles) {
    obstacle.x -= difficulty.speed;
    const top = state.y - (state.ducking ? 23 : 42);
    if (obstacle.x < 111 && obstacle.x + obstacle.width > 75
      && obstacle.bottom > top && obstacle.bottom - obstacle.height < state.y) state.ended = true;
  }
  state.obstacles = state.obstacles.filter(obstacle => obstacle.x > -60);
  state.score = Math.floor(state.tick / 6);
  if (state.tick >= 72000) state.ended = true;
}
export type DinosaurRequest = { type: 'dino:open' | 'dino:start' | 'dino:cancel' }
  | { type: 'dino:input'; runId: string; tick: number; jump: boolean; duck: boolean };
export type DinosaurResponse = { type: 'dino:board'; entries: FlappyEntry[]; best: number }
  | { type: 'dino:start'; runId: string; seed: number }
  | { type: 'dino:result'; score: number; best: number; coins: number; entries: FlappyEntry[] }
  | { type: 'dino:error'; message: string };
