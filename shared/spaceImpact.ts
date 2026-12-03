import type { FlappyEntry } from './flappyBird.js';
export const SPACE_COMPUTER = { x: -6.05, z: -5.55, radius: 1.7 };
export interface SpaceState {
  tick: number; y: number; score: number; ended: boolean; seed: number;
  lives: number; cooldown: number; invulnerable: number;
  enemies: { x: number; y: number }[];
  shots: { x: number; y: number }[];
}
export function createSpaceState(seed: number): SpaceState {
  return { tick: 0, y: 240, score: 0, ended: false, seed: seed >>> 0,
    lives: 3, cooldown: 0, invulnerable: 0, enemies: [], shots: [] };
}
export function spaceDifficulty(score: number): { level: number; speed: number; spawnInterval: number } {
  const level = 1 + Math.floor(Math.max(0, score) / 100);
  return { level, speed: Math.min(6, 2 + (level - 1) * 0.4), spawnInterval: Math.max(25, 80 - (level - 1) * 6) };
}
export function stepSpace(state: SpaceState, direction: number, fire: boolean): void {
  if (state.ended) return;
  state.tick++;
  const difficulty = spaceDifficulty(state.score);
  state.y = Math.max(18, Math.min(462, state.y + direction * 4));
  state.cooldown = Math.max(0, state.cooldown - 1);
  state.invulnerable = Math.max(0, state.invulnerable - 1);
  if (fire && state.cooldown === 0) { state.shots.push({ x: 87, y: state.y }); state.cooldown = 12; }
  if (state.tick % difficulty.spawnInterval === 1) {
    state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
    state.enemies.push({ x: 380, y: 24 + state.seed % 432 });
  }
  for (const shot of state.shots) shot.x += 7;
  for (const enemy of state.enemies) {
    enemy.x -= difficulty.speed;
    const shot = state.shots.find(entry => Math.abs(entry.x - enemy.x) < 23 && Math.abs(entry.y - enemy.y) < 18);
    if (shot) { shot.x = 1000; enemy.x = -100; state.score += 10; continue; }
    if (enemy.x < -20 || (Math.abs(enemy.x - 70) < 28 && Math.abs(enemy.y - state.y) < 25)) {
      enemy.x = -100;
      if (state.invulnerable === 0) { state.lives--; state.invulnerable = 60; }
    }
  }
  state.shots = state.shots.filter(entry => entry.x < 400);
  state.enemies = state.enemies.filter(entry => entry.x > -50);
  if (state.lives <= 0 || state.tick >= 72000) state.ended = true;
}
export type SpaceRequest = { type: 'space:open' | 'space:start' | 'space:cancel' }
  | { type: 'space:input'; runId: string; tick: number; direction: number; fire: boolean };
export type SpaceResponse = { type: 'space:board'; entries: FlappyEntry[]; best: number }
  | { type: 'space:start'; runId: string; seed: number }
  | { type: 'space:result'; score: number; best: number; coins: number; entries: FlappyEntry[] }
  | { type: 'space:error'; message: string };
