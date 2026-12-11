import { isSafeMovementPosition, isInsideTheaterCollider, isInsidePlaygroundCollider, MOVEMENT_RULES, normalizeRotation } from '../../shared/movement.js';
import { WORLD_CONFIG } from '../../shared/worldConfig.js';
import { SHOP_CONFIG } from './shop.js';
import type { Player, Room } from './types.js';

const catalog = new Map(SHOP_CONFIG.items.filter((item) => item.slot === 'transport').map((item) => [item.id, item.transport!]));
const { bowlingAlley, crocodilePortal, campfire, theater } = WORLD_CONFIG;
const restricted = [
  [bowlingAlley.x, bowlingAlley.z, 7], [crocodilePortal.x, crocodilePortal.z, 3],
  [campfire.x, campfire.z, campfire.useRadius], [theater.x, theater.z, theater.interactionRadius],
];

export function canUseTransport(room: Room, player: Player): boolean {
  return player.disconnectedAt === null && player.fishing === 'idle' && !player.arenaInstanceId && !player.bowlingInstanceId
    && !player.islandOwnerName && !player.painting && !player.inPhotobooth && !player.seatedSeatId && !player.chairSeated
    && player.ferrisSeatIndex === null && !player.carryingStoneId && !player.holdingFish && !player.holdingPainting
    && room.theater.currentPresenterId !== player.id && room.campfireCooking?.playerId !== player.id;
}

function clearPosition(room: Room, owner: Player, x: number, z: number, radius: number, ignoreScenery = false): boolean {
  if (!isSafeMovementPosition(x, z) || Math.hypot(x, z) < MOVEMENT_RULES.waterRadius + radius
    || Math.hypot(x, z) > MOVEMENT_RULES.mapRadius - radius
    || isInsideTheaterCollider(x, z, radius) || isInsidePlaygroundCollider(x, z, radius)) return false;
  if (restricted.some(([cx, cz, distance]) => Math.hypot(x - cx, z - cz) < distance + radius)) return false;
  if (!ignoreScenery && (Math.hypot(x - SHOP_CONFIG.stall.x, z - SHOP_CONFIG.stall.z) < SHOP_CONFIG.stall.interactionRadius + radius
    || Math.hypot(x, z + 20) < 3 + radius)) return false;
  if (!ignoreScenery && (WORLD_CONFIG.trees.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < radius + 0.35)
    || WORLD_CONFIG.rocks.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < radius + 0.65))) return false;
  for (const player of room.players.values()) {
    if (player === owner || player.disconnectedAt !== null || player.arenaInstanceId || player.bowlingInstanceId || player.islandOwnerName) continue;
    if (Math.hypot(x - player.x, z - player.z) < radius + 0.55) return false;
    if (player.transport && Math.hypot(x - player.transport.x, z - player.transport.z) < radius + 1.2) return false;
  }
  return true;
}

function nearbySpot(room: Room, player: Player, distance: number, radius: number) {
  for (let i = 0; i < 12; i++) {
    const angle = player.facing + i * Math.PI / 6;
    const x = player.x + Math.sin(angle) * distance;
    const z = player.z + Math.cos(angle) * distance;
    if (clearPosition(room, player, x, z, radius)) return { x, z };
  }
  return null;
}

export function changeTransport(room: Room, player: Player, action: string, itemId: string, now: number): string | undefined {
  const existing = player.transport;
  if (action === 'transport_recall' && !existing?.mounted) {
    delete player.transport;
    return;
  }
  if (!canUseTransport(room, player)) return 'Finish your current activity first.';
  if (action === 'transport_summon') {
    const spec = catalog.get(itemId);
    if (!spec || !player.shop.ownedItems.includes(itemId)) return 'You do not own that transportation.';
    if (existing?.mounted) return 'Dismount first.';
    if (now - (player.transportSummonedAt ?? -Infinity) < (SHOP_CONFIG.transportCooldownMs ?? 3500)) return 'Wait a moment before summoning again.';
    if (!clearPosition(room, player, player.x, player.z, 0.15)) return 'Move to clear ground before summoning.';
    const spot = nearbySpot(room, player, 2.1, spec.clearance);
    if (!spot) return 'There is no clear space to summon here.';
    player.transport = { ...spot, itemId, color: player.shop.transportColors?.[itemId] ?? 0, facing: player.facing, speed: 0, mounted: false };
    player.transportSummonedAt = now;
    return;
  }
  if (!existing) return 'Summon transportation first.';
  if (action === 'transport_mount') {
    if (existing.mounted) return;
    const spec = catalog.get(existing.itemId);
    if (!spec || !player.shop.ownedItems.includes(existing.itemId)
      || Math.hypot(player.x - existing.x, player.z - existing.z) > 2.6
      || !clearPosition(room, player, existing.x, existing.z, spec.clearance)) return 'Move closer to your transportation on clear ground.';
    existing.mounted = true;
    player.x = existing.x;
    player.z = existing.z;
    player.facing = existing.facing;
    player.moving = false;
    return;
  }
  if (action === 'transport_dismount' && existing.mounted) {
    if (Math.abs(existing.speed) > 0.3) return 'Stop before dismounting.';
    const spot = nearbySpot(room, player, 1.5, 0.25);
    if (!spot) return 'Move to clear ground before dismounting.';
    existing.mounted = false;
    existing.speed = 0;
    Object.assign(player, spot, { moving: false, lastMoveAt: now });
    delete player.transportInput;
    return;
  }
  return 'Dismount before recalling your transportation.';
}

export function stepTransport(room: Room, player: Player, now: number, dt: number): void {
  const ride = player.transport;
  if (!ride?.mounted) return;
  const spec = catalog.get(ride.itemId);
  if (!spec) return;
  const input = player.disconnectedAt === null && player.transportInput && now - player.transportInput.at <= 250 ? player.transportInput : null;
  const forward = input?.forward ?? 0;
  const cap = MOVEMENT_RULES.maxSpeed * spec.speed * (input?.boost ? 1 : 0.72);
  const target = input?.brake ? 0 : forward * cap * (forward < 0 ? 0.28 : 1);
  const change = (Math.abs(target) > Math.abs(ride.speed) && target * ride.speed >= 0 ? spec.acceleration : spec.braking) * dt;
  ride.speed += Math.max(-change, Math.min(change, target - ride.speed));
  const grip = spec.model === 'horse' ? 1 : 1 - 0.55 * Math.min(1, Math.abs(ride.speed) / cap);
  ride.facing = normalizeRotation(ride.facing + (input?.turn ?? 0) * spec.steering * grip * dt);
  const x = ride.x + Math.sin(ride.facing) * ride.speed * dt;
  const z = ride.z + Math.cos(ride.facing) * ride.speed * dt;
  if (Math.abs(ride.speed) > 0.001 && clearPosition(room, player, x, z, spec.clearance, true)) {
    ride.x = x;
    ride.z = z;
  } else ride.speed = 0;
  player.x = ride.x;
  player.z = ride.z;
  player.facing = ride.facing;
  player.moving = Math.abs(ride.speed) > 0.001;
}
