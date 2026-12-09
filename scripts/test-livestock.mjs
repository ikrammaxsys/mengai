import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { LIVESTOCK, LIVESTOCK_RULES, livestockPosition } from '../shared/livestockConfig.ts';

const port = 3306;
const dataFile = join(tmpdir(), `mengai-livestock-play-${process.pid}.json`);
const shopDataFile = join(tmpdir(), `mengai-livestock-play-${process.pid}.shop.json`);
const paintingDataFile = join(tmpdir(), `mengai-livestock-play-paintings-${process.pid}.json`);
let serverOutput = '';
function startServer() {
  serverOutput = '';
  const child = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server/src/index.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'development',
      MONEY_OVERRIDE_COINS: '',
      SCRAP_OVERRIDE_COUNT: '',
      PORT: String(port),
      GAME_DATA_FILE: dataFile,
      PAINTING_DATA_FILE: paintingDataFile,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => { serverOutput = (serverOutput + String(chunk)).slice(-4000); });
  }
  return child;
}
function stopServer(processHandle) {
  if (process.platform === 'win32') spawnSync('taskkill.exe', ['/PID', String(processHandle.pid), '/T', '/F'], { stdio: 'ignore' });
  else processHandle.kill('SIGTERM');
}
const timestamp = Date.now();
const animals = ['chicken', 'cow'].map(kind => ({ id: `owned-${kind}`, ownerPlayerKey: 'farmer a', ownerName: 'Farmer A', kind, name: kind, purchasedAt: timestamp - 7200000, growthStartedAt: timestamp - 7200000, fedAt: timestamp - 3600000, productionReadyAt: timestamp - 1000, totalCollected: 0, animation: 'idle', animationAt: 0, revision: 0 }));
await writeFile(dataFile, JSON.stringify({ version: 1, rooms: { 'farming-play': { farming: { plots: [], animals }, catches: [], campfireCooking: null, players: { 'farmer a': { inventory: [], farming: { xp: 31000, harvested: 0, seeds: {}, produce: {}, helperDay: '', helperXp: 0, requests: [], livestock: { feed: {}, products: {}, collected: 0, harvested: 0, helperDay: '', helperXp: 0, helped: 0 } }, shop: { coins: 1000 } }, 'farmer b': { inventory: [], farming: { xp: 0, harvested: 0, seeds: {}, produce: {wheat: 5}, helperDay: '', helperXp: 0, requests: [] }, shop: { coins: 100 } } } } } }));
let server = startServer();
const clients = [];

async function connect() {
  let socket;
  let connected = false;
  for (let attempt = 0; attempt < 150 && !connected && server.exitCode === null; attempt++) {
    socket = new WebSocket(`ws://127.0.0.1:${port}`);
    try {
      await new Promise((resolve, reject) => {
        socket.once('open', resolve);
        socket.once('error', reject);
      });
      connected = true;
    } catch {
      socket.terminate();
      await delay(100);
    }
  }
  assert.ok(connected, `server did not start\n${serverOutput}`);
  socket.messages = [];
  socket.on('message', (data) => socket.messages.push(JSON.parse(String(data))));
  clients.push(socket);
  return socket;
}

async function waitFor(socket, type, predicate = () => true, timeout = 5000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const found = socket.messages.find((message) => message.type === type && predicate(message));
    if (found) return found;
    await delay(25);
  }
  throw new Error(`Timed out waiting for ${type}`);
}

function sendMove(socket, x, z, rotY, moving = true) {
  socket.moveSeq = (socket.moveSeq ?? 0) + 1;
  socket.send(JSON.stringify({ type: 'move', seq: socket.moveSeq, x, z, rotY, moving, t: Date.now(), rttMs: 0 }));
}

async function walkTo(socket, player, targetX, targetZ) {
  let x = player.x, z = player.z, facing = player.facing;
  for (let stepIndex = 0; stepIndex < 500; stepIndex++) {
    const dx = targetX - x, dz = targetZ - z;
    const distance = Math.hypot(dx, dz);
    if (distance <= 0.22) break;
    const targetFacing = Math.atan2(dx, dz);
    const turn = Math.atan2(Math.sin(targetFacing - facing), Math.cos(targetFacing - facing));
    facing += Math.max(-0.12, Math.min(0.12, turn));
    const step = Math.min(0.22, distance);
    x += dx / distance * step;
    z += dz / distance * step;
    sendMove(socket, x, z, facing);
    await delay(50);
  }
  sendMove(socket, x, z, facing, false);
}

function latestPlayer(socket, playerId) {
  const snapshot = [...socket.messages].reverse().find((message) => message.type === 'state' && message.players.some((player) => player.id === playerId));
  return snapshot?.players.find((player) => player.id === playerId);
}


try {
  const a = await connect(), b = await connect(), outside = await connect();
  for (const [socket, name, room] of [[a, 'Farmer A', 'farming-play'], [b, 'Farmer B', 'farming-play'], [outside, 'Outsider', 'other-room']]) socket.send(JSON.stringify({ type: 'join', room, name }));
  const ja = await waitFor(a, 'joined'), jb = await waitFor(b, 'joined'); await waitFor(outside, 'joined');
  async function enter(socket, joined, left) {
    const initial = joined.players.find(p => p.id === joined.selfId);
    await walkTo(socket, initial, left ? -22 : 7, left ? -8 : 21);
    await walkTo(socket, latestPlayer(socket, joined.selfId), -22, 21);
    socket.send(JSON.stringify({ type: 'farmEnter' }));
    await waitFor(socket, 'farmEnter');
    return waitFor(socket, 'farmPlotSnapshot');
  }
  const [initial] = await Promise.all([enter(a, ja, false), enter(b, jb, true)]);
  assert.equal(initial.animals.length, 2);
  let requestSeq = 0;
  async function action(socket, type, extra = {}) {
    await delay(210);
    const requestId = 'gameplay-' + ++requestSeq;
    socket.send(JSON.stringify({ type, requestId, ...extra }));
    return waitFor(socket, 'farmActionResult', m => m.requestId === requestId);
  }
  async function walkFarm(socket, id, tx, tz) {
    const state = [...socket.messages].reverse().find(m => m.type === 'farmState');
    const self = state.farm.players.find(p => p.id === id);
    let x = self.x, z = self.z;
    for (let i = 0; i < 200; i++) {
      const dx = tx - x, dz = tz - z, distance = Math.hypot(dx, dz); if (distance < 0.15) break;
      const step = Math.min(0.22, distance); x += dx / distance * step; z += dz / distance * step;
      socket.send(JSON.stringify({ type: 'farmMove', x, z, facing: Math.atan2(dx, dz), moving: true })); await delay(55);
    }
    socket.send(JSON.stringify({ type: 'farmMove', x, z, facing: 0, moving: false })); await delay(100);
  }
  assert.equal((await action(a, 'farmCollectEgg', { animalId: animals[0].id })).ok, false, 'remote collection rejected');
  await walkFarm(a, ja.selfId, LIVESTOCK_RULES.shop.x, LIVESTOCK_RULES.shop.z);
  assert.equal((await action(a, 'farmBuyFeed', { kind: 'chicken', quantity: 2 })).ok, true);
  const bought = await action(a, 'farmBuyAnimal', { kind: 'chicken' }); assert.equal(bought.ok, true);
  await waitFor(b, 'farmLivestockSnapshot', m => m.animals.some(animal => animal.id === bought.animal.id));
  for (const animal of animals) {
    let position = livestockPosition(animal, Date.now());
    await Promise.all([walkFarm(a, ja.selfId, position.x, position.z), walkFarm(b, jb.selfId, position.x, position.z)]);
    position = livestockPosition(animal, Date.now());
    await Promise.all([walkFarm(a, ja.selfId, position.x, position.z), walkFarm(b, jb.selfId, position.x, position.z)]);
    const collect = animal.kind === 'chicken' ? 'farmCollectEgg' : 'farmCollectMilk';
    assert.equal((await action(b, collect, { animalId: animal.id })).ok, false, 'owner restriction');
    assert.equal((await action(a, collect, { animalId: animal.id })).ok, true, `${animal.kind} collection`);
    assert.equal((await action(a, collect, { animalId: animal.id })).ok, false, 'duplicate collection');
    await waitFor(b, 'farmLivestockAnimation', m => m.animal.id === animal.id && m.action === collect);
    assert.equal((await action(a, 'farmHarvestAnimal', { animalId: animal.id, confirmed: true })).ok, true);
    assert.equal((await action(a, 'farmHarvestAnimal', { animalId: animal.id, confirmed: true })).ok, false);
    await waitFor(b, 'farmLivestockSnapshot', m => !m.animals.some(a => a.id === animal.id));
  }
  const chick = bought.animal, position = livestockPosition(chick, Date.now());
  await walkFarm(a, ja.selfId, position.x, position.z);
  const latest = livestockPosition(chick, Date.now()); await walkFarm(a, ja.selfId, latest.x, latest.z);
  const helperPosition = livestockPosition(chick, Date.now()); await walkFarm(b, jb.selfId, helperPosition.x, helperPosition.z);
  const helped = await action(b, 'farmFeedAnimal', { animalId: chick.id, feedId: 'wheat' });
  assert.equal(helped.ok, true); assert.equal(helped.xp, 3);
  await waitFor(a, 'farmNotification', m => m.message.includes('helped feed your chicken'));
  assert.equal((await action(a, 'farmFeedAnimal', { animalId: chick.id, feedId: 'chicken-feed' })).ok, false);
  await waitFor(b, 'farmLivestockSnapshot', m => m.animals.some(a => a.id === chick.id && a.growthStartedAt !== null));
  await walkFarm(a, ja.selfId, 5, 14);
  assert.equal((await action(a, 'farmSellAnimalProduct', { productId: 'egg', quantity: 'all' })).ok, true);
  assert.equal((await action(a, 'farmSellAnimalProduct', { productId: 'milk', quantity: 'all' })).ok, true);
  assert.equal(outside.messages.some(m => m.type === 'farmLivestockSnapshot' || m.type === 'farmLivestockAnimation'), false);
  console.log('Livestock WebSocket two-client purchase, feeding, egg/milk collection, harvests, sales, shared metadata/animations and room isolation passed.');
} finally {
  for (const socket of clients) socket.close();
  stopServer(server);
  await rm(dataFile, { force: true }); await rm(shopDataFile, { force: true }); await rm(paintingDataFile, { force: true });
}
