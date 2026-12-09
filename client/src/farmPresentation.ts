import { CROPS, FARMING_RULES } from '../../shared/cropConfig';
import { cropLimit, cropProgress, farmingLevel } from '../../shared/farmingProgression';
import type { FarmPlot, FarmingState } from '../../shared/farmingTypes';
export interface FarmActionPresentation { title: string; label: string; enabled: boolean; color: string; icon: string; }
/** Presentation mirrors eligibility; the server remains responsible for accepting every request. */
export function farmActionPresentation(plot: FarmPlot | undefined, state: FarmingState, seed: string, pose: { x: number; z: number }, now: number): FarmActionPresentation {
  const result = (title: string, label: string, enabled: boolean, color = '#e6ba58', icon = 'sprout') => ({ title, label, enabled, color, icon });
  if (!plot) return result('Your next harvest starts here', 'Walk near or tap a tile', false);
  if (Math.hypot(pose.x-plot.x,pose.z-plot.z)>FARMING_RULES.interactionDistance) return result('Selected tile', 'Move Closer', false, '#c77a69');
  if (plot.state==='grass') return result('Prepare Soil', 'Prepare Soil', true, '#e6ba58', 'hoe');
  if (!plot.cropId) {
    const crop = CROPS.find(c=>c.id===seed), owned = state.player.seeds[seed]??0;
    const count = state.plots.filter(p=>p.cropId&&p.ownerPlayerKey===state.playerKey).length;
    if (count>=cropLimit(farmingLevel(state.player.xp))) return result('Ready for planting', 'Crop Limit Reached', false, '#c77a69');
    if (!crop || crop.requiredLevel>farmingLevel(state.player.xp)) return result('Choose a seed', 'Crop Locked', false, '#c77a69');
    return result(`${crop.name} × ${owned}`,owned?`Plant ${crop.name}`:'No Seeds Available',owned>0,owned?'#729d43':'#c77a69');
  }
  const crop = CROPS.find(c=>c.id===plot.cropId), name=crop?.name??'Crop', mine=plot.ownerPlayerKey===state.playerKey;
  if (cropProgress(plot,now)>=1) return result(`${name} Ready`,mine?`Harvest ${name}`:'Owned by Another Player',mine,mine?'#729d43':'#c77a69','basket');
  if (plot.firstWateredAt===null) return result(mine?'Needs Water':'Help Your Neighbour',mine?'Water Crop':'Help Water',true,'#65b5dc','water');
  if (mine) return result(`${name} Growing`,'Growing',false,'#e6ba58','clock');
  if (plot.firstWateredBy===state.playerKey || plot.helpers.some(h=>h.playerKey===state.playerKey)) return result(`${name} Growing`,'Already Helped',false,'#c77a69','clock');
  if (plot.helpers.length>=FARMING_RULES.maxHelpers) return result(`${name} Growing`,'Helper Limit Reached',false,'#c77a69','clock');
  return result('Help Your Neighbour','Help Water',true,'#65b5dc','water');
}
export interface LabelBounds { left: number; top: number; width: number; height: number; }
export function labelOverlaps(a: LabelBounds, b: LabelBounds): boolean {
  return a.left<b.left+b.width+4 && a.left+a.width+4>b.left && a.top<b.top+b.height+4 && a.top+a.height+4>b.top;
}
