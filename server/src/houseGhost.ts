import { HOUSE_GHOST_CONFIG, HOUSE_GHOST_NODES } from '../../shared/houseConfig.js';
import type { Player, Room } from './types.js';

function findNearestGhostNode(x: number, z: number): number {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < HOUSE_GHOST_NODES.length; i++) {
    const node = HOUSE_GHOST_NODES[i];
    const d = Math.hypot(node.x - x, node.z - z);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function findGhostNextStep(from: number, to: number): number {
  if (from === to) return to;
  const queue = [from];
  const parent = new Map<number, number>([[from, -1]]);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === to) break;
    for (const next of HOUSE_GHOST_NODES[cur].neighbors) {
      if (parent.has(next)) continue;
      parent.set(next, cur);
      queue.push(next);
    }
  }
  if (!parent.has(to)) return to;
  let step = to;
  while (parent.get(step) !== from && parent.get(step) !== -1) {
    step = parent.get(step) ?? from;
  }
  return step;
}

export function updateHouseGhost(
  room: Room,
  now: number,
  notify: (player: Player, message: string) => void,
  caught: (player: Player) => void,
): void {
  const ghost = room.houseGhost;
  const insidePlayers = [...room.players.values()].filter((entry) => entry.inHouse && entry.disconnectedAt === null);
  if (insidePlayers.length === 0) {
    ghost.active = false;
    ghost.nextHuntAt = 0;
    ghost.lastTickAt = now;
    return;
  }

  if (!ghost.active) {
    if (ghost.nextHuntAt === 0) {
      ghost.nextHuntAt = now + HOUSE_GHOST_CONFIG.minIdleMs
        + Math.random() * (HOUSE_GHOST_CONFIG.maxIdleMs - HOUSE_GHOST_CONFIG.minIdleMs);
      return;
    }
    if (now < ghost.nextHuntAt) return;

    // Spawn at a random node far from inside players
    const safeNodes: number[] = [];
    for (let i = 0; i < HOUSE_GHOST_NODES.length; i++) {
      const node = HOUSE_GHOST_NODES[i];
      if (insidePlayers.every((p) => Math.hypot(p.x - node.x, p.z - node.z) >= HOUSE_GHOST_CONFIG.minSpawnDistance)) {
        safeNodes.push(i);
      }
    }
    const spawnIdx = safeNodes.length > 0
      ? safeNodes[Math.floor(Math.random() * safeNodes.length)]
      : Math.floor(Math.random() * HOUSE_GHOST_NODES.length);
    const spawnNode = HOUSE_GHOST_NODES[spawnIdx];
    ghost.active = true;
    ghost.x = spawnNode.x;
    ghost.z = spawnNode.z;
    ghost.facing = 0;
    ghost.currentNode = spawnIdx;
    ghost.huntEndsAt = now + HOUSE_GHOST_CONFIG.minHuntMs
      + Math.random() * (HOUSE_GHOST_CONFIG.maxHuntMs - HOUSE_GHOST_CONFIG.minHuntMs);
    ghost.lastTickAt = now;

    for (const p of insidePlayers) {
      notify(p, '👻 The lights are flickering... A ghost is hunting inside the office!');
    }
    return;
  }

  if (now >= ghost.huntEndsAt) {
    ghost.active = false;
    ghost.nextHuntAt = now + HOUSE_GHOST_CONFIG.minIdleMs
      + Math.random() * (HOUSE_GHOST_CONFIG.maxIdleMs - HOUSE_GHOST_CONFIG.minIdleMs);
    for (const p of insidePlayers) {
      notify(p, '✨ The ghost vanished and the office lights stabilized.');
    }
    return;
  }

  const dt = Math.max(0, Math.min(0.25, (now - ghost.lastTickAt) / 1000));
  ghost.lastTickAt = now;

  // Chase the nearest player inside the office, including talisman users.
  let nearest = insidePlayers[0];
  let nearestDist = Math.hypot(nearest.x - ghost.x, nearest.z - ghost.z);
  for (const candidate of insidePlayers.slice(1)) {
    const d = Math.hypot(candidate.x - ghost.x, candidate.z - ghost.z);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = candidate;
    }
  }

  let targetX = nearest.x;
  let targetZ = nearest.z;
  if (nearestDist > 2.4) {
    const playerNode = findNearestGhostNode(nearest.x, nearest.z);
    const curNodePos = HOUSE_GHOST_NODES[ghost.currentNode];
    if (Math.hypot(curNodePos.x - ghost.x, curNodePos.z - ghost.z) < 0.35) {
      ghost.currentNode = findGhostNextStep(ghost.currentNode, playerNode);
    }
    const waypoint = HOUSE_GHOST_NODES[ghost.currentNode];
    targetX = waypoint.x;
    targetZ = waypoint.z;
  }

  const dx = targetX - ghost.x;
  const dz = targetZ - ghost.z;
  const dist = Math.hypot(dx, dz);
  if (dist > 0.05) {
    const step = Math.min(dist, HOUSE_GHOST_CONFIG.speed * dt);
    ghost.x += (dx / dist) * step;
    ghost.z += (dz / dist) * step;
    ghost.facing = Math.atan2(dx, dz);
  }

  for (const p of insidePlayers) {
    // Protection changes only the catch result, never ghost movement.
    if (p.shop.equipped.held === 'tangkal-halau-hantu'
      && p.shop.ownedItems.includes('tangkal-halau-hantu')) continue;
    if (Math.hypot(p.x - ghost.x, p.z - ghost.z) <= HOUSE_GHOST_CONFIG.killRadius) {
      caught(p);
    }
  }
}
