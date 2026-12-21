import { BoxGeometry, CylinderGeometry, Group, SphereGeometry } from "three";
import { prepStation, reservePrep } from "./prep-station.mjs";
import { ovenGeometry, ovenState, ovenTake } from "./oven-motion.mjs";
import { carrier, hotDishState } from "./hot-dish-motion.mjs";

function ovenShell(scene){
  const {root,box,part}=prepStation(scene,null);
  const {closed,y,front}=ovenGeometry;
  const mouth=closed+front,mid=mouth+.21;
  const enamel=0x294c50,steel=0x848b91,dark=0x222b30,brass=0xdfad65;
  box("oven",mid,y-.198,0,.42,.068,.62,enamel);
  box("roof",mid,y+.197,0,.42,.066,.62,enamel);
  box("back",mouth+.402,y,0,.036,.328,.62,dark);
  for(let i=-5;i<=5;i++){
    box("vent",mid+i*.024,y+.23,0,.008,.001,.33,dark);
  }
  for(const side of [-1,1]){
    const dial=part(root,"dial",new CylinderGeometry(.023,.023,.015,32),brass,
      mouth-.007,y+.196,side*.236);
    dial.rotation.z=Math.PI/2;
    box("mark",mouth-.015,y+.204,side*.236,.002,.012,.003,dark);
    for(let i=0;i<6;i++)box("side vent",mid+.081+i*.017,y+.087,side*.31,.007,.088,.002,dark);
    box("shell",mid,y,side*.29,.42,.328,.04,enamel);
  }
  return {root,part,box,mouth,dark,enamel,brass,steel};
}

function casserole(parent,part,x,y,checking){
  // The rolls stay with the dish, including during reverse scrubbing.
  const dish=new Group();
  dish.name="dish";
  dish.position.set(x,y,0);
  parent.add(dish);
  const ceramic=0xb94f35;
  part(dish,"base",new BoxGeometry(.209,.01,.32),ceramic,0,.005,0);
  for(const side of [-1,1]){
    part(dish,"rim",new BoxGeometry(.009,.045,.32),ceramic,side*.1,.0325,0);
    part(dish,"end",new BoxGeometry(.191,.045,.009),ceramic,0,.0325,side*.1555);
    part(dish,"ear",new BoxGeometry(.08,.012,.032),ceramic,0,.048,side*.176);
  }
  const bun=new SphereGeometry(.045,24,16);
  const scoreShape=new SphereGeometry(.004,12,8),rolls=[];
  for(const row of [-1,1])for(const col of [-1,0,1]){
    const roll=part(dish,"roll",bun,checking?0xb96829:0xe7af61,row*.047,.045,col*.099);
    roll.scale.y=.78;
    roll.material.emissive.setHex(0xff9b42);
    for(const stripe of [-1,1]){
      const score=part(dish,"score",scoreShape,0xffdf95,
        row*.047+stripe*.011,.077,col*.099);
      score.scale.set(1,.64,4.5);
    }
    rolls.push(roll);
  }
  return {dish,rolls};
}

// A countertop drawer oven with a preloaded casserole on telescoping rails.
// The insulated handles, window and rack travel as a single unit.
export function ovenRoom(scene,occupied=new Map(),checking=false){
  const {root,part,box,mouth,dark,enamel,brass,steel}=ovenShell(scene);
  const {closed,y,z,front,rack}=ovenGeometry;
  const drawer=new Group();
  drawer.name="drawer";
  root.add(drawer);
  const block=(name,x,h,d,w,b,l,color)=>part(drawer,name,new BoxGeometry(w,b,l),color,x,h,d);
  block("rack",front+.172,rack-.006,0,.344,.012,.498,steel);
  const pane=block("window",front-.011,y,0,.008,.22,.348,0x432b1e);
  pane.material.transparent=true;
  pane.material.opacity=.23;
  pane.material.depthWrite=false;
  pane.castShadow=false;
  const status=block("indicator",front-.024,y+.137,0,.005,.008,.076,dark);
  status.material.emissive.setHex(0xff9c37);
  const grip=new CylinderGeometry(.033,.033,.164,40);
  for(const side of [-1,1]){
    box("rail",mouth+.185,rack-.033,side*.237,.37,.018,.066,dark);
    block("runner",front+.172,rack-.018,side*.237,.344,.012,.024,steel);
    block("fascia",front-.011,y,side*.242,.022,.22,.136,enamel);
    block("trim",front-.011,y+side*.137,0,.022,.054,.62,enamel);
    part(drawer,side>0?"right grip":"left grip",grip,dark,0,y,side*z);
    for(const end of [-1,1]){
      block("mount",.042,y+end*.082,side*z,.1,.018,.024,brass);
    }
  }
  const {dish,rolls}=casserole(drawer,part,front+.14,rack,checking);
  const anchor=drawer.position.clone(),required=[];
  root.traverse(item=>required.push({item,parent:item.parent,
    anchor:item===drawer?anchor:item.position.clone()}));
  function draw(t){
    const q=ovenState(checking?ovenTake.duration:t);
    drawer.position.set(q.x,0,0);
    anchor.copy(drawer.position);
    status.material.emissiveIntensity=q.light;
    for(const roll of rolls)roll.material.emissiveIntensity=.09+.38*q.light;
  }
  draw(0);
  // Extend the usual approach test through the full depth of the rack.
  const aligned=[drawer,dish,...drawer.children,...root.children.filter(o=>o.name==="rail")];
  const clearPath=obstacles=>aligned.every(o=>o.quaternion.w===1) &&
    !obstacles.some(({x,z,radius})=>
    Math.hypot(Math.max(0,ovenGeometry.open-x,x-closed-front-.344),
      Math.max(0,Math.abs(z)-.31))<=radius);
  return reservePrep(root,occupied,["drawer","rack","dish","left grip","right grip"],
    required,draw,"oven",clearPath);
}

// Open oven insert. Only the carrier moves, leaving the hot rack behind.
export function hotDishRoom(scene,occupied=new Map()){
  const {root,part,box,mouth,steel,dark}=ovenShell(scene);
  const {rack}=ovenGeometry;
  const {start,end,trivet,lip,offset,depth}=carrier;
  const back=mouth+.34;
  box("rack",(lip+back)/2,rack-.006,0,back-lip,.012,.498,steel);
  box("trivet",end+offset,trivet-.0225,0,.224,.045,.40,0xac7240);
  const tray=new Group();
  tray.name="carrier";
  root.add(tray);
  const front=offset-depth/2;
  part(tray,"tray",new BoxGeometry(depth,.009,.43),steel,offset,.0045,0);
  const dish=new Group();
  dish.name="dish";
  tray.add(dish);
  for(const side of [-1,1]){
    box("rail",mouth+.17,rack-.021,side*.237,.34,.018,.066,dark);
    part(dish,"rim",new BoxGeometry(depth,.046,.009),steel,offset,.032,side*.21);
    part(dish,"rim",new BoxGeometry(.009,.046,.412),steel,offset+side*.121,.032,0);
    // The stamped front flange is part of a normal baking sheet.
    part(dish,side>0?"right edge":"left edge",new BoxGeometry(.038,.006,.204),steel,
      front-.018,.047,side*.102);
  }
  const rollShape=new SphereGeometry(.045,24,16);
  for(const row of [-1,1])for(const col of [-1,0,1]){
    const roll=part(dish,"roll",rollShape,0xb96829,offset+row*.047+.013,.044,col*.099);
    roll.scale.y=.78;
    for(const stripe of [-1,1]){
      const score=part(dish,"score",new SphereGeometry(.004,12,8),0xffdf95,
        offset+row*.047+.013+stripe*.011,.077,col*.099);
      score.scale.set(1,.64,4.5);
    }
  }
  const anchor=tray.position.clone(),required=[];
  root.traverse(item=>required.push({item,parent:item.parent,
    anchor:item===tray?anchor:item.position.clone()}));
  function draw(t){
    const q=hotDishState(t);
    tray.position.set(q.x,q.bottom,0);
    anchor.copy(tray.position);
  }
  draw(0);
  const aligned=required.filter(({item})=>item!==root && item.name!=="dial").map(({item})=>item);
  const clearPath=obstacles=>aligned.every(o=>o.quaternion.w===1) &&
    !obstacles.some(({x,z,radius})=>Math.hypot(Math.max(0,end-.033-x,x-start-offset-depth/2),
      Math.max(0,Math.abs(z)-.25))<=radius);
  const station=reservePrep(root,occupied,["rack","carrier","dish","left edge","right edge","trivet","oven mitts"],
    required,draw,"oven",clearPath);
  return {reserve(hero,options={}){
    if(options.mittsAvailable===false)return null;
    return station.reserve(hero,options);
  }};
}
