export const FLAPPY_COMPUTER = { x: -6.05, z: -10.85, radius: 2 };
export interface FlappyState {
  tick: number;
  y: number;
  velocity: number;
  score: number;
  ended: boolean;
  pipes: { x: number; gap: number; counted: boolean; halfGap?: number }[];
  seed: number;
}
export function createFlappyState(seed: number): FlappyState {
  return { tick: 0, y: 240, velocity: 0, score: 0, ended: false, pipes: [], seed: seed >>> 0 };
}
export function flappyDifficulty(score: number): { level: number; speed: number; halfGap: number } {
  const level = 1 + Math.floor(Math.max(0, score) / 5);
  return { level, speed: Math.min(5, 2 + (level - 1) * 0.25), halfGap: Math.max(46, 78 - (level - 1) * 4) };
}
export function stepFlappy(state: FlappyState, flap: boolean): void {
  if (state.ended) return;
  state.tick++;
  const difficulty = flappyDifficulty(state.score);
  if (flap) state.velocity = -4.8;
  state.velocity += 0.24;
  state.y += state.velocity;
  if (state.tick % 100 === 1) {
    state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
    state.pipes.push({ x: 360, gap: 125 + state.seed % 230, counted: false, halfGap: difficulty.halfGap });
  }
  for (const pipe of state.pipes) {
    pipe.x -= difficulty.speed;
    if (!pipe.counted && pipe.x + 48 < 70) { pipe.counted = true; state.score++; }
    const halfGap = pipe.halfGap ?? 78;
    if (pipe.x < 82 && pipe.x + 48 > 58 && (state.y - 12 < pipe.gap - halfGap || state.y + 12 > pipe.gap + halfGap)) state.ended = true;
  }
  state.pipes = state.pipes.filter(pipe => pipe.x > -50);
  if (state.y < 12 || state.y > 468) state.ended = true;
}
export interface FlappyEntry { room: string; name: string; score: number }
export type FlappyRequest =
  | { type: 'flappy:open' | 'flappy:start' | 'flappy:cancel' }
  | { type: 'flappy:input'; runId: string; tick: number; flap: boolean };
export type FlappyResponse =
  | { type: 'flappy:board'; entries: FlappyEntry[]; best: number }
  | { type: 'flappy:start'; runId: string; seed: number }
  | { type: 'flappy:result'; score: number; best: number; coins: number; entries: FlappyEntry[] }
  | { type: 'flappy:error'; message: string };
