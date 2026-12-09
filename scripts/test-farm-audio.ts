import assert from 'node:assert/strict';
import { prepareFarmingAudio, playFarmingSound } from '../client/src/farmingTools';
const original=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
let contexts=0, tones=0;
const ramp={setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){}};
Object.defineProperty(globalThis,'AudioContext',{configurable:true,value:class {
  state='running';currentTime=0;
  constructor(){contexts++;}
  createOscillator(){tones++;return {frequency:ramp,connect(){},start(){},stop(){},disconnect(){},type:'sine'};}
  createGain(){return {gain:ramp,connect(){},disconnect(){}};}
  resume(){return Promise.resolve();}
}});
try {
 prepareFarmingAudio(0);assert.equal(contexts,0,'muted farm must not allocate audio');
 prepareFarmingAudio(.25);assert.equal(contexts,1);
 for(let i=0;i<20;i++)playFarmingSound('farmHarvest',.25);
 assert.equal(contexts,1,'harvest must reuse the context prepared on map entry');assert.equal(tones,20);
 console.log('Farm audio: muted initialization and 20 harvests reusing the prepared audio context passed.');
} finally { if(original)Object.defineProperty(globalThis,'AudioContext',original);else Reflect.deleteProperty(globalThis,'AudioContext'); }
