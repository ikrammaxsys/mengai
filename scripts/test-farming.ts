import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyFarmAction, type FarmingActor } from '../server/src/farming.js';
import { defaultShopData } from '../server/src/shop.js';
import { JsonGameDataStore } from '../server/src/persistence.js';
import { createFarmPlots, FARM_STATIONS, newFarmingPlayer } from '../shared/farmingConfig.js';
import { cropProgress, cropStage, farmingLevel, cropLimit } from '../shared/farmingProgression.js';
import { CROPS, FARMING_RULES } from '../shared/cropConfig.js';
import type { FarmAction, FarmRequest, FarmingRoom } from '../shared/farmingTypes.js';

let seq = 0;
const room: FarmingRoom = { plots: createFarmPlots() };
const player = newFarmingPlayer(), shop = defaultShopData(); shop.coins = 1000;
const actor: FarmingActor = { name: 'Farmer A', inFarm: true, disconnectedAt: null, ...FARM_STATIONS.seeds };
let now = 1800000000000;
function request(type: FarmAction, extra: Partial<FarmRequest> = {}): FarmRequest { return { type, requestId: `test-${++seq}`, ...extra }; }
function act(type: FarmAction, extra: Partial<FarmRequest> = {}) { return applyFarmAction(room, player, shop, actor, request(type, extra), now); }
assert.equal(room.plots.length, 100); assert.equal(new Set(room.plots.map(p => p.id)).size, 100);
assert.deepEqual(CROPS.map(c => c.growthMs / 60000), [1, 2, 5, 8, 12, 15, 20, 30, 45, 60]);
assert.equal(act('farmBuySeed', { cropId: 'corn', quantity: 1 }).ok, false, 'level lock');
for (const quantity of [-1, 0, 0.5, NaN, Infinity, 1000]) assert.equal(act('farmBuySeed', { cropId: 'carrot', quantity }).ok, false);
const buy = request('farmBuySeed', { cropId: 'carrot', quantity: 10 });
assert.equal(applyFarmAction(room, player, shop, actor, buy, now).ok, true);
assert.equal(shop.coins, 950); assert.equal(player.seeds.carrot, 10);
assert.equal(applyFarmAction(room, player, shop, actor, buy, now).ok, false, 'duplicate purchase');
const plot = room.plots[0]; Object.assign(actor, plot);
assert.equal(act('farmPlant', { plotId: plot.id, cropId: 'carrot' }).ok, false, 'must till');
assert.equal(act('farmTill', { plotId: plot.id }).ok, true);
assert.equal(act('farmPlant', { plotId: plot.id, cropId: 'carrot' }).ok, true);
assert.equal(player.seeds.carrot, 9);
assert.equal(act('farmPlant', { plotId: plot.id, cropId: 'carrot' }).ok, false, 'occupied tile');
assert.equal(cropProgress(plot, now + 999999), 0, 'first watering required');
assert.equal(act('farmHarvest', { plotId: plot.id }).ok, false, 'premature harvest');
assert.equal(act('farmWater', { plotId: plot.id }).ok, true);
assert.equal(plot.harvestReadyAt, now + 120000);
assert.equal(cropStage(plot, now + 24000), 2); assert.equal(cropStage(plot, now + 48000), 3); assert.equal(cropStage(plot, now + 84000), 4);
for (let i = 0; i < 4; i++) {
  const helper = newFarmingPlayer(); const helperActor = { ...actor, name: `Helper ${i}` };
  const water = () => applyFarmAction(room, helper, shop, helperActor, request('farmWater', { plotId: plot.id }), now + i * 10000);
  const helped = water();
  assert.equal(helped.ok, i < 3);
  if (i < 3) assert.match(helped.message, /10% of its original duration/);
  assert.equal(plot.harvestReadyAt, now + 120000 - Math.min(i + 1, 3) * 12000, 'each helper removes 10% of the original duration');
  assert.equal(water().ok, false, 'unique helper');
  assert.equal(helper.xp, i < 3 ? 2 : 0);
}
assert.equal(plot.harvestReadyAt, now + 84000, '30% maximum reduction');
const legacyPlot = { ...plot, helpers: plot.helpers.slice(0, 1), harvestReadyAt: now + 114000 };
assert.equal(applyFarmAction({ plots: [legacyPlot] }, newFarmingPlayer(), shop, { ...actor, name: 'New helper' }, request('farmWater', { plotId: plot.id }), now + 30000).ok, true);
assert.equal(legacyPlot.harvestReadyAt, now + 102000, 'new help removes 10% of original duration without changing an existing saved bonus');
assert.equal(applyFarmAction(room, newFarmingPlayer(), shop, { ...actor, name: 'Other' }, request('farmHarvest', { plotId: plot.id }), now + 120000).ok, false, 'ownership');
now += 120000;
assert.equal(act('farmWater', { plotId: plot.id }).ok, false, 'mature cannot be watered');
const harvest = request('farmHarvest', { plotId: plot.id });
assert.equal(applyFarmAction(room, player, shop, actor, harvest, now).ok, true);
assert.equal(applyFarmAction(room, player, shop, actor, harvest, now).ok, false, 'duplicate harvest');
assert.equal(player.produce.carrot, 1); assert.equal(player.xp, 8); assert.equal(plot.state, 'tilled'); assert.equal(plot.ownerPlayerKey, null);
Object.assign(actor, FARM_STATIONS.market);
assert.equal(act('farmSellCrop', { cropId: 'carrot', quantity: 2 }).ok, false);
assert.equal(act('farmSellCrop', { cropId: 'carrot', quantity: 1 }).ok, true);
assert.equal(shop.coins, 962); assert.equal(player.produce.carrot, 0);
assert.equal(act('farmSellCrop', { cropId: 'all', quantity: 'all' }).ok, false);
assert.equal(act('farmTill', { plotId: plot.id }).ok, false, 'range');
actor.inFarm = false; assert.equal(act('farmBuySeed', { cropId: 'wheat', quantity: 1 }).ok, false); actor.inFarm = true;
assert.equal(farmingLevel(6000), 10); assert.equal(farmingLevel(8500), 11); assert.equal(cropLimit(1), 5); assert.equal(cropLimit(10), 25);
for (const p of room.plots.slice(1, 7)) {
  Object.assign(actor, { x: p.x, z: p.z }); act('farmTill', { plotId: p.id });
  assert.equal(act('farmPlant', { plotId: p.id, cropId: 'carrot' }).ok, p !== room.plots[6], 'crop limit');
}
const capped = newFarmingPlayer(); capped.helperDay = new Date(now + 8 * 3600000).toISOString().slice(0, 10); capped.helperXp = FARMING_RULES.dailyHelperXpCap;
const growing = room.plots[1]; Object.assign(actor, { x: growing.x, z: growing.z }); act('farmWater', { plotId: growing.id });
assert.equal(applyFarmAction(room, capped, shop, { ...actor, name: 'Capped' }, request('farmWater', { plotId: growing.id }), now).ok, true);
assert.equal(capped.xp, 0, 'daily cap');
assert.equal(growing.harvestReadyAt, now + 108000, 'daily XP cap still allows 10% growth help');
const firstHelper = newFarmingPlayer(), unwatered = room.plots[2];
const firstActor = { ...actor, name: 'First helper', x: unwatered.x, z: unwatered.z };
assert.equal(applyFarmAction(room, firstHelper, shop, firstActor, request('farmWater', { plotId: unwatered.id }), now).ok, true);
assert.equal(unwatered.harvestReadyAt, now + 108000, 'another player starting growth also removes 10%');
assert.equal(unwatered.helpers.length, 1, 'first helper counts toward the three-helper cap');
assert.equal(applyFarmAction(room, firstHelper, shop, firstActor, request('farmWater', { plotId: unwatered.id }), now).ok, false);

const directory = await mkdtemp(join(tmpdir(), 'mengai-farming-'));
try {
  const path = join(directory, 'game.json'); let store = new JsonGameDataStore(path); await store.load();
  const savedPlot = createFarmPlots()[0];
  const owner = { ...actor, name: 'Persistent', x: savedPlot.x, z: savedPlot.z };
  await store.farmingTransaction('one', owner.name, (farm, progress, wallet) => { wallet.coins = 100; progress.seeds.wheat = 2; return { ok: true, message: 'fixture' }; });
  const transact = (type: FarmAction, extra: Partial<FarmRequest> = {}) => store.farmingTransaction('one', owner.name, (farm, progress, wallet) => applyFarmAction(farm, progress, wallet, owner, request(type, { plotId: savedPlot.id, ...extra }), now));
  await transact('farmTill');
  const planting = await Promise.all([transact('farmPlant', { cropId: 'wheat' }), transact('farmPlant', { cropId: 'wheat' })]);
  assert.equal(planting.filter(r => r.ok).length, 1, 'simultaneous planting');
  await transact('farmWater'); await store.flush();
  store = new JsonGameDataStore(path); await store.load();
  const restored = store.farmingState('one', ' PERSISTENT ');
  assert.equal(restored.player.seeds.wheat, 1, 'reconnect identity');
  assert.equal(cropProgress(restored.room.plots[0], now + 60000), 1, 'restart and offline growth');
  assert.equal(store.farmingState('two', owner.name).room.plots[0].cropId, null, 'room isolation');
  assert.equal(store.playerEconomy('one', owner.name).coins, 100, 'existing coins retained');
  now += 60000;
  const harvests = await Promise.all([transact('farmHarvest'), transact('farmHarvest')]);
  assert.equal(harvests.filter(r => r.ok).length, 1);
  assert.equal(store.farmingState('one', owner.name).player.produce.wheat, 1);
  const blocked = join(directory, 'blocked'); await writeFile(blocked, 'not a directory');
  const failedStore = new JsonGameDataStore(join(blocked, 'game.json'));
  await assert.rejects(failedStore.farmingTransaction('one', owner.name, (_farm, progress, wallet) => {
    progress.seeds.wheat = 99; wallet.coins = 123;
    return { ok: true, message: 'cannot commit' };
  }));
  assert.equal(failedStore.farmingState('one', owner.name).player.seeds.wheat, undefined, 'failed save must not publish inventory changes');
  console.log('Farming: lifecycle, catalog, validation, cooperation, limits, atomic transactions, room isolation, reconnect and restart checks passed.');
} finally { await rm(directory, { recursive: true, force: true }); }
