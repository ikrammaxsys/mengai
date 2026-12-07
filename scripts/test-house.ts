import assert from 'node:assert/strict';
import { Group } from 'three';
import { AvatarCameraController } from '../client/src/avatarCameraController.js';
import { Rooms } from '../server/src/rooms.js';
import { updateHouseGhost } from '../server/src/houseGhost.js';
import { createPlayerCharacter } from '../client/src/characterModel.js';
import { HouseView } from '../client/src/houseView.js';
import { WORLD_CONFIG } from '../shared/worldConfig.js';
import { isInsideHouseCollider as isInsideExteriorHouseCollider, isSafeMovementPosition } from '../shared/movement.js';
import {
  clampHousePosition,
  findNearestHouseSeat,
  getHouseDoorWorldPosition,
  HOUSE_CONFIG,
  HOUSE_JUKEBOX_TV,
  HOUSE_SEATS,
  isInsideHouseBounds,
  isNearHouseJukebox,
  resolveHouseCameraTarget,
  stepHouseMovement,
} from '../shared/houseConfig.js';

// Exterior house collider blocks the house footprint, while the front door spot is safely walkable.
assert.equal(isInsideExteriorHouseCollider(WORLD_CONFIG.house.x, WORLD_CONFIG.house.z), true);
assert.equal(isSafeMovementPosition(WORLD_CONFIG.house.x, WORLD_CONFIG.house.z), false);

const door = getHouseDoorWorldPosition();
assert.equal(isInsideExteriorHouseCollider(door.x, door.z, 0.55), false);
assert.equal(isSafeMovementPosition(door.x, door.z), true);

// Interior spawn (top-left of Room 1), exit door, and all vertical connecting doorways are walkable.
assert.equal(isInsideHouseBounds(HOUSE_CONFIG.spawn.x, HOUSE_CONFIG.spawn.z), true);
assert.equal(isInsideHouseBounds(HOUSE_CONFIG.exitDoor.x, HOUSE_CONFIG.exitDoor.z), true);
assert.equal(isInsideHouseBounds(2.4, -14), true, 'Room 1 <-> Room 2 doorway should be walkable');
assert.equal(isInsideHouseBounds(-6.7, 6), true, 'Room 2 <-> Room 3 transition should be open');
assert.equal(isInsideHouseBounds(2, 6), true, 'Room 2 <-> Room 3 should have no dividing wall');
assert.equal(isInsideHouseBounds(-1.6, -26.4), true, 'Discovery Room doorway should be walkable');
assert.equal(isInsideHouseBounds(-9.0, -25.8), true, 'Room 1 <-> West corridor doorway should be walkable');
assert.equal(isInsideHouseBounds(-9.0, -29.4), true, 'Room 1 <-> West Room 1 corridor opening should be walkable');
assert.equal(isInsideHouseBounds(-10.1, -27.5), false, 'West corridor wall at z = -27.5 should block');
assert.equal(isInsideHouseBounds(-10.1, -11.4, false, false), false, 'Toilet entrance security door should block when locked');
assert.equal(isInsideHouseBounds(-10.1, -11.4, false, true), true, 'Toilet entrance security door should allow walking through when unlocked');
assert.equal(isInsideHouseBounds(-9.0, -12.6), true, 'Turn right into Room 2 after Access Door should be walkable');
assert.equal(isInsideHouseBounds(-10.1, -14.0), true, 'Go straight north toward Room 1 after Access Door should be walkable');
assert.equal(isInsideHouseBounds(-15.0, -29.5), true, 'West Room 1 interior should be walkable');
assert.equal(isInsideHouseBounds(-15.0, -24.8), true, 'West Room 2 interior should be walkable');
assert.equal(isInsideHouseBounds(-13.8, -18.0), true, 'Meeting Room walkway should be walkable');
assert.equal(isInsideHouseBounds(-17.2, -15.8), false, 'ROOM 4iC conference table should block movement');
assert.equal(isInsideHouseBounds(-15.4, -12.4), true, 'Extended Meeting Room behind sofa should be walkable');
assert.equal(isInsideHouseBounds(-11.8, -12.7), true, 'Sofa lounge area in front of Meeting Room glass wall should be walkable');
assert.equal(isInsideHouseBounds(-13.5, -9.2), true, 'Toilet 1 interior should be walkable');
assert.equal(isInsideHouseBounds(-13.5, -4.7), true, 'Toilet 2 interior should be walkable');
assert.equal(isInsideHouseBounds(-10.1, -7.5), true, 'North-South Toilet Hallway should be walkable');
assert.equal(isInsideHouseBounds(-12.0, 2.0), false, 'Area west of lower Room 2 should be outside bounds');
assert.equal(isInsideHouseBounds(-7.2, 15.6), true, 'Innovation Studio doorway should be walkable');
assert.equal(isInsideHouseBounds(2.4, 15.6), true, 'Innovation Lab doorway should be walkable');

// Dividing walls, desks, and out-of-bounds positions are blocked.
assert.equal(isInsideHouseBounds(-4, -14), false, 'Room 1 <-> Room 2 dividing wall should block');
assert.equal(isInsideHouseBounds(1.0, 19.0, false), false, 'Middle folding glass door should block when closed');
assert.equal(isInsideHouseBounds(1.0, 19.0, true), true, 'Middle folding glass door should allow walking through when open');
assert.equal(isInsideHouseBounds(HOUSE_CONFIG.mapBounds.maxX + 1, 0), false);
assert.equal(isInsideHouseBounds(0, HOUSE_CONFIG.mapBounds.minZ - 1), false);
assert.equal(isInsideHouseBounds(Number.NaN, 0), false);

// Clamping keeps movement inside the outer office bounds.
const clamped = clampHousePosition(99, -99);
assert.ok(clamped.x <= HOUSE_CONFIG.mapBounds.maxX - HOUSE_CONFIG.playerCollisionRadius);
assert.ok(clamped.z >= HOUSE_CONFIG.mapBounds.minZ + HOUSE_CONFIG.playerCollisionRadius);

// Stepping forward from spawn moves south into Room 1 cleanly.
const stepped = stepHouseMovement(HOUSE_CONFIG.spawn, 1, 0, 0.1);
assert.ok(stepped.z > HOUSE_CONFIG.spawn.z);
assert.equal(isInsideHouseBounds(stepped.x, stepped.z), true);

// Every office chair is registered in HOUSE_SEATS with unique IDs and nearest-seat lookup skips occupied chairs.
assert.ok(HOUSE_SEATS.length >= 80, `expected all office chairs to be sittable, got ${HOUSE_SEATS.length}`);
const seatIds = new Set(HOUSE_SEATS.map((seat) => seat.id));
assert.equal(seatIds.size, HOUSE_SEATS.length, 'seat IDs must be unique');
const firstSeat = HOUSE_SEATS[0];
assert.equal(findNearestHouseSeat(firstSeat.x, firstSeat.z)?.id, firstSeat.id);
assert.notEqual(findNearestHouseSeat(firstSeat.x, firstSeat.z, new Set([firstSeat.id]))?.id, firstSeat.id);

// Spring-arm camera stops in front of hallway walls so the player is never occluded when turning sideways.
const hallwayCam = resolveHouseCameraTarget(-10.1, -8.5, Math.PI / 2, 5.2, false, true);
assert.ok(hallwayCam.x >= -11.2, `camera must stay inside toilet hallway, got x=${hallwayCam.x}`);
assert.ok(hallwayCam.distance < 1.5, `camera should pull in close to hallway wall, got dist=${hallwayCam.distance}`);

assert.ok(isInsideHouseBounds(HOUSE_JUKEBOX_TV.x - 1.5, HOUSE_JUKEBOX_TV.z));
assert.ok(isNearHouseJukebox(HOUSE_JUKEBOX_TV.x - 1.5, HOUSE_JUKEBOX_TV.z));
assert.ok(!isNearHouseJukebox(HOUSE_JUKEBOX_TV.x - 3, HOUSE_JUKEBOX_TV.z));
assert.ok(isNearHouseJukebox(HOUSE_JUKEBOX_TV.x - 3, HOUSE_JUKEBOX_TV.z, 1));
assert.ok(!isNearHouseJukebox(HOUSE_CONFIG.spawn.x, HOUSE_CONFIG.spawn.z, 1));

// Run the office renderer's outfit update without starting WebGL.
const officeView = HouseView.prototype;
const avatar: Parameters<HouseView['applyCosmetics']>[0] = {
  group: new Group(), character: createPlayerCharacter('#4cb89b'), color: '#4cb89b',
  strawHat: new Group(), accessories: {}, equipped: { head: 'coral-beanie', body: 'fishing-vest' },
  label: Object.create(null), targetX: 0, targetZ: 0, targetFacing: 0, moving: false, seatedSeatId: null,
};
officeView['applyCosmetics'](avatar);
const vest = avatar.accessories.body?.model;
assert.equal(vest?.parent, avatar.character.root);
assert.equal(avatar.accessories.head?.model.parent, avatar.character.root);
officeView['applyCosmetics'](avatar);
assert.equal(avatar.accessories.body?.model, vest);
avatar.equipped = { head: 'coral-beanie', body: 'classic-tuxedo' };
officeView['applyCosmetics'](avatar);
assert.equal(vest?.parent, null);
const tuxedo = avatar.accessories.body?.model;
assert.equal(tuxedo?.parent, avatar.character.root);
assert.equal(avatar.character.bodyMaterial.color.getHexString(), '20242b');
assert.equal(avatar.character.root.getObjectByName('player-collar')?.visible, false);
avatar.equipped = { head: 'coral-beanie', body: 'baju-melayu' };
officeView['applyCosmetics'](avatar);
assert.equal(tuxedo?.parent, null);
const bajuMelayu = avatar.accessories.body?.model;
assert.ok(bajuMelayu?.getObjectByName('baju-melayu-samping'));
assert.equal(bajuMelayu?.parent, avatar.character.root);
assert.equal(avatar.character.bodyMaterial.color.getHexString(), '236b55');
assert.equal(avatar.character.root.getObjectByName('player-collar')?.visible, false);
avatar.equipped = { head: 'straw-hat' };
officeView['applyCosmetics'](avatar);
assert.equal(tuxedo?.parent, null);
assert.equal(bajuMelayu?.parent, null);
assert.equal(avatar.character.bodyMaterial.color.getHexString(), '4cb89b');
assert.equal(avatar.character.root.getObjectByName('player-collar')?.visible, true);
assert.equal(vest?.parent, null);
assert.equal(avatar.accessories.head, undefined);
assert.equal(avatar.strawHat.visible, true);

console.log('House office checks passed.');

// Exercise the authoritative hunt with protected and unprotected players together.
const rooms = new Rooms();
const protectedJoin = rooms.createPlayer('ghost-test', 'Protected', {} as never);
const otherJoin = rooms.createPlayer('ghost-test', 'Other', {} as never);
assert.ok(typeof protectedJoin !== 'string' && typeof otherJoin !== 'string');
if (typeof protectedJoin === 'string' || typeof otherJoin === 'string') throw new Error('Join failed');
const { room: ghostRoom, player: protectedPlayer } = protectedJoin;
const otherPlayer = otherJoin.player;
const talismanId = 'tangkal-halau-hantu';
protectedPlayer.shop.ownedItems.push(talismanId);
protectedPlayer.shop.equipped.held = talismanId;
for (const player of [protectedPlayer, otherPlayer]) Object.assign(player, { inHouse: true, x: 0, z: 0 });
Object.assign(ghostRoom.houseGhost, { active: true, x: 0, z: 0, huntEndsAt: 10000, lastTickAt: 1000 });
const caughtIds: string[] = [];
const caught = (player: typeof protectedPlayer) => { caughtIds.push(player.id); };
const notify = () => {};
updateHouseGhost(ghostRoom, 1000, notify, caught);
assert.deepEqual(caughtIds, [otherPlayer.id], 'Only the unprotected player is caught at the same position');
otherPlayer.inHouse = false;
caughtIds.length = 0;
updateHouseGhost(ghostRoom, 1000, notify, caught);
assert.deepEqual(caughtIds, [], 'A lone protected player remains safe');
protectedPlayer.x = 1;
updateHouseGhost(ghostRoom, 1100, notify, caught);
assert.ok(ghostRoom.houseGhost.x > 0, 'Ghost still moves when everyone is protected');
assert.deepEqual(caughtIds, [], 'Movement does not remove protection');
protectedPlayer.x = 0;
ghostRoom.houseGhost.x = 0;
updateHouseGhost(ghostRoom, 10000, notify, caught);
assert.equal(ghostRoom.houseGhost.active, false, 'Hunts still expire when everyone is protected');
Object.assign(ghostRoom.houseGhost, { active: true, huntEndsAt: 20000 });
protectedPlayer.shop.equipped.held = null;
updateHouseGhost(ghostRoom, 10000, notify, caught);
assert.deepEqual(caughtIds, [protectedPlayer.id], 'Owning without using gives no protection');
caughtIds.length = 0;
protectedPlayer.shop.equipped.held = talismanId;
protectedPlayer.shop.ownedItems = [];
updateHouseGhost(ghostRoom, 10000, notify, caught);
assert.deepEqual(caughtIds, [protectedPlayer.id], 'Unowned equipment gives no protection');

avatar.equipped = { held: talismanId };
officeView['applyCosmetics'](avatar);
const talisman = avatar.accessories.held?.model;
assert.equal(talisman?.name, talismanId);
assert.equal(talisman?.parent, avatar.character.root);
officeView['applyCosmetics'](avatar);
assert.equal(avatar.accessories.held?.model, talisman, 'Repeated snapshots reuse the model');
avatar.equipped = { held: 'umbrella' };
officeView['applyCosmetics'](avatar);
assert.equal(talisman?.parent, null);
assert.equal(avatar.accessories.held, undefined);
console.log('Tangkal office model and multiplayer ghost protection checks passed.');

// Exercise the office's actual camera heading update without WebGL.
const cameraView: HouseView = Object.create(HouseView.prototype);
Object.assign(cameraView, {
  avatarCamera: new AvatarCameraController(), cameraInitialized: false, cameraFacing: 0,
  predictedPlayer: { x: 0, z: 0, facing: 0, moving: false },
  arcadeCameraSaved: null, arcadeCameraTransition: null,
});
const advanceOfficeCamera = (frames: number, facing = 0) => {
  for (let frame = 0; frame < frames; frame++) {
    cameraView['updateCameraFacing'](facing, 1 / 60);
    Object.assign(cameraView, { cameraInitialized: true });
  }
};
assert.equal(cameraView.avatarOrbitAvailable, true);
advanceOfficeCamera(1);
cameraView.avatarCamera.press(-1);
cameraView.avatarCamera.release(-1);
advanceOfficeCamera(60);
assert.ok(Math.abs(cameraView['cameraFacing'] - Math.PI / 4) < 0.01, 'Left bracket rotates the office camera 45 degrees');
cameraView.avatarCamera.press(1);
cameraView.avatarCamera.release(1);
advanceOfficeCamera(60);
assert.ok(Math.abs(cameraView['cameraFacing']) < 0.01, 'Right bracket rotates back');
cameraView.avatarCamera.press(1);
advanceOfficeCamera(45);
assert.ok(cameraView['cameraFacing'] < -Math.PI / 4, 'Holding continues rotating inside the office');
cameraView.avatarCamera.release(1);
const releasedHeading = cameraView['cameraFacing'];
advanceOfficeCamera(30);
assert.equal(cameraView['cameraFacing'], releasedHeading, 'Release stops continuous rotation');
cameraView.avatarCamera.reset();
advanceOfficeCamera(60, 0.3);
assert.ok(Math.abs(cameraView['cameraFacing'] - 0.3) < 0.01, 'Backslash restores following the player');
Object.assign(cameraView, { arcadeCameraSaved: {} });
assert.equal(cameraView.avatarOrbitAvailable, false, 'Arcade screens disable office orbit');
const beforeArcade = cameraView['cameraFacing'];
cameraView.avatarCamera.press(-1);
advanceOfficeCamera(60);
assert.equal(cameraView['cameraFacing'], beforeArcade, 'Arcade camera heading is preserved');
Object.assign(cameraView, { arcadeCameraSaved: null, arcadeCameraTransition: {} });
assert.equal(cameraView.avatarOrbitAvailable, false, 'Arcade transitions also disable orbit');
console.log('Office camera checks passed: left/right steps, hold, release, reset and arcade suspension.');
