import assert from 'node:assert/strict';
import { FARM_CONFIG, FARM_ANIMALS, isSafeFarmAnimalPosition, isNearFarmEntrance, isNearFarmExit, isWalkableFarmPosition, stepFarmMovement } from '../shared/farmConfig.js';
import { isSafeMovementPosition } from '../shared/movement.js';
import { Box3, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { FarmCamera, farmMovementKey } from '../client/src/farmCamera.js';
import { FarmAnimalHerd } from '../server/src/farmAnimals.js';
import { createFarmCow } from '../client/src/farmAnimals.js';

assert.ok(isSafeMovementPosition(FARM_CONFIG.entrance.x, FARM_CONFIG.entrance.z), 'main gate must be reachable');
assert.ok(isNearFarmEntrance(-22, 21));
assert.equal(isNearFarmEntrance(0, 0), false);
assert.ok(isWalkableFarmPosition(FARM_CONFIG.spawn.x, FARM_CONFIG.spawn.z));
assert.ok(isNearFarmExit(FARM_CONFIG.spawn.x, FARM_CONFIG.spawn.z));
assert.equal(isWalkableFarmPosition(NaN, 0), false);
assert.equal(isWalkableFarmPosition(20, 0), false);
assert.equal(isWalkableFarmPosition(-12, -10), false, 'barn blocks walking');
const blocked = stepFarmMovement({ x: -12, z: -5.3, facing: Math.PI }, 1, 0, 0.05);
assert.equal(blocked.z, -5.3, 'cannot step into the barn');
const walk = stepFarmMovement(FARM_CONFIG.spawn, 1, 0, 0.05);
assert.ok(walk.z < FARM_CONFIG.spawn.z);
assert.equal(walk.moving, true);
assert.ok(Math.hypot(walk.x, walk.z - FARM_CONFIG.spawn.z) <= FARM_CONFIG.moveSpeed * 0.05 + 1e-8);
console.log('Farm bounds, gate accessibility and movement checks passed.');

// Exercise the farm camera with the same controller used by the office map.
for (const [key, expected] of [['W', 'w'], ['ArrowUp', 'w'], ['s', 's'], ['ArrowDown', 's'],
  ['A', 'a'], ['ArrowLeft', 'a'], ['d', 'd'], ['ArrowRight', 'd']]) assert.equal(farmMovementKey(key), expected);
assert.equal(farmMovementKey('Enter'), null);
const farmCamera = new FarmCamera();
const camera = new PerspectiveCamera(58, 1.5, 0.1, 160);
const pose = { x: 0, z: 10, facing: Math.PI };
farmCamera.reset(pose.facing);
const updateCamera = (seconds = 1) => {
  for (let frame = 0; frame < seconds * 60; frame++) farmCamera.update(camera, pose, 1 / 60);
};
updateCamera();
const behind = camera.position.clone();
assert.ok(behind.z > pose.z && behind.y > 2, 'third person camera follows behind the avatar');
farmCamera.orbit.press(1);
farmCamera.orbit.release(1);
updateCamera();
assert.ok(camera.position.distanceTo(behind) > 2, 'bracket keys orbit the camera');
farmCamera.orbit.reset();
updateCamera();
assert.ok(camera.position.distanceTo(behind) < 0.05, 'backslash restores follow view');
farmCamera.orbit.scroll(-400);
updateCamera();
assert.ok(camera.position.distanceTo(new Vector3(pose.x, 1.15, pose.z)) < behind.distanceTo(new Vector3(pose.x, 1.15, pose.z)), 'zoom moves closer');
farmCamera.orbit.press(-1);
updateCamera(0.5);
farmCamera.orbit.cancel();
assert.equal(farmCamera.orbit.isHeld, false, 'blur/chat cancels held orbit');
farmCamera.setFirstPerson(true);
updateCamera();
assert.ok(camera.position.distanceTo(new Vector3(pose.x, 1.6, pose.z)) < 0.001);
farmCamera.setFirstPerson(false);
updateCamera();
assert.ok(camera.position.distanceTo(new Vector3(pose.x, 1.6, pose.z)) > 2);
console.log('Farm keyboard mapping, follow camera, orbit, reset, zoom, cancellation and view switching checks passed.');

let seed = 12345;
const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const herd = new FarmAnimalHerd(0, random);
const initial = herd.snapshot();
assert.equal(initial.filter(animal => animal.kind === 'chicken').length, FARM_ANIMALS.chicken.count);
assert.equal(initial.filter(animal => animal.kind === 'cow').length, FARM_ANIMALS.cow.count);
assert.equal(new Set(initial.map(animal => animal.id)).size, initial.length);
const moved = new Set<string>();
let previous = initial;
for (let now = 50; now <= 180_000; now += 50) {
  herd.update(now);
  const animals = herd.snapshot();
  for (const [index, animal] of animals.entries()) {
    assert.ok(isSafeFarmAnimalPosition(animal.x, animal.z, animal.kind), `${animal.id} stays clear of buildings, crops, fence and gate`);
    const distance = Math.hypot(animal.x - previous[index].x, animal.z - previous[index].z);
    assert.ok(distance <= FARM_ANIMALS[animal.kind].speed * 0.05 + 1e-8, 'animals cannot teleport');
    if (Math.hypot(animal.x - initial[index].x, animal.z - initial[index].z) > 0.5) moved.add(animal.id);
  }
  previous = animals;
}
assert.equal(moved.size, initial.length, 'every chicken and cow must wander');
assert.equal(isSafeFarmAnimalPosition(0, 15, 'chicken'), false, 'arrival stays clear');
assert.equal(isSafeFarmAnimalPosition(-12, -10, 'cow'), false, 'cows cannot enter the barn');
assert.equal(isSafeFarmAnimalPosition(10, 8, 'chicken'), false, 'chickens cannot walk through crop beds');
const saved = herd.snapshot();
saved[0].x = 999;
assert.notEqual(herd.snapshot()[0].x, 999, 'snapshots cannot mutate authoritative animal state');
const cow = createFarmCow('#f1e9d8');
assert.equal(cow.legs.length, 4);
const bounds = new Box3().setFromObject(cow.root);
assert.ok(bounds.min.y >= -0.02 && bounds.max.y < 2.2, 'cow fits the farm scale and stands on the ground');
cow.root.traverse(part => {
  if (!(part instanceof Mesh)) return;
  const positions = part.geometry.getAttribute('position');
  for (let index = 0; index < positions.count; index++) {
    assert.ok(Number.isFinite(positions.getX(index)) && Number.isFinite(positions.getY(index)) && Number.isFinite(positions.getZ(index)));
  }
});
console.log('Farm animal checks passed: counts, three-minute wandering simulation, safe paths, speed limits, immutable snapshots and cow geometry.');
