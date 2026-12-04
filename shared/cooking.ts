import type { FlappyEntry } from './flappyBird.js';

export const COOKING_COMPUTER = { x: -2.95, z: -5.55, radius: 1.2 };
export const COOKING_DURATION = 60000;
export const FOODS = ['burger', 'fries', 'drink'] as const;
export type Food = typeof FOODS[number];
export const FOOD_LABELS: Record<Food, string> = { burger: 'Burger', fries: 'Fries', drink: 'Drink' };
export const COOK_TIMES: Record<Food, number> = { burger: 4000, fries: 3000, drink: 1500 };
export const BURN_WINDOW = 6000;
export interface CookingCustomer {
  id: number; orders: Food[]; arrivedAt: number; leavesAt: number; character: number;
}
export interface CookingState {
  elapsed: number; score: number; served: number; missed: number; ended: boolean; seed: number;
  nextCustomerAt: number; nextCustomerId: number;
  stations: Record<Food, number | null>;
  tray: Record<Food, number>;
  customers: CookingCustomer[];
}
export type CookingAction = { kind: 'station'; food: Food } | { kind: 'serve'; customerId: number };
export type CookingRequest = { type: 'cooking:open' | 'cooking:start' | 'cooking:cancel' }
  | { type: 'cooking:action'; runId: string; sequence: number; action: CookingAction };
export type CookingResponse =
  | { type: 'cooking:board'; entries: FlappyEntry[]; best: number }
  | { type: 'cooking:state'; runId: string; state: CookingState }
  | { type: 'cooking:result'; runId: string; state: CookingState; best: number; coins: number; entries: FlappyEntry[] }
  | { type: 'cooking:error'; message: string; runId?: string };

export function createCooking(seed: number): CookingState {
  return { elapsed: 0, score: 0, served: 0, missed: 0, ended: false, seed: seed >>> 0,
    nextCustomerAt: 0, nextCustomerId: 1, stations: { burger: null, fries: null, drink: null },
    tray: { burger: 0, fries: 0, drink: 0 }, customers: [] };
}
export function cookingLevel(elapsed: number): number { return Math.min(3, 1 + Math.floor(elapsed / 20000)); }
export function stationStatus(state: CookingState, food: Food): 'idle' | 'cooking' | 'ready' | 'burnt' {
  const started = state.stations[food];
  if (started === null) return 'idle';
  const age = state.elapsed - started;
  if (age < COOK_TIMES[food]) return 'cooking';
  return food !== 'drink' && age >= COOK_TIMES[food] + BURN_WINDOW ? 'burnt' : 'ready';
}
function random(state: CookingState): number {
  state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
  return state.seed;
}
export function advanceCooking(state: CookingState, elapsed: number): void {
  if (state.ended || !Number.isFinite(elapsed) || elapsed < state.elapsed) return;
  const target = Math.min(COOKING_DURATION, elapsed);
  while (true) {
    const departure = Math.min(...state.customers.map(customer => customer.leavesAt));
    const eventAt = Math.min(departure, state.nextCustomerAt);
    if (eventAt > target || eventAt >= COOKING_DURATION) break;
    state.elapsed = eventAt;
    const departing = state.customers.filter(customer => customer.leavesAt <= eventAt);
    state.missed += departing.length;
    state.score = Math.max(0, state.score - departing.length * 5);
    state.customers = state.customers.filter(customer => customer.leavesAt > eventAt);
    if (state.nextCustomerAt <= eventAt) {
      const level = cookingLevel(eventAt);
      if (state.customers.length < 3) {
        const choices = [...FOODS];
        const orders: Food[] = [];
        const size = 1 + random(state) % level;
        for (let i = 0; i < size; i++) orders.push(choices.splice(random(state) % choices.length, 1)[0]);
        state.customers.push({ id: state.nextCustomerId++, orders, arrivedAt: eventAt,
          leavesAt: eventAt + [20000, 17000, 14000][level - 1], character: random(state) % 4 });
      }
      state.nextCustomerAt = eventAt + [6500, 5000, 3800][level - 1];
    }
  }
  state.elapsed = target;
  state.ended = target >= COOKING_DURATION;
}
export function applyCookingAction(state: CookingState, action: CookingAction): string | null {
  if (state.ended) return 'The shift has ended.';
  if (action.kind === 'station') {
    const status = stationStatus(state, action.food);
    if (status === 'idle') { state.stations[action.food] = state.elapsed; return null; }
    if (status === 'burnt') { state.stations[action.food] = null; return null; }
    if (status === 'cooking') return 'This food is still cooking.';
    if (state.tray[action.food] >= 2) return 'The tray already holds two of this item.';
    state.tray[action.food]++;
    state.stations[action.food] = null;
    return null;
  }
  const customer = state.customers.find(entry => entry.id === action.customerId);
  if (!customer) return 'This customer has already left.';
  if (customer.orders.some(food => state.tray[food] < 1)) return 'Prepare the whole order before serving.';
  for (const food of customer.orders) state.tray[food]--;
  const quick = customer.leavesAt - state.elapsed > (customer.leavesAt - customer.arrivedAt) / 2;
  state.score += customer.orders.length * 10 + (quick ? 5 : 0);
  state.served++;
  state.customers = state.customers.filter(entry => entry.id !== customer.id);
  return null;
}
export function isCookingAction(value: unknown): value is CookingAction {
  if (!value || typeof value !== 'object') return false;
  const action = value as Record<string, unknown>;
  return action.kind === 'station' ? FOODS.some(food => food === action.food)
    : action.kind === 'serve' && Number.isSafeInteger(action.customerId) && Number(action.customerId) > 0;
}
