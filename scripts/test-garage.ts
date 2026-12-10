import assert from 'node:assert/strict';
import { Rooms } from '../server/src/rooms.js';
import { WORLD_CONFIG } from '../shared/worldConfig.js';
import { isInsideGarageCollider, isSafeMovementPosition } from '../shared/movement.js';
import {
  GARAGE_BOX_COLLIDERS,
  GARAGE_CONFIG,
  GARAGE_LANDMARKS,
  getGarageDoorWorldPosition,
  getGarageZoneName,
  isInsideGarageWorld,
  isNearGarageExitGate,
  isNearGarageRaceRegister,
  stepGarageCar,
  type GarageCarState,
} from '../shared/garageConfig.js';
import {
  advanceSepangProgress,
  getDistanceToSepangTrack,
  getSepangBoostPads,
  getSepangGridSlotPose,
  getSepangItemBoxPositions,
  isInSepangPitLane,
  isInsideSepangBounds,
  isInsideSepangStadiumBounds,
  isSepangFacingWrongWay,
  isSepangForwardDirection,
  SEPANG_CHECKPOINT_INDICES,
  SEPANG_CONFIG,
  SEPANG_PIT_ZONE,
  SEPANG_TRACK_POINTS,
  stepSepangCar,
  type SepangProgressState,
} from '../shared/sepangConfig.js';

// Exterior Mini Car Garage collider blocks the building footprint, while the entrance spot is walkable.
assert.equal(isInsideGarageCollider(WORLD_CONFIG.garage.x, WORLD_CONFIG.garage.z), true);
assert.equal(isSafeMovementPosition(WORLD_CONFIG.garage.x, WORLD_CONFIG.garage.z), false);

const door = getGarageDoorWorldPosition();
assert.equal(isInsideGarageCollider(door.x, door.z, 0.55), false);
assert.equal(isSafeMovementPosition(door.x, door.z), true);

// Open-world map spawn, exit gate, and roads are drivable; courts/booths and out-of-bounds are blocked.
assert.equal(isInsideGarageWorld(GARAGE_CONFIG.spawn.x, GARAGE_CONFIG.spawn.z), true);
assert.equal(isInsideGarageWorld(GARAGE_CONFIG.exitGate.x, GARAGE_CONFIG.exitGate.z), true);
assert.equal(isNearGarageExitGate(GARAGE_CONFIG.exitGate.x, GARAGE_CONFIG.exitGate.z), true);
assert.equal(isNearGarageExitGate(0, 20), false);
for (let d = -125; d <= 125; d += 5) {
  assert.equal(isInsideGarageWorld(0, d), true, `N-S avenue should be clear at z=${d}`);
  assert.equal(isInsideGarageWorld(d, 0), true, `E-W avenue should be clear at x=${d}`);
}

const raceBoothBox = GARAGE_BOX_COLLIDERS[1];
assert.equal(
  isInsideGarageWorld((raceBoothBox.minX + raceBoothBox.maxX) / 2, (raceBoothBox.minZ + raceBoothBox.maxZ) / 2),
  false,
);
assert.equal(isInsideGarageWorld(GARAGE_CONFIG.mapBounds.maxX + 5, 0), false);
assert.equal(isInsideGarageWorld(Number.NaN, 0), false);

// Car accelerates, steers, and stays inside bounds.
let car: GarageCarState = { x: GARAGE_CONFIG.spawn.x, z: GARAGE_CONFIG.spawn.z, facing: 0, speed: 0, boostUntil: 0 };
for (let i = 0; i < 20; i++) {
  car = stepGarageCar(car, { forward: 1, turn: 0, boost: false, brake: false }, 0.05, 1000 + i * 50);
}
assert.ok(car.speed > 5, `expected car to accelerate, got speed=${car.speed}`);
assert.ok(car.z > 0, `expected car facing 0 to move +Z, got z=${car.z}`);

// Shift boost allows higher top speed.
let boosted: GarageCarState = { x: 0, z: 10, facing: 0, speed: GARAGE_CONFIG.car.maxSpeed, boostUntil: 0 };
boosted = stepGarageCar(boosted, { forward: 1, turn: 0, boost: true, brake: false }, 0.05, 5000);
assert.ok(boosted.speed > GARAGE_CONFIG.car.maxSpeed);

// Zone naming & landmark metadata (race register).
assert.equal(getGarageZoneName(0, -12), 'Mini Car Garage Hub');
assert.equal(getGarageZoneName(18, 22), 'Car Race Register');
assert.ok(GARAGE_LANDMARKS.some((l) => l.kind === 'race-register'));
assert.equal(isNearGarageRaceRegister(10, 22), true);
assert.equal(isNearGarageRaceRegister(0, -12), false);

// Sepang Circuit geometry, grid slots, locked countdown, and lap progression.
assert.ok(SEPANG_TRACK_POINTS.length >= 100);
const slot0 = getSepangGridSlotPose(0);
assert.equal(isInsideSepangBounds(slot0.x, slot0.z), true);
assert.equal(isInsideSepangBounds(999, 999), false);

const lockedCar = stepSepangCar({ x: slot0.x, z: slot0.z, facing: slot0.facing, speed: 0 }, { forward: 1, turn: 0 }, 0.05, 1000, true);
assert.equal(lockedCar.x, slot0.x);
assert.equal(lockedCar.speed, 0);

const movingCar = stepSepangCar({ x: slot0.x, z: slot0.z, facing: slot0.facing, speed: 0 }, { forward: 1, turn: 0 }, 0.1, 1000, false);
assert.ok(movingCar.speed > 0 && movingCar.x < slot0.x, 'car on grid should accelerate along -X toward Turn 1');

let straightCar: GarageCarState = { x: slot0.x, z: slot0.z, facing: slot0.facing, speed: 0 };
for (let i = 0; i < 40; i++) {
  straightCar = stepSepangCar(straightCar, { forward: 1, turn: 0 }, 0.05, 1000 + i * 50, false, true);
}
assert.ok(straightCar.x < 0 && straightCar.speed > 20, `car should pass start/finish line at full speed, got x=${straightCar.x}, speed=${straightCar.speed}`);

// Lane restriction: cannot go outside asphalt lane or reverse/turn wrong way during race.
assert.equal(isInsideSepangBounds(slot0.x, slot0.z + 12), false);
let wallSlideCar: GarageCarState = { x: slot0.x, z: slot0.z + SEPANG_CONFIG.laneHalfWidth - 0.1, facing: slot0.facing + 0.5, speed: 22 };
for (let i = 0; i < 30; i++) {
  wallSlideCar = stepSepangCar(wallSlideCar, { forward: 1, turn: 0 }, 0.016, 1000 + i * 16, false, true);
}
assert.ok(wallSlideCar.speed > 18, `car should glide along lane wall without stopping, got speed=${wallSlideCar.speed}`);
assert.ok(getDistanceToSepangTrack(wallSlideCar.x, wallSlideCar.z).distance <= SEPANG_CONFIG.laneHalfWidth + 0.05);

const reverseAttempt = stepSepangCar({ x: slot0.x, z: slot0.z, facing: slot0.facing, speed: 0 }, { forward: -1, turn: 0 }, 0.1, 1000, false, true);
assert.ok(reverseAttempt.speed < 0, 'reverse gear is allowed with wrong-way warning');

assert.equal(isSepangFacingWrongWay(slot0.x, slot0.z, Math.PI / 2, 10), true);
assert.equal(isSepangFacingWrongWay(slot0.x, slot0.z, slot0.facing, 10), false);
assert.equal(isSepangForwardDirection(slot0.x, slot0.z, -2, 0), true);
assert.equal(isSepangForwardDirection(slot0.x, slot0.z, 2, 0), false);

// Boost pad triggers temporary turbo speed boost.
const pads = getSepangBoostPads();
assert.ok(pads.length >= 4);
const padBoosted = stepSepangCar({ x: pads[0].x, z: pads[0].z, facing: pads[0].yaw, speed: 48, boostUntil: 0 }, { forward: 1, turn: 0 }, 0.05, 5000, false, true);
assert.ok((padBoosted.boostUntil ?? 0) > 5000);
assert.ok(padBoosted.speed > 48);

// Drift-to-Boost charges during Space+Turn and fires turbo on release.
let driftCar: GarageCarState = { x: slot0.x, z: slot0.z, facing: slot0.facing, speed: 40, driftMs: 0, boostUntil: 0 };
for (let i = 0; i < 12; i++) {
  driftCar = stepSepangCar(driftCar, { forward: 1, turn: 1, brake: true }, 0.05, 10000 + i * 50, false, true);
}
assert.ok((driftCar.driftMs ?? 0) >= 500, 'drift should charge while holding brake + turn');
driftCar = stepSepangCar(driftCar, { forward: 1, turn: 0, brake: false }, 0.05, 10600, false, true);
assert.ok((driftCar.boostUntil ?? 0) > 10600, 'releasing charged drift should trigger Mini-Turbo');

// Mystery item box positions exist along track.
assert.equal(getSepangItemBoxPositions().length, 4);

// Free-roam after race finish allows driving outside the lane and reversing inside stadium bounds, while blocking grandstands/objects.
assert.equal(isInsideSepangStadiumBounds(0, 120), true);
assert.equal(isInsideSepangStadiumBounds(26, 20.5), false, 'Main Grandstand should block free-roam');
assert.equal(isInsideSepangStadiumBounds(-206, -12), false, 'Marc Marquez Tribune should block free-roam');
assert.equal(isInsideSepangStadiumBounds(500, 500), false);
const freeRoamCar = stepSepangCar({ x: 0, z: 60, facing: 0, speed: 30 }, { forward: 1, turn: 0 }, 0.1, 12000, false, false);
assert.ok(freeRoamCar.z > 60 && getDistanceToSepangTrack(freeRoamCar.x, freeRoamCar.z).distance > SEPANG_CONFIG.laneHalfWidth);
const hitStand = stepSepangCar({ x: 26, z: 32.0, facing: Math.PI, speed: 30 }, { forward: 1, turn: 0 }, 0.1, 12000, false, false);
assert.ok(isInsideSepangStadiumBounds(hitStand.x, hitStand.z), 'car should not penetrate Main Grandstand');

// Pit lane repairs tire/car health; wet track lengthens braking.
const pitX = (SEPANG_PIT_ZONE.minX + SEPANG_PIT_ZONE.maxX) / 2;
const pitZ = (SEPANG_PIT_ZONE.minZ + SEPANG_PIT_ZONE.maxZ) / 2;
assert.equal(isInSepangPitLane(pitX, pitZ), true);
const repaired = stepSepangCar({ x: pitX, z: pitZ, facing: -Math.PI / 2, speed: 20, carHealth: 50 }, { forward: 1, turn: 0 }, 0.1, 13000, false, true, false);
assert.ok((repaired.carHealth ?? 0) > 50, 'pit lane should repair car/tire health');

const dryBrake = stepSepangCar({ x: slot0.x, z: slot0.z, facing: slot0.facing, speed: 40 }, { forward: 0, turn: 0, brake: true }, 0.1, 13000, false, true, false);
const wetBrake = stepSepangCar({ x: slot0.x, z: slot0.z, facing: slot0.facing, speed: 40 }, { forward: 0, turn: 0, brake: true }, 0.1, 13000, false, true, true);
assert.ok(wetBrake.speed > dryBrake.speed, 'wet track should have longer braking distance');

let prog: SepangProgressState = { lap: 0, checkpoint: 0, progress: 0, finished: false, finishTimeMs: null };
for (let lap = 0; lap < SEPANG_CONFIG.totalLaps; lap++) {
  for (let cp = 1; cp <= SEPANG_CHECKPOINT_INDICES.length; cp++) {
    const targetIdx = SEPANG_CHECKPOINT_INDICES[cp % SEPANG_CHECKPOINT_INDICES.length];
    const pt = SEPANG_TRACK_POINTS[targetIdx];
    prog = advanceSepangProgress(prog, pt.x, pt.z, 1000, 1000 + (lap * 10 + cp) * 1000, SEPANG_CONFIG.totalLaps);
  }
}
assert.equal(prog.finished, true);
assert.equal(prog.lap, SEPANG_CONFIG.totalLaps);
assert.ok(prog.finishTimeMs !== null && prog.finishTimeMs > 0);

// Rooms snapshot excludes players driving inside the open-world garage map.
const rooms = new Rooms();
const fakeSocket = { readyState: 1, send() {}, close() {} } as unknown as Parameters<Rooms['createPlayer']>[2];
const created = rooms.createPlayer('test-garage-room', 'Driver1', fakeSocket);
assert.ok(typeof created !== 'string');
created.player.inGarage = true;
assert.equal(rooms.snapshot(created.room).some((p) => p.id === created.player.id), false);

console.log('test-garage.ts passed');
