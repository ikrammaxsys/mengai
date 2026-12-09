import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FARM_STATIONS } from '../../shared/farmingConfig';
import { LIVESTOCK_PENS, LIVESTOCK_RULES } from '../../shared/livestockConfig';
import { createCropModel } from './cropModels';

const wood = '#95633d', trim = '#ffeac0', roofColor = '#465a66';
const cube = new RoundedBoxGeometry(1, 1, 1, 1, 0.06);
const sphere = new THREE.IcosahedronGeometry(1, 1);
const cylinder = new THREE.CylinderGeometry(1, 1, 1, 10);
const materials = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string): THREE.MeshStandardMaterial {
  let m = materials.get(color);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.88 }); materials.set(color, m); }
  return m;
}
function part(parent: THREE.Object3D, color: string, size: [number, number, number], at: [number, number, number], geometry: THREE.BufferGeometry = cube): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, mat(color)); mesh.scale.set(...size); mesh.position.set(...at);
  mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
}
export function farmBoard(text: string): THREE.Mesh {
  const canvas = document.createElement('canvas'); canvas.width = 768; canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#68452e'; ctx.beginPath(); ctx.roundRect(3, 3, 762, 186, 48); ctx.fill();
  const gradient = ctx.createLinearGradient(0, 0, 0, 192); gradient.addColorStop(0, '#bd8a51'); gradient.addColorStop(1, '#95633d');
  ctx.fillStyle = gradient; ctx.beginPath(); ctx.roundRect(12, 12, 744, 168, 40); ctx.fill();
  ctx.strokeStyle = '#dcb77c'; ctx.lineWidth = 5; ctx.stroke();
  ctx.strokeStyle = '#8b5e35'; ctx.lineWidth = 2;
  for (const y of [40, 150]) { ctx.beginPath(); ctx.moveTo(45, y); ctx.bezierCurveTo(250, y-12, 500, y+12, 710, y); ctx.stroke(); }
  ctx.fillStyle = '#fff4df'; ctx.font = 'bold 65px Trebuchet MS, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 384, 100, 670);
  for (const x of [34, 734]) { ctx.fillStyle = '#e6ba58'; ctx.beginPath(); ctx.arc(x, 96, 7, 0, Math.PI*2); ctx.fill(); }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(5, 1.25), new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: .9, side: THREE.DoubleSide }));
}
function pitched(parent: THREE.Object3D, width: number, depth: number, y: number, color = roofColor): void {
  const rise = width * .32, slope = Math.atan2(rise, width / 2), length = Math.hypot(width / 2, rise);
  for (const side of [-1, 1]) {
    const panel = part(parent, color, [length + .3, .18, depth + .6], [side * width / 4, y + rise / 2, 0]); panel.rotation.z = -side * slope;
    const edge = part(parent, trim, [length + .4, .16, .15], [side * width / 4, y + rise / 2 - .03, depth / 2 + .32]); edge.rotation.z = -side * slope;
    for (let i = 0; i < 5; i++) {
      const seam = part(parent, '#586d78', [.04, .04, depth + .65], [side * (.1 + i * width / 10), y + rise - (.1 + i * width / 10) * Math.tan(slope) + .13, 0]); seam.rotation.z = -side * slope;
    }
  }
  part(parent, '#344957', [.2, .18, depth + .7], [0, y + rise + .1, 0]);
}
function lantern(parent: THREE.Object3D, x: number, y: number, z: number): void {
  part(parent, '#68452e', [.28, .07, .28], [x,y+.25,z]);
  const glass = part(parent, '#ffd574', [.2,.34,.2], [x,y,z]);
  glass.material = mat('#ffd574'); mat('#ffd574').emissive.set('#e6a03e'); mat('#ffd574').emissiveIntensity = .45;
  for (const side of [-1,1]) part(parent, wood, [.035,.4,.035], [x+side*.12,y,z+.12]);
  part(parent, wood, [.3,.08,.3], [x,y-.22,z]);
}
function crate(parent: THREE.Object3D, x: number, z: number, y = .25): void {
  part(parent, '#b5814c', [.8,.5,.65], [x,y,z]);
  for (const dx of [-.32,.32]) part(parent, '#e4b979', [.07,.54,.7], [x+dx,y,z]);
  for (const dy of [-.12,.12]) part(parent, '#95633d', [.65,.02,.02], [x,y+dy,z+.33]);
}
function bale(parent: THREE.Object3D, x: number, y: number, z: number): void {
  part(parent, '#e9be56', [.85,.55,.65], [x,y,z]);
  for (const dx of [-.24,.24]) part(parent, '#aa823e', [.035,.57,.67], [x+dx,y,z]);
}
function barrel(parent: THREE.Object3D, x: number, z: number): void {
  part(parent, '#b7834d', [.38,.85,.38], [x,.43,z], cylinder);
  for (const y of [.18,.68]) part(parent, '#59777c', [.395,.07,.395], [x,y,z], cylinder);
}
function sack(parent: THREE.Object3D, x: number, y: number, z: number): void {
  part(parent, '#e6cea0', [.25,.37,.22], [x,y,z], sphere);
  part(parent, '#ad8b4e', [.12,.06,.1], [x,y+.34,z], cylinder);
  part(parent, '#729d43', [.1,.12,.025], [x,y,z+.21], sphere);
}
function stall(parent: THREE.Object3D, x: number, z: number, name: string, color: string, products: string[]): void {
  const group = new THREE.Group(); group.position.set(x,0,z-1); parent.add(group);
  for (const dx of [-1.35,1.35]) for (const dz of [-.65,.65]) part(group, wood, [.15,2.4,.15], [dx,1.2,dz]);
  part(group, '#bb8b55', [2.8,.15,1.35], [0,.98,0]);
  for(let i=0;i<9;i++) part(group, i%2 ? '#b68049' : '#c9945e', [.29,.8,.12], [-1.2+i*.3,.47,.63]);
  part(group, wood, [2.9,.12,.2], [0,.12,.68]);
  for(let i=0;i<8;i++) {
    const shade = i%2 ? '#fff0cc' : color;
    const canopy = part(group, shade, [.39,.11,1.95], [-1.37+i*.39,2.36,0]); canopy.rotation.x = -.16;
    part(group, shade, [.39,.25,.13], [-1.37+i*.39,2.08,1]);
  }
  const board=farmBoard(name); board.scale.setScalar(.66); board.position.set(0,2.9,.18); group.add(board);
  lantern(group,-1.32,1.7,.8);
  for(let i=0;i<3;i++) {
    crate(group,-.88+i*.88,0,1.12);
    if(name==='SEED SHOP') { sack(group,-.88+i*.88,1.5,0); }
    else if(name==='ANIMAL SHOP') {
      if(i===0) sack(group,-.88,1.5,0);
      else for(let n=0;n<3;n++) part(group,i===1?'#fff3d8':'#dbe8e5',[.08,i===1?.12:.22,.08],[-.2+i*.4+n*.15,1.51,.15],sphere);
    } else {
      for(let n=0;n<2;n++){const crop=createCropModel(products[i],5); crop.scale.setScalar(.7);crop.position.set(-1.08+i*.88+n*.32,1.3,0);group.add(crop);}
    }
  }
  crate(group,-1.9,.2); sack(group,-1.9,.7,.2); barrel(group,1.9,-.4);
}
/** Static scenery is built once and batched by shared geometry/material. No gameplay coordinates or collisions are added. */
export class FarmEnvironment {
  readonly root = new THREE.Group();
  private readonly water: THREE.Mesh;
  private readonly wind: THREE.Group[] = [];
  private readonly clouds: THREE.Group[] = [];
  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    const ground = part(this.root,'#7dae48',[120,.5,120],[0,-.31,0]);
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#a2c875'; ctx.fillRect(0,0,128,128);
    for (let i=0;i<2400;i++) { const x=(i*73)%128,y=(i*47+Math.floor(i/128)*13)%128; ctx.fillStyle = i%2 ? '#b2d17d35' : '#678f4530'; ctx.fillRect(x,y,1+i%3,1+i%2); }
    const texture = new THREE.CanvasTexture(canvas); texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(35,35); texture.colorSpace = THREE.SRGBColorSpace;
    const groundMaterial = mat('#7dae48').clone(); groundMaterial.color.set('#b3d882'); groundMaterial.map = texture; ground.material = groundMaterial;
    part(this.root,'#e3c38f',[4.2,.065,38],[0,-.015,0]);
    part(this.root,'#e3c38f',[34,.065,3],[0,-.01,2]);
    // Thin, deterministic dapple and path stones; no new collision geometry.
    for(let i=0;i<130;i++) {
      const x=Math.sin(i*127.1)*19, z=Math.sin(i*311.7)*19;
      if(Math.abs(x)<2.4 || Math.abs(z-2)<1.8) part(this.root,i%2?'#edce9d':'#d8b884',[.12+i%3*.07,.018,.08],[x,.032,z],sphere);
    }
    for(let i=-20;i<=20;i+=2.5) for(const side of [-1,1]) {
      part(this.root,wood,[.27,1.5,.27],[side*20,.75,i]);part(this.root,'#c5955d',[.35,.13,.35],[side*20,1.5,i]);
      if(side<0 || Math.abs(i)>3){part(this.root,wood,[.27,1.5,.27],[i,.75,side*20]);part(this.root,'#c5955d',[.35,.13,.35],[i,1.5,side*20]);}
    }
    for(const y of [.6,1.15]) for(const side of [-1,1]) {
      part(this.root,'#bc8b53',[.14,.16,40],[side*20,y,0]);
      if(side<0) part(this.root,'#bc8b53',[40,.16,.14],[0,y,-20]);
      else for(const x of [-11.5,11.5])part(this.root,'#bc8b53',[17,.16,.14],[x,y,20]);
    }
    const barn=new THREE.Group();barn.position.set(-12,0,-10);this.root.add(barn);
    part(barn,'#b95139',[8,4,8],[0,2,0]);
    for(let i=0;i<20;i++) part(barn,i%2?'#cd6246':'#bb5039',[.35,3.7,.07],[-3.8+i*.4,2,4.03]);
    pitched(barn,8.5,8.3,4);
    for(const x of [-3.9,3.9])part(barn,trim,[.2,4.1,.2],[x,2,4.1]);
    part(barn,trim,[8,.18,.2],[0,3.9,4.1]);
    part(barn,'#493820',[3.3,3.15,.08],[0,1.6,4.08]);
    for(const side of [-1,1]) {
      part(barn,'#997451',[1.45,2.9,.13],[side*.84,1.5,4.2]);
      for(const y of [.2,2.9])part(barn,trim,[1.52,.13,.16],[side*.84,y,4.3]);
      const brace=part(barn,trim,[.13,3.1,.16],[side*.84,1.52,4.3]);brace.rotation.z=side*.44;
      part(barn,trim,[.14,3.25,.18],[side*1.65,1.6,4.3]);
      part(barn,trim,[1.3,1.3,.13],[side*2.7,2.5,4.12]);part(barn,'#6d999e',[1.05,1.05,.15],[side*2.7,2.5,4.2]);
      part(barn,trim,[.08,1.1,.17],[side*2.7,2.5,4.3]);part(barn,trim,[1.1,.08,.17],[side*2.7,2.5,4.3]);
      lantern(barn,side*2.05,3.05,4.4);
    }
    part(barn,trim,[1,1.25,.15],[0,5,3.75]);part(barn,'#689297',[.75,1,.17],[0,5,3.84]);
    const board=farmBoard('MENGAI FARM');board.position.set(0,3.95,4.5);barn.add(board);
    part(barn,'#ac6d44',[.7,1.1,.8],[2.8,6,-1.7]);
    for(const x of [-3,2.5,3.4])bale(barn,x,.3,4.6);bale(barn,3,.86,4.6);crate(barn,-3,3.5);barrel(barn,-4,4.6);
    const wheel=new THREE.Mesh(new THREE.TorusGeometry(.62,.07,6,16),mat(wood));wheel.position.set(-3, .7,4.35);barn.add(wheel);
    for(let i=0;i<6;i++){const spoke=part(barn,'#c3935d',[.055,1.2,.06],[-3,.7,4.35]);spoke.rotation.z=i*Math.PI/3;}
    stall(this.root,FARM_STATIONS.seeds.x,FARM_STATIONS.seeds.z,'SEED SHOP','#8ea94e',[]);
    stall(this.root,FARM_STATIONS.market.x,FARM_STATIONS.market.z,'PRODUCE MARKET','#dc9251',['carrot','tomato','pumpkin']);
    stall(this.root,LIVESTOCK_RULES.shop.x,LIVESTOCK_RULES.shop.z,'ANIMAL SHOP','#8a994c',[]);
    const well=new THREE.Group();well.position.set(FARM_STATIONS.well.x,0,FARM_STATIONS.well.z);this.root.add(well);
    for(let layer=0;layer<2;layer++)for(let i=0;i<12;i++){const a=(i+layer*.5)*Math.PI/6;const stone=part(well,i%2?'#b7b7a1':'#cec7ab',[.45,.32,.3],[Math.sin(a)*.82,.18+layer*.33,Math.cos(a)*.82]);stone.rotation.y=a;}
    this.water=new THREE.Mesh(new THREE.CircleGeometry(.7,24),new THREE.MeshStandardMaterial({color:'#59b2bd',metalness:.25,roughness:.22}));this.water.rotation.x=-Math.PI/2;this.water.position.y=.49;well.add(this.water);
    for(const x of [-1,1])part(well,wood,[.16,2.4,.16],[x,1.2,0]);pitched(well,2.4,1.9,2.3,'#a86946');
    part(well,wood,[2.1,.13,.13],[0,1.75,0]);part(well,'#dfcf9f',[.025,.85,.025],[0,1.3,0]);
    barrel(well,.6,1);const bucket=part(well,wood,[.18,.26,.18],[0,.8,0],cylinder);bucket.rotation.z=.1;
    this.pens(); this.landscape(); this.batch();
  }
  private pens(): void {
    for(const kind of ['chicken','cow'] as const){const p=LIVESTOCK_PENS[kind];
      for(const side of [-1,1]){
        for(const y of [.5,.95]){
          part(this.root,'#bd8d56',[p.width,.12,.12],[p.x,y,p.z-p.depth/2]);
          for(const edge of [-1,1])part(this.root,'#bd8d56',[(p.width-2)/2,.12,.12],[p.x+edge*(p.width/4+.5),y,p.z+p.depth/2]);
          part(this.root,'#bd8d56',[.12,.12,p.depth],[p.x+side*p.width/2,y,p.z]);
        }
        for(const z of [-1,1])part(this.root,wood,[.23,1.3,.23],[p.x+side*p.width/2,.65,p.z+z*p.depth/2]);
      }
      // Shelter occupies the rear rim; existing roaming and entrance remain clear.
      const shed=new THREE.Group();shed.position.set(p.x,0,p.z-p.depth/2-.15);this.root.add(shed);
      const width=kind==='chicken'?2.8:4.8;
      part(shed,kind==='chicken'?'#b4774a':'#95633d',[width,kind==='chicken'?1.5:2.3,.13],[0,kind==='chicken'?1.1:1.15,-.6]);
      for(const x of [-width/2,width/2])part(shed,wood,[.18,2.4,.18],[x,1.2,.6]);
      pitched(shed,width+.3,1.7,2.4,kind==='chicken'?'#a95e41':roofColor);
      const board=farmBoard(kind==='chicken'?'CHICKEN COOP':'COWSHED');board.scale.setScalar(.62);board.position.set(0,2.45,.9);shed.add(board);
      if(kind==='chicken'){
        part(shed,'#4b3b25',[.65,.85,.15],[0,.85,-.48]);
        const ramp=part(shed,'#c29962',[.7,.07,.8],[0,.25,.05]);ramp.rotation.x=.25;
        for(const x of [-.9,.9]){crate(shed,x,-.1,.5);bale(shed,x,.78,-.1);}
      }else{bale(shed,-1.6,.3,-.2);bale(shed,-1.6,.85,-.2);barrel(shed,1.7,-.2);}
      part(this.root,wood,[1.4,.4,.6],[p.x+p.width/2-.8,.2,p.z]);part(this.root,'#dfbd66',[1.2,.05,.43],[p.x+p.width/2-.8,.42,p.z]);
      part(this.root,'#789c9d',[1.2,.3,.6],[p.x-p.width/2+.8,.15,p.z]);part(this.root,'#6cc0d0',[1,.03,.4],[p.x-p.width/2+.8,.31,p.z]);
    }
  }
  private landscape():void{
    for(let i=0;i<36;i++){
      const a=i/36*Math.PI*2,r=26+i%3*4,x=Math.cos(a)*r,z=Math.sin(a)*r;
      part(this.root,wood,[.45,3.2,.45],[x,1.6,z],cylinder);
      const crown=new THREE.Group();crown.position.set(x,3.4,z);this.root.add(crown);if(i%6===0)this.wind.push(crown);
      for(let n=0;n<5;n++){const b=n*2.4;part(crown,['#739c3e','#91b94d','#b0c957'][n%3],[1.5+n%2*.3,1.5,1.5],[Math.sin(b)*1.1,n%2*.8,Math.cos(b)*1.1],sphere);}
    }
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8;part(this.root,i%2?'#8ab598':'#81aab2',[15,8+i%3*3,13],[Math.sin(a)*65,0,Math.cos(a)*65],sphere);
    }
    for(let i=0;i<10;i++){
      const cloud=new THREE.Group();cloud.position.set(-55+i*13,19+i%3*3,-44+i%2*6);this.root.add(cloud);this.clouds.push(cloud);
      for(let n=0;n<4;n++)part(cloud,'#fff6e6',[2+n%2,1.1+n%2*.6,1.5],[n*1.6,Math.sin(n)*.5,0],sphere).castShadow=false;
    }
    // Border vegetation uses shared resources and is converted to instances below.
    for(let i=0;i<320;i++){
      const edge=i%4,t=-18+(i%80)*.46;
      const x=edge===0?-18.3:edge===1?18.3:t,z=edge===2?-19:edge===3?19:t;
      if(Math.abs(x)<3&&z>16)continue;
      const jitter=Math.sin(i*31)*.38;
      if(i%7===0)part(this.root,'#86aa43',[.4,.25,.4],[x,.22,z],sphere);
      for(let n=0;n<3;n++){
        const blade=part(this.root,i%2?'#779f3f':'#a9c859',[.045,.24+n*.08,.09],[x+jitter+n*.1,.12,z+jitter],sphere);blade.rotation.z=(n-1)*.3;
      }
      if(i%4===0){const color=['#fff1ca','#f1c34c','#e6a483'][i%3];part(this.root,'#729d43',[.035,.3,.035],[x,.15,z]);
        for(let n=0;n<5;n++){const a=n*Math.PI*2/5;part(this.root,color,[.09,.045,.09],[x+Math.sin(a)*.1,.32,z+Math.cos(a)*.1],sphere);}part(this.root,'#dba330',[.07,.05,.07],[x,.34,z],sphere);
      }
      if(i%17===0)part(this.root,'#b2b49a',[.3,.2,.22],[x,.1,z],sphere);
    }
    for(const x of [-2.8,2.8])for(const z of [-11,4,16]){part(this.root,wood,[.12,2.4,.12],[x,1.2,z]);lantern(this.root,x,2.4,z);}
    // Pots and sunflowers fill decorative shop corners without entering approach lanes.
    for(const [x,z] of [[-7.2,12.5],[7.2,12.5],[-15,3],[-8,-5]]) {
      part(this.root,'#b77648',[.24,.4,.24],[x,.2,z],cylinder);
      part(this.root,'#689538',[.045,1,.045],[x,.85,z]);
      for(let n=0;n<8;n++){const a=n*Math.PI/4;part(this.root,'#f5ca4b',[.12,.16,.05],[x+Math.sin(a)*.2,1.3+Math.cos(a)*.2,z],sphere);}
      part(this.root,'#92633d',[.14,.14,.07],[x,1.3,z+.03],sphere);
      for(const side of [-1,1]){const leaf=part(this.root,'#6fa33c',[.2,.065,.1],[x+side*.12,.83,z],sphere);leaf.rotation.z=side*.4;}
    }
    for(const x of [-15,14]){crate(this.root,x,12);bale(this.root,x,.8,12);barrel(this.root,x+1,12);}
  }
  private batch():void{
    this.root.updateMatrixWorld(true);
    const animated=new Set<THREE.Object3D>([this.water,...this.wind,...this.clouds]);
    const groups=new Map<string,THREE.Mesh[]>();
    this.root.traverse(object=>{
      if(!(object instanceof THREE.Mesh)||Array.isArray(object.material))return;
      for(let p:THREE.Object3D|null=object;p;p=p.parent)if(animated.has(p))return;
      const key=object.geometry.uuid+object.material.uuid;const list=groups.get(key)??[];list.push(object);groups.set(key,list);
    });
    for(const list of groups.values()){
      if(list.length<2)continue;
      const batch=new THREE.InstancedMesh(list[0].geometry,list[0].material,list.length);
      list.forEach((mesh,i)=>{batch.setMatrixAt(i,mesh.matrixWorld);mesh.removeFromParent();});
      batch.castShadow=true;batch.receiveShadow=true;batch.computeBoundingSphere();this.root.add(batch);
    }
    // Tree canopies remain separate groups for wind but each canopy has just one batch per leaf color.
    for(const crown of this.wind){const meshes=crown.children.filter((n):n is THREE.Mesh=>n instanceof THREE.Mesh);
      for(const color of ['#739c3e','#91b94d','#b0c957']){const leaves=meshes.filter(m=>m.material===mat(color));const batch=new THREE.InstancedMesh(sphere,mat(color),leaves.length);leaves.forEach((m,i)=>{m.updateMatrix();batch.setMatrixAt(i,m.matrix);m.removeFromParent();});batch.castShadow=true;crown.add(batch);}
    }
  }
  setQuality(level:'low'|'medium'|'high'):void { this.wind.forEach((tree,i)=>tree.visible=level!=='low'||i%2===0); }
  render(now:number,reducedMotion:boolean):void{
    if(reducedMotion)return;
    this.water.position.y=.49+Math.sin(now/900)*.008;
    this.wind.forEach((tree,i)=>{tree.rotation.z=Math.sin(now/2300+i)*.018;});
    this.clouds.forEach((cloud,i)=>{cloud.position.x=-55+i*13+Math.sin(now/90000+i)*2;});
  }
}
