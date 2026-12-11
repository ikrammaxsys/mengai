import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CampfireCooking, CatchEntry, Room } from '../server/src/types.js';
import type { CatchRecord } from '../server/src/inventory.js';
import { JsonGameDataStore } from '../server/src/persistence.js';
import { SHOP_CONFIG, defaultShopData, payFactor } from '../server/src/shop.js';
import { Rooms } from '../server/src/rooms.js';
import { changeTransport, stepTransport } from '../server/src/transport.js';

const directory = await mkdtemp(join(tmpdir(), 'mengai-json-store-'));
const filePath = join(directory, 'pond-data.json');

try {
  const first = new JsonGameDataStore(filePath);
  await first.load();
  const catches: CatchEntry[] = [
    { id: 'catch-heavy', playerId: 'old-session', playerName: 'River', species: 'common-carp', weightKg: 4.2, rarity: 'epic', timestamp: 1000 },
    { id: 'catch-light', playerId: 'old-session', playerName: 'River', species: 'bluegill', weightKg: 0.3, rarity: 'common', timestamp: 2000 },
  ];
  const records: CatchRecord[] = catches.map((entry) => ({
    catchId: entry.id, species: entry.species, rarity: entry.rarity, weightKg: entry.weightKg, caughtAt: entry.timestamp,
  }));
  for (let index = 0; index < catches.length; index++) {
    await first.recordCatch('pond-one', 'River', catches[index], records[index]);
  }
  assert.equal(await first.recordCrocodileKill('pond-one', 'River'), 1);
  assert.equal(await first.recordCrocodileKill('pond-one', 'RIVER'), 2);
  assert.equal(await first.recordBowlingBestScore('pond-one', 'River', 87), 87);
  assert.equal(await first.recordBowlingBestScore('pond-one', 'river', 72), 87, 'only a better solo score replaces the stored best');
  assert.equal(await first.releaseFish('pond-one', 'RIVER', catches[0].id), true);
  const cooking: CampfireCooking = {
    cookId: 'cook-one', playerId: 'session-two', playerName: 'River', fish: records[1], startedAt: 3000, durationMs: 9000,
  };
  assert.equal(await first.startCooking('pond-one', 'River', catches[1].id, cooking), true);
  await first.flush();

  const restarted = new JsonGameDataStore(filePath);
  await restarted.load();
  const inventory = restarted.playerFish('pond-one', 'river');
  assert.equal(inventory.totalCaught, 2, 'catch total survives release and reload');
  assert.equal(inventory.crocodilesSlain, 2, 'crocodile kills survive reload');
  assert.equal(inventory.bowlingBestScore, 87, 'best solo bowling score survives reload');
  assert.deepEqual(inventory.items, [], 'released and cooking fish are absent from the active backpack');
  assert.equal(inventory.personalBest?.catchId, catches[0].id, 'personal best remains in catch history after release');
  assert.deepEqual(inventory.collection.map((item) => item.species).sort(), ['bluegill', 'common-carp']);

  const room = { id: 'pond-one', leaderboard: [], personalBests: new Map() } as unknown as Room;
  restarted.hydrateRoom(room);
  assert.deepEqual(room.leaderboard.map((entry) => entry.id), ['catch-heavy', 'catch-light']);
  assert.equal(room.personalBests.get('river')?.id, catches[0].id);
  assert.equal(room.campfireCooking?.cookId, cooking.cookId, 'in-progress cooking restores after reload');
  assert.equal(await restarted.finishCooking('pond-one', cooking.cookId), true);
  await restarted.flush();
  const afterCook = new JsonGameDataStore(filePath);
  await afterCook.load();
  const completedRoom = { id: 'pond-one', leaderboard: [], personalBests: new Map() } as unknown as Room;
  afterCook.hydrateRoom(completedRoom);
  assert.equal(completedRoom.campfireCooking, null, 'completed cooking is cleared from persistent room state');
  console.log('JSON persistence checks passed: reload, catch history, leaderboard, personal best, collection, and release state.');

  const economyPath = join(directory, 'economy.json');
  const legacyCatches: CatchRecord[] = [
    { ...records[1], catchId: 'aquarium', weightKg: 0.9 },
    { ...records[1], catchId: 'favourite', weightKg: 0.6 },
    { ...records[1], catchId: 'sale-one' },
    { ...records[1], catchId: 'sale-two', weightKg: 0.4 },
    { ...records[1], catchId: 'sale-three', weightKg: 0.5 },
    { ...records[1], catchId: 'junk', species: 'kasut-lama', kind: 'junk' },
  ];
  await writeFile(economyPath, JSON.stringify({
    version: 1, rooms: { pond: { catches: [], players: { river: { inventory: legacyCatches, crocodilesSlain: 4, ownerKeyHash: 'legacy-hash' } } } },
  }));
  const economy = new JsonGameDataStore(economyPath);
  await economy.load();
  assert.deepEqual(economy.playerFish('pond', 'River').items, legacyCatches, 'legacy saves restore directly by room and name');
  const wallet = () => economy.playerEconomy('pond', 'River');
  assert.deepEqual(wallet().trophies, [], 'old kill counts do not create trophies');
  assert.deepEqual(wallet().transactions, []);
  const hat = SHOP_CONFIG.items.find((item) => item.id === 'straw-hat')!;
  assert.equal((await economy.buyItem('pond', 'River', hat.id)).ok, false, 'insufficient funds');
  assert.equal((await economy.equipItem('pond', 'River', 'head', hat.id)).ok, false, 'unowned equipment');
  await economy.setFavourite('pond', 'River', 'favourite', true);
  const savedLegacyData = JSON.parse(await readFile(economyPath, 'utf8'));
  assert.equal(savedLegacyData.rooms.pond.players.river.ownerKeyHash, undefined, 'obsolete save-key hashes are removed on the next save');
  assert.throws(() => economy.quoteSale('pond', 'River', ['favourite']), /protected/);
  assert.equal(await economy.releaseFish('pond', 'River', 'favourite'), false);
  const single = economy.quoteSale('pond', 'River', ['sale-one']);
  await assert.rejects(economy.sellSelected('pond', 'River', { ...single, coins: single.coins + 1 }), /payout changed/);
  assert.equal((await economy.sellSelected('pond', 'River', single)).shop.coins, single.coins);
  const bulk = economy.quoteSale('pond', 'River', ['sale-two', 'sale-three', 'junk']);
  const attempts = await Promise.allSettled([economy.sellSelected('pond', 'River', bulk), economy.sellSelected('pond', 'River', bulk)]);
  assert.deepEqual(attempts.map((attempt) => attempt.status), ['fulfilled', 'rejected']);
  assert.equal(wallet().scrap, 1);
  assert.equal(wallet().dailySold.count, 3);
  assert.deepEqual(economy.playerFish('pond', 'River').items.map((item) => item.catchId), ['aquarium', 'favourite']);
  assert.equal(await economy.setFavourite('pond', 'River', 'favourite', false).then((shop) => shop.favouriteCatchIds.length), 0);
  const remainingFish = economy.quoteSale('pond', 'River', ['aquarium', 'favourite']);
  await economy.sellSelected('pond', 'River', remainingFish);
  assert.deepEqual(economy.playerFish('pond', 'River').items, [], 'the heaviest and last fish can both be sold');
  for (const tier of SHOP_CONFIG.dailySell.tiers) assert.equal(payFactor(defaultShopData(), tier.through), tier.payFactor);
  const victories = await Promise.all([economy.recordCrocodileVictory('pond', 'River', 'first-round'), economy.recordCrocodileVictory('pond', 'RIVER', 'first-round')]);
  assert.equal(victories[0]?.count, 5);
  assert.equal(victories[1], null);
  assert.ok(await economy.sellTrophy('pond', 'River', 'first-round'));
  assert.equal(await economy.sellTrophy('pond', 'River', 'first-round'), null);
  const coins = wallet().coins;
  const purchase = await economy.buyItem('pond', 'River', hat.id);
  assert.equal(purchase.ok, true, purchase.reason ?? 'expected purchase to succeed');
  assert.equal(purchase.shop.coins, coins - hat.price);
  assert.equal((await economy.buyItem('pond', 'River', hat.id)).ok, false);
  assert.equal((await economy.equipItem('pond', 'River', 'head', hat.id)).ok, true);
  const tuxedo = SHOP_CONFIG.items.find((item) => item.id === 'classic-tuxedo')!;
  assert.ok(tuxedo, 'Tuxedo must be available in the catalog');
  assert.equal(tuxedo.price, 250);
  assert.equal(tuxedo.scrap, 0);
  assert.equal((await economy.equipItem('pond', 'River', 'body', tuxedo.id)).ok, false, 'Unowned tuxedo cannot be equipped');
  const beforeTuxedo = wallet().coins;
  const tuxedoPurchase = await economy.buyItem('pond', 'River', tuxedo.id);
  assert.equal(tuxedoPurchase.ok, true);
  assert.equal(tuxedoPurchase.shop.coins, beforeTuxedo - 250);
  assert.equal((await economy.buyItem('pond', 'River', tuxedo.id)).ok, false, 'Duplicate tuxedo purchase is rejected');
  assert.equal((await economy.equipItem('pond', 'River', 'head', tuxedo.id)).ok, false, 'Tuxedo only fits the body slot');
  assert.equal((await economy.equipItem('pond', 'River', 'body', tuxedo.id)).ok, true);
  assert.equal(wallet().equipped.body, tuxedo.id);
  const bajuMelayu = SHOP_CONFIG.items.find((item) => item.id === 'baju-melayu')!;
  assert.ok(bajuMelayu);
  assert.equal(bajuMelayu.price, 250);
  assert.equal(bajuMelayu.scrap, 0);
  assert.equal((await economy.equipItem('pond', 'River', 'body', bajuMelayu.id)).ok, false);
  await economy.recordCrocodileVictory('pond', 'River', 'baju-melayu-funding');
  await economy.sellTrophy('pond', 'River', 'baju-melayu-funding');
  const beforeBajuMelayu = wallet().coins;
  const bajuMelayuPurchase = await economy.buyItem('pond', 'River', bajuMelayu.id);
  assert.equal(bajuMelayuPurchase.ok, true);
  assert.equal(bajuMelayuPurchase.shop.coins, beforeBajuMelayu - 250);
  assert.equal((await economy.buyItem('pond', 'River', bajuMelayu.id)).ok, false);
  assert.equal((await economy.equipItem('pond', 'River', 'head', bajuMelayu.id)).ok, false);
  assert.equal((await economy.equipItem('pond', 'River', 'body', bajuMelayu.id)).ok, true);
  assert.equal(wallet().equipped.body, bajuMelayu.id);
  const campingChair = SHOP_CONFIG.items.find((item) => item.id === 'camping-chair')!;
  assert.ok(campingChair);
  assert.equal(campingChair.price, 250);
  assert.equal(campingChair.scrap, 0);
  assert.equal((await economy.equipItem('pond', 'River', 'chair', campingChair.id)).ok, false);
  await economy.recordCrocodileVictory('pond', 'River', 'camping-chair-funding');
  await economy.sellTrophy('pond', 'River', 'camping-chair-funding');
  const beforeChair = wallet().coins;
  const chairPurchase = await economy.buyItem('pond', 'River', campingChair.id);
  assert.equal(chairPurchase.ok, true);
  assert.equal(chairPurchase.shop.coins, beforeChair - 250);
  assert.equal((await economy.buyItem('pond', 'River', campingChair.id)).ok, false);
  assert.equal((await economy.equipItem('pond', 'River', 'body', campingChair.id)).ok, false);
  assert.equal((await economy.equipItem('pond', 'River', 'chair', campingChair.id)).ok, true);
  assert.equal(wallet().equipped.chair, campingChair.id);
  const tangkal = SHOP_CONFIG.items.find((item) => item.id === 'tangkal-halau-hantu')!;
  assert.ok(tangkal);
  assert.equal(tangkal.price, 0);
  assert.equal(tangkal.scrap, 50);
  assert.equal((await economy.equipItem('pond', 'River', 'held', tangkal.id)).ok, false);
  assert.equal((await economy.buyItem('pond', 'River', tangkal.id)).ok, false, 'Insufficient scrap');
  // Recycle real junk through the same sale flow as gameplay.
  for (let index = 0; index < 49; index++) {
    const catchId = 'tangkal-scrap-' + index;
    await economy.recordCatch('pond', 'River', { ...catches[1], id: catchId, species: 'kasut-lama' },
      { ...records[1], catchId, species: 'kasut-lama', kind: 'junk' });
  }
  await economy.sellFish('pond', 'River', 'kasut-lama', 'all');
  assert.equal(wallet().scrap, 50);
  const beforeTangkalCoins = wallet().coins;
  const beforeTangkalBody = wallet().equipped.body;
  const tangkalPurchase = await economy.buyItem('pond', 'River', tangkal.id);
  assert.equal(tangkalPurchase.ok, true);
  assert.equal(wallet().scrap, 0, 'Exactly 50 scrap is spent');
  assert.equal(wallet().coins, beforeTangkalCoins, 'No coins are charged');
  assert.equal((await economy.buyItem('pond', 'River', tangkal.id)).ok, false);
  assert.equal((await economy.equipItem('pond', 'River', 'head', tangkal.id)).ok, false);
  assert.equal((await economy.equipItem('pond', 'River', 'held', tangkal.id)).ok, true);
  assert.equal(wallet().equipped.held, tangkal.id);
  assert.equal(wallet().equipped.body, beforeTangkalBody, 'Other slots are preserved');
  const restoredEconomy = new JsonGameDataStore(economyPath);
  await restoredEconomy.load();
  assert.deepEqual(restoredEconomy.playerEconomy('pond', 'River'), wallet());
  assert.equal(await restoredEconomy.recordCrocodileVictory('pond', 'River', 'first-round'), null, 'sold trophy keeps its encounter receipt');

  assert.equal((await restoredEconomy.buyItem('pond', 'River', 'brown-horse')).ok, false);
  for (let index = 0; index < 6; index++) {
    await restoredEconomy.recordCrocodileVictory('pond', 'River', `transport-funding-${index}`);
    await restoredEconomy.sellTrophy('pond', 'River', `transport-funding-${index}`);
  }
  const purchaseRide = await restoredEconomy.buyItem('pond', 'River', 'brown-horse');
  assert.equal(purchaseRide.ok, true);
  assert.equal((await restoredEconomy.buyItem('pond', 'River', 'brown-horse')).ok, false);
  const rides = await restoredEconomy.customizeTransport('pond', 'River', 'brown-horse', 1, true);
  await assert.rejects(restoredEconomy.customizeTransport('pond', 'River', 'classic-scooter', 0, false), /owned/);
  const transportReload = new JsonGameDataStore(economyPath);
  await transportReload.load();
  assert.ok(transportReload.playerEconomy('pond', 'River').ownedItems.includes('brown-horse'));
  assert.equal(transportReload.playerEconomy('pond', 'River').transportColors?.['brown-horse'], 1);

  const pondSave = JSON.parse(await readFile(economyPath, 'utf8'));
  const shopSave = JSON.parse(await readFile(transportReload.shopFilePath, 'utf8'));
  assert.equal(pondSave.rooms.pond.players.river.shop, undefined);
  const savedShop = shopSave.snapshots.find(({ revision }: { revision: string }) => revision === pondSave.shopRevision);
  assert.ok(savedShop.rooms.pond.river.transactions.some(({ type, itemId }: { type: string; itemId: string }) => type === 'purchase' && itemId === 'brown-horse'));

  // A shop snapshot written ahead of the pond file is ignored on restart.
  shopSave.snapshots.push({ revision: 'uncommitted', rooms: { pond: { river: { ownedItems: [] } } } });
  await writeFile(transportReload.shopFilePath, JSON.stringify(shopSave));
  await transportReload.load();
  assert.deepEqual(transportReload.playerEconomy('pond', 'River'), rides);

  const legacyPath = join(directory, 'legacy.json');
  delete pondSave.shopRevision;
  pondSave.rooms.pond.players.river.shop = rides;
  await writeFile(legacyPath, JSON.stringify(pondSave));
  const migrated = new JsonGameDataStore(legacyPath);
  await migrated.load();
  const migratedPond = JSON.parse(await readFile(legacyPath, 'utf8'));
  assert.equal(migratedPond.rooms.pond.players.river.shop, undefined);
  const migratedReload = new JsonGameDataStore(legacyPath);
  await migratedReload.load();
  assert.deepEqual(migratedReload.playerEconomy('pond', 'River'), rides);

  const rooms = new Rooms();
  const rider = rooms.createPlayer('transport-test', 'Rider', {} as never);
  assert.notEqual(typeof rider, 'string');
  if (typeof rider === 'string') throw new Error(rider);
  const { room: rideRoom, player: ridePlayer } = rider;
  ridePlayer.shop = rides;
  Object.assign(ridePlayer, { x: 0, z: 9, facing: Math.PI });
  assert.match(changeTransport(rideRoom, ridePlayer, 'transport_summon', 'kapchai', 1000) ?? '', /own/);
  assert.equal(changeTransport(rideRoom, ridePlayer, 'transport_summon', 'brown-horse', 1000), undefined);
  assert.equal(ridePlayer.transport?.color, 1);
  assert.match(changeTransport(rideRoom, ridePlayer, 'transport_summon', 'brown-horse', 1001) ?? '', /Wait/);
  assert.equal(changeTransport(rideRoom, ridePlayer, 'transport_mount', '', 1010), undefined);
  assert.equal(rooms.snapshot(rideRoom)[0].transport?.mounted, true);
  const ride = ridePlayer.transport!;
  Object.assign(ride, { x: 13, z: 5.5, facing: 0, speed: 3 });
  ridePlayer.transportInput = { forward: 1, turn: 0, brake: false, boost: true, at: 1020 };
  stepTransport(rideRoom, ridePlayer, 1020, 0.05);
  assert.ok(ride.z > 5.5, 'mounted ride moves into tree clearance');
  Object.assign(ride, { x: 0, z: -16, facing: Math.PI, speed: 3 });
  stepTransport(rideRoom, ridePlayer, 1020, 0.05);
  assert.ok(ride.z < -16, 'mounted ride moves into photobooth clearance');
  Object.assign(ride, { x: -7.5, z: -6.5, facing: Math.PI, speed: 3 });
  stepTransport(rideRoom, ridePlayer, 1020, 0.05);
  assert.ok(ride.z < -6.5, 'mounted ride can approach the shop');
  Object.assign(ride, { x: 0, z: 6.9, facing: Math.PI, speed: 0 });
  for (let now = 1050; now < 4500; now += 50) {
    ridePlayer.transportInput = { forward: 1, turn: 0, brake: false, boost: true, at: now };
    stepTransport(rideRoom, ridePlayer, now, 0.05);
  }
  assert.ok(ridePlayer.z >= 5.35, 'ride stops at the pond boundary');
  assert.equal(ridePlayer.transport?.speed, 0);
  assert.equal(changeTransport(rideRoom, ridePlayer, 'transport_dismount', '', 4600), undefined);
  assert.equal(changeTransport(rideRoom, ridePlayer, 'transport_recall', '', 4700), undefined);
  assert.equal(rooms.snapshot(rideRoom)[0].transport, null);

  const blockedPath = join(directory, 'blocked-file');
  await writeFile(blockedPath, 'A file blocks creation of a save directory here.');
  const unsavable = new JsonGameDataStore(join(blockedPath, 'save.json'));
  await assert.rejects(unsavable.recordCrocodileVictory('pond', 'River', 'failed-round'));
  assert.deepEqual(unsavable.playerEconomy('pond', 'River').trophies, []);
  assert.equal(unsavable.playerFish('pond', 'River').crocodilesSlain, 0);
  console.log('Economy checks passed: legacy migration, sale quotes, protection, scrap, tiers, purchases, equipment, trophy deduplication, reload, and failed save.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
