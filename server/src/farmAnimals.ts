import { FARM_ANIMALS, isSafeFarmAnimalPosition, type FarmAnimalKind, type FarmAnimalSnapshot } from '../../shared/farmConfig.js';

interface FarmAnimalAgent extends FarmAnimalSnapshot {
  targetX: number;
  targetZ: number;
  decideAt: number;
}

const chickenSpawns = [[-3.3, 8], [3.5, 4], [-5, 0], [7, -1], [-17.8, 4], [1, -11]] as const;
const cowSpawns = [[-3.5, 1], [1, -3], [-11, -1]] as const;

export class FarmAnimalHerd {
  private readonly agents: FarmAnimalAgent[] = [];
  private lastUpdate: number;

  constructor(now: number, private readonly random: () => number = Math.random) {
    this.lastUpdate = now;
    for (const kind of ['chicken', 'cow'] as const) {
      const spawns = kind === 'chicken' ? chickenSpawns : cowSpawns;
      for (const [index, [x, z]] of spawns.entries()) this.agents.push({
        id: `farm-${kind}-${index + 1}`, kind, x, z, facing: this.random() * Math.PI * 2,
        moving: false, color: kind === 'chicken' ? ['#fff7e6', '#e3c6a0'][index % 2] : ['#f1e9d8', '#d5b99d', '#e8dfcd'][index],
        targetX: x, targetZ: z, decideAt: now + 200 + this.random() * 1200,
      });
    }
  }

  snapshot(): FarmAnimalSnapshot[] {
    return this.agents.map(({ id, kind, x, z, facing, moving, color }) => ({ id, kind, x, z, facing, moving, color }));
  }

  private clearPath(x: number, z: number, targetX: number, targetZ: number, kind: FarmAnimalKind): boolean {
    const samples = Math.ceil(Math.hypot(targetX - x, targetZ - z) / 0.25);
    for (let step = 1; step <= samples; step++) {
      const t = step / samples;
      if (!isSafeFarmAnimalPosition(x + (targetX - x) * t, z + (targetZ - z) * t, kind)) return false;
    }
    return true;
  }

  update(now: number): void {
    const delta = Math.max(0, Math.min(0.2, (now - this.lastUpdate) / 1000));
    this.lastUpdate = Math.max(now, this.lastUpdate);
    for (const animal of this.agents) {
      if (!animal.moving) {
        if (now < animal.decideAt) continue;
        for (let attempt = 0; attempt < 24; attempt++) {
          const angle = this.random() * Math.PI * 2;
          const distance = 1.5 + this.random() * 4;
          const x = animal.x + Math.sin(angle) * distance, z = animal.z + Math.cos(angle) * distance;
          if (!this.clearPath(animal.x, animal.z, x, z, animal.kind)) continue;
          animal.targetX = x; animal.targetZ = z;
          animal.facing = angle; animal.moving = true;
          break;
        }
        if (!animal.moving) animal.decideAt = now + 1000;
        continue;
      }
      const dx = animal.targetX - animal.x, dz = animal.targetZ - animal.z;
      const distance = Math.hypot(dx, dz);
      const step = Math.min(distance, FARM_ANIMALS[animal.kind].speed * delta);
      if (distance > 0.001) {
        const nextX = animal.x + dx / distance * step, nextZ = animal.z + dz / distance * step;
        if (!isSafeFarmAnimalPosition(nextX, nextZ, animal.kind)) {
          animal.moving = false; animal.decideAt = now + 400;
          continue;
        }
        animal.x = nextX; animal.z = nextZ;
      }
      if (distance <= step + 0.01) {
        animal.moving = false;
        animal.decideAt = now + 1200 + this.random() * 3000;
      }
    }
  }
}
