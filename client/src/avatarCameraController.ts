import * as THREE from 'three';
import { shortestAngleDelta } from '../../shared/movement';

export type OrbitDirection = 1 | -1;

const orbitStep = Math.PI / 4;
const holdDelay = 0.28;
const orbitSpeed = Math.PI * 0.7;

export class AvatarCameraController {
  constructor(private readonly arm: { distance: number; height: number } = { distance: 11, height: 7.7 }) {}

  private heading = 0;
  private targetHeading = 0;
  private orbiting = false;
  private held: { direction: OrbitDirection; seconds: number; continuous: boolean } | null = null;
  private zoom = 1;
  private targetZoom = 1;
  private clearance = 1;
  private readonly offset = new THREE.Vector3();
  private readonly probe = new THREE.Vector3();

  get movementHeading(): number | null { return this.orbiting ? this.heading : null; }
  get isHeld(): boolean { return this.held !== null; }

  step(direction: OrbitDirection): void {
    this.orbiting = true;
    this.targetHeading -= direction * orbitStep;
  }

  press(direction: OrbitDirection): void {
    if (this.held) return;
    this.step(direction);
    this.held = { direction, seconds: 0, continuous: false };
  }

  release(direction?: OrbitDirection): void {
    if (direction !== undefined && direction !== this.held?.direction) return;
    if (this.held?.continuous) this.targetHeading = this.heading;
    this.held = null;
  }

  cancel(): void {
    this.release();
    if (this.orbiting) this.targetHeading = this.heading;
  }

  reset(): void {
    this.release();
    this.targetHeading = this.heading;
    this.orbiting = false;
  }

  scroll(pixels: number): void {
    this.targetZoom = THREE.MathUtils.clamp(this.targetZoom * Math.exp(pixels * 0.001), 0.55, 1.65);
  }

  update(
    position: THREE.Vector3,
    pivot: THREE.Vector3,
    facing: number,
    delta: number,
    isObstructed: (point: THREE.Vector3) => boolean,
  ): void {
    this.updateHeading(facing, delta);
    const damping = 1 - Math.exp(-14 * delta);
    this.zoom = THREE.MathUtils.lerp(this.zoom, this.targetZoom, damping);
    this.offset.set(-this.arm.distance * Math.sin(this.heading), this.arm.height, -this.arm.distance * Math.cos(this.heading)).multiplyScalar(this.zoom);

    const samples = Math.ceil(this.offset.length() / 0.2);
    let safeFraction = 1;
    for (let index = 1; index <= samples; index++) {
      this.probe.copy(pivot).addScaledVector(this.offset, index / samples);
      if (isObstructed(this.probe)) {
        let safe = (index - 1) / samples;
        let blocked = index / samples;
        for (let refinement = 0; refinement < 4; refinement++) {
          const middle = (safe + blocked) / 2;
          this.probe.copy(pivot).addScaledVector(this.offset, middle);
          if (isObstructed(this.probe)) blocked = middle;
          else safe = middle;
        }
        safeFraction = Math.max(0.02, safe);
        break;
      }
    }
    this.clearance = Math.min(safeFraction, THREE.MathUtils.lerp(this.clearance, safeFraction, damping));
    position.copy(pivot).addScaledVector(this.offset, this.clearance);
  }

  updateHeading(facing: number, delta: number): number {
    if (this.held) {
      this.held.seconds += delta;
      if (this.held.seconds > holdDelay) {
        this.held.continuous = true;
        this.targetHeading -= this.held.direction * orbitSpeed * Math.min(delta, this.held.seconds - holdDelay);
      }
    }

    const damping = 1 - Math.exp(-14 * delta);
    const rotation = this.orbiting
      ? this.targetHeading - this.heading
      : shortestAngleDelta(this.heading, facing);
    this.heading += rotation * damping;
    if (!this.orbiting) this.targetHeading = this.heading;
    // Rebase both angles together to retain the direction of queued steps.
    const turns = Math.trunc(this.heading / (2 * Math.PI)) * 2 * Math.PI;
    this.heading -= turns;
    this.targetHeading -= turns;
    return this.heading;
  }

  initialize(facing: number): void {
    if (!this.orbiting) this.heading = this.targetHeading = facing;
    this.clearance = 1;
  }
}
