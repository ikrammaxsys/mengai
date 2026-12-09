import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
// Exercise the actual application function with DOM stand-ins so hidden inventory
// regressions fail without starting the multiplayer game or creating WebGL contexts.
const source=readFileSync(new URL('../client/src/main.ts',import.meta.url),'utf8');
function functionSource(name:string):string {
 const start=source.indexOf(`function ${name}(`);assert.ok(start>=0);
 const end=source.indexOf('\nfunction ',start+1);
 return ts.transpileModule(source.slice(start,end),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
}
let hidden=true, builds=0, contents:unknown;
const node=()=>({textContent:'',classList:{toggle(){},contains(){return hidden;}},setAttribute(){}});
const context={shopData:{trophies:[]},inventoryItems:[],savedPaintings:[],backpackCount:node(),backpackPaintingCount:node(),backpackSummary:node(),backpackPanel:node(),backpackCategory:'farming',backpackFishTab:node(),backpackPaintingsTab:node(),backpackFishContent:node(),backpackPaintingList:node(),backpackFarmingTab:node(),backpackStats:node(),backpackFarmingContent:{...node(),replaceChildren(value:unknown){contents=value;}},farmView:{farming:{inventoryContent(){builds++;return 'fresh inventory';}}}};
const render=new Function(...Object.keys(context),`${functionSource('renderBackpack')};return renderBackpack;`)(...Object.values(context)) as ()=>void;
const started=performance.now();for(let i=0;i<100;i++)render();
assert.equal(builds,0,'closed backpack must not build thumbnails or inventory after farming messages');
console.log(`Closed Backpack: 100 refreshes in ${(performance.now()-started).toFixed(2)}ms, no inventory builds.`);
hidden=false;render();assert.equal(builds,1);assert.equal(contents,'fresh inventory');
let refreshes=0;
const panelContext={chatPanel:{classList:{contains:()=>true}},setChatOpen(){},leaderboardPanel:node(),backpackPanel:node(),leaderboardToggle:node(),backpackToggle:node(),renderBackpack(){refreshes++;}};
const open=new Function(...Object.keys(panelContext),`let openSidePanel;${functionSource('setOpenSidePanel')};return setOpenSidePanel;`)(...Object.values(panelContext)) as (panel:string|null)=>void;
open(null);assert.equal(refreshes,0);open('backpack');assert.equal(refreshes,1,'opening refreshes the current inventory');
console.log('Backpack hidden/open refresh regression passed.');
