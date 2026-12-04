import { FISH_CONFIG } from '../../shared/fishConfig';
import { shortestAngleDelta } from '../../shared/movement';

interface Pose { x: number; z: number; facing: number }

export class RemoteRecovery {
  private previous: Pose | null = null;
  private latestTime = -Infinity;
  private predicted = false;
  private offset: Pose = { x: 0, z: 0, facing: 0 };
  private startedAt = -Infinity;

  update(target: Pose, latestTime: number, predicting: boolean, now: number): Pose {
    if (this.previous) {
      const distance = Math.hypot(this.previous.x - target.x, this.previous.z - target.z);
      if (distance >= FISH_CONFIG.sync.hardCorrectionDistance) {
        this.startedAt = -Infinity;
      } else if (latestTime > this.latestTime && this.predicted) {
        this.offset = {
          x: this.previous.x - target.x,
          z: this.previous.z - target.z,
          facing: shortestAngleDelta(target.facing, this.previous.facing),
        };
        this.startedAt = now;
      }
    }
    const remaining = Math.max(0, 1 - (now - this.startedAt) / FISH_CONFIG.sync.correctionBlendMs);
    const pose = {
      x: target.x + this.offset.x * remaining,
      z: target.z + this.offset.z * remaining,
      facing: target.facing + this.offset.facing * remaining,
    };
    this.previous = pose;
    this.latestTime = latestTime;
    this.predicted = predicting;
    return pose;
  }
}
