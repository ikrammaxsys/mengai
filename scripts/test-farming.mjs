import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';

const port = 3305;
const dataFile = join(tmpdir(), `mengai-farming-play-${process.pid}.json`);
const shopDataFile = join(tmpdir(), `mengai-farming-play-${process.pid}.shop.json`);
const paintingDataFile = join(tmpdir(), `mengai-farming-play-paintings-${process.pid}.json`);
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
await writeFile(dataFile, JSON.stringify({ version: 1, rooms: { 'farming-play': { catches: [], campfireCooking: null, players: { 'farmer a': { inventory: [], shop: { coins: 100 } } } } } }));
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
  assert.equal(initial.plots.length, 100);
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
  assert.equal((await action(a, 'farmTill', { plotId: initial.plots[0].id })).ok, false, 'remote till rejected');
  await walkFarm(a, ja.selfId, -5, 14);
  assert.equal((await action(a, 'farmBuySeed', { cropId: 'wheat', quantity: 1 })).ok, true);
  const plot = initial.plots[4];
  await Promise.all([walkFarm(a, ja.selfId, plot.x, plot.z), walkFarm(b, jb.selfId, plot.x + 1, plot.z)]);
  assert.equal((await action(a, 'farmTill', { plotId: plot.id })).ok, true);
  const planted = await action(a, 'farmPlant', { plotId: plot.id, cropId: 'wheat' }); assert.equal(planted.ok, true);
  await waitFor(b, 'farmPlotUpdate', m => m.plots.some(p => p.id === plot.id && p.cropId === 'wheat'));
  assert.equal((await action(a, 'farmWater', { plotId: plot.id })).ok, true);
  const helped = await action(b, 'farmWater', { plotId: plot.id }); assert.equal(helped.ok, true);
  assert.equal(helped.plot.helpers.length, 1); assert.equal(helped.xp, 2);
  assert.equal(helped.plot.harvestReadyAt - helped.plot.firstWateredAt, 54000, 'helper removes 10% of original wheat growth');
  assert.match(helped.message, /10% of its original duration/);
  assert.equal((await action(b, 'farmWater', { plotId: plot.id })).ok, false);
  assert.equal((await action(b, 'farmHarvest', { plotId: plot.id })).ok, false);
  await waitFor(a, 'farmActionAnimation', m => m.playerId === jb.selfId && m.action === 'farmWater');
  assert.equal(outside.messages.some(m => m.type === 'farmPlotUpdate'), false);
  a.close(); await delay(250);
  console.log('Two-client planting, cooperative watering, animation events and ownership passed; waiting for offline wheat growth.');
  while (Date.now() < helped.plot.harvestReadyAt + 100) await delay(Math.min(1000, helped.plot.harvestReadyAt + 100 - Date.now()));
  const resumed = await connect(); resumed.send(JSON.stringify({ type: 'join', room: 'farming-play', name: 'Farmer A', resumeToken: ja.resumeToken }));
  const rejoined = await waitFor(resumed, 'joined');
  // After the resume grace period a new session spawns on the island; crops retain name ownership.
  const islandSelf = rejoined.players.find(p => p.id === rejoined.selfId);
  if (Math.hypot(islandSelf.x + 22, islandSelf.z - 21) > 3) {
    await walkTo(resumed, islandSelf, 7, 21);
    await walkTo(resumed, latestPlayer(resumed, rejoined.selfId), -22, 21);
  }
  resumed.send(JSON.stringify({ type: 'farmEnter' })); await waitFor(resumed, 'farmEnter');
  const restored = await waitFor(resumed, 'farmPlotSnapshot'); assert.equal(restored.plots.find(p => p.id === plot.id).cropId, 'wheat');
  await walkFarm(resumed, rejoined.selfId, plot.x, plot.z);
  const harvested = await action(resumed, 'farmHarvest', { plotId: plot.id }); assert.equal(harvested.ok, true); assert.equal(harvested.xp, 5);
  await waitFor(resumed, 'farmPlayerProgress', m => m.coins === 97 && m.player.produce.wheat === 1);
  assert.equal((await action(resumed, 'farmHarvest', { plotId: plot.id })).ok, false);
  await walkFarm(resumed, rejoined.selfId, 5, 14);
  assert.equal((await action(resumed, 'farmSellCrop', { cropId: 'wheat', quantity: 'all' })).ok, true);
  await waitFor(resumed, 'farmPlayerProgress', m => m.coins === 102 && m.player.produce.wheat === 0);
  console.log('Farming WebSocket gameplay passed: purchase, till, plant, shared updates, helper XP and boost, ownership, offline growth, reconnect, harvest and sale.');
} finally {
  for (const socket of clients) socket.close();
  stopServer(server);
  await rm(dataFile, { force: true }); await rm(shopDataFile, { force: true }); await rm(paintingDataFile, { force: true });
}
