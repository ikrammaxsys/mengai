import * as THREE from 'three';
import { AvatarCameraController } from './avatarCameraController';

export class FarmCamera {
  readonly orbit = new AvatarCameraController({ distance: 8.2, height: 4.2 });
  private readonly pivot = new THREE.Vector3();
  private initialized = false;
  private firstPerson = false;

  get isFirstPerson(): boolean { return this.firstPerson; }

  reset(facing: number): void {
    this.orbit.reset();
    this.orbit.initialize(facing);
    this.initialized = false;
  }

  setFirstPerson(enabled: boolean): void {
    this.firstPerson = enabled;
    this.orbit.reset();
    this.initialized = false;
  }

  update(camera: THREE.PerspectiveCamera, pose: { x: number; z: number; facing: number }, delta: number): void {
    if (!this.initialized) {
      this.orbit.initialize(pose.facing);
      this.initialized = true;
    }
    if (this.firstPerson) {
      const heading = this.orbit.updateHeading(pose.facing, delta);
      camera.position.set(pose.x, 1.6, pose.z);
      camera.lookAt(pose.x + Math.sin(heading) * 5, 1.55, pose.z + Math.cos(heading) * 5);
      return;
    }
    this.pivot.set(pose.x, 1.15, pose.z);
    this.orbit.update(camera.position, this.pivot, pose.facing, delta, point =>
      point.x > -16.7 && point.x < -7.3 && point.z > -14.7 && point.z < -5.3 && point.y < 6.9);
    camera.lookAt(this.pivot);
  }
}

export function farmMovementKey(key: string): 'w' | 'a' | 's' | 'd' | null {
  switch (key.toLowerCase()) {
    case 'w': case 'arrowup': return 'w';
    case 's': case 'arrowdown': return 's';
    case 'a': case 'arrowleft': return 'a';
    case 'd': case 'arrowright': return 'd';
    default: return null;
  }
}
