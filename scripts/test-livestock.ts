import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createLivestockModel } from '../client/src/livestockModels.js';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyFarmAction, type FarmingActor } from '../server/src/farming.js';
import { defaultShopData } from '../server/src/shop.js';
import { JsonGameDataStore } from '../server/src/persistence.js';
import { createFarmPlots, FARM_STATIONS, newFarmingPlayer } from '../shared/farmingConfig.js';
import { farmingThreshold, farmingLevel } from '../shared/farmingProgression.js';
import { LIVESTOCK, LIVESTOCK_RULES, ANIMAL_PRODUCTS, animalStage, animalHungry, livestockPosition, livestockLimit, LIVESTOCK_PENS } from '../shared/livestockConfig.js';
import type { FarmAction, FarmRequest, FarmingRoom } from '../shared/farmingTypes.js';
import { newLivestockInventory } from '../shared/livestockTypes.js';

for (const kind of ['chicken', 'cow'] as const) {
  const sizes = ['baby', 'young', 'adult'].map(stage => { const model = createLivestockModel(kind, stage as 'baby' | 'young' | 'adult'); return new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()); });
  assert.ok(sizes[0].y < sizes[1].y && sizes[1].y < sizes[2].y);
}
let seq = 0, now = 1_800_000_000_000;
const room: FarmingRoom = { plots: createFarmPlots() }, player = newFarmingPlayer(), shop = defaultShopData();
shop.coins = 100_000;
const actor: FarmingActor = { name: 'Owner', inFarm: true, disconnectedAt: null, ...LIVESTOCK_RULES.shop };
const req = (type: FarmAction, extra: Partial<FarmRequest> = {}): FarmRequest => ({ type, requestId: `livestock-${++seq}`, ...extra });
const act = (type: FarmAction, extra: Partial<FarmRequest> = {}) => applyFarmAction(room, player, shop, actor, req(type, extra), now);
for (let level = 1; level <= 20; level++) assert.equal(farmingLevel(farmingThreshold(level)), level);
assert.deepEqual([10, 11, 13, 15, 18, 20].map(l => [livestockLimit(l, 'chicken'), livestockLimit(l, 'cow')]), [[0, 0], [2, 0], [4, 0], [6, 2], [8, 4], [10, 6]]);
assert.equal(act('farmBuyAnimal', { kind: 'chicken' }).ok, false);
for (const kind of ['chicken', 'cow'] as const) {
  const config = LIVESTOCK[kind]; player.xp = farmingThreshold(config.level);
  Object.assign(actor, LIVESTOCK_RULES.shop);
  const coins = shop.coins, purchase = req('farmBuyAnimal', { kind });
  assert.equal(applyFarmAction(room, player, shop, actor, purchase, now).ok, true);
  assert.equal(shop.coins, coins - config.cost);
  assert.equal(applyFarmAction(room, player, shop, actor, purchase, now).ok, false, 'purchase replay');
  const animal = room.animals!.at(-1)!;
  assert.equal(animalStage(animal, now + config.maturityMs * 2), 'baby', 'unfed growth never starts');
  for (const quantity of [0, -1, 0.5, Infinity, 1000]) assert.equal(act('farmBuyFeed', { kind, quantity }).ok, false);
  assert.equal(act('farmBuyFeed', { kind, quantity: 3 }).ok, true);
  Object.assign(actor, livestockPosition(animal, now));
  assert.equal(act('farmFeedAnimal', { animalId: animal.id, feedId: 'invalid' }).ok, false);
  assert.equal(act('farmHarvestAnimal', { animalId: animal.id, confirmed: true }).ok, false, 'baby harvest');
  assert.equal(act('farmFeedAnimal', { animalId: animal.id, feedId: config.feed }).ok, true);
  assert.equal(act('farmFeedAnimal', { animalId: animal.id, feedId: config.feed }).ok, false, 'active cycle');
  assert.equal(animalStage(animal, now + config.maturityMs / 2), 'young');
  now += config.maturityMs; Object.assign(actor, livestockPosition(animal, now));
  assert.equal(animalStage(animal, now), 'adult'); assert.equal(animalHungry(animal, now), true);
  const helper = newFarmingPlayer(); helper.livestock = newLivestockInventory(); helper.produce.wheat = 1;
  const helperActor = { ...actor, name: 'Helper' };
  const feed = req('farmFeedAnimal', { animalId: animal.id, feedId: 'wheat' });
  const helped = applyFarmAction(room, helper, shop, helperActor, feed, now);
  assert.equal(helped.ok, true); assert.equal(helper.xp, 3); assert.equal(helper.produce.wheat, 0);
  assert.equal(applyFarmAction(room, helper, shop, helperActor, feed, now).ok, false);
  const collection = kind === 'chicken' ? 'farmCollectEgg' : 'farmCollectMilk';
  assert.equal(act(collection, { animalId: animal.id }).ok, false, 'early collection');
  now += config.productionMs; Object.assign(actor, livestockPosition(animal, now)); Object.assign(helperActor, actor, { name: 'Helper' });
  assert.equal(applyFarmAction(room, helper, shop, helperActor, req(collection, { animalId: animal.id }), now).ok, false, 'non-owner collection');
  assert.equal(applyFarmAction(room, helper, shop, helperActor, req('farmRenameAnimal', { animalId: animal.id, name: 'Stolen' }), now).ok, false);
  assert.equal(applyFarmAction({ plots: [] }, player, shop, actor, req(collection, { animalId: animal.id }), now).ok, false, 'cross-room');
  const xp = player.xp, collect = req(collection, { animalId: animal.id });
  assert.equal(applyFarmAction(room, player, shop, actor, collect, now).ok, true);
  assert.equal(player.livestock!.products[config.product], 1); assert.equal(room.animals!.includes(animal), true);
  assert.equal(player.xp - xp, ANIMAL_PRODUCTS.find(p => p.id === config.product)!.xp);
  assert.equal(applyFarmAction(room, player, shop, actor, collect, now).ok, false);
  assert.equal(act(collection, { animalId: animal.id }).ok, false, 'new request cannot collect twice');
  assert.equal(act('farmRenameAnimal', { animalId: animal.id, name: 'Friendly' }).ok, true);
  assert.equal(act('farmRenameAnimal', { animalId: animal.id, name: 'x'.repeat(33) }).ok, false);
  assert.equal(act('farmHarvestAnimal', { animalId: animal.id, confirmed: true }).ok, false, 'meat level locked');
  player.xp = farmingThreshold(config.meatLevel);
  assert.equal(act('farmHarvestAnimal', { animalId: animal.id }).ok, false, 'confirmation required');
  assert.equal(applyFarmAction(room, player, shop, helperActor, req('farmHarvestAnimal', { animalId: animal.id, confirmed: true }), now).ok, false);
  actor.x += 20; assert.equal(act('farmHarvestAnimal', { animalId: animal.id, confirmed: true }).ok, false, 'distance');
  Object.assign(actor, livestockPosition(animal, now));
  const meatXp = player.xp;
  assert.equal(act('farmHarvestAnimal', { animalId: animal.id, confirmed: true }).ok, true);
  assert.equal(player.xp - meatXp, ANIMAL_PRODUCTS.find(p => p.id === config.meat)!.xp);
  assert.equal(player.livestock!.products[config.meat], 1); assert.equal(room.animals!.includes(animal), false);
  assert.equal(act('farmHarvestAnimal', { animalId: animal.id, confirmed: true }).ok, false);
  assert.equal(act('farmSellAnimalProduct', { productId: config.meat, quantity: 'all' }).ok, false, 'remote sale');
  Object.assign(actor, FARM_STATIONS.market);
  const before = shop.coins;
  assert.equal(act('farmSellAnimalProduct', { productId: config.meat, quantity: 2 }).ok, false);
  assert.equal(act('farmSellAnimalProduct', { productId: config.meat, quantity: 'all' }).ok, true);
  assert.equal(shop.coins - before, ANIMAL_PRODUCTS.find(p => p.id === config.meat)!.price);
  assert.equal(act('farmSellAnimalProduct', { productId: config.meat, quantity: 'all' }).ok, false);
}
Object.assign(actor, LIVESTOCK_RULES.shop); player.xp = farmingThreshold(11);
assert.equal(act('farmBuyAnimal', { kind: 'chicken' }).ok, true);
assert.equal(act('farmBuyAnimal', { kind: 'chicken' }).ok, true);
assert.equal(act('farmBuyAnimal', { kind: 'chicken' }).ok, false, 'capacity');
shop.coins = 0; assert.equal(act('farmBuyFeed', { kind: 'chicken', quantity: 1 }).ok, false);
for (const a of room.animals!) for (let t = 0; t < 100; t++) {
  const pos = livestockPosition(a, now + t * 1000), pen = LIVESTOCK_PENS[a.kind];
  assert.ok(Math.abs(pos.x - pen.x) < pen.width / 2 && Math.abs(pos.z - pen.z) < pen.depth / 2, 'roaming stays in enclosure');
}
for (const a of room.animals!) {
  let previous = livestockPosition(a, now);
  for (let t = 50; t <= 120000; t += 50) {
    const position = livestockPosition(a, now + t);
    assert.ok(Math.hypot(position.x - previous.x, position.z - previous.z) < 0.03, 'owned animals never teleport across roaming/idle boundaries');
    previous = position;
  }
}
const capped = newFarmingPlayer(); capped.produce.wheat = 1; capped.livestock = newLivestockInventory(); capped.livestock.helperDay = new Date(now + 8 * 3600_000).toISOString().slice(0, 10); capped.livestock.helperXp = LIVESTOCK_RULES.dailyHelperXpCap;
const hungry = room.animals![0];
assert.equal(applyFarmAction(room, capped, shop, { ...actor, name: 'Capped', ...livestockPosition(hungry, now) }, req('farmFeedAnimal', { animalId: hungry.id, feedId: 'wheat' }), now).ok, true);
assert.equal(capped.xp, 0, 'helper cap still permits care');

const directory = await mkdtemp(join(tmpdir(), 'mengai-livestock-'));
try {
  const path = join(directory, 'game.json'); let store = new JsonGameDataStore(path); await store.load();
  await store.farmingTransaction('one', 'Owner', (farm, progress, wallet) => { Object.assign(farm, structuredClone(room)); Object.assign(progress, structuredClone(player)); wallet.coins = 500; return { ok: true, message: 'fixture' }; });
  await store.flush(); store = new JsonGameDataStore(path); await store.load();
  const restored = store.farmingState('one', 'Owner'); assert.equal(restored.player.xp, player.xp); assert.equal(restored.room.animals!.length, 2);
  const a = restored.room.animals![0]; assert.equal(animalStage(a, now + LIVESTOCK.chicken.maturityMs), 'adult', 'offline growth after restart');
  const time = now + LIVESTOCK.chicken.maturityMs, owner = { ...actor, ...livestockPosition(a, time) };
  const feed = req('farmFeedAnimal', { animalId: a.id, feedId: 'chicken-feed' });
  assert.equal((await store.farmingTransaction('one', 'Owner', (farm, progress, wallet) => applyFarmAction(farm, progress, wallet, owner, feed, time))).ok, true);
  store = new JsonGameDataStore(path); await store.load();
  const ready = time + LIVESTOCK.chicken.productionMs, pose = { ...owner, ...livestockPosition(a, ready) };
  const collect = req('farmCollectEgg', { animalId: a.id });
  const results = await Promise.all([1, 2].map(() => store.farmingTransaction('one', 'Owner', (farm, progress, wallet) => applyFarmAction(farm, progress, wallet, pose, collect, ready))));
  assert.equal(results.filter(r => r.ok).length, 1, 'serialized concurrent collection after offline production');
  const before = store.farmingState('one', 'Owner');
  const rejected = await store.farmingTransaction('one', 'Owner', (_farm, progress, wallet) => { progress.xp = -99; wallet.coins = -99; return { ok: false, message: 'rollback' }; });
  assert.equal(rejected.ok, false); assert.deepEqual(store.farmingState('one', 'Owner'), before);
  assert.equal(store.farmingState('two', 'Owner').room.animals, undefined);
} finally { await rm(directory, { recursive: true, force: true }); }
console.log('Livestock progression, economy, care, ownership, replay, limits, offline timers, restart and concurrent transactions passed.');
