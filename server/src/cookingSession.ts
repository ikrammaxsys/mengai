import { advanceCooking, applyCookingAction, createCooking, type CookingAction } from '../../shared/cooking.js';

export class CookingSession {
  readonly state;
  private sequence = 0;
  constructor(readonly id: string, readonly startedAt: number, seed: number) { this.state = createCooking(seed); }
  advance(now: number): void { advanceCooking(this.state, Math.max(0, now - this.startedAt)); }
  act(id: unknown, sequence: unknown, action: CookingAction, now: number): string | null {
    this.advance(now);
    if (id !== this.id || !Number.isSafeInteger(sequence) || sequence !== this.sequence + 1) return 'This action belongs to an expired or repeated request.';
    this.sequence++;
    return applyCookingAction(this.state, action);
  }
}
