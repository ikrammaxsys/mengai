import assert from 'node:assert/strict';
import * as THREE from 'three';
import { animatePlayerCharacter, applyCharacterShirt, createPlayerCharacter } from '../client/src/characterModel';
import { createBodyAccessory } from '../client/src/accessoryModels';
import { createShopChair } from '../client/src/chairModels';
import { createStrawHat } from '../client/src/strawHatModel';

const characters = ['#ff7043', '#35a36b'].map(createPlayerCharacter);
for (const [index, rig] of characters.entries()) {
  rig.hat.visible = false;
  assert.equal(rig.bodyMaterial.color.getHexString(), ['ff7043', '35a36b'][index], 'Shirt must use the assigned player color');
  const bounds = new THREE.Box3().setFromObject(rig.root);
  assert.ok(bounds.min.y >= -0.01 && bounds.max.y < 2.1, 'Character must fit the existing ground and headwear height');
  assert.ok(rig.body.geometry instanceof THREE.CapsuleGeometry, 'Original avatar must retain its capsule shirt');
  assert.equal(rig.body.position.y, 0.83, 'Original shirt height must be preserved');
  assert.equal(rig.head.scale.y, 1, 'Original avatar must retain its round head');
  assert.ok(rig.arms.every((arm) => arm.children.some((part) => part instanceof THREE.Mesh && part.material === rig.bodyMaterial)), 'Original avatar must retain sleeves matching the shirt');
  const vest = createBodyAccessory('fishing-vest');
  assert.ok(vest);
  rig.root.add(vest);
  const tuxedo = createBodyAccessory('classic-tuxedo');
  assert.ok(tuxedo);
  assert.equal(tuxedo.getObjectsByProperty('name', 'tuxedo-bow-wing').length, 2);
  rig.root.add(tuxedo);
  applyCharacterShirt(rig.root, ['#ff7043', '#35a36b'][index], 'classic-tuxedo');
  assert.equal(rig.bodyMaterial.color.getHexString(), '20242b');
  assert.equal(rig.root.getObjectByName('player-collar')?.visible, false);
  const preview = rig.root.clone(true);
  preview.traverse((part) => {
    if (part instanceof THREE.Mesh && part.material instanceof THREE.MeshStandardMaterial) part.material = part.material.clone();
  });
  applyCharacterShirt(preview, '#ff7043', null);
  assert.equal(rig.bodyMaterial.color.getHexString(), '20242b', 'Preview changes must not recolor the live avatar');
  applyCharacterShirt(rig.root, ['#ff7043', '#35a36b'][index], null);
  assert.equal(rig.bodyMaterial.color.getHexString(), ['ff7043', '35a36b'][index]);
  assert.equal(rig.root.getObjectByName('player-collar')?.visible, true);
  const bajuMelayu = createBodyAccessory('baju-melayu');
  assert.ok(bajuMelayu);
  assert.equal(bajuMelayu.getObjectsByProperty('name', 'baju-melayu-button').length, 5);
  assert.ok(bajuMelayu.getObjectByName('baju-melayu-samping'));
  rig.root.add(bajuMelayu);
  applyCharacterShirt(rig.root, ['#ff7043', '#35a36b'][index], 'baju-melayu');
  assert.equal(rig.bodyMaterial.color.getHexString(), '236b55');
  assert.equal(rig.root.getObjectByName('player-collar')?.visible, false);
  applyCharacterShirt(rig.root, ['#ff7043', '#35a36b'][index], null);
  assert.equal(rig.bodyMaterial.color.getHexString(), ['ff7043', '35a36b'][index]);
  assert.equal(rig.root.getObjectByName('player-collar')?.visible, true);
  const before = rig.arms.map((arm) => arm.position.clone());
  animatePlayerCharacter(rig, 0.2, true, 0.1);
  assert.ok(Math.abs(rig.legs[0].rotation.x) > 0.01, 'Walking must still animate the legs');
  assert.ok(rig.legs[0].rotation.x * rig.legs[1].rotation.x < 0, 'Legs must alternate');
  rig.arms.forEach((arm, index) => assert.ok(arm.position.equals(before[index]), 'Animation must preserve attachment pivots'));
  assert.equal(vest.parent, rig.root, 'Clothing must remain attached while walking');
  assert.equal(tuxedo.parent, rig.root, 'Tuxedo must remain attached while walking');
  for (const [time, moving] of [[0.3, true], [1.2, true], [2.4, false]] as const) {
    animatePlayerCharacter(rig, time, moving, 0.1, true);
    assert.equal(rig.walkBlend, 0, 'Mounting must clear the previous walking blend');
    for (const limb of [...rig.legs, ...rig.arms]) {
      assert.equal(limb.rotation.x, 0, 'Mounted limbs must stay still while moving and idle');
    }
    assert.equal(rig.root.position.y, 0, 'Mounted avatars must not walk or idle bob');
  }
  animatePlayerCharacter(rig, 0.2, true, 0.1, false);
  assert.ok(Math.abs(rig.legs[0].rotation.x) > 0.01, 'Walking must resume after dismounting');
  assert.ok(rig.root.clone(true).getObjectsByProperty('type', 'Mesh').length > 0, 'Wardrobe cloning must retain the model');
  rig.root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const positions = part.geometry.getAttribute('position');
    for (let index = 0; index < positions.count; index++) {
      assert.ok(Number.isFinite(positions.getX(index)) && Number.isFinite(positions.getY(index)) && Number.isFinite(positions.getZ(index)));
    }
  });
}
assert.notEqual(characters[0].bodyMaterial, characters[1].bodyMaterial, 'Players must not share mutable shirt materials');
assert.notEqual(characters[0].bodyMaterial.color.getHexString(), characters[1].bodyMaterial.color.getHexString(), 'Different player colors must produce different shirts');
for (const id of ['fishing-chair', 'camping-chair']) {
  const chair = createShopChair(id);
  assert.ok(chair);
  const bounds = new THREE.Box3().setFromObject(chair);
  assert.ok(bounds.min.y >= -0.001 && bounds.max.y < 1.2, 'Chairs must sit on the ground and fit beneath the avatar head');
  if (id === 'camping-chair') {
    assert.equal(chair.getObjectByName('camping-chair-seat')?.position.y, 0.44, 'Camping seat must match the existing seated avatar height');
    assert.ok(chair.getObjectByName('camping-chair-back'));
  }
  chair.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const positions = part.geometry.getAttribute('position');
    for (let index = 0; index < positions.count; index++) {
      assert.ok(Number.isFinite(positions.getX(index)) && Number.isFinite(positions.getY(index)) && Number.isFinite(positions.getZ(index)));
    }
  });
}
assert.equal(createShopChair('unknown-chair'), null);
assert.equal(createShopChair(null), null);
const strawHat = createStrawHat();
const hatBounds = new THREE.Box3().setFromObject(strawHat.root);
const hatSize = hatBounds.getSize(new THREE.Vector3());
assert.ok(hatSize.x > 1.1 && hatSize.x < 1.3, 'Straw hat keeps the pond model wide brim');
assert.ok(hatBounds.min.y > 1.6 && hatBounds.max.y < 2.1, 'Straw hat fits the common avatar head height');
assert.ok(strawHat.mainMesh.material instanceof THREE.MeshStandardMaterial);
assert.ok(strawHat.bandMesh.material instanceof THREE.MeshStandardMaterial);
assert.equal(strawHat.mainMesh.material.color.getHexString(), 'd9b866', 'Straw stays golden rather than inheriting the shirt color');
assert.equal(strawHat.bandMesh.material.color.getHexString(), 'a63a3a', 'Straw hat keeps its red band');
const secondHat = createStrawHat();
assert.notEqual(strawHat.mainMesh.material, secondHat.mainMesh.material, 'Players must not share mutable hat materials');
strawHat.root.traverse(part => {
  if (!(part instanceof THREE.Mesh)) return;
  const positions = part.geometry.getAttribute('position');
  for (let index = 0; index < positions.count; index++) {
    assert.ok(Number.isFinite(positions.getX(index)) && Number.isFinite(positions.getY(index)) && Number.isFinite(positions.getZ(index)));
  }
});
console.log('Shared pond, office and farm straw-hat checks passed: wide brim, head fit, golden straw, red band and independent materials.');
console.log('Character and chair model checks passed: colors, bounds, clothing, animation, cloning, seat height, and finite geometry.');
