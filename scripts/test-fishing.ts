import assert from 'node:assert/strict';
import { FISH_CONFIG, calculateReelParameters } from '../shared/fishConfig.js';
import { WEATHER_TYPES } from '../shared/weatherConfig.js';
import { getWeightedTable, rollSpecies, rollWeight } from '../server/src/fishing.js';
import * as THREE from 'three';
import { createFishModel } from '../client/src/fishModels.js';

const squid = FISH_CONFIG.species.find((species) => species.id === 'sotong-gergasi')!;
assert.equal(squid.rarity, 'legendary');
assert.equal(squid.minKg, 200);
assert.equal(squid.maxKg, 500);
assert.equal(rollWeight(squid, () => 1), 320);
assert.equal(rollWeight(squid, () => 0), 500);
let lowerRoll = 0;
assert.equal(rollWeight(squid, () => lowerRoll++ === 0 ? Number.EPSILON : 0.5), 200);

for (const weight of [200, 320, 500]) {
  const model = createFishModel(squid.id, weight);
  const bounds = new THREE.Box3().setFromObject(model);
  assert.ok(bounds.getSize(new THREE.Vector3()).y < 3.5, 'squid must fit the catch preview at every allowed weight');
  assert.ok(model.getObjectByName('squid-mantle'));
  assert.ok(model.getObjectByName('squid-eye--1'));
  let arms = 0;
  let tentacles = 0;
  model.traverse((part) => {
    if (part.name === 'squid-arm') arms++;
    if (part.name === 'squid-long-tentacle') tentacles++;
    if (part instanceof THREE.Mesh) {
      assert.ok(Array.from(part.geometry.getAttribute('position').array).every(Number.isFinite), 'squid geometry must be finite');
    }
  });
  assert.equal(arms, 8);
  assert.equal(tentacles, 2);
}

for (const weight of [20, 35, 60]) {
  const model = createFishModel('ikan-naga', weight);
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  assert.ok(size.x > size.y * 1.5, 'Ikan Naga retains a long horizontal silhouette');
  assert.ok(size.x < 4.5 && size.y < 3.5, 'Ikan Naga fits the existing preview cameras');
  assert.ok(model.getObjectByName('oarfish-body'));
  assert.ok(model.getObjectByName('oarfish-dorsal-fin'));
  model.traverse((part) => {
    if (part instanceof THREE.Mesh) {
      assert.ok(Array.from(part.geometry.getAttribute('position').array).every(Number.isFinite), 'oarfish geometry must be finite');
    }
  });
}

for (const weather of WEATHER_TYPES) {
  for (const depth of [0, 0.5, 1]) {
    for (const pityMisses of [0, 10]) {
      for (const quick of [false, true]) {
        const radius = FISH_CONFIG.pond.waterRadius * depth;
        const state = { pityMisses, lastSpecies: squid.id };
        for (const rod of [null, 'fiberglass-rod', 'golden-rod']) {
          const expectedOdds = rod === 'golden-rod' ? 0.01 : 0.007;
          const odds = getWeightedTable(radius, state, quick, weather, [], rod);
          assert.equal(odds[squid.id], expectedOdds, 'rod-specific squid odds stay fixed across fishing modifiers');
          const total = FISH_CONFIG.species.reduce((sum, species) => sum + odds[species.id], 0);
          assert.ok(Math.abs(total - 1) < 1e-12, 'species probabilities sum to one');
          const beforeSquid = FISH_CONFIG.species.slice(0, -1).reduce((sum, species) => sum + odds[species.id], 0);
          assert.equal(rollSpecies(radius, state, quick, beforeSquid + odds[squid.id] / 2, weather, [], rod).species.id, squid.id);
          assert.notEqual(rollSpecies(radius, state, quick, beforeSquid - 1e-8, weather, [], rod).species.id, squid.id);
          const excluded = getWeightedTable(radius, state, quick, weather, [squid.id], rod);
          assert.equal(excluded[squid.id], 0);
          assert.ok(Math.abs(FISH_CONFIG.species.reduce((sum, species) => sum + excluded[species.id], 0) - 1) < 1e-12);
          assert.ok(Math.abs(odds.bluegill / odds['rainbow-trout'] - excluded.bluegill / excluded['rainbow-trout']) < 1e-12,
            'fixed squid odds preserve the relative probabilities of other fish');
        }
        const parameters = calculateReelParameters(squid.id, squid.maxKg, weather);
        assert.equal(parameters.rarity, 'legendary');
        assert.ok(Number.isFinite(parameters.difficulty) && parameters.difficulty <= 1);
      }
    }
  }
}
console.log('Fishing checks passed: legendary squid, weight bounds, selection, rarity across modifiers, and reel parameters.');
