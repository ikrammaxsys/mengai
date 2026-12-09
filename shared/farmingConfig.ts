import type { FarmPlot, FarmingPlayer } from './farmingTypes.js';
export const FARM_GRID = { tileSize: 1, spacing: 1.12, sectionSize: 5, sections: [[-7, 8], [7, 8], [7, -6], [14, -6]] } as const;
export const FARM_STATIONS = { seeds: { x: -5, z: 14 }, market: { x: 5, z: 14 }, well: { x: 0, z: -7 } } as const;
export function createFarmPlots(): FarmPlot[] {
  const size = FARM_GRID.sectionSize, center = (size - 1) / 2;
  return FARM_GRID.sections.flatMap(([x, z], section) => Array.from({ length: size * size }, (_, i) => ({
    id: `farm-${section}-${i}`, gridX: i % size, gridZ: Math.floor(i / size),
    x: x + (i % size - center) * FARM_GRID.spacing, z: z + (Math.floor(i / size) - center) * FARM_GRID.spacing,
    state: 'grass' as const, ownerPlayerKey: null, ownerName: null, cropId: null, plantedAt: null,
    firstWateredAt: null, harvestReadyAt: null, helpers: [], revision: 0,
  })));
}
export function newFarmingPlayer(): FarmingPlayer { return { xp: 0, harvested: 0, seeds: {}, produce: {}, helperDay: '', helperXp: 0, requests: [] }; }
