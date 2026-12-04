import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { advanceCooking, applyCookingAction, createCooking, cookingLevel, stationStatus, isCookingAction,
  COOKING_COMPUTER, COOKING_DURATION, type CookingResponse, type CookingAction } from '../shared/cooking.js';
import { CookingSession } from '../server/src/cookingSession.js';
import { CookingArcade } from '../server/src/cookingArcade.js';
import { JsonGameDataStore } from '../server/src/persistence.js';
import { defaultShopData } from '../server/src/shop.js';

const food = createCooking(1);
advanceCooking(food, 0);
assert.equal(applyCookingAction(food, { kind: 'station', food: 'burger' }), null);
assert.equal(stationStatus(food, 'burger'), 'cooking');
assert.match(applyCookingAction(food, { kind: 'station', food: 'burger' })!, /cooking/);
advanceCooking(food, 4000);
assert.equal(stationStatus(food, 'burger'), 'ready');
applyCookingAction(food, { kind: 'station', food: 'burger' });
assert.equal(food.tray.burger, 1, 'collected patty is a ready burger');
applyCookingAction(food, { kind: 'station', food: 'fries' });
advanceCooking(food, 13000);
assert.equal(stationStatus(food, 'fries'), 'burnt');
const before = food.score;
applyCookingAction(food, { kind: 'station', food: 'fries' });
assert.equal(stationStatus(food, 'fries'), 'idle'); assert.equal(food.score, before);
assert.equal(food.tray.fries, 0);
applyCookingAction(food, { kind: 'station', food: 'drink' });
advanceCooking(food, 30000); assert.equal(stationStatus(food, 'drink'), 'ready', 'drinks never burn');
food.tray.drink = 2;
assert.match(applyCookingAction(food, { kind: 'station', food: 'drink' })!, /two/);
assert.equal(stationStatus(food, 'drink'), 'ready');

const order = createCooking(1);
order.customers = [{ id: 99, orders: ['burger', 'drink'], arrivedAt: 0, leavesAt: 20000, character: 0 }];
order.tray.burger = 1;
assert.match(applyCookingAction(order, { kind: 'serve', customerId: 99 })!, /whole order/);
assert.equal(order.tray.burger, 1); assert.equal(order.score, 0);
order.tray.drink = 1; order.elapsed = 9999;
assert.equal(applyCookingAction(order, { kind: 'serve', customerId: 99 }), null);
assert.equal(order.score, 25); assert.equal(order.served, 1); assert.equal(order.tray.burger, 0);
assert.match(applyCookingAction(order, { kind: 'serve', customerId: 99 })!, /already left/); assert.equal(order.score, 25);
order.customers = [{ id: 100, orders: ['fries'], arrivedAt: 0, leavesAt: 20000, character: 0 }];
order.tray.fries = 1; order.elapsed = 10000;
applyCookingAction(order, { kind: 'serve', customerId: 100 }); assert.equal(order.score, 35, 'half-patience boundary gets no quick bonus');
assert.equal(cookingLevel(19999), 1); assert.equal(cookingLevel(20000), 2); assert.equal(cookingLevel(40000), 3);
const expired = createCooking(1); expired.score = 3;
expired.customers = [{ id: 90, orders: ['burger'], arrivedAt: 0, leavesAt: 100, character: 0 }];
advanceCooking(expired, 100); assert.equal(expired.score, 0); assert.equal(expired.missed, 1);
assert.match(applyCookingAction(expired, { kind: 'serve', customerId: 90 })!, /left/);
const cutoff = createCooking(1); cutoff.score = 10; cutoff.nextCustomerAt = 100000;
cutoff.customers = [{ id: 90, orders: ['burger'], arrivedAt: 50000, leavesAt: 60000, character: 0 }];
cutoff.tray.burger = 1;
advanceCooking(cutoff, 60000); assert.equal(cutoff.score, 10); assert.equal(cutoff.missed, 0);
assert.match(applyCookingAction(cutoff, { kind: 'serve', customerId: 90 })!, /ended/);
const ended = structuredClone(cutoff); advanceCooking(cutoff, 90000); assert.deepEqual(cutoff, ended);
const batch = createCooking(123), incremental = createCooking(123);
advanceCooking(batch, 60000);
for (let now = 0; now <= 60000; now += 100) advanceCooking(incremental, now);
assert.deepEqual(batch, incremental, 'clock catch-up matches frequent updates');
const session = new CookingSession('run', 1000, 1);
assert.equal(session.act('run', 1, { kind: 'station', food: 'burger' }, 1000), null);
assert.match(session.act('run', 1, { kind: 'station', food: 'burger' }, 5000)!, /repeated/);
assert.equal(stationStatus(session.state, 'burger'), 'ready', 'server time advances despite repeated input');
assert.match(session.act('other', 2, { kind: 'station', food: 'burger' }, 6000)!, /expired/);
session.advance(61000); assert.equal(session.state.ended, true, 'no client input is needed to end the shift');
assert.equal(isCookingAction({ kind: 'station', food: 'coins' }), false);
assert.equal(isCookingAction({ kind: 'serve', customerId: NaN }), false);

const directory = await mkdtemp(join(tmpdir(), 'mengai-cooking-'));
try {
  const path = join(directory, 'pond-data.json'); const store = new JsonGameDataStore(path); await store.load();
  assert.equal(store.flappyBest('room', 'Cook', 'cookingBest'), 0);
  assert.deepEqual(await store.recordFlappy('room', 'Cook', 0, 'cookingBest'), { best: 0, coins: 0 });
  assert.deepEqual(await store.recordFlappy('room', 'Cook', 25, 'cookingBest'), { best: 25, coins: 80 });
  assert.deepEqual(await store.recordFlappy('other', 'Cook', 25, 'cookingBest'), { best: 25, coins: 30 });
  const pair = await Promise.all([store.recordFlappy('room', 'Cook', 50, 'cookingBest'), store.recordFlappy('other', 'Cook', 50, 'cookingBest')]);
  assert.deepEqual(pair.map(result => result.coins), [80, 30]);
  assert.equal((await store.recordFlappy('room', 'Cook', 40, 'cookingBest')).coins, 0, 'earlier peak does not pay again');
  const restarted = new JsonGameDataStore(path); await restarted.load();
  assert.equal(restarted.flappyBest('room', 'cook', 'cookingBest'), 50); assert.equal(restarted.flappyBest('room', 'Cook'), 0);
  assert.equal((await restarted.recordFlappy('room', 'Cook', 50, 'cookingBest')).coins, 0);

  const events = new Map<string, CookingResponse[]>();
  const arcade = new CookingArcade<string>(restarted, (key, response) => {
    const list = events.get(key) ?? []; list.push(structuredClone(response)); events.set(key, list);
  }, () => true, () => {});
  const cook = { id: 'cook-a', name: 'SessionCook', x: COOKING_COMPUTER.x, z: COOKING_COMPUTER.z, inHouse: false, disconnectedAt: null, shop: defaultShopData() };
  arcade.handle('a', 'room', cook, { type: 'cooking:start' }, 0);
  assert.equal(events.get('a')?.[0].type, 'cooking:error');
  cook.inHouse = true;
  arcade.handle('a', 'room', cook, { type: 'cooking:start' }, 0);
  const start = events.get('a')?.find(message => message.type === 'cooking:state');
  assert.ok(start?.type === 'cooking:state');
  let sequence = 0;
  const sendAction = (action: CookingAction, now: number) => arcade.handle('a', 'room', cook, { type: 'cooking:action', runId: start.runId, sequence: ++sequence, action }, now);
  for (let now = 0; now < 60000; now += 500) {
    arcade.tick(now);
    const latest = [...(events.get('a') ?? [])].reverse().find(message => message.type === 'cooking:state');
    assert.ok(latest?.type === 'cooking:state');
    for (const food of ['burger', 'fries', 'drink'] as const) {
      const status = stationStatus(latest.state, food);
      if (status === 'idle' || status === 'burnt' || (status === 'ready' && latest.state.tray[food] < 2)) sendAction({ kind: 'station', food }, now);
    }
    for (const customer of latest.state.customers) sendAction({ kind: 'serve', customerId: customer.id }, now);
  }
  arcade.tick(60000); await restarted.flush(); await new Promise(resolve => setTimeout(resolve, 0));
  const results = events.get('a')?.filter(message => message.type === 'cooking:result');
  assert.equal(results?.length, 1); assert.ok(results?.[0]?.type === 'cooking:result' && results[0].state.score > 0);
  arcade.tick(65000); arcade.handle('a', 'room', cook, { type: 'cooking:cancel' }, 65000);
  assert.equal(events.get('a')?.filter(message => message.type === 'cooking:result').length, 1, 'result paid once');
  arcade.handle('a', 'room', cook, { type: 'cooking:start' }, 70000); arcade.cancel('a', 71000); arcade.tick(140000);
  assert.equal(events.get('a')?.filter(message => message.type === 'cooking:result').length, 1, 'cancelled shift is not recorded');
  arcade.handle('b', 'other', { ...cook, name: 'Independent' }, { type: 'cooking:start' }, 150000);
  arcade.handle('a', 'room', cook, { type: 'cooking:start' }, 150000);
  arcade.cancel('a', 151000); arcade.tick(151000);
  assert.equal(events.get('b')?.at(-1)?.type, 'cooking:state', 'another player keeps cooking independently');
  arcade.cancel('b', 151000);
  const blocked = join(directory, 'blocked'); await writeFile(blocked, 'file');
  const failing = new JsonGameDataStore(join(blocked, 'pond-data.json'));
  await assert.rejects(failing.recordFlappy('room', 'Cook', 25, 'cookingBest'));
  assert.equal(failing.flappyBest('room', 'Cook', 'cookingBest'), 0);
} finally { await rm(directory, { recursive: true, force: true }); }
console.log('Cooking rules, server clock, cutoff, sessions, rewards, and persistence checks passed.');
