import assert from 'node:assert/strict';
import { FISH_CONFIG, calculateReelParameters } from '../shared/fishConfig.js';
import { WEATHER_TYPES } from '../shared/weatherConfig.js';
import { getWeightedTable, rollSpecies, rollWeight } from '../server/src/fishing.js';
import * as THREE from 'three';
import { animateFishModel, createFishModel } from '../client/src/fishModels.js';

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

for (const species of FISH_CONFIG.species) {
  if (species.kind !== 'fish') continue;
  if (species.id === 'sotong-gergasi' || species.id === 'ikan-naga') continue;
  const model = createFishModel(species.id, species.medianKg);
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  assert.ok(Math.max(size.x, size.y, size.z) > 0.5, `${species.name} has visible 3D geometry`);
  let namedParts = 0;
  model.traverse((part) => {
    if (part instanceof THREE.Mesh) {
      namedParts++;
      assert.ok(Array.from(part.geometry.getAttribute('position').array).every(Number.isFinite), `${species.name} geometry must be finite`);
    }
  });
  assert.ok(namedParts > 3, `${species.name} uses a complete low-poly model`);
}

let smallestCarp = 0;
let largestCarp = 0;
for (const weight of [0.8, 3.5, 20]) {
  const model = createFishModel('common-carp', weight);
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  if (weight === 0.8) smallestCarp = size.x;
  if (weight === 20) largestCarp = size.x;
  assert.ok(size.x > size.y * 1.4, 'Common carp keeps its long, humped silhouette');
  assert.ok(size.x < 4 && size.y < 2.1 && size.z < 1.3,
    'Common carp fits the catch preview throughout its weight range');
  for (const part of [
    'common-carp-body',
    'common-carp-scale-edges',
    'common-carp-scale-centers',
    'common-carp-dorsal-fin',
    'common-carp-dorsal-leading-spine',
    'common-carp-adipose-fin',
    'common-carp-pectoral-pivot--1',
    'common-carp-pectoral-pivot-1',
    'common-carp-pelvic-fin-group--1',
    'common-carp-anal-fin',
    'common-carp-tail-fin',
    'common-carp-eye-sclera--1',
    'common-carp-eye-sclera-1',
    'common-carp-gill-cover--1',
    'common-carp-gill-cover-1',
    'common-carp-mouth-gap',
    'common-carp-lower-lip',
    'common-carp-barbel-mouth-corner--1',
    'common-carp-barbel-mouth-corner-1',
    'common-carp-barbel-upper-lip--1',
    'common-carp-barbel-upper-lip-1',
  ]) {
    assert.ok(model.getObjectByName(part), `Common carp includes ${part}`);
  }
  const scaleEdges = model.getObjectByName('common-carp-scale-edges');
  assert.ok(scaleEdges instanceof THREE.InstancedMesh);
  assert.equal(scaleEdges.count, 42, 'Common carp has large scales arranged on both flanks');
  const body = model.getObjectByName('common-carp-body') as THREE.Mesh;
  const bodyGeometry = body.geometry;
  const bodyGroup = model.getObjectByName('common-carp-body-group')!;
  const tail = model.getObjectByName('common-carp-tail-pivot')!;
  const pectoral = model.getObjectByName('common-carp-pectoral-pivot-1')!;
  const barbel = model.getObjectByName('common-carp-barbel-mouth-corner-1')!;
  animateFishModel(model, 800);
  assert.notEqual(bodyGroup.position.y, 0, 'Common carp gently moves while idling');
  assert.notEqual(tail.rotation.y, 0, 'Common carp tail sways while idling');
  assert.notEqual(pectoral.rotation.x, 0, 'Common carp pectoral fins flutter gently');
  assert.notEqual(barbel.rotation.z, 0, 'Common carp barbels sway while idling');
  assert.equal(body.geometry, bodyGeometry, 'Common carp animation does not rebuild body geometry');
  model.traverse((part) => {
    if (part instanceof THREE.Mesh) {
      assert.ok(Array.from(part.geometry.getAttribute('position').array).every(Number.isFinite),
        'Common carp geometry must be finite');
    }
  });
}
assert.ok(largestCarp > smallestCarp, 'Common carp scales with weight');
const carp = createFishModel('common-carp', 3.5);
const koi = createFishModel('golden-koi', 3);
assert.ok(carp.getObjectByName('common-carp-scale-edges'));
assert.ok(koi.getObjectByName('golden-koi-body'));
assert.equal(carp.getObjectByName('golden-koi-body'), undefined,
  'Common carp remains distinct from the patterned Golden Koi model');

let smallestTrout = 0;
let largestTrout = 0;
for (const weight of [0.2, 0.9, 6]) {
  const model = createFishModel('rainbow-trout', weight);
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  if (weight === 0.2) smallestTrout = size.x;
  if (weight === 6) largestTrout = size.x;
  assert.ok(size.x > size.y * 1.6, 'Rainbow trout keeps a long, slim silhouette');
  assert.ok(size.x < 4.2 && size.y < 2.1 && size.z < 1.2,
    'Rainbow trout fits the catch preview throughout its weight range');
  for (const part of [
    'rainbow-trout-body',
    'rainbow-trout-rainbow-band--1',
    'rainbow-trout-rainbow-band-1',
    'rainbow-trout-body-spots',
    'rainbow-trout-scale-facets',
    'rainbow-trout-dorsal-fin',
    'rainbow-trout-dorsal-spots',
    'rainbow-trout-adipose-fin',
    'rainbow-trout-pectoral-pivot--1',
    'rainbow-trout-pectoral-pivot-1',
    'rainbow-trout-pelvic-fin-group--1',
    'rainbow-trout-anal-fin',
    'rainbow-trout-tail-fin',
    'rainbow-trout-tail-spots',
    'rainbow-trout-eye-sclera--1',
    'rainbow-trout-eye-sclera-1',
    'rainbow-trout-gill-cover--1',
    'rainbow-trout-gill-cover-1',
    'rainbow-trout-mouth-gap',
    'rainbow-trout-lower-jaw',
  ]) {
    assert.ok(model.getObjectByName(part), `Rainbow trout includes ${part}`);
  }
  const body = model.getObjectByName('rainbow-trout-body') as THREE.Mesh;
  const bodyGeometry = body.geometry;
  const tail = model.getObjectByName('rainbow-trout-tail-pivot')!;
  const pectoral = model.getObjectByName('rainbow-trout-pectoral-pivot-1')!;
  const bodyGroup = model.getObjectByName('rainbow-trout-body-group')!;
  animateFishModel(model, 500);
  assert.notEqual(tail.rotation.y, 0, 'Rainbow trout tail sways in idle');
  assert.notEqual(pectoral.rotation.x, 0, 'Rainbow trout pectorals flutter in idle');
  assert.notEqual(bodyGroup.position.y, 0, 'Rainbow trout has a subtle body wave');
  assert.equal(body.geometry, bodyGeometry, 'Rainbow trout animation does not rebuild body geometry');
  model.traverse((part) => {
    if (part instanceof THREE.Mesh) {
      assert.ok(Array.from(part.geometry.getAttribute('position').array).every(Number.isFinite),
        'Rainbow trout geometry must be finite');
    }
  });
}
assert.ok(largestTrout > smallestTrout, 'Rainbow trout scales with weight');

let smallestBass = 0;
let largestBass = 0;
for (const weight of [0.3, 1.2, 6]) {
  const model = createFishModel('largemouth-bass', weight);
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  if (weight === 0.3) smallestBass = size.x;
  if (weight === 6) largestBass = size.x;
  assert.ok(size.x > size.y * 1.4, 'Largemouth bass keeps a long, athletic silhouette');
  assert.ok(size.x < 4 && size.y < 2.2 && size.z < 1.2,
    'Largemouth bass fits the catch preview throughout its weight range');
  for (const part of [
    'largemouth-bass-body',
    'largemouth-bass-lateral-stripe--1',
    'largemouth-bass-lateral-stripe-1',
    'largemouth-bass-back-mottles',
    'largemouth-bass-spiny-dorsal-pivot',
    'largemouth-bass-dorsal-spine-1',
    'largemouth-bass-dorsal-spine-7',
    'largemouth-bass-soft-dorsal-fin',
    'largemouth-bass-pectoral-pivot--1',
    'largemouth-bass-pectoral-pivot-1',
    'largemouth-bass-pelvic-fin-group--1',
    'largemouth-bass-anal-fin',
    'largemouth-bass-tail-fin',
    'largemouth-bass-mouth-interior',
    'largemouth-bass-lower-jaw-pivot',
    'largemouth-bass-eye-sclera--1',
    'largemouth-bass-eye-sclera-1',
    'largemouth-bass-gill-cover--1',
    'largemouth-bass-gill-cover-1',
  ]) {
    assert.ok(model.getObjectByName(part), `Largemouth bass includes ${part}`);
  }
  const body = model.getObjectByName('largemouth-bass-body') as THREE.Mesh;
  const bodyGeometry = body.geometry;
  const tail = model.getObjectByName('largemouth-bass-tail-pivot')!;
  const lowerJaw = model.getObjectByName('largemouth-bass-lower-jaw-pivot')!;
  animateFishModel(model, 700);
  assert.notEqual(tail.rotation.y, 0, 'Largemouth bass tail sways while idling');
  assert.notEqual(lowerJaw.rotation.z, 0, 'Largemouth bass lower jaw moves while breathing');
  assert.equal(body.geometry, bodyGeometry, 'Largemouth bass animation does not rebuild body geometry');
  model.traverse((part) => {
    if (part instanceof THREE.Mesh) {
      assert.ok(Array.from(part.geometry.getAttribute('position').array).every(Number.isFinite),
        'Largemouth bass geometry must be finite');
    }
  });
}
assert.ok(largestBass > smallestBass, 'Largemouth bass scales with weight');

let smallestBuntal = 0;
let largestBuntal = 0;
for (const weight of [0.15, 0.6, 4]) {
  const model = createFishModel('buntal', weight);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  if (weight === 0.15) smallestBuntal = size.x;
  if (weight === 4) largestBuntal = size.x;
  assert.ok(size.x > 0.9 && size.y < 3 && size.z < 3,
    'Ikan Buntal keeps a compact round silhouette throughout its weight range');
  for (const part of [
    'buntal-body',
    'buntal-back-blotches',
    'buntal-small-spots',
    'buntal-spikes',
    'buntal-spike-tips',
    'buntal-eye-sclera--1',
    'buntal-eye-sclera-1',
    'buntal-pectoral-pivot--1',
    'buntal-pectoral-pivot-1',
    'buntal-dorsal-fin-pivot',
    'buntal-anal-fin-pivot',
    'buntal-tail-pivot',
    'buntal-mouth-lip-ring',
  ]) {
    assert.ok(model.getObjectByName(part), `Ikan Buntal includes ${part}`);
  }
  const spikes = model.getObjectByName('buntal-spikes');
  assert.ok(spikes instanceof THREE.InstancedMesh);
  assert.equal(spikes.count, 30, 'Ikan Buntal uses an even, modest spike count');

  const body = model.getObjectByName('buntal-body') as THREE.Mesh;
  const bodyGeometry = body.geometry;
  const bodyGroup = model.getObjectByName('buntal-body-group')!;
  const pectoral = model.getObjectByName('buntal-pectoral-pivot-1')!;
  const tail = model.getObjectByName('buntal-tail-pivot')!;
  animateFishModel(model, 400);
  assert.notEqual(bodyGroup.position.y, 0, 'Ikan Buntal gently bobs while idling');
  assert.notEqual(pectoral.rotation.x, 0, 'Ikan Buntal pectorals flutter while idling');
  assert.notEqual(tail.rotation.y, 0, 'Ikan Buntal tail wiggles while idling');
  assert.equal(body.geometry, bodyGeometry, 'Ikan Buntal animation does not rebuild body geometry');
  model.traverse((part) => {
    if (part instanceof THREE.Mesh) {
      assert.ok(Array.from(part.geometry.getAttribute('position').array).every(Number.isFinite),
        'Ikan Buntal geometry must be finite');
    }
  });
}
assert.ok(largestBuntal > smallestBuntal, 'Ikan Buntal scales with weight');

for (const weight of [80, 110, 250]) {
  const model = createFishModel('ikan-bulan', weight);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  assert.ok(size.y > size.x * 1.5, 'Ikan Bulan keeps its tall sunfish silhouette');
  assert.ok(size.y < 3.6 && size.z < 1, 'Ikan Bulan fits the catch preview and remains side-compressed');
  for (const part of [
    'ikan-bulan-body',
    'ikan-bulan-clavus-lobe-4',
    'ikan-bulan-dorsal-fin-pivot',
    'ikan-bulan-anal-fin-pivot',
    'ikan-bulan-eye-sclera--1',
    'ikan-bulan-eye-sclera-1',
    'ikan-bulan-gill--1',
    'ikan-bulan-gill-1',
    'ikan-bulan-pectoral-pivot--1',
    'ikan-bulan-pectoral-pivot-1',
  ]) {
    assert.ok(model.getObjectByName(part), `Ikan Bulan includes ${part}`);
  }
  const dorsal = model.getObjectByName('ikan-bulan-dorsal-fin-pivot')!;
  const clavus = model.getObjectByName('ikan-bulan-clavus-lobe-4')!;
  animateFishModel(model, 1000);
  assert.notEqual(dorsal.rotation.x, 0, 'Ikan Bulan fins animate without replacing their geometry');
  assert.notEqual(clavus.rotation.z, 0, 'Ikan Bulan clavus ripples in idle');
  model.traverse((part) => {
    if (part instanceof THREE.Mesh) {
      assert.ok(Array.from(part.geometry.getAttribute('position').array).every(Number.isFinite),
        'Ikan Bulan geometry must be finite');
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
