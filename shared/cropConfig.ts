/** Shared farming catalog. Durations are milliseconds and prices use coins. */
export interface CropDefinition {
  id: string;
  name: string;
  description: string;
  requiredLevel: number;
  growthMs: number;
  seedCost: number;
  salePrice: number;
  harvestXp: number;
  minYield: number;
  maxYield: number;
  icon: string;
  model: string;
  stageThresholds: readonly number[];
  helperBoost: number;
}

const stages = [0, 0.2, 0.4, 0.7, 1] as const;

function crop(id: string, name: string, requiredLevel: number, minutes: number, seedCost: number, salePrice: number, harvestXp: number, icon: string): CropDefinition {
  return { id, name, description: `Grow and harvest ${name.toLowerCase()}.`, requiredLevel, growthMs: minutes * 60_000,
    seedCost, salePrice, harvestXp, minYield: 1, maxYield: 1, icon, model: id, stageThresholds: stages, helperBoost: 0.10 };
}

export const CROPS: readonly CropDefinition[] = [
  crop('wheat', 'Wheat', 1, 1, 3, 5, 5, '🌾'),
  crop('carrot', 'Carrot', 1, 2, 5, 12, 8, '🥕'),
  crop('corn', 'Corn', 2, 5, 8, 20, 15, '🌽'),
  crop('strawberry', 'Strawberry', 3, 8, 12, 32, 22, '🍓'),
  crop('cabbage', 'Cabbage', 4, 12, 18, 45, 30, '🥬'),
  crop('tomato', 'Tomato', 5, 15, 22, 58, 40, '🍅'),
  crop('eggplant', 'Eggplant', 6, 20, 30, 80, 55, '🍆'),
  crop('chili', 'Chili', 7, 30, 40, 110, 75, '🌶️'),
  crop('pumpkin', 'Pumpkin', 8, 45, 60, 170, 100, '🎃'),
  crop('watermelon', 'Watermelon', 10, 60, 85, 250, 150, '🍉'),
];

export const FARMING_RULES = {
  interactionDistance: 2.2,
  maxHelpers: 3,
  maxGrowthReduction: 0.30,
  actionCooldownMs: 180,
  helperXp: 2,
  dailyHelperXpCap: 100,
  levelXp: [0, 50, 150, 350, 650, 1100, 1800, 2800, 4200, 6000],
  levelXpStep: 2500,
  cropLimits: [{ through: 2, count: 5 }, { through: 4, count: 10 }, { through: 6, count: 15 }, { through: 8, count: 20 }, { through: 10, count: 25 }],
} as const;
