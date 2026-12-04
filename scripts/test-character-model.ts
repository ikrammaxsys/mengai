import assert from 'node:assert/strict';
import * as THREE from 'three';
import { animatePlayerCharacter, createPlayerCharacter } from '../client/src/characterModel';
import { createBodyAccessory } from '../client/src/accessoryModels';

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
  const before = rig.arms.map((arm) => arm.position.clone());
  animatePlayerCharacter(rig, 0.2, true, 0.1);
  assert.ok(Math.abs(rig.legs[0].rotation.x) > 0.01, 'Walking must still animate the legs');
  assert.ok(rig.legs[0].rotation.x * rig.legs[1].rotation.x < 0, 'Legs must alternate');
  rig.arms.forEach((arm, index) => assert.ok(arm.position.equals(before[index]), 'Animation must preserve attachment pivots'));
  assert.equal(vest.parent, rig.root, 'Clothing must remain attached while walking');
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
console.log('Character model checks passed: player shirt colors, bounds, clothing attachment, walking, cloning, and finite geometry.');
