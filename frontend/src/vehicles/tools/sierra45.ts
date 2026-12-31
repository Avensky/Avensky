// Sierra 45. All mounts are relative to the cab. The rack and front
// bumper retain their own hinges, visibility and stock equipment.
import type { PickupPatrol } from "../cosmetics/pickupPatrol.ts";
import type { Object3D, BufferGeometry, MeshStandardMaterialParameters } from "three";
import {BoxGeometry, CanvasTexture, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SRGBColorSpace, Vector3} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
const box=(x:number,y:number,z:number,w:number,h:number,d:number)=>new BoxGeometry(w,h,d).translate(x,y,z);
function tube(start:[number,number,number],end:[number,number,number],r:number) {
 const a=new Vector3(...start),b=new Vector3(...end);
 const v=b.clone().sub(a),m=a.lerp(b,.5);
 const g=new CylinderGeometry(r,r,v.length(),12);
 g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0,1,0),v.normalize()));
 return g.translate(...m.toArray());
}
function mesh(parent:Object3D,name:string,pieces:BufferGeometry[],color:number,settings:MeshStandardMaterialParameters={}) {
 const combined=mergeGeometries(pieces);
 const mat=new MeshStandardMaterial({color,metalness:.52,roughness:.38,...settings});
 mat.name=name;
 const part=new Mesh(combined,mat);
 part.name=name;
 part.castShadow=part.receiveShadow=true;
 parent.add(part);
 pieces.forEach(p=>p.dispose());
 return part;
}
const group=(parent:Object3D,name:string)=>{const g=new Group();g.name=name;parent.add(g);return g};
function hardware({guard,lightbar}:PickupPatrol) {
 const frame=new Group();
 frame.name='Border Patrol';
 if(guard){
  const g=group(frame,'BP45_BrushGuard');
  const pads=[],brackets=[],rails=[],rubber=[],caps=[];
  for(const s of [-1,1]){
   const x=.445*s;
   // Lower feet clamp the bumper above the winch. Upper links meet the guard's factory tube.
   pads.push(box(x,.786,3.201,.077,.068,.086),box(.24*s,1.35,3.198,.057,.059,.062));
   brackets.push(box(x,.786,3.289,.071,.060,.10),box(.24*s,1.35,3.252,.053,.047,.061));
   rails.push(new BoxGeometry(.067,.685,.061).rotateX(-.09).translate(x,1.081,3.321));
   rubber.push(new BoxGeometry(.049,.63,.021).rotateX(-.09).translate(x,1.083,3.36));
   for(const y of [.813,1.33])rubber.push(box(x,y,3.353-.09*(y-1.081),.074,.021,.027));
   rails.push(tube([x,1.004,3.327],[.34*s,.927,3.335],.017));
   for(const y of [.813,1.330]){
    const z=3.353-.09*(y-1.081);
    caps.push(new CylinderGeometry(.0095,.0095,.012,6).rotateX(Math.PI/2).translate(x,y,z+.016));
   }
  }
  for(const [y,z,r] of [[.923,3.335,.027],[1.35,3.296,.028],[1.408,3.29,.015]])rails.push(tube([-.446,y,z],[.446,y,z],r));
  mesh(g,'BP45_GuardAnchors',pads,0x414b4c);
  mesh(g,'BP45_GuardRails',[...brackets,...rails],0x242c30);
  mesh(g,'BP45_Fasteners',caps,0xb6b7aa,{metalness:.62,roughness:.32});
  mesh(g,'BP45_BumpPads',rubber,0x10171a,{metalness:.04,roughness:.8});
 }
 if(lightbar){
  const g=group(frame,'BP45_RackBar'),z=.810,feet=[],casing=[];
  for(const s of [-1,1]){
   feet.push(box(.453*s,2.452,z,.077,.053,.058));
   casing.push(box(.453*s,2.478,z,.115,.018,.113));
  }
  // The lightbar rides on the front rail of the spare rack, above its four spot lamps.
  casing.push(box(0,2.497,z,1.312,.027,.173),box(0,2.581,z,1.305,.017,.168),box(0,2.54,z,.115,.064,.151));
  for(const s of [-1,1]){
   for(let i=0;i<=5;i++)casing.push(box(s*(.056+i*.1165),2.54,z,.012,.063,.157));
   casing.push(box(s*.648,2.54,z,.023,.073,.16));
  }
  mesh(g,'BP45_RackAnchors',feet,0x495056);
  mesh(g,'BP45_Housing',casing,0x171f28);
  for(const s of [-1,1]){
   const pieces=Array.from({length:5},(_,i)=>box(s*(.11425+i*.1165),2.541,z,.105,.062,.15));
   mesh(g,s<0?'BP45_Red':'BP45_Blue',pieces,s<0?0x7d1324:0x133779,
    {emissive:s<0?0xff0c19:0x0b50ff,emissiveIntensity:0,metalness:.14,roughness:.2});

  }
 }
 return frame;
}
function printSheet(unit:string) {
 const canvas=globalThis.document?.createElement('canvas');
 if(!canvas)return;
 canvas.width=1536;canvas.height=768;
 const c=canvas.getContext('2d');
 if(!c)return;
 c.scale(1.5,1.5);
 const pine='#14513d',gold='#e9b355',ivory='#fffaf0';
 for(const mirrored of [false,true]){
  c.save();c.translate(mirrored?1024:0,mirrored?256:0);
  const dir=mirrored?-1:1;c.scale(dir,1);
  const poly=(color:string,pts:number[][],dy=0)=>{
   c.fillStyle=color;c.beginPath();
   pts.forEach(([x,y])=>c.lineTo(x,y+dy));
   c.closePath();c.fill();
  };
  const band=[[44,179],[94,78],[322,78],[368,107],[463,107],[621,31],[993,31],[966,63],[646,63],[468,179]];
  poly(gold,band,9);poly(pine,band);
  poly(gold,[[6,179],[58,78],[75,78],[23,179]]);
  poly(pine,[[28,179],[80,78],[86,78],[34,179]]);
  poly(gold,[[878,31],[905,31],[888,63],[861,63]]);
  poly(gold,[[915,31],[928,31],[911,63],[898,63]]);
  c.scale(dir,1);c.textAlign='center';c.fillStyle=ivory;
  c.font='bold 28px Arial, sans-serif';c.fillText('B O R D E R',dir*203,115,190);
  c.font='italic 900 48px Arial, sans-serif';c.fillText('PATROL',dir*203,163,206);
  c.font='bold 29px Arial, sans-serif';c.fillStyle=gold;c.fillText('BP '+unit,dir*408,153,91);
  c.font='bold 18px Arial, sans-serif';c.fillStyle=ivory;c.fillText('A V E N S K Y',dir*752,54,165);
  c.restore();
 }
 // The otherwise blank lower margin of the first strip carries the rear print.
 // Half-width lettering leaves the stock badge and handle clear.
 for(const s of [-1,1]){
  c.fillStyle=pine;c.fillRect(s<0?13:618,200,393,43);
  c.fillStyle=gold;c.fillRect(s<0?13:618,243,393,5);
  c.fillStyle=ivory;c.font='italic 900 36px Arial, sans-serif';c.textAlign='center';
  c.save();c.translate(s<0?209:815,0);c.scale(1.63,1);
  c.fillText(s<0?'B O R D E R':'P A T R O L',0,234,217);c.restore();
 }
 const art=new CanvasTexture(canvas);
 art.colorSpace=SRGBColorSpace;
 art.anisotropy=4;
 return art;
}
function finish(panel:Mesh<BufferGeometry,MeshStandardMaterial>,print:CanvasTexture,tail=false){
 const source=panel.material,m=source.clone();
  if(panel.matrixAutoUpdate)panel.updateMatrix();
  const frame=new Matrix4().copy(panel.matrix);
  const key=source.customProgramCacheKey();
  m.customProgramCacheKey=()=>key+(tail?'|BP45rear':'|BP45flank');
  m.onBeforeCompile=function(shader,renderer){
   source.onBeforeCompile.call(this,shader,renderer);
   shader.uniforms.bpFrame={value:frame};shader.uniforms.bpSheet={value:print};
   shader.vertexShader='uniform mat4 bpFrame; varying vec3 bp;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nbp=(bpFrame*vec4(position,1.)).xyz;');
   shader.fragmentShader='uniform sampler2D bpSheet;varying vec3 bp;\n'+shader.fragmentShader.replace('#include <color_fragment>',tail?`
    #include <color_fragment>
    float u=.5-bp.x/1.62, v=(bp.y-.271)/.192+.5;
    vec2 sheet=vec2(u,1.-(251.-v*54.)/512.);
    vec4 ink=texture2D(bpSheet,sheet);
    if(bp.z<.016 && u>0. && u<1. && v>0. && v<1.) diffuseColor.rgb=mix(diffuseColor.rgb,ink.rgb,ink.a);
   `:`
    #include <color_fragment>
    float u=(1.64-bp.z)/4.60, v=(bp.y-.42)/1.15;
    vec2 sheet=bp.x>0.?vec2(u,.5+.5*v):vec2(1.-u,.5*v);
    vec4 ink=texture2D(bpSheet,sheet);
    if(abs(bp.x)>.852 && v>.245 && v<1. && u>0. && u<1.) diffuseColor.rgb=mix(diffuseColor.rgb,ink.rgb,ink.a);
   `);
  };
 panel.material=m;
 return ()=>{if(panel.material===m)panel.material=source;m.dispose();};
}
function shellPaint(m:Object3D|undefined,count:number):m is Mesh<BufferGeometry,MeshStandardMaterial>{
 return m instanceof Mesh && m.material instanceof MeshStandardMaterial && m.material.name==='Street_Paint' &&
   m.geometry.attributes.position?.count===count;
}

export function mountF450Patrol(root:Object3D,parts:PickupPatrol,unit:string) {
 const {guard,lightbar,graphics}=parts;
 const shell=root.getObjectByName('F450_Platinum'),panel=shell?.getObjectByName('F450_Body'),tail=shell?.getObjectByName('Tailgate_Shell');
 const rack=shell?.getObjectByName('Rack_Frame'),bumper=shell?.getObjectByName('Front_Guard');
 function attached(part:Object3D|undefined,name:string,positions:Vector3,count:number){
  const p=part?.parent;
  if(!(part instanceof Mesh)||!p?.visible||!part.visible||p.parent!==shell||p.name!==name||part.geometry.attributes.position?.count!==count)return false;
  const eps=1e-6;
  return [p,part].every(n=>Math.abs(n.quaternion.w)>1-eps&&Math.abs(n.scale.x-1)<eps&&Math.abs(n.scale.y-1)<eps&&Math.abs(n.scale.z-1)<eps)
   && part.position.lengthSq()<eps*eps&&p.position.distanceToSquared(positions)<eps*eps;
 }
 const roofPos=new Vector3(0,2.0857,.189),bumperPos=new Vector3(0,.726,2.987);
 const guardReady=()=>attached(bumper,'F450_Bumper_Front',bumperPos,2502);
 const rackReady=()=>attached(rack,'F450_Spare_Rack',roofPos,1899);
 if(!shell||shell.parent!==root||shell.getObjectByName('Border Patrol')||
    !shellPaint(panel,6710)||panel.parent!==shell||!shellPaint(tail,691)||
    (guard&&!guardReady())||(lightbar&&!rackReady()))return;
 const art=graphics?printSheet(unit):undefined;
 if(graphics&&!art)return;
 const frame=hardware(parts);
 const undo=art?[finish(panel,art),finish(tail,art,true)]:[];
 shell.add(frame);
 const red=frame.getObjectByName('BP45_Red'),blue=frame.getObjectByName('BP45_Blue');
 const guardGroup=frame.getObjectByName('BP45_BrushGuard'),barGroup=frame.getObjectByName('BP45_RackBar');
 let disposed=false;
 return {update(seconds:number,on:boolean,reducedMotion=false){
  if(disposed)return false;
  if(guardGroup)guardGroup.visible=guardReady();
  if(!(red instanceof Mesh)||!(blue instanceof Mesh)||!barGroup)return false;
  barGroup.visible=rackReady();
  if(!barGroup.visible)on=false;
  const a=reducedMotion ? .5 : .5+.5*Math.cos(3*Math.PI*seconds);
  red.material.emissiveIntensity=on ? .65+3.4*a : 0;blue.material.emissiveIntensity=on ? .65+3.4*(1-a) : 0;
  return !!on&&!reducedMotion;
 },dispose(){
  if(disposed)return;
  disposed=true;frame.removeFromParent();
  frame.traverse(m=>{if(m instanceof Mesh){m.geometry.dispose();m.material.dispose()}});
  undo.forEach(fn=>fn());art?.dispose();
 }};
}
