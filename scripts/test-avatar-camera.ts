import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { AvatarCameraController } from '../client/src/avatarCameraController';
import { shortestAngleDelta } from '../shared/movement';

const camera = new AvatarCameraController();
const pivot = new Vector3(18, 0.8, -12);
const position = new Vector3();
const unobstructed = () => false;
const facing = Math.PI / 6;
const update = (seconds: number, fps = 60) => {
  for (let frame = 0; frame < seconds * fps; frame++) {
    camera.update(position, pivot, facing, 1 / fps, unobstructed);
  }
};
function near(actual: number, expected: number, tolerance = 0.01): void {
  assert.ok(Math.abs(actual - expected) < tolerance, `Expected ${expected}, received ${actual}`);
}

camera.initialize(facing);
update(1);
const defaultPosition = position.clone();
near(position.y, 8.5);
near(Math.hypot(position.x - pivot.x, position.z - pivot.z), 11);

camera.press(1);
camera.release();
update(1);
near(camera.movementHeading!, facing - Math.PI / 4);
camera.step(-1);
update(1);
near(position.distanceTo(defaultPosition), 0);

camera.press(1);
camera.release(-1);
assert.equal(camera.isHeld, true);
let revolution = 0;
let previousHeading = camera.movementHeading!;
for (let frame = 0; frame < 240; frame++) {
  update(1 / 60);
  const heading = camera.movementHeading!;
  revolution -= shortestAngleDelta(previousHeading, heading);
  previousHeading = heading;
}
assert.ok(revolution > 2 * Math.PI);
camera.release();
update(1);
near(shortestAngleDelta(previousHeading, camera.movementHeading!), 0);

camera.press(-1);
update(0.5, 30);
assert.ok(shortestAngleDelta(previousHeading, camera.movementHeading!) > Math.PI / 4);
camera.cancel();
const stopped = position.clone();
update(1, 120);
near(position.distanceTo(stopped), 0);
camera.reset();
update(1);
assert.equal(camera.movementHeading, null);
near(position.distanceTo(defaultPosition), 0);

camera.scroll(-300);
update(1);
assert.ok(position.distanceTo(pivot) < defaultPosition.distanceTo(pivot));
camera.update(position, pivot, facing, 1 / 60, (point) => point.z < pivot.z - 2);
assert.ok(position.z >= pivot.z - 2);
const obstructedDistance = position.distanceTo(pivot);
update(1 / 60);
assert.ok(position.distanceTo(pivot) > obstructedDistance);
assert.ok(position.distanceTo(pivot) < defaultPosition.distanceTo(pivot));
console.log('Avatar camera checks passed: default pose, steps, continuous rotation, release, cancellation, reset, zoom and obstacle clearance.');
