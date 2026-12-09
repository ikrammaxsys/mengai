import { CROPS, FARMING_RULES } from './cropConfig.js';
import type { FarmPlot } from './farmingTypes.js';
export function farmingThreshold(level: number): number {
  const thresholds: readonly number[] = FARMING_RULES.levelXp;
  return thresholds[level - 1] ?? thresholds[thresholds.length - 1] + (level - thresholds.length) * FARMING_RULES.levelXpStep;
}
export function farmingLevel(xp: number): number {
  let level = 1;
  while (level < 1000 && xp >= farmingThreshold(level + 1)) level++;
  return level;
}
export function cropLimit(level: number): number { return (FARMING_RULES.cropLimits.find(tier => level <= tier.through) ?? FARMING_RULES.cropLimits[FARMING_RULES.cropLimits.length - 1]).count; }
export function cropProgress(plot: FarmPlot, now: number): number {
  if (plot.firstWateredAt === null || plot.harvestReadyAt === null) return 0;
  return Math.max(0, Math.min(1, (now - plot.firstWateredAt) / Math.max(1, plot.harvestReadyAt - plot.firstWateredAt)));
}
export function cropStage(plot: FarmPlot, now: number): number {
  const crop = CROPS.find(c => c.id === plot.cropId);
  const progress = cropProgress(plot, now);
  return crop ? crop.stageThresholds.filter(value => progress >= value).length : 0;
}
