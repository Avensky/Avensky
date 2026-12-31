// Complement the unchanged joint limits with actual skin/prop and planted
// foot measurements. All distances are metres; positive means clearance.
import {Vector3} from "three";
import {carryDishesState,carryGeometry as g} from "./carry-dishes-motion.mjs";
import {hz} from "./joint-check.mjs";
export const carryContactLimits={penetration:.0005,contactGap:.0025,footError:.001,plantedDrift:.001};
const visible=o=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true;};
function segmentDistance(px,py,ax,ay,bx,by){
  const dx=bx-ax,dy=by-ay,k=Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy)));
  return Math.hypot(px-ax-k*dx,py-ay-k*dy);
}
// A capped, tapered cylinder's radial cross-section. The radius=0 side
// is the axis, not an exposed surface.
function tapered(r,y,y0,y1,r0,r1){
  const d=Math.min(segmentDistance(r,y,0,y0,r0,y0),segmentDistance(r,y,r0,y0,r1,y1),
    segmentDistance(r,y,r1,y1,0,y1));
  const inside=y>=y0&&y<=y1&&r<=r0+(r1-r0)*(y-y0)/(y1-y0);
  return inside?-d:d;
}
export function plateSurfaceDistance(p){
  const r=Math.hypot(p.x,p.z),y=p.y;
  return Math.min(tapered(r,y,0,.018,.069,.074),tapered(r,y,.018,.028,.074,g.radius),
    Math.hypot(r-(g.radius-.003),y-.028)-.003);
}
function boxDistance(p,b){
  const a=Math.abs(p.x-b.x)-b.w/2,d=Math.abs(p.y-b.y)-b.h/2,c=Math.abs(p.z-b.z)-b.d/2;
  return Math.min(Math.max(a,d,c),0)+Math.hypot(Math.max(a,0),Math.max(d,0),Math.max(c,0));
}
export function scanCarryContact({hero,take,root,rig,scene,ticket,plate}){
  if(!["Dorian","Vesper"].includes(hero)||![-1,1].includes(take?.side)||!ticket||!plate)throw Error("Carry contact needs a fitted hero and reserved plate");
  const hands={left:[],right:[]},clothing=[],role=hero==="Dorian"?0:1,sign=role?-1:1;
  root.traverse(o=>{
    if(!o.isSkinnedMesh||!visible(o))return;
    const {skinIndex,skinWeight}=o.geometry.attributes;
    for(let i=0;i<skinIndex.count;i++){
      let k=0;for(let j=1;j<4;j++)if(skinWeight.getComponent(i,j)>skinWeight.getComponent(i,k))k=j;
      const name=o.skeleton.bones[skinIndex.getComponent(i,k)]?.name||"";
      if(/(hand|thumb|index|middle|ring|pinky).*_[rl]$/.test(name))hands[name.endsWith("_r")?"right":"left"].push([o,i,name]);
      else if(/(pants|jeans|corset|shirt|jacket|shoe|boot)/i.test(o.name))clothing.push([o,i]);
    }
  });
  if(!hands.left.length||!hands.right.length||!clothing.length)throw Error("Carry contact needs visible fitted hands and clothing");
  const station=plate.parent.getObjectByName("sink station");
  if(!station)throw Error("Missing sink station");
  const boxes=station.children.filter(o=>o.geometry?.type==="BoxGeometry").map(o=>{
    const {width:w,height:h,depth:d}=o.geometry.parameters;
    return {x:o.position.x,y:o.position.y,z:o.position.z,w,h,d};
  });
  if(!boxes.length)throw Error("Missing station collider bounds");
  const p=new Vector3(),local=new Vector3(),metrics={};let firstFeet,previous,frames=0;
  function put(key,value,time,max=false){
    if(!Number.isFinite(value))throw Error("Invalid carry contact measurement: "+key);
    if(!metrics[key]||(max?value>metrics[key].value:value<metrics[key].value))metrics[key]={value,time};
  }
  for(let i=0;i<=Math.ceil(take.duration*hz);i++){
    const t=Math.min(take.duration,i/hz),q=carryDishesState(t,take),pose=rig.seek("carryDishes",t,false,take);
    if(!ticket.draw(t))throw Error("Carry reservation interrupted at "+t.toFixed(3)+" s");
    scene.updateMatrixWorld(true);
    if(!firstFeet)firstFeet=pose.feet.map(v=>v.clone());
    for(const [j,foot] of pose.feet.entries()){
      const [,y,z]=q.feet[j],goal=firstFeet[j].clone().add(new Vector3(0,y,sign*z));
      put("footError",foot.distanceTo(goal),t,true);
      if(previous&&y===0&&previous.q.feet[j][1]===0)put("plantedDrift",foot.distanceTo(previous.feet[j]),t,true);
    }
    previous={q,feet:pose.feet.map(v=>v.clone())};
    for(const [side,vertices] of Object.entries(hands)){
      let nearest=Infinity,penetration=Infinity,stationDistance=Infinity,thumb=Infinity,under=Infinity;
      for(const [mesh,index,name] of vertices){
        mesh.getVertexPosition(index,p).applyMatrix4(mesh.matrixWorld);
        local.set(sign*p.x-q.plate.x,p.y-q.plate.y,sign*p.z-q.plate.z);
        const d=plateSurfaceDistance(local);nearest=Math.min(nearest,Math.abs(d));penetration=Math.min(penetration,d);
        // A close wrist or lone thumb isn't evidence that the disc is
        // supported. Require opposing upper-thumb and lower-finger contact.
        if(name.includes("thumb")&&local.y>=.028)thumb=Math.min(thumb,Math.abs(d));
        if(/(index|middle|ring|pinky)/.test(name)&&local.y<.028)under=Math.min(under,Math.abs(d));
        p.x*=sign;p.z*=sign;
        for(const box of boxes)stationDistance=Math.min(stationDistance,boxDistance(p,box));
      }
      put(side+"Surface",penetration,t);put(side+"Station",stationDistance,t);
      if(q[side].grip===1){
        put(side+"Gap",nearest,t,true);
        // Finite sentinel means a missing opposing surface is a flag, not
        // a false pass or a runtime failure.
        put(side+"ThumbGap",Math.min(thumb,.2),t,true);
        put(side+"UnderGap",Math.min(under,.2),t,true);
      }
    }
    let clearance=Infinity,plateClearance=Infinity;
    for(const [mesh,index] of clothing){
      mesh.getVertexPosition(index,p).applyMatrix4(mesh.matrixWorld);p.x*=sign;p.z*=sign;
      for(const box of boxes)clearance=Math.min(clearance,boxDistance(p,box));
      local.set(p.x-q.plate.x,p.y-q.plate.y,p.z-q.plate.z);
      plateClearance=Math.min(plateClearance,plateSurfaceDistance(local));
    }
    put("clothingStation",clearance,t);put("clothingPlate",plateClearance,t);
    frames++;
  }
  if(!metrics.leftGap||!metrics.rightGap||!metrics.plantedDrift)throw Error("Carry scan misses a grip or planted frame");
  const findings=[];
  for(const [key,metric] of Object.entries(metrics)){
    const max=key.endsWith("Gap")||key==="footError"||key==="plantedDrift";
    const limit=key.endsWith("Gap")?carryContactLimits.contactGap:carryContactLimits[key]??-carryContactLimits.penetration;
    if(max?metric.value>limit:metric.value<limit)findings.push({key,...metric,limit});
  }
  return {hero,side:take.side,hz,frames,unit:"m",vertices:{left:hands.left.length,right:hands.right.length,clothing:clothing.length},
    limits:carryContactLimits,metrics,findings};
}
