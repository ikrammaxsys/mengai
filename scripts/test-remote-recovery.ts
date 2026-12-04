import assert from 'node:assert/strict';
import { RemoteRecovery } from '../client/src/remoteRecovery';
import { FISH_CONFIG } from '../shared/fishConfig';
import { shortestAngleDelta } from '../shared/movement';
import { canSendSnapshot } from '../server/src/snapshotDelivery';

function near(actual: number, expected: number): void {
  assert.ok(Math.abs(actual - expected) < 0.000001, `${actual} != ${expected}`);
}

for (const gapMs of [50, 250]) {
  const recovery = new RemoteRecovery();
  const predicted = { x: 2, z: 1, facing: Math.PI - 0.05 };
  recovery.update(predicted, 1000, true, 0);
  const corrected = { x: 1.5, z: 0.75, facing: -Math.PI + 0.05 };
  const first = recovery.update(corrected, 1000 + gapMs, false, gapMs);
  near(first.x, predicted.x);
  near(first.z, predicted.z);
  near(shortestAngleDelta(predicted.facing, first.facing), 0);
  const midpoint = recovery.update(corrected, 1000 + gapMs, false, gapMs + FISH_CONFIG.sync.correctionBlendMs / 2);
  near(midpoint.x, 1.75);
  const settled = recovery.update(corrected, 1000 + gapMs, false, gapMs + FISH_CONFIG.sync.correctionBlendMs);
  near(settled.x, corrected.x);
  near(settled.z, corrected.z);
  near(shortestAngleDelta(corrected.facing, settled.facing), 0);
}

const moving = new RemoteRecovery();
moving.update({ x: 0, z: 0, facing: 0 }, 1000, false, 0);
near(moving.update({ x: 0.1, z: 0, facing: 0 }, 1050, false, 16).x, 0.1);

const teleport = new RemoteRecovery();
teleport.update({ x: 0, z: 0, facing: 0 }, 1000, true, 0);
near(teleport.update({ x: 20, z: 0, facing: 0 }, 1050, false, 50).x, 20);

const repeatedDelay = new RemoteRecovery();
repeatedDelay.update({ x: 1, z: 0, facing: 0 }, 1000, true, 0);
repeatedDelay.update({ x: 0.5, z: 0, facing: 0 }, 1050, true, 50);
const before = repeatedDelay.update({ x: 0.6, z: 0, facing: 0 }, 1050, true, 75);
near(repeatedDelay.update({ x: 0.7, z: 0, facing: 0 }, 1100, true, 100).x, before.x);
repeatedDelay.update({ x: 0.8, z: 0, facing: 0 }, 1150, false, 125);
near(repeatedDelay.update({ x: 20, z: 0, facing: 0 }, 1200, false, 150).x, 20);

assert.equal(canSendSnapshot(0), true);
assert.equal(canSendSnapshot(FISH_CONFIG.sync.maxBufferedMovementBytes + 1), false);
console.log('Remote movement recovery checks passed.');
