import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { TokenVerifier } from 'livekit-server-sdk';

const port = 3301;
const dataFile = join(tmpdir(), `mengai-smoke-${process.pid}.json`);
const shopDataFile = join(tmpdir(), `mengai-smoke-${process.pid}.shop.json`);
const paintingDataFile = join(tmpdir(), `mengai-smoke-paintings-${process.pid}.json`);
let serverOutput = '';
function startServer() {
  serverOutput = '';
  const child = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server/src/index.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'development',
      MONEY_OVERRIDE_COINS: '20000',
      PORT: String(port),
      GAME_DATA_FILE: dataFile,
      PAINTING_DATA_FILE: paintingDataFile,
      LIVEKIT_URL: 'wss://voice.example.test',
      LIVEKIT_API_KEY: 'smoke-livekit-key',
      LIVEKIT_API_SECRET: 'smoke-livekit-secret',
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

async function walkTowardPond(socket, joined, targetRadius = 5.5) {
  let x = joined.players.find((player) => player.id === joined.selfId).x;
  let z = joined.players.find((player) => player.id === joined.selfId).z;
  let facing = 0;
  while (Math.hypot(x, z) > targetRadius) {
    const radius = Math.hypot(x, z);
    const step = Math.min(0.22, radius - targetRadius);
    const targetFacing = Math.atan2(-x, -z);
    const angle = Math.atan2(Math.sin(targetFacing - facing), Math.cos(targetFacing - facing));
    facing += Math.max(-0.14, Math.min(0.14, angle));
    x -= x / radius * step;
    z -= z / radius * step;
    sendMove(socket, x, z, facing);
    await delay(50);
  }
  sendMove(socket, x, z, facing, false);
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

async function turnInPlace(socket, player, targetFacing) {
  let facing = player.facing;
  while (Math.abs(Math.atan2(Math.sin(targetFacing - facing), Math.cos(targetFacing - facing))) > 0.08) {
    const delta = Math.atan2(Math.sin(targetFacing - facing), Math.cos(targetFacing - facing));
    facing += Math.max(-0.1, Math.min(0.1, delta));
    sendMove(socket, player.x, player.z, facing, false);
    await delay(50);
  }
  sendMove(socket, player.x, player.z, targetFacing, false);
}

function latestPlayer(socket, playerId) {
  const snapshot = [...socket.messages].reverse().find((message) => message.type === 'state' && message.players.some((player) => player.id === playerId));
  return snapshot?.players.find((player) => player.id === playerId);
}

async function waitForPlayerAt(socket, playerId, x, z) {
  const state = await waitFor(socket, 'state', (message) => {
    const player = message.players.find((entry) => entry.id === playerId);
    return player && Math.hypot(player.x - x, player.z - z) <= 0.35;
  });
  return state.players.find((player) => player.id === playerId);
}

try {
  const river = await connect();
  river.send(JSON.stringify({ type: 'join', room: 'pond-test', name: 'River' }));
  const riverJoined = await waitFor(river, 'joined');
  river.send(JSON.stringify({ type: 'flappy:start' }));
  await waitFor(river, 'flappy:error', message => /closer/.test(message.message));
  river.send(JSON.stringify({ type: 'space:start' }));
  await waitFor(river, 'space:error', message => /closer/.test(message.message));
  river.send(JSON.stringify({ type: 'dino:start' }));
  await waitFor(river, 'dino:error', message => /closer/.test(message.message));
  assert.equal(riverJoined.weather.type, 'clear');
  assert.ok(riverJoined.weather.endsAt > riverJoined.weather.startedAt);
  const initialRiver = riverJoined.players.find((player) => player.id === riverJoined.selfId);
  assert.ok(riverJoined.shop && riverJoined.shopConfig);
  assert.equal(initialRiver.shop, undefined, 'public presence omits wallet and ownership');
  river.send(JSON.stringify({ type: 'shop_open' }));
  await waitFor(river, 'shop_error', (message) => /closer/i.test(message.message));
  river.moveSeq = 0;
  assert.ok(riverJoined.chickens.length >= 5 && riverJoined.chickens.length <= 8);
  const chickenState = await waitFor(river, 'chicken_state');
  assert.equal(chickenState.chickens.length, riverJoined.chickens.length);
  assert.ok(riverJoined.stones.some((stone) => stone.id === 'pebble-3' && stone.state === 'ground'));

  const skye = await connect();
  skye.send(JSON.stringify({ type: 'join', room: 'pond-test', name: 'Skye' }));
  const skyeJoined = await waitFor(skye, 'joined');
  assert.deepEqual(skyeJoined.weather, riverJoined.weather, 'room join snapshots should carry the same server weather');
  skye.moveSeq = 0;
  assert.deepEqual(skyeJoined.chickens.map((chicken) => chicken.id), riverJoined.chickens.map((chicken) => chicken.id),
    'same-room joiners should receive the same chicken flock');
  assert.equal(riverJoined.theater.mode, 'none', 'new rooms should start with an idle theater');
  await waitFor(river, 'player_joined');
  const voiceUrl = `http://127.0.0.1:${port}/voice-token?room=pond-test&playerId=${encodeURIComponent(riverJoined.selfId)}`;
  const unauthorizedVoiceToken = await fetch(voiceUrl);
  assert.equal(unauthorizedVoiceToken.status, 401, 'voice tokens must require an authenticated game player');
  const impersonatedVoiceToken = await fetch(`http://127.0.0.1:${port}/voice-token?room=pond-test&playerId=${encodeURIComponent(skyeJoined.selfId)}`, {
    headers: { Authorization: `Bearer ${riverJoined.resumeToken}` },
  });
  assert.equal(impersonatedVoiceToken.status, 401, 'a game credential cannot mint a token for another player');
  const voiceTokenResponse = await fetch(voiceUrl, { headers: { Authorization: `Bearer ${riverJoined.resumeToken}` } });
  assert.equal(voiceTokenResponse.status, 200);
  const voiceTokenBody = await voiceTokenResponse.json();
  assert.equal(voiceTokenBody.url, 'wss://voice.example.test');
  assert.match(voiceTokenBody.room, /^game-room-[a-f0-9]{32}$/);
  assert.equal(JSON.stringify(voiceTokenBody).includes('smoke-livekit-secret'), false, 'the LiveKit API secret must never be returned');
  const voiceClaims = await new TokenVerifier('smoke-livekit-key', 'smoke-livekit-secret').verify(voiceTokenBody.token);
  assert.equal(voiceClaims.sub, riverJoined.selfId, 'LiveKit identity should match the game player ID');
  assert.equal(voiceClaims.name, 'River', 'LiveKit participant name should match the game player name');
  assert.equal(voiceClaims.video.room, voiceTokenBody.room);
  assert.equal(voiceClaims.video.roomJoin, true);
  assert.equal(voiceClaims.video.canPublish, true);
  assert.equal(voiceClaims.video.canSubscribe, true);
  assert.ok(voiceClaims.exp - voiceClaims.nbf <= 600, 'voice tokens should be short-lived');
  const roomsResponse = await fetch(`http://127.0.0.1:${port}/api/rooms`);
  const roomList = await roomsResponse.json();
  assert.equal(roomList.rooms.find((room) => room.room === 'pond-test').playerCount, 2);

  const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64');
  const paintingUpload = await fetch(`http://127.0.0.1:${port}/api/paintings?room=pond-test`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${riverJoined.resumeToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Pond at dusk', imageData: `data:image/png;base64,${pngHeader}` }),
  });
  assert.equal(paintingUpload.status, 201, 'the joined player should be able to save a painting');
  const { painting } = await paintingUpload.json();
  assert.equal(painting.title, 'Pond at dusk');
  assert.equal(painting.author, 'River');
  const riverPaintings = await fetch(`http://127.0.0.1:${port}/api/paintings?room=pond-test`, {
    headers: { Authorization: `Bearer ${riverJoined.resumeToken}` },
  });
  assert.equal((await riverPaintings.json()).items[0].id, painting.id, 'the player should be able to list saved paintings');
  const skyePaintings = await fetch(`http://127.0.0.1:${port}/api/paintings?room=pond-test`, {
    headers: { Authorization: `Bearer ${skyeJoined.resumeToken}` },
  });
  assert.deepEqual((await skyePaintings.json()).items, [], 'paintings must stay in their owner’s inventory');
  const paintingImage = await fetch(`http://127.0.0.1:${port}${painting.imageUrl}`);
  assert.equal(paintingImage.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await paintingImage.arrayBuffer()), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const stateCountBeforePaintingHold = river.messages.filter((message) => message.type === 'state').length;
  river.send(JSON.stringify({ type: 'hold_painting', paintingId: painting.id }));
  const heldPainting = await waitFor(skye, 'player_holding_painting', (message) => message.playerId === riverJoined.selfId);
  assert.equal(heldPainting.painting.title, painting.title);
  await waitFor(river, 'state', () => river.messages.filter((message) => message.type === 'state').length > stateCountBeforePaintingHold);
  const paintingSnapshot = [...river.messages].reverse().find((message) => message.type === 'state');
  const paintingSnapshotPlayer = paintingSnapshot?.players.find((player) => player.id === riverJoined.selfId);
  assert.ok(paintingSnapshotPlayer && !Object.hasOwn(paintingSnapshotPlayer, 'holdingPainting'),
    'held painting metadata should not be added to high-frequency snapshots');
  const paintingLateJoiner = await connect();
  paintingLateJoiner.send(JSON.stringify({ type: 'join', room: 'pond-test', name: 'PaintingViewer' }));
  const paintingLateJoinerSnapshot = await waitFor(paintingLateJoiner, 'joined');
  assert.equal(paintingLateJoinerSnapshot.players.find((player) => player.id === riverJoined.selfId)?.holdingPainting?.id, painting.id,
    'late joiners should receive the held painting in their room snapshot');
  paintingLateJoiner.close();
  skye.send(JSON.stringify({ type: 'hold_painting', paintingId: painting.id }));
  await waitFor(skye, 'notice', (message) => /no longer in your Backpack/i.test(message.message));
  assert.equal(skye.messages.some((message) => message.type === 'player_holding_painting' && message.playerId === skyeJoined.selfId && message.painting?.id === painting.id), false,
    'players must not be able to hold paintings owned by someone else');

  river.send(JSON.stringify({ type: 'theater:start', mode: 'pdf' }));
  const pdfPresentation = await waitFor(river, 'theater:state', (message) => message.state.currentPresenterId === riverJoined.selfId);
  assert.equal(pdfPresentation.state.mode, 'pdf');
  await waitFor(skye, 'theater:state', (message) => message.state.currentPresenterId === riverJoined.selfId);
  skye.send(JSON.stringify({ type: 'theater:start', mode: 'screen' }));
  await waitFor(skye, 'theater:error', (message) => /already presenting/i.test(message.message));
  skye.send(JSON.stringify({ type: 'theater:page', currentPage: 4 }));
  await waitFor(skye, 'theater:error', (message) => /Only the PDF presenter/i.test(message.message));
  river.send(JSON.stringify({ type: 'theater:page', currentPage: 3 }));
  await waitFor(skye, 'theater:state', (message) => message.state.currentPage === 3);
  river.send(JSON.stringify({ type: 'theater:freeBrowse', freeBrowse: true }));
  await waitFor(skye, 'theater:state', (message) => message.state.freeBrowse);

  const lateViewer = await connect();
  lateViewer.send(JSON.stringify({ type: 'join', room: 'pond-test', name: 'LateViewer' }));
  const lateViewerJoined = await waitFor(lateViewer, 'joined');
  assert.equal(lateViewerJoined.theater.currentPresenterId, riverJoined.selfId, 'late joiners should receive the active presenter');
  assert.equal(lateViewerJoined.theater.currentPage, 3, 'late joiners should receive the current PDF page');

  const pdfUpload = await fetch(`http://127.0.0.1:${port}/api/theater/upload?room=pond-test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/pdf', Authorization: `Bearer ${riverJoined.resumeToken}` },
    body: Buffer.from('%PDF-1.4\n%%EOF'),
  });
  assert.equal(pdfUpload.status, 201, 'the active presenter should be able to upload a PDF');
  const { url: pdfUrl } = await pdfUpload.json();
  river.send(JSON.stringify({ type: 'theater:file', pdfUrl }));
  await waitFor(skye, 'theater:state', (message) => message.state.pdfUrl === pdfUrl);
  skye.send(JSON.stringify({ type: 'theater:stop' }));
  await waitFor(skye, 'theater:error', (message) => /Only the current presenter/i.test(message.message));
  river.send(JSON.stringify({ type: 'theater:stop' }));
  await waitFor(skye, 'theater:state', (message) => message.state.mode === 'none');
  assert.equal((await fetch(`http://127.0.0.1:${port}${pdfUrl}`)).status, 404, 'stopping should remove the uploaded room PDF');

  const duplicate = await connect();
  duplicate.send(JSON.stringify({ type: 'join', room: 'pond-test', name: 'river' }));
  const duplicateError = await waitFor(duplicate, 'error');
  assert.match(duplicateError.message, /already taken/i);

  const separate = await connect();
  separate.send(JSON.stringify({ type: 'join', room: 'other-room', name: 'River' }));
  const separateJoined = await waitFor(separate, 'joined');
  assert.equal(separateJoined.players.length, 1);
  assert.equal(separate.messages.some((message) => message.type === 'player_joined'), false);

  river.send(JSON.stringify({ type: 'weather:debug', weatherType: 'storm' }));
  const riverStorm = await waitFor(river, 'weather:update', (message) => message.weather.type === 'storm');
  const skyeStorm = await waitFor(skye, 'weather:update', (message) => message.weather.type === 'storm');
  assert.deepEqual(riverStorm.weather, skyeStorm.weather, 'all room members should receive the same weather state');
  assert.equal(separate.messages.some((message) => message.type === 'weather:update'), false, 'weather updates must stay in their room');
  river.send(JSON.stringify({ type: 'weather:debug', weatherType: 'clear' }));
  await Promise.all([
    waitFor(river, 'weather:update', (message) => message.weather.type === 'clear' && message.weather.startedAt > riverStorm.weather.startedAt),
    waitFor(skye, 'weather:update', (message) => message.weather.type === 'clear' && message.weather.startedAt > skyeStorm.weather.startedAt),
  ]);

  river.send(JSON.stringify({ type: 'fish_cast', targetX: 0, targetZ: 1.5 }));
  assert.match((await waitFor(river, 'notice')).message, /Move closer/i);

  const chatText = 'Hello pond!';
  river.send(JSON.stringify({ type: 'chat', text: chatText }));
  const deliveredChat = await waitFor(skye, 'chat', (message) => message.message.text === chatText);
  assert.equal(deliveredChat.message.name, 'River');
  await waitFor(river, 'chat', (message) => message.message.text === chatText);
  await delay(100);
  assert.equal(separate.messages.some((message) => message.type === 'chat'), false);

  river.send(JSON.stringify({ type: 'stone_pickup', stoneId: 'pebble-3' }));
  const pickedStone = await waitFor(skye, 'stone_picked', (message) => message.stoneId === 'pebble-3');
  assert.equal(pickedStone.playerId, riverJoined.selfId);
  river.send(JSON.stringify({ type: 'fish_cast', targetX: 0, targetZ: 1.5 }));
  assert.match((await waitFor(river, 'notice', (message) => /Put the stone down first/i.test(message.message))).message, /Put the stone down first/i);
  sendMove(river, 100, 100, 0);
  const correction = await waitFor(river, 'correction', (message) => message.seq === river.moveSeq);
  assert.ok(Math.hypot(correction.x - initialRiver.x, correction.z - initialRiver.z) < 0.01, 'invalid movement should be corrected to the last accepted position');

  // Walk from spawn toward the pond using validated absolute transforms.
  await Promise.all([walkTowardPond(river, riverJoined), walkTowardPond(skye, skyeJoined)]);
  await waitFor(skye, 'state', (message) => {
    const remote = message.players.find((player) => player.id === riverJoined.selfId);
    return remote && Math.hypot(remote.x - initialRiver.x, remote.z - initialRiver.z) > 1;
  });
  const movedRiver = [...river.messages].reverse().find((message) => message.type === 'state')?.players.find((player) => player.id === riverJoined.selfId);
  assert.ok(movedRiver, 'missing authoritative movement snapshot');
  const movedSkye = [...skye.messages].reverse().find((message) => message.type === 'state')?.players.find((player) => player.id === skyeJoined.selfId);
  assert.ok(movedSkye, 'missing peer movement snapshot');
  assert.ok(Math.hypot(movedRiver.x - movedSkye.x, movedRiver.z - movedSkye.z) <= 12, 'peer should be close enough to trigger the old auto-aim behavior');
  river.send(JSON.stringify({ type: 'stone_throw' }));
  const directionalThrow = await waitFor(skye, 'stone_thrown', (message) => message.stoneId === 'pebble-3');
  assert.equal(directionalThrow.targetId, null, 'a nearby player outside the throw path must not attract the stone');
  const expectedEndX = movedRiver.x + Math.sin(movedRiver.facing) * 4.2;
  const expectedEndZ = movedRiver.z + Math.cos(movedRiver.facing) * 4.2;
  assert.ok(Math.hypot(directionalThrow.end.x - expectedEndX, directionalThrow.end.z - expectedEndZ) < 0.2,
    `stone should follow River's existing facing (River=${JSON.stringify(movedRiver)}, throw=${JSON.stringify(directionalThrow)})`);
  const afterThrowState = await waitFor(skye, 'state', (message) => message.serverTime >= directionalThrow.startTime);
  const riverAfterThrow = afterThrowState.players.find((player) => player.id === riverJoined.selfId);
  assert.ok(riverAfterThrow, 'missing thrower state after throwing');
  assert.ok(Math.abs(Math.atan2(Math.sin(riverAfterThrow.facing - movedRiver.facing), Math.cos(riverAfterThrow.facing - movedRiver.facing))) < 0.1,
    'throwing must not rotate the thrower toward another player');
  await waitFor(skye, 'stone_landed', (message) => message.stoneId === 'pebble-3', 1500);
  const targetRadius = 4.15 * 0.55;
  const targetAngle = Math.atan2(-movedRiver.z, -movedRiver.x);
  river.send(JSON.stringify({ type: 'fish_cast', targetX: Math.cos(targetAngle) * targetRadius, targetZ: Math.sin(targetAngle) * targetRadius }));
  const cast = await waitFor(skye, 'fish_cast_broadcast');
  assert.ok(Math.hypot(cast.targetX, cast.targetZ) < 4.15, 'cast target must be inside pond');
  const echoedCast = await waitFor(river, 'fish_cast_broadcast');
  assert.equal(echoedCast.targetX, cast.targetX);
  assert.equal(echoedCast.targetZ, cast.targetZ);
  const bite = await waitFor(skye, 'fish_bite', (message) => message.playerId === riverJoined.selfId, 8000);
  assert.ok(bite.deadline - bite.biteAt >= 1400 && bite.deadline - bite.biteAt <= 1600);
  river.send(JSON.stringify({ type: 'reel_start' }));
  const reelParams = await waitFor(river, 'reel_params');
  assert.ok(reelParams.greenWidth >= 18 && reelParams.greenWidth <= 38);
  assert.equal(reelParams.species, undefined, 'species must stay hidden during the reel');
  assert.equal(reelParams.weightKg, undefined, 'weight must stay hidden during the reel');
  await waitFor(skye, 'reel_state', (message) => message.playerId === riverJoined.selfId && message.active);
  await delay(2400); // Slightly above the server plausibility threshold for a successful reel.
  river.send(JSON.stringify({ type: 'reel_end', success: true }));
  const caught = await waitFor(river, 'catch_result');
  assert.ok(caught.entry.weightKg > 0);
  const addedFish = await waitFor(river, 'inventory_add', (message) => message.item.catchId === caught.entry.id);
  assert.deepEqual(addedFish.item, {
    catchId: caught.entry.id,
    species: caught.entry.species,
    rarity: caught.entry.rarity,
    weightKg: caught.entry.weightKg,
    caughtAt: caught.entry.timestamp,
  });
  const skyeInventory = await waitFor(skye, 'inventory_sync');
  assert.equal(skyeInventory.items.length, 0, 'another player must not see River’s inventory');
  skye.send(JSON.stringify({ type: 'inventory_release', catchId: caught.entry.id }));
  await delay(100);
  assert.equal(skye.messages.some((message) => message.type === 'inventory_remove' && message.catchId === caught.entry.id), false,
    'another player must not release River’s fish');
  await waitFor(skye, 'reel_state', (message) => message.playerId === riverJoined.selfId && !message.active);
  assert.ok((await waitFor(skye, 'leaderboard_update')).entries.some((entry) => entry.id === caught.entry.id));
  assert.ok((await waitFor(skye, 'room_announcement')).message.includes('River caught'));
  const bannerCatch = await waitFor(skye, 'big_catch');
  assert.equal(bannerCatch.catchId, caught.entry.id);
  await waitFor(skye, 'chat', (message) => message.message.catch?.id === caught.entry.id);
  assert.equal(separate.messages.some((message) => message.type === 'big_catch'), false);

  river.send(JSON.stringify({ type: 'hold_fish', catchId: caught.entry.id }));
  const heldFish = await waitFor(skye, 'player_holding', (message) => message.playerId === riverJoined.selfId && message.fish?.catchId === caught.entry.id);
  assert.equal(heldFish.fish.species, caught.entry.species);
  const holdingSnapshot = [...river.messages].reverse().find((message) => message.type === 'state');
  assert.ok(holdingSnapshot && !Object.hasOwn(holdingSnapshot.players.find((player) => player.id === riverJoined.selfId), 'holdingFish'),
    'held-fish state must not be added to high-frequency snapshots');

  await delay(600); // Let the synchronized reel animation finish before another cast.
  const secondCastTarget = { x: Math.cos(targetAngle) * targetRadius, z: Math.sin(targetAngle) * targetRadius };
  river.send(JSON.stringify({ type: 'fish_cast', targetX: secondCastTarget.x, targetZ: secondCastTarget.z }));
  await waitFor(skye, 'fish_cast_broadcast', (message) => message.playerId === riverJoined.selfId && message.startTime > cast.startTime);
  await waitFor(skye, 'player_holding', (message) => message.playerId === riverJoined.selfId && message.fish === null);
  const secondBite = await waitFor(skye, 'fish_bite', (message) => message.playerId === riverJoined.selfId && message.biteAt > bite.biteAt, 8000);
  river.send(JSON.stringify({ type: 'reel_start' }));
  await waitFor(river, 'reel_params', () => river.messages.filter((message) => message.type === 'reel_params').length >= 2);
  river.send(JSON.stringify({ type: 'reel_end', success: true }));
  await waitFor(skye, 'fish_escaped', (message) => message.playerId === riverJoined.selfId, 2500);
  assert.equal(river.messages.filter((message) => message.type === 'catch_result').length, 1, 'missed bite must not create a catch');

  await waitFor(skye, 'stone_respawn', (message) => message.stoneId === 'pebble-3', 7000);
  const riverAtPond = latestPlayer(river, riverJoined.selfId);
  const skyeAtPond = latestPlayer(skye, skyeJoined.selfId);
  assert.ok(riverAtPond && skyeAtPond, 'missing player state before the interruption test');
  await walkTo(river, riverAtPond, 6.2, 9.2);
  river.send(JSON.stringify({ type: 'stone_pickup', stoneId: 'pebble-3' }));
  await waitFor(skye, 'stone_picked', (message) => message.stoneId === 'pebble-3');
  const riverAtStone = await waitForPlayerAt(river, riverJoined.selfId, 6.2, 9.2);
  await walkTo(river, riverAtStone, 5.5, 0.4);
  const riverAtThrow = await waitForPlayerAt(river, riverJoined.selfId, 5.5, 0.4);

  await walkTo(skye, skyeAtPond, -4, 5.5);
  let skyeFishingPosition = await waitForPlayerAt(skye, skyeJoined.selfId, -4, 5.5);
  await walkTo(skye, skyeFishingPosition, 0, 5.5);
  skyeFishingPosition = await waitForPlayerAt(skye, skyeJoined.selfId, 0, 5.5);
  await walkTo(skye, skyeFishingPosition, 5.5, 4.5);
  await waitForPlayerAt(skye, skyeJoined.selfId, 5.5, 4.5);
  await turnInPlace(river, riverAtThrow, 0);
  skye.send(JSON.stringify({ type: 'fish_cast', targetX: 0, targetZ: 1.5 }));
  await waitFor(skye, 'fish_cast_broadcast', (message) => message.playerId === skyeJoined.selfId);
  const interruptingThrowTime = Date.now();
  river.send(JSON.stringify({ type: 'stone_throw' }));
  const interruptingThrow = await waitFor(skye, 'stone_thrown', (message) => message.stoneId === 'pebble-3' && message.startTime >= interruptingThrowTime);
  assert.equal(interruptingThrow.targetId, skyeJoined.selfId,
    `stone throw should target the fishing player (${JSON.stringify({ throw: interruptingThrow, river: latestPlayer(river, riverJoined.selfId), skye: latestPlayer(skye, skyeJoined.selfId) })})`);
  const interruption = await waitFor(river, 'stone_hit', (message) => message.playerId === skyeJoined.selfId && message.fishingCancelled === true);
  assert.equal(interruption.fishingCancelled, true, 'stone hit should interrupt fishing');
  const interruptedState = await waitFor(river, 'state', (message) => {
    const target = message.players.find((player) => player.id === skyeJoined.selfId);
    return target?.fishing === 'idle' && target.cast === null;
  });
  assert.equal(interruptedState.players.find((player) => player.id === skyeJoined.selfId).fishing, 'idle');

  river.send(JSON.stringify({ type: 'hold_fish', catchId: caught.entry.id }));
  await waitFor(skye, 'player_holding', (message) => message.playerId === riverJoined.selfId && message.fish?.catchId === caught.entry.id);

  const finalRiverPosition = latestPlayer(river, riverJoined.selfId);
  assert.ok(finalRiverPosition, 'missing final River position');
  skye.close();
  river.close();
  await delay(150);
  const returning = await connect();
  returning.send(JSON.stringify({ type: 'join', room: 'pond-test', name: 'River', resumeToken: riverJoined.resumeToken }));
  const returned = await waitFor(returning, 'joined');
  assert.equal(returned.selfId, riverJoined.selfId, 'reconnect should reclaim the same player ID');
  const returnedPlayer = returned.players.find((player) => player.id === returned.selfId);
  assert.ok(returnedPlayer && Math.hypot(returnedPlayer.x - finalRiverPosition.x, returnedPlayer.z - finalRiverPosition.z) < 0.01, 'reconnect should preserve the player position');
  assert.ok(returned.leaderboard.some((entry) => entry.id === caught.entry.id), 'leaderboard should remain in memory after room empties');
  assert.equal(returned.personalBest.id, caught.entry.id);
  const restoredPlayer = returned.players.find((player) => player.id === returned.selfId);
  assert.equal(restoredPlayer.holdingFish.catchId, caught.entry.id, 'reconnect should restore held fish in the room snapshot');
  const returnedInventory = await waitFor(returning, 'inventory_sync');
  assert.ok(returnedInventory.items.some((item) => item.catchId === caught.entry.id), 'reconnect should restore the backpack');
  returning.send(JSON.stringify({ type: 'hold_painting', paintingId: painting.id }));
  const resumedPainting = await waitFor(returning, 'player_holding_painting', (message) => message.playerId === returned.selfId);
  assert.equal(resumedPainting.painting.id, painting.id, 'reconnect should restore the held painting');
  returning.close();
  await delay(100);
  const paintingResume = await connect();
  paintingResume.send(JSON.stringify({ type: 'join', room: 'pond-test', name: 'River', resumeToken: returned.resumeToken }));
  const paintingResumedJoin = await waitFor(paintingResume, 'joined');
  assert.equal(paintingResumedJoin.players.find((player) => player.id === paintingResumedJoin.selfId)?.holdingPainting?.id, painting.id,
    'reconnect should restore the held painting in the room snapshot');
  for (const socket of clients) socket.close();
  await delay(100);
  stopServer(server);
  await delay(150);

  server = startServer();
  const afterRestart = await connect();
  afterRestart.send(JSON.stringify({ type: 'join', room: 'pond-test', name: 'River' }));
  const restartedJoin = await waitFor(afterRestart, 'joined');
  assert.equal(restartedJoin.ownerKey, undefined, 'join response no longer exposes a save key');
  assert.ok(restartedJoin.leaderboard.some((entry) => entry.id === caught.entry.id), 'server restart should reload room leaderboard history');
  assert.equal(restartedJoin.personalBest.id, caught.entry.id, 'server restart should reload personal best');
  const restartedInventory = await waitFor(afterRestart, 'inventory_sync');
  assert.ok(restartedInventory.items.some((item) => item.catchId === caught.entry.id), 'server restart should reload unreleased backpack fish');
  const restartedPaintings = await fetch(`http://127.0.0.1:${port}/api/paintings?room=pond-test`, {
    headers: { Authorization: `Bearer ${restartedJoin.resumeToken}` },
  });
  assert.equal((await restartedPaintings.json()).items[0].id, painting.id, 'server restart should reload saved paintings');

  const nearbyFriend = await connect();
  nearbyFriend.send(JSON.stringify({ type: 'join', room: 'pond-test', name: 'CampfireFriend' }));
  const friendJoined = await waitFor(nearbyFriend, 'joined');
  const distantFriend = await connect();
  distantFriend.send(JSON.stringify({ type: 'join', room: 'pond-test', name: 'FarAway' }));
  const distantJoined = await waitFor(distantFriend, 'joined');
  const riverPosition = restartedJoin.players.find((player) => player.id === restartedJoin.selfId);
  const friendPosition = friendJoined.players.find((player) => player.id === friendJoined.selfId);
  const farPosition = distantJoined.players.find((player) => player.id === distantJoined.selfId);
  await Promise.all([
    walkTo(afterRestart, riverPosition, 0, 20),
    walkTo(nearbyFriend, friendPosition, 0, 25),
  ]);
  await walkTo(distantFriend, farPosition, -15, -5);
  afterRestart.send(JSON.stringify({ type: 'campfire_cook', catchId: caught.entry.id }));
  const cookingStarted = await waitFor(afterRestart, 'campfire_cooking');
  assert.equal(cookingStarted.cooking.fish.catchId, caught.entry.id);
  await waitFor(afterRestart, 'inventory_remove', (message) => message.catchId === caught.entry.id);
  const cookingFinished = await waitFor(afterRestart, 'campfire_cooked', (message) => message.cooking.cookId === cookingStarted.cooking.cookId, 15000);
  assert.ok(cookingFinished.recipientIds.includes(restartedJoin.selfId), 'cooker in range receives the shared-fish popup');
  assert.ok(cookingFinished.recipientIds.includes(friendJoined.selfId), 'nearby player receives the shared-fish popup');
  assert.equal(cookingFinished.recipientIds.includes(distantJoined.selfId), false, 'players outside the serving radius do not receive it');
  assert.ok(restartedJoin.leaderboard.some((entry) => entry.id === caught.entry.id), 'releasing after restart must leave the leaderboard record intact');

  const currentRiverPosition = latestPlayer(afterRestart, restartedJoin.selfId);
  const currentFriendPosition = latestPlayer(nearbyFriend, friendJoined.selfId);
  await Promise.all([
    walkTo(afterRestart, currentRiverPosition, 18, -20),
    walkTo(nearbyFriend, currentFriendPosition, 18, -20),
  ]);
  await Promise.all([
    waitForPlayerAt(afterRestart, restartedJoin.selfId, 18, -20),
    waitForPlayerAt(nearbyFriend, friendJoined.selfId, 18, -20),
  ]);
  afterRestart.send(JSON.stringify({ type: 'arenaPartyCreate' }));
  const createdParty = await waitFor(afterRestart, 'arenaPartyState');
  afterRestart.send(JSON.stringify({ type: 'arenaPartyInvite', playerId: friendJoined.selfId }));
  const invitation = await waitFor(nearbyFriend, 'arenaPartyInvite');
  assert.equal(invitation.partyId, createdParty.partyId);
  nearbyFriend.send(JSON.stringify({ type: 'arenaPartyRespond', partyId: invitation.partyId, accept: true }));
  await waitFor(afterRestart, 'arenaPartyState', (message) => message.partyId === invitation.partyId && message.members.length === 2);
  await waitFor(nearbyFriend, 'arenaPartyState', (message) => message.partyId === invitation.partyId && message.members.length === 2);
  nearbyFriend.send(JSON.stringify({ type: 'portalEnter' }));
  await waitFor(nearbyFriend, 'notice', (message) => /Create a party/i.test(message.message));
  assert.equal(nearbyFriend.messages.some((message) => message.type === 'portalEnter'), false,
    'players should not be able to bypass party acceptance and enter directly');
  afterRestart.send(JSON.stringify({ type: 'arenaPartyStart' }));
  const riverArena = await waitFor(afterRestart, 'portalEnter');
  const friendArena = await waitFor(nearbyFriend, 'portalEnter');
  assert.equal(friendArena.arena.instanceId, riverArena.arena.instanceId, 'players entering the same room portal should join one arena instance');
  assert.deepEqual(friendArena.arena.players.map((player) => player.playerId).sort(), [restartedJoin.selfId, friendJoined.selfId].sort(),
    'the joined arena should snapshot both party members');
  const sharedArenaState = await waitFor(afterRestart, 'arenaState', (message) => message.arena.instanceId === riverArena.arena.instanceId && message.arena.players.length === 2);
  assert.equal(sharedArenaState.arena.players.length, 2, 'existing party members should receive the updated party snapshot');
  await delay(150);
  assert.equal(distantFriend.messages.some((message) => message.type === 'arenaState' || message.type === 'portalEnter'), false,
    'arena snapshots should only be sent to members of the arena instance');

  const theaterOwner = await connect();
  theaterOwner.send(JSON.stringify({ type: 'join', room: 'theater-disconnect-test', name: 'Owner' }));
  const theaterOwnerJoined = await waitFor(theaterOwner, 'joined');
  const theaterWatcher = await connect();
  theaterWatcher.send(JSON.stringify({ type: 'join', room: 'theater-disconnect-test', name: 'Watcher' }));
  const theaterWatcherJoined = await waitFor(theaterWatcher, 'joined');
  theaterOwner.send(JSON.stringify({ type: 'theater:start', mode: 'screen' }));
  await waitFor(theaterOwner, 'theater:state', (message) => message.state.currentPresenterId === theaterOwnerJoined.selfId);
  await waitFor(theaterWatcher, 'theater:state', (message) => message.state.currentPresenterId === theaterOwnerJoined.selfId);
  theaterWatcher.send(JSON.stringify({ type: 'theater:signal', targetId: theaterOwnerJoined.selfId, signalType: 'viewer' }));
  await waitFor(theaterOwner, 'theater:signal', (message) => message.signalType === 'viewer' && message.fromId === theaterWatcherJoined.selfId);
  theaterOwner.close();
  await waitFor(theaterWatcher, 'theater:state', (message) => message.state.mode === 'none');

  const rider = await connect();
  rider.send(JSON.stringify({ type: 'join', room: 'ride-test', name: 'Rider' }));
  const riderJoined = await waitFor(rider, 'joined');
  const observer = await connect();
  observer.send(JSON.stringify({ type: 'join', room: 'ride-test', name: 'Observer' }));
  await waitFor(observer, 'joined');
  const rideAction = (type, fields = {}) => rider.send(JSON.stringify({ type, ...fields }));
  rideAction('shop_toggle_chair');
  await waitFor(rider, 'shop_error', (message) => /Equip a chair/.test(message.message));
  rideAction('equip', { slot: 'chair', itemId: 'camping-chair' });
  await waitFor(rider, 'shop_error', (message) => /own/i.test(message.message));
  rideAction('transport_summon', { itemId: 'brown-horse' });
  await waitFor(rider, 'notice', (message) => /own/.test(message.message));
  const start = riderJoined.players.find((player) => player.id === riderJoined.selfId);
  await walkTo(rider, start, 7, -8);
  const east = await waitForPlayerAt(rider, riderJoined.selfId, 7, -8);
  await walkTo(rider, east, -7.5, -10.5);
  const stall = await waitForPlayerAt(rider, riderJoined.selfId, -7.5, -10.5);
  rideAction('buy_item', { itemId: 'brown-horse' });
  await waitFor(rider, 'shop_purchase', (message) => message.shop.ownedItems.includes('brown-horse'));
  rideAction('buy_item', { itemId: 'camping-chair' });
  await waitFor(rider, 'shop_purchase', (message) => message.shop.ownedItems.includes('camping-chair'));
  rideAction('equip', { slot: 'chair', itemId: 'camping-chair' });
  await waitFor(rider, 'shop_equip', (message) => message.shop.equipped.chair === 'camping-chair');
  rideAction('shop_toggle_chair');
  await waitFor(rider, 'shop_chair', (message) => message.seated === true);
  await waitFor(observer, 'equipment_changed', (message) => message.playerId === riderJoined.selfId && message.equipped.chair === 'camping-chair' && message.chairSeated === true);
  rider.messages = rider.messages.filter((message) => message.type !== 'shop_chair');
  rideAction('shop_toggle_chair');
  await waitFor(rider, 'shop_chair', (message) => message.seated === false);
  rider.messages = rider.messages.filter((message) => message.type !== 'shop_chair');
  rideAction('shop_toggle_chair');
  await waitFor(rider, 'shop_chair', (message) => message.seated === true);
  await walkTo(rider, stall, 3, -17.5);
  const clearGround = await waitForPlayerAt(rider, riderJoined.selfId, 3, -17.5);
  assert.equal(clearGround.chairSeated, false, 'Walking must stand the camping chair user up');
  await turnInPlace(rider, clearGround, 0);
  rideAction('transport_summon', { itemId: 'brown-horse' });
  const riderState = (message) => message.players.find((player) => player.id === riderJoined.selfId);
  await waitFor(observer, 'state', (message) => riderState(message)?.transport?.itemId === 'brown-horse');
  rideAction('transport_mount');
  await waitFor(observer, 'state', (message) => riderState(message)?.transport?.mounted === true);
  for (let index = 0; index < 18; index++) {
    rideAction('transport_input', { forward: 1, turn: 0, boost: true });
    await delay(70);
  }
  await waitFor(observer, 'state', (message) => {
    const ride = riderState(message)?.transport;
    return ride?.mounted && Math.abs(ride.x - 3) < 0.5 && ride.z > -13 && ride.speed > 0.5;
  });
  rideAction('fish_cast', { targetX: 0, targetZ: 0 });
  await waitFor(rider, 'notice', (message) => /Dismount/.test(message.message));
  const brakeAt = Date.now();
  for (let index = 0; index < 7; index++) {
    rideAction('transport_input', { forward: 0, turn: 0, brake: true });
    await delay(70);
  }
  await waitFor(observer, 'state', (message) => {
    const ride = riderState(message)?.transport;
    return message.serverTime >= brakeAt && ride?.mounted && Math.abs(ride.speed) <= 0.3;
  });
  const dismountAt = Date.now();
  rideAction('transport_dismount');
  await waitFor(observer, 'state', (message) => riderState(message)?.transport?.mounted === false
    && riderState(message)?.transport?.speed === 0 && message.serverTime >= dismountAt);
  const recallAt = Date.now();
  rideAction('transport_recall');
  await waitFor(observer, 'state', (message) => riderState(message)?.transport === null && message.serverTime >= recallAt);
  console.log('Smoke test passed: multiplayer gameplay, painting, reconnect and restart, shared arena entry, and transportation purchase, synchronization, riding and recall.');
} finally {
  for (const socket of clients) socket.close();
  stopServer(server);
  await rm(dataFile, { force: true });
  await rm(`${dataFile}.${server.pid}.tmp`, { force: true });
  await rm(shopDataFile, { force: true });
  await rm(`${shopDataFile}.${server.pid}.tmp`, { force: true });
  await rm(paintingDataFile, { force: true });
  await rm(`${paintingDataFile}.${server.pid}.tmp`, { force: true });
}
