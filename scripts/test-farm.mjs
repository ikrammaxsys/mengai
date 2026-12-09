import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';

const port = 3304;
const dataFile = join(tmpdir(), `mengai-farm-${process.pid}.json`);
const shopDataFile = join(tmpdir(), `mengai-farm-${process.pid}.shop.json`);
const paintingDataFile = join(tmpdir(), `mengai-farm-paintings-${process.pid}.json`);
let serverOutput = '';
function startServer() {
  serverOutput = '';
  const child = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server/src/index.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'development',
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
  a.send(JSON.stringify({ type: 'join', room: 'farm-test', name: 'Farmer A' }));
  b.send(JSON.stringify({ type: 'join', room: 'farm-test', name: 'Farmer B' }));
  outside.send(JSON.stringify({ type: 'join', room: 'other-farm', name: 'Other room' }));
  const ja = await waitFor(a, 'joined'), jb = await waitFor(b, 'joined');
  await waitFor(outside, 'joined');
  a.send(JSON.stringify({ type: 'farmEnter' }));
  await waitFor(a, 'notice', m => /farm gate/.test(m.message));
  async function toGate(socket, joined, left) {
    const initial = joined.players.find(p => p.id === joined.selfId);
    // Avoid the central pond and office on the route southwest.
    if (left) {
      await walkTo(socket, initial, -22, -8);
    } else {
      await walkTo(socket, initial, 7, 21);
    }
    await walkTo(socket, latestPlayer(socket, joined.selfId), -22, 21);
  }
  await Promise.all([toGate(a, ja, false), toGate(b, jb, true)]);
  a.send(JSON.stringify({ type: 'farmEnter' }));
  const entered = await waitFor(a, 'farmEnter');
  assert.equal(entered.farm.players.length, 1);
  assert.equal(entered.farm.players[0].x, 0);
  assert.equal(entered.farm.animals.filter(animal => animal.kind === 'chicken').length, 6);
  assert.equal(entered.farm.animals.filter(animal => animal.kind === 'cow').length, 3);
  await waitFor(b, 'state', m => !m.players.some(p => p.id === ja.selfId));
  b.send(JSON.stringify({ type: 'farmEnter' }));
  await waitFor(b, 'farmEnter', m => m.farm.players.length === 2);
  const sharedFarm = await waitFor(a, 'farmState', m => m.farm.players.length === 2);
  const sameFrame = await waitFor(b, 'farmState', m => m.farm.serverTime === sharedFarm.farm.serverTime);
  assert.deepEqual(sameFrame.farm.animals, sharedFarm.farm.animals, 'both visitors receive identical authoritative animal positions');
  const walkingFarm = await waitFor(a, 'farmState', m => m.farm.serverTime > entered.farm.serverTime + 2000
    && m.farm.animals.some(animal => {
      const initial = entered.farm.animals.find(entry => entry.id === animal.id);
      return Math.hypot(animal.x - initial.x, animal.z - initial.z) > 0.1;
    }));
  assert.equal(walkingFarm.farm.animals.length, 9);
  assert.equal(outside.messages.some(m => m.type === 'farmState'), false, 'farm snapshots stay in their room');
  a.send(JSON.stringify({ type: 'farmMove', x: 100, z: 100, facing: 0 }));
  const rejected = await waitFor(a, 'farmState', m => m.correction);
  assert.equal(rejected.farm.players.find(p => p.id === ja.selfId).x, 0);
  a.send(JSON.stringify({ type: 'move', seq: 999, x: -22, z: 21, rotY: 0 }));
  a.send(JSON.stringify({ type: 'fish_cast', targetX: 0, targetZ: 0 }));
  a.send(JSON.stringify({ type: 'houseEnter' }));
  a.send(JSON.stringify({ type: 'transport_summon', itemId: 'brown-horse' }));
  const after = Date.now();
  await waitFor(a, 'farmState', m => m.farm.serverTime >= after && m.farm.players.find(p => p.id === ja.selfId)?.z === 15);
  for (let i = 1; i <= 15; i++) {
    await delay(55);
    a.send(JSON.stringify({ type: 'farmMove', x: 0, z: 15 - i * 0.2, facing: Math.PI, moving: true }));
  }
  await waitFor(b, 'farmState', m => m.farm.players.find(p => p.id === ja.selfId)?.z === 12);
  const beforeSpam = Date.now();
  for (let i = 1; i <= 20; i++) a.send(JSON.stringify({ type: 'farmMove', x: 0, z: 12 - i * 0.1, facing: Math.PI, moving: true }));
  const spamState = await waitFor(a, 'farmState', m => m.farm.serverTime >= beforeSpam && m.correction);
  assert.ok(spamState.farm.players.find(p => p.id === ja.selfId).z > 11, 'packet spam cannot bypass movement speed');
  a.send(JSON.stringify({ type: 'farmExit' }));
  await waitFor(a, 'notice', m => /Walk to the farm gate to return/.test(m.message));
  b.send(JSON.stringify({ type: 'farmExit' }));
  const exited = await waitFor(b, 'farmExit');
  assert.deepEqual(exited.position, { x: -22, z: 21, facing: 0 });
  await waitFor(a, 'farmState', m => m.farm.players.length === 1);
  a.close();
  await delay(150);
  const resumed = await connect();
  resumed.send(JSON.stringify({ type: 'join', room: 'farm-test', name: 'Farmer A', resumeToken: ja.resumeToken }));
  const rejoined = await waitFor(resumed, 'joined');
  assert.equal(rejoined.selfId, ja.selfId);
  const returned = rejoined.players.find(p => p.id === ja.selfId);
  assert.equal(returned.x, -22); assert.equal(returned.z, 21);
  assert.equal(a.messages.some(m => m.type === 'houseEnter' || m.type === 'cast_started'), false);
  console.log('Farm integration passed: synchronized wandering chickens and cows, entrance proximity, shared map, room isolation, movement rejection, pond action blocking, exit proximity, return and reconnect.');
} finally {
  for (const socket of clients) socket.close();
  stopServer(server);
  await rm(dataFile, { force: true });
  await rm(shopDataFile, { force: true });
  await rm(paintingDataFile, { force: true });
}
