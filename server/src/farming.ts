import { LIVESTOCK_ACTIONS } from '../../shared/livestockTypes.js';
import { applyLivestockAction } from './livestock.js';
import { CROPS, FARMING_RULES } from '../../shared/cropConfig.js';
import { FARM_STATIONS } from '../../shared/farmingConfig.js';
import { cropLimit, farmingLevel } from '../../shared/farmingProgression.js';
import type { FarmRequest, FarmResult, FarmingPlayer, FarmingRoom } from '../../shared/farmingTypes.js';
import type { ShopPlayerData } from '../../shared/shop.js';

export interface FarmingActor { name: string; x: number; z: number; inFarm?: boolean; disconnectedAt: number | null }
/** Called inside the existing store's serialized economy transaction. All mutations are drafts. */
export function applyFarmAction(room: FarmingRoom, player: FarmingPlayer, shop: ShopPlayerData, actor: FarmingActor, request: FarmRequest, now: number): FarmResult {
  const reject = (message: string): FarmResult => ({ ok: false, message });
  if (!actor.inFarm || actor.disconnectedAt !== null) return reject('Enter the farm first.');
  if (typeof request.requestId !== 'string' || !/^[\w-]{1,80}$/.test(request.requestId)) return reject('Invalid request ID.');
  if (player.requests.includes(request.requestId)) return reject('This request has already been processed.');
  const key = actor.name.trim().toLocaleLowerCase();
  const near = (point: { x: number; z: number }) => Math.hypot(actor.x - point.x, actor.z - point.z) <= FARMING_RULES.interactionDistance;
  const crop = CROPS.find(c => c.id === request.cropId);
  const level = farmingLevel(player.xp);
  let result: FarmResult;
  if (LIVESTOCK_ACTIONS.includes(request.type)) {
    result = applyLivestockAction(room, player, shop, actor, request, now);
    if (!result.ok) return result;
  } else if (request.type === 'farmBuySeed' || request.type === 'farmSellCrop') {
    if (!near(request.type === 'farmBuySeed' ? FARM_STATIONS.seeds : FARM_STATIONS.market)) return reject('Walk closer to the stall.');
    if (!crop && !(request.type === 'farmSellCrop' && request.cropId === 'all')) return reject('Unknown crop.');
    if (request.type === 'farmBuySeed') {
      const quantity = request.quantity;
      if (!crop || !Number.isSafeInteger(quantity) || typeof quantity !== 'number' || quantity < 1 || quantity > 999) return reject('Choose 1–999 seeds.');
      if (level < crop.requiredLevel) return reject(`Requires farming level ${crop.requiredLevel}.`);
      const cost = crop.seedCost * quantity;
      if (shop.coins < cost) return reject('Not enough coins.');
      shop.coins -= cost; player.seeds[crop.id] = (player.seeds[crop.id] ?? 0) + quantity;
      shop.transactions.push({ id: request.requestId, type: 'purchase', itemId: `seed:${crop.id}`, quantity, coins: -cost, scrap: 0, balance: { coins: shop.coins, scrap: shop.scrap }, at: now });
      result = { ok: true, message: `Bought ${quantity} ${crop.name} seeds.` };
    } else {
      const entries = request.cropId === 'all' ? CROPS : [crop!];
      const sales = entries.map(c => ({ crop: c, quantity: request.quantity === 'all' ? player.produce[c.id] ?? 0 : request.quantity }));
      if (sales.some(s => typeof s.quantity !== 'number' || !Number.isSafeInteger(s.quantity) || s.quantity < 0 || (request.quantity !== 'all' && s.quantity < 1) || s.quantity > (player.produce[s.crop.id] ?? 0))) return reject('Invalid produce quantity.');
      const value = sales.reduce((sum, s) => sum + Number(s.quantity) * s.crop.salePrice, 0);
      if (!value || !Number.isSafeInteger(shop.coins + value)) return reject('No produce to sell.');
      for (const sale of sales) player.produce[sale.crop.id] = (player.produce[sale.crop.id] ?? 0) - Number(sale.quantity);
      shop.coins += value;
      shop.transactions.push({ id: request.requestId, type: 'crop-sale', itemId: `produce:${request.cropId}`, quantity: sales.reduce((sum, s) => sum + Number(s.quantity), 0), coins: value, scrap: 0, balance: { coins: shop.coins, scrap: shop.scrap }, at: now });
      result = { ok: true, message: `Sold produce for ${value} coins.` };
    }
  } else {
    const plot = room.plots.find(p => p.id === request.plotId);
    if (!plot) return reject('Unknown tile.');
    if (!near(plot)) return reject('Walk closer to the tile.');
    const plantedCrop = CROPS.find(c => c.id === plot.cropId);
    const mature = plot.harvestReadyAt !== null && now >= plot.harvestReadyAt;
    let xp = 0;
    if (request.type === 'farmTill') {
      if (plot.state !== 'grass') return reject('This soil is already prepared.');
      plot.state = 'tilled';
    } else if (request.type === 'farmPlant') {
      if (plot.state !== 'tilled' || !crop) return reject('Prepare an empty tile and choose a seed.');
      if (level < crop.requiredLevel) return reject(`Requires farming level ${crop.requiredLevel}.`);
      if ((player.seeds[crop.id] ?? 0) < 1) return reject('Buy seeds at the seed shop.');
      if (room.plots.filter(p => p.ownerPlayerKey === key).length >= cropLimit(level)) return reject('Your active crop limit is reached.');
      player.seeds[crop.id]--; plot.state = 'planted'; plot.cropId = crop.id;
      plot.ownerPlayerKey = key; plot.ownerName = actor.name; plot.plantedAt = now;
    } else if (request.type === 'farmWater') {
      if (!plantedCrop || mature) return reject('Choose a growing crop.');
      if (plot.firstWateredAt === null) {
        plot.firstWateredAt = now; plot.firstWateredBy = key; plot.harvestReadyAt = now + plantedCrop.growthMs;
      } else {
        if (plot.ownerPlayerKey === key || plot.firstWateredBy === key || plot.helpers.some(h => h.playerKey === key) || plot.helpers.length >= FARMING_RULES.maxHelpers) return reject('This crop does not need your watering.');
      }
      if (plot.ownerPlayerKey !== key) {
        plot.helpers.push({ playerKey: key, playerName: actor.name, wateredAt: now });
        plot.harvestReadyAt = Math.round(Math.max(
          plot.firstWateredAt + plantedCrop.growthMs * (1 - FARMING_RULES.maxGrowthReduction),
          plot.harvestReadyAt! - plantedCrop.growthMs * plantedCrop.helperBoost,
        ));
        const day = new Date(now + 8 * 3600_000).toISOString().slice(0, 10);
        if (player.helperDay !== day) { player.helperDay = day; player.helperXp = 0; }
        xp = Math.min(FARMING_RULES.helperXp, FARMING_RULES.dailyHelperXpCap - player.helperXp);
        player.helperXp += xp; player.xp += xp;
      }
    } else if (request.type === 'farmHarvest' || request.type === 'farmRemoveCrop') {
      if (!plantedCrop || plot.ownerPlayerKey !== key) return reject('Only the owner can collect or remove this crop.');
      if (request.type === 'farmHarvest') {
        if (!mature) return reject('This crop is still growing.');
        const quantity = plantedCrop.minYield + Math.floor(Math.random() * (plantedCrop.maxYield - plantedCrop.minYield + 1));
        player.produce[plantedCrop.id] = (player.produce[plantedCrop.id] ?? 0) + quantity;
        xp = plantedCrop.harvestXp; player.xp += xp; player.harvested += quantity;
      }
      Object.assign(plot, { state: 'tilled', cropId: null, ownerPlayerKey: null, ownerName: null, plantedAt: null, firstWateredAt: null, firstWateredBy: null, harvestReadyAt: null, helpers: [] });
    } else return reject('Unknown farming action.');
    plot.revision++;
    const helping = request.type === 'farmWater' && plot.ownerPlayerKey !== key;
    const boost = helping && plot.helpers.some(h => h.playerKey === key);
    const message = helping ? `You helped ${plot.ownerName}'s ${plot.cropId}${boost ? ` grow faster! Growth time reduced by ${Math.round(plantedCrop!.helperBoost * 100)}% of its original duration.` : ' start growing!'}${xp ? ` +${xp} Farming XP.` : ' Daily helping XP cap reached.'}`
      : request.type === 'farmHarvest' ? `Harvest collected! +${xp} Farming XP.` : request.type === 'farmPlant' ? 'Seed planted. Water it to start growing!' : 'Done!';
    result = { ok: true, message, plot, xp };
  }
  player.requests = [...player.requests, request.requestId].slice(-512);
  shop.transactions = shop.transactions.slice(-100);
  return result;
}
