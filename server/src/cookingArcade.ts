import { randomUUID } from 'node:crypto';
import { COOKING_COMPUTER, isCookingAction, type CookingResponse } from '../../shared/cooking.js';
import type { PersistentGameDataStore } from './persistence.js';
import type { Player } from './types.js';
import { CookingSession } from './cookingSession.js';

type Cook = Pick<Player, 'id' | 'name' | 'x' | 'z' | 'inHouse' | 'disconnectedAt' | 'shop'>;
interface Entry { session: CookingSession; room: string; player: Cook }
export class CookingArcade<Key> {
  private readonly runs = new Map<Key, Entry>();
  constructor(private readonly store: PersistentGameDataStore,
    private readonly send: (key: Key, response: CookingResponse) => void,
    private readonly connected: (key: Key) => boolean,
    private readonly wallet: (key: Key, player: Cook) => void) {}

  private near(player: Cook): boolean {
    return player.inHouse && player.disconnectedAt === null
      && Math.hypot(player.x - COOKING_COMPUTER.x, player.z - COOKING_COMPUTER.z) <= COOKING_COMPUTER.radius;
  }
  handle(key: Key, room: string, player: Cook, message: Record<string, unknown>, now = Date.now()): boolean {
    if (typeof message.type !== 'string' || !message.type.startsWith('cooking:')) return false;
    if (message.type === 'cooking:cancel') { this.cancel(key, now); return true; }
    if (!this.near(player)) {
      this.cancel(key, now);
      this.send(key, { type: 'cooking:error', message: 'Walk closer to the Underwater Diner computer.' });
      return true;
    }
    if (message.type === 'cooking:open') {
      this.send(key, { type: 'cooking:board', entries: this.store.flappyBoard('cookingBest').slice(0, 10), best: this.store.flappyBest(room, player.name, 'cookingBest') });
    } else if (message.type === 'cooking:start') {
      if (!this.runs.has(key)) this.runs.set(key, { room, player, session: new CookingSession(randomUUID(), now, Math.floor(Math.random() * 0xffffffff)) });
      const entry = this.runs.get(key)!;
      entry.session.advance(now);
      if (entry.session.state.ended) void this.finish(key, entry);
      else this.snapshot(key, entry);
    } else if (message.type === 'cooking:action') {
      const entry = this.runs.get(key);
      if (!entry || entry.room !== room || entry.player !== player) {
        this.send(key, { type: 'cooking:error', message: 'Start a new shift before cooking.' }); return true;
      }
      if (!isCookingAction(message.action)) {
        this.send(key, { type: 'cooking:error', runId: entry.session.id, message: 'Unknown cooking action.' }); return true;
      }
      const error = entry.session.act(message.runId, message.sequence, message.action, now);
      if (entry.session.state.ended) void this.finish(key, entry);
      else {
        if (error) this.send(key, { type: 'cooking:error', runId: entry.session.id, message: error });
        this.snapshot(key, entry);
      }
    }
    return true;
  }
  tick(now = Date.now()): void {
    for (const [key, entry] of this.runs) {
      entry.session.advance(now);
      if (entry.session.state.ended) void this.finish(key, entry);
      else if (!this.connected(key) || !this.near(entry.player)) {
        this.cancel(key, now);
        if (this.connected(key)) this.send(key, { type: 'cooking:error', message: 'The shift was cancelled because you left the computer.' });
      }
      else this.snapshot(key, entry);
    }
  }
  cancel(key: Key, now = Date.now()): void {
    const entry = this.runs.get(key);
    if (!entry) return;
    entry.session.advance(now);
    if (entry.session.state.ended) void this.finish(key, entry);
    else this.runs.delete(key);
  }
  private snapshot(key: Key, entry: Entry): void {
    this.send(key, { type: 'cooking:state', runId: entry.session.id, state: entry.session.state });
  }
  private async finish(key: Key, entry: Entry): Promise<void> {
    if (this.runs.get(key) !== entry) return;
    this.runs.delete(key);
    try {
      const result = await this.store.recordFlappy(entry.room, entry.player.name, entry.session.state.score, 'cookingBest');
      entry.player.shop = this.store.playerEconomy(entry.room, entry.player.name);
      this.wallet(key, entry.player);
      this.send(key, { type: 'cooking:result', runId: entry.session.id, state: entry.session.state, ...result, entries: this.store.flappyBoard('cookingBest').slice(0, 10) });
    } catch {
      this.send(key, { type: 'cooking:error', message: 'The shift ended, but its result could not be saved. No reward was confirmed.' });
    }
  }
}
