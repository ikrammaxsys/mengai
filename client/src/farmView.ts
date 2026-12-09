import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FarmEnvironment, farmBoard } from './farmEnvironment';
import { LivestockModels } from './livestockModels';
import type { LivestockAnimal } from '../../shared/livestockTypes';
import { FarmPlots } from './farmPlots';
import { FarmPlotLabels } from './farmPlotLabels';
import { createFarmTool, createMilkBucket, playFarmingSound, prepareFarmingAudio } from './farmingTools';
import { FarmingUi, type FarmTool } from './farmingUi';
import { FARMING_RULES } from '../../shared/cropConfig';
import type { FarmPlot, FarmRequest } from '../../shared/farmingTypes';
import { FarmAnimalsView } from './farmAnimals';
import { createStrawHat } from './strawHatModel';
import { FarmCamera } from './farmCamera';
import { createContactShadow } from './lighting';
import { FARM_CONFIG, isNearFarmExit, stepFarmMovement, type FarmSnapshot } from '../../shared/farmConfig';
import { animatePlayerCharacter, applyCharacterShirt, createPlayerCharacter, type CharacterRig } from './characterModel';
import { createBodyAccessory, createHeadAccessory, createHeldAccessory } from './accessoryModels';

export function createFarmGate(label = 'FARM'): THREE.Group {
  const gate = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: '#95633d', roughness: .9 });
  const beam = (size: [number,number,number], at: [number,number,number]) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(...size, 1, .06), material);
    mesh.position.set(...at); mesh.castShadow = true; mesh.receiveShadow = true; gate.add(mesh);
  };
  for (const x of [-2.3,2.3]) beam([.35,3.3,.35],[x,1.65,0]);
  beam([5.2,.35,.4],[0,3.1,0]);
  const board = farmBoard(label); board.position.set(0,3.8,0); gate.add(board);
  for (const side of [-1,1]) {
    for (const y of [.65,1.25]) beam([3.7,.18,.15],[side*4.3,y,0]);
    beam([.25,1.7,.25],[side*6,.85,0]);
  }
  return gate;
}

export class FarmView {
  readonly root = document.createElement('section');
  private readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, .1, 160);
  readonly farmCamera = new FarmCamera();
  private readonly labelsHost = document.createElement('div');
  private readonly labels = new Map<string, HTMLElement>();
  private readonly count = document.createElement('span');
  private readonly labelPoint = new THREE.Vector3();
  private renderer: THREE.WebGLRenderer | null = null;
  private quality: 'high' | 'medium' | 'low' = 'medium';
  private readonly environment: FarmEnvironment;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly animals: FarmAnimalsView;
  private readonly livestock: LivestockModels;
  private readonly avatars = new Map<string, CharacterRig>();
  private snapshot: FarmSnapshot = { players: [], animals: [], serverTime: 0 };
  private selfId = '';
  private pose: { x: number; z: number; facing: number; moving: boolean } = { ...FARM_CONFIG.spawn, moving: false };
  private readonly exitButton = document.createElement('button');
  private readonly exitGate = createFarmGate('TO THE POND');
  private readonly plots: FarmPlots;
  private readonly cropLabels: FarmPlotLabels;
  readonly farming: FarmingUi;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private manualSelectionUntil = 0;
  private readonly actions = new Map<string, { until: number; action: string }>();
  private readonly heldTools = new Map<string, { tool: FarmTool | 'milk'; model: THREE.Group }>();

  constructor(leave: () => void, send: (request: FarmRequest) => void = () => {}, openBackpack: () => void = () => {}, private readonly volume: () => number = () => .25) {
    this.root.className = 'farm-overlay hidden'; this.root.setAttribute('aria-label', 'Farm map');
    const hud = document.createElement('div'); hud.className = 'house-hud farm-hud';
    const topbar = document.createElement('div'); topbar.className = 'house-topbar farm-topbar';
    const badge = document.createElement('div'); badge.className = 'house-badge farm-badge';
    const icon = document.createElement('span'); icon.className = 'farm-identity-icon'; icon.textContent = '🌱';
    const identity = document.createElement('div'), title = document.createElement('strong'); title.textContent = 'The Farm';
    identity.append(title, this.count); badge.append(icon, identity);
    this.exitButton.className = 'house-leave-button farm-leave-button'; this.exitButton.addEventListener('click', leave);
    topbar.append(badge, this.exitButton); hud.append(topbar);
    this.labelsHost.className = 'house-name-labels farm-name-labels'; this.root.append(this.labelsHost, hud);
    document.querySelector('#app')!.append(this.root);
    this.scene.background = new THREE.Color('#a9d5ef'); this.scene.fog = new THREE.FogExp2('#a9d5ef', .006);
    this.scene.add(new THREE.HemisphereLight('#fff4d8', '#73924e', 1.65));
    const sun = new THREE.DirectionalLight('#ffe5ab', 2.4); sun.position.set(10,24,12); sun.castShadow = true;
    sun.shadow.mapSize.set(1024,1024); Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, far: 85 });
    sun.shadow.normalBias = .04; sun.shadow.bias = -.0001; sun.shadow.radius = 3; sun.shadow.intensity = .6; this.scene.add(sun);
    this.environment = new FarmEnvironment(this.scene);
    this.exitGate.position.z = FARM_CONFIG.exit.z; this.scene.add(this.exitGate);
    this.plots = new FarmPlots(this.scene); this.cropLabels = new FarmPlotLabels(this.root);
    this.livestock = new LivestockModels(this.scene, this.labelsHost);
    this.farming = new FarmingUi(this.root, send, openBackpack, action => playFarmingSound(action, this.volume()));
    this.animals = new FarmAnimalsView(this.scene, this.labelsHost);
    window.addEventListener('resize', () => this.resize());
  }
  enter(snapshot: FarmSnapshot, selfId: string): void {
    this.selfId = selfId;
    prepareFarmingAudio(this.volume());
    if (!this.renderer) {
      this.renderer = new THREE.WebGLRenderer({ antialias: true }); this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap; this.renderer.domElement.tabIndex = 0;
      this.renderer.domElement.setAttribute('aria-label', 'Farm game view');
      this.renderer.domElement.addEventListener('pointerdown', event => {
        this.focus(); const rect = this.renderer!.domElement.getBoundingClientRect();
        this.pointer.set((event.clientX-rect.left)/rect.width*2-1, 1-(event.clientY-rect.top)/rect.height*2);
        this.raycaster.setFromCamera(this.pointer,this.camera);
        const hit = this.raycaster.intersectObjects(this.plots.tiles,false)[0];
        if (hit) { this.farming.selected = String(hit.object.userData.plotId); this.manualSelectionUntil = performance.now()+8000; }
      });
      this.renderer.domElement.addEventListener('wheel', event => {
        if (event.ctrlKey || event.metaKey) return; event.preventDefault();
        const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? innerHeight : 1;
        this.avatarCamera.scroll(event.deltaY*unit);
      }, { passive: false });
      this.root.prepend(this.renderer.domElement); this.setQuality(this.quality); this.resize();
    }
    this.farmCamera.reset(snapshot.players.find(p=>p.id===selfId)?.facing ?? FARM_CONFIG.spawn.facing);
    this.receive(snapshot,true); this.root.classList.remove('hidden'); this.focus();
  }
  close(): void {
    this.cropLabels.clear(); this.farming.close(); this.root.classList.add('hidden'); this.avatarCamera.cancel();
    this.animals.clear(); this.livestock.clear(); for (const id of [...this.avatars.keys()]) this.removeAvatar(id);
  }
  private removeAvatar(id: string): void {
    const rig = this.avatars.get(id); if (!rig) return;
    const materials = new Set<THREE.Material>();
    rig.root.traverse(part => {
      if (!part.userData.contactShadow && !part.userData.farmingSharedResource && (part instanceof THREE.Mesh || part instanceof THREE.Sprite)) {
        for (const material of Array.isArray(part.material) ? part.material : [part.material]) materials.add(material);
        if (part instanceof THREE.Sprite) part.material.map?.dispose();
      }
    });
    materials.forEach(m=>m.dispose()); this.scene.remove(rig.root); this.avatars.delete(id);
    this.heldTools.delete(id); this.actions.delete(id); this.labels.get(id)?.remove(); this.labels.delete(id);
  }
  get avatarCamera() { return this.farmCamera.orbit; }
  get canvas(): HTMLCanvasElement | null { return this.renderer?.domElement ?? null; }
  focus(): void { this.canvas?.focus({ preventScroll: true }); }
  setQuality(level: 'high' | 'medium' | 'low'): void {
    this.quality = level; this.environment.setQuality(level); if (!this.renderer) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,level==='low'?1:level==='medium'?1.5:2));
    this.renderer.shadowMap.enabled = level!=='low'; this.resize();
  }
  setFirstPerson(enabled: boolean): void { this.farmCamera.setFirstPerson(enabled); }
  voicePlayers() { return this.snapshot.players.map(player=>({ id: player.id, x: player.id===this.selfId?this.pose.x:player.x, z: player.id===this.selfId?this.pose.z:player.z, facing: player.id===this.selfId?this.pose.facing:player.facing, local: player.id===this.selfId })); }
  isNearExit(): boolean { return isNearFarmExit(this.pose.x,this.pose.z); }
  interact(): void { this.farming.interact(); }
  receiveFarming(message: Record<string, unknown>): void {
    if ((message.type==='farmLivestockSnapshot'||message.type==='farmPlotSnapshot')&&Array.isArray(message.animals)) this.livestock.receive(message.animals as LivestockAnimal[]);
    if (message.type==='farmPlotSnapshot'||message.type==='farmPlotUpdate') this.plots.receive(message.plots as FarmPlot[],message.type==='farmPlotSnapshot');
    if (message.type==='farmLivestockAnimation') this.actions.set(String(message.playerId),{until:Number(message.serverTime)+800,action:String(message.action)});
    if (message.type==='farmActionAnimation') {
      this.actions.set(String(message.playerId),{until:Number(message.serverTime)+800,action:String(message.action)});
      this.plots.effect(String(message.plotId),message.action==='farmWater',Number(message.serverTime));
      if (message.playerId===this.selfId) playFarmingSound(String(message.action),this.volume());
    }
    this.farming.receive(message);
  }
  receive(snapshot: FarmSnapshot, correction = false): void {
    this.snapshot = snapshot; this.livestock.move(snapshot.livestock ?? []);
    this.farming.livestock.positions = new Map((snapshot.livestock ?? []).map(a=>[a.id,a])); this.animals.receive(snapshot.animals ?? [],snapshot.serverTime);
    const self = snapshot.players.find(p=>p.id===this.selfId);
    if (self&&correction) this.pose = { x:self.x,z:self.z,facing:self.facing,moving:self.moving };
    const ids = new Set(snapshot.players.map(p=>p.id)); for (const id of this.avatars.keys()) if (!ids.has(id)) this.removeAvatar(id);
    for (const player of snapshot.players) if (!this.avatars.has(player.id)) {
      const rig = createPlayerCharacter(player.color); applyCharacterShirt(rig.root,player.color,player.equipped.body); rig.hat.visible = false;
      if (player.equipped.head==='straw-hat') rig.root.add(createStrawHat().root);
      for (const accessory of [createHeadAccessory(player.equipped.head??''),createBodyAccessory(player.equipped.body??''),createHeldAccessory(player.equipped.held??'')]) if (accessory) rig.root.add(accessory);
      rig.root.add(createContactShadow()); const label = document.createElement('div'); label.className = 'name-label'; label.textContent = player.name;
      this.labelsHost.append(label); this.labels.set(player.id,label); this.scene.add(rig.root); this.avatars.set(player.id,rig);
    }
  }
  move(forward: number, turn: number, delta: number) { this.pose = stepFarmMovement(this.pose,forward,turn,delta); return this.pose; }
  render(now: number, delta: number): void {
    for (const player of this.snapshot.players) {
      const rig = this.avatars.get(player.id)!, pose = player.id===this.selfId?this.pose:player;
      rig.root.position.set(pose.x,0,pose.z); rig.root.rotation.y = pose.facing; rig.root.visible = player.id!==this.selfId||!this.farmCamera.isFirstPerson;
      animatePlayerCharacter(rig,now/1000,pose.moving,delta);
      const action = this.actions.get(player.id);
      const actionTool: Record<string,FarmTool|'milk'> = { farmCollectMilk:'milk',farmCollectEgg:'harvest',farmFeedAnimal:'seeds',farmPetAnimal:'seeds',farmHarvestAnimal:'harvest',farmBuyAnimal:'seeds',farmRenameAnimal:'seeds',farmTill:'hoe',farmPlant:'seeds',farmWater:'water',farmHarvest:'harvest',farmRemoveCrop:'harvest' };
      const tool = action&&now<action.until?actionTool[action.action]:player.id===this.selfId?this.farming.tool:player.tool??'hoe';
      if (this.heldTools.get(player.id)?.tool!==tool) {
        this.heldTools.get(player.id)?.model.removeFromParent(); const model = tool==='milk'?createMilkBucket():createFarmTool(tool);
        rig.arms[0].add(model); this.heldTools.set(player.id,{tool,model});
      }
      if (action&&now<action.until) {
        const phase = (action.until-now)/800;
        rig.arms[0].rotation.x = action.action==='farmWater'?-1.1+Math.sin(phase*Math.PI)*.25:-.8-Math.sin(phase*Math.PI*3)*.5;
        if (action.action==='farmHarvest') rig.arms[1].rotation.x = -.7*Math.sin(phase*Math.PI);
        rig.body.rotation.x = Math.sin(phase*Math.PI)*(action.action==='farmPlant'||action.action==='farmHarvest'?.3:.14);
      } else rig.body.rotation.x = 0;
    }
    this.farmCamera.update(this.camera,this.pose,delta);
    const gateFraction = (FARM_CONFIG.exit.z-this.pose.z)/(this.camera.position.z-this.pose.z);
    const gateCrossingX = this.pose.x+(this.camera.position.x-this.pose.x)*gateFraction;
    this.exitGate.visible = !(gateFraction>0&&gateFraction<1&&Math.abs(gateCrossingX)<6.4); this.camera.updateMatrixWorld();
    if (performance.now()>Math.max(this.manualSelectionUntil,this.farming.selectionPinnedUntil)) {
      const targetX = this.pose.x+Math.sin(this.pose.facing), targetZ = this.pose.z+Math.cos(this.pose.facing);
      const near = [...this.plots.plots.values()].filter(p=>Math.hypot(p.x-this.pose.x,p.z-this.pose.z)<=FARMING_RULES.interactionDistance).sort((a,b)=>Math.hypot(a.x-targetX,a.z-targetZ)-Math.hypot(b.x-targetX,b.z-targetZ));
      this.farming.selected = near[0]?.id??null;
    }
    this.farming.update([...this.plots.plots.values()],this.pose,now);
    this.plots.select(this.farming.selected,this.farming.selectionColor(this.plots.plots.get(this.farming.selected??'')));
    this.plots.render(now,this.pose); this.cropLabels.render(this.plots.plots.values(),this.camera,now,this.pose,this.farming.selected);
    this.farming.anchorCrop(this.camera); this.environment.render(now,this.reducedMotion.matches);
    this.animals.render(now,this.camera,delta); this.livestock.render(now,this.camera,delta,this.farming.livestock.located);
    this.count.textContent = this.snapshot.players.length+(this.snapshot.players.length===1?' player exploring':' players exploring');
    for (const player of this.snapshot.players) {
      const label = this.labels.get(player.id)!, pose = player.id===this.selfId?this.pose:player;
      this.labelPoint.set(pose.x,2.45,pose.z).project(this.camera);
      label.style.display = this.labelPoint.z>-1&&this.labelPoint.z<1&&Math.abs(this.labelPoint.x)<1&&Math.abs(this.labelPoint.y)<1&&!(player.id===this.selfId&&this.farmCamera.isFirstPerson)?'block':'none';
      label.style.left = ((this.labelPoint.x+1)*innerWidth/2)+'px'; label.style.top = ((1-this.labelPoint.y)*innerHeight/2)+'px';
    }
    this.exitButton.disabled = !this.isNearExit(); this.exitButton.textContent = this.isNearExit()?'← Return to Pond [E]':'← Return to Pond · Walk to gate';
    this.renderer?.render(this.scene,this.camera);
  }
  private resize(): void { this.camera.aspect = innerWidth/innerHeight; this.camera.updateProjectionMatrix(); this.renderer?.setSize(innerWidth,innerHeight); }
}
