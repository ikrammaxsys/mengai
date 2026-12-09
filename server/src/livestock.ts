import { randomUUID } from 'node:crypto';
import { ANIMAL_PRODUCTS, LIVESTOCK, LIVESTOCK_RULES, animalStage, animalHungry, livestockLimit, livestockPosition } from '../../shared/livestockConfig.js';
import { newLivestockInventory, type AnimalKind } from '../../shared/livestockTypes.js';
import { FARM_STATIONS } from '../../shared/farmingConfig.js';
import { FARMING_RULES } from '../../shared/cropConfig.js';
import { farmingLevel } from '../../shared/farmingProgression.js';
import type { FarmingPlayer, FarmingRoom, FarmRequest, FarmResult } from '../../shared/farmingTypes.js';
import type { ShopPlayerData } from '../../shared/shop.js';
import type { FarmingActor } from './farming.js';

/** Only invoked on drafts inside farmingTransaction after session and replay validation. */
export function applyLivestockAction(room: FarmingRoom, player: FarmingPlayer, shop: ShopPlayerData, actor: FarmingActor, request: FarmRequest, now: number): FarmResult {
  const fail = (message: string): FarmResult => ({ ok: false, message });
  const near = (p: { x: number; z: number }) => Math.hypot(actor.x - p.x, actor.z - p.z) <= FARMING_RULES.interactionDistance;
  const key = actor.name.trim().toLocaleLowerCase(), level = farmingLevel(player.xp);
  const animals = room.animals ??= [], inventory = player.livestock ??= newLivestockInventory();
  const quantity = request.quantity;
  const validQuantity = typeof quantity === 'number' && Number.isSafeInteger(quantity) && quantity > 0 && quantity <= 999;
  const ledger = (type: 'purchase' | 'animal-sale', itemId: string, count: number, coins: number) => {
    shop.coins += coins;
    shop.transactions.push({ id: request.requestId, type, itemId, quantity: count, coins, scrap: 0, balance: { coins: shop.coins, scrap: shop.scrap }, at: now });
  };
  if (request.type === 'farmBuyAnimal' || request.type === 'farmBuyFeed') {
    if (!near(LIVESTOCK_RULES.shop)) return fail('Walk closer to the Animal Shop.');
    if (request.kind !== 'chicken' && request.kind !== 'cow') return fail('Unknown animal.');
    const kind: AnimalKind = request.kind, config = LIVESTOCK[kind];
    if (level < config.level) return fail(`Requires farming level ${config.level}.`);
    if (request.type === 'farmBuyFeed') {
      if (!validQuantity) return fail('Choose 1–999 feed bags.');
      const cost = config.feedCost * quantity;
      if (shop.coins < cost) return fail('Not enough coins.');
      inventory.feed[config.feed] = (inventory.feed[config.feed] ?? 0) + quantity;
      ledger('purchase', config.feed, quantity, -cost);
      return { ok: true, message: `Bought ${quantity} ${config.name} Feed.` };
    }
    if (animals.filter(a => a.ownerPlayerKey === key && a.kind === kind).length >= livestockLimit(level, kind)) return fail('Your livestock limit is reached.');
    if (animals.length >= LIVESTOCK_RULES.roomCapacity) return fail('This room’s livestock enclosures are full.');
    if (shop.coins < config.cost) return fail('Not enough coins.');
    const animal = { id: randomUUID(), ownerPlayerKey: key, ownerName: actor.name, kind, name: `Baby ${config.name}`, purchasedAt: now, growthStartedAt: null, fedAt: null, productionReadyAt: null, totalCollected: 0, animation: 'idle', animationAt: now, revision: 0 };
    animals.push(animal); ledger('purchase', `animal:${kind}`, 1, -config.cost);
    return { ok: true, message: `Welcome your new ${config.name}! Feed it to start growth.`, animal, livestockChanged: true };
  }
  if (request.type === 'farmSellAnimalProduct') {
    if (!near(FARM_STATIONS.market)) return fail('Walk closer to the Produce Market.');
    const product = ANIMAL_PRODUCTS.find(p => p.id === request.productId);
    if (!product) return fail('Unknown animal product.');
    const owned = inventory.products[product.id] ?? 0;
    const count = quantity === 'all' ? owned : quantity;
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1 || count > owned || !Number.isSafeInteger(shop.coins + count * product.price)) return fail('Invalid product quantity.');
    inventory.products[product.id] = owned - count;
    ledger('animal-sale', product.id, count, count * product.price);
    return { ok: true, message: `Sold ${count} ${product.name} for ${count * product.price} coins.` };
  }
  const animal = animals.find(a => a.id === request.animalId);
  if (!animal) return fail('Animal not found in this room.');
  if (!near(livestockPosition(animal, now))) return fail('Walk closer to the animal.');
  const config = LIVESTOCK[animal.kind], adult = animalStage(animal, now) === 'adult', owner = animal.ownerPlayerKey === key;
  let message = 'Your animal is happy!', xp = 0;
  if (request.type === 'farmFeedAnimal') {
    if (!animalHungry(animal, now)) return fail('This animal already has an active cycle.');
    const feed = request.feedId;
    if (feed === config.feed) {
      if ((inventory.feed[feed] ?? 0) < 1) return fail('Buy some animal feed first.');
      inventory.feed[feed]--;
    } else if (typeof feed === 'string' && config.crops.some(c => c === feed)) {
      if ((player.produce[feed] ?? 0) < 1) return fail('You do not have that harvested crop.');
      player.produce[feed]--;
    } else return fail('Choose a valid feed or harvested crop.');
    animal.fedAt = now;
    if (adult) animal.productionReadyAt = now + config.productionMs;
    else animal.growthStartedAt = now;
    if (!owner) {
      const day = new Date(now + 8 * 3600_000).toISOString().slice(0, 10);
      if (inventory.helperDay !== day) { inventory.helperDay = day; inventory.helperXp = 0; }
      xp = Math.max(0, Math.min(LIVESTOCK_RULES.helperXp, LIVESTOCK_RULES.dailyHelperXpCap - inventory.helperXp));
      inventory.helperXp += xp; inventory.helped++;
    }
    message = `Fed ${animal.name}.${xp ? ` +${xp} Farming XP.` : ''}`;
  } else if (request.type === 'farmPetAnimal') {
    if (now - animal.animationAt < 1000) return fail('Give your animal a moment.');
  } else {
    if (!owner) return fail('Only the owner can collect, rename or harvest this animal.');
    if (request.type === 'farmRenameAnimal') {
      if (typeof request.name !== 'string' || !request.name.trim() || request.name.trim().length > 32 || /[\x00-\x1f\x7f]/.test(request.name)) return fail('Choose a name of 1–32 characters.');
      animal.name = request.name.trim(); message = 'Animal renamed.';
    } else {
      if (!adult) return fail('This animal is still growing.');
      const meat = request.type === 'farmHarvestAnimal';
      if (meat) {
        if (level < config.meatLevel) return fail(`Requires farming level ${config.meatLevel}.`);
        if (request.confirmed !== true) return fail('Confirm harvesting this animal first.');
      } else {
        if (request.type !== (animal.kind === 'chicken' ? 'farmCollectEgg' : 'farmCollectMilk')) return fail('Unknown animal action.');
        if (level < config.level || animal.productionReadyAt === null || now < animal.productionReadyAt) return fail('Product is not ready.');
      }
      const product = ANIMAL_PRODUCTS.find(p => p.id === (meat ? config.meat : config.product))!;
      const count = meat ? 1 : LIVESTOCK_RULES.productQuantity;
      inventory.products[product.id] = (inventory.products[product.id] ?? 0) + count;
      xp = product.xp; animal.totalCollected += count;
      if (meat) { animals.splice(animals.indexOf(animal), 1); inventory.harvested++; }
      else { animal.productionReadyAt = null; inventory.collected += count; }
      message = `Collected ${product.name}! +${xp} Farming XP.`;
    }
  }
  player.xp += xp; animal.animation = request.type; animal.animationAt = now; animal.revision++;
  return { ok: true, message, xp, animal, livestockChanged: true };
}
