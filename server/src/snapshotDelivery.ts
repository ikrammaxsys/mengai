import { FISH_CONFIG } from '../../shared/fishConfig.js';

export function canSendSnapshot(bufferedAmount: number): boolean {
  return bufferedAmount <= FISH_CONFIG.sync.maxBufferedMovementBytes;
}
