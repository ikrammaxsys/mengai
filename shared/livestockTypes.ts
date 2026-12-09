export type AnimalKind = 'chicken' | 'cow';
export type LivestockAction = 'farmBuyAnimal' | 'farmBuyFeed' | 'farmFeedAnimal' | 'farmPetAnimal' | 'farmCollectEgg' | 'farmCollectMilk' | 'farmHarvestAnimal' | 'farmRenameAnimal' | 'farmSellAnimalProduct';
export const LIVESTOCK_ACTIONS: readonly string[] = ['farmBuyAnimal', 'farmBuyFeed', 'farmFeedAnimal', 'farmPetAnimal', 'farmCollectEgg', 'farmCollectMilk', 'farmHarvestAnimal', 'farmRenameAnimal', 'farmSellAnimalProduct'];
export interface LivestockAnimal {
  id: string; ownerPlayerKey: string; ownerName: string; kind: AnimalKind; name: string;
  purchasedAt: number; growthStartedAt: number | null; fedAt: number | null; productionReadyAt: number | null;
  totalCollected: number; animation: string; animationAt: number; revision: number;
}
export interface LivestockInventory {
  feed: Record<string, number>; products: Record<string, number>; collected: number; harvested: number;
  helperDay: string; helperXp: number; helped: number;
}
export function newLivestockInventory(): LivestockInventory {
  return { feed: {}, products: {}, collected: 0, harvested: 0, helperDay: '', helperXp: 0, helped: 0 };
}
