// Actual fitted skin, opposed sponge faces and foot planting, at the same
// 60 Hz as joint-check. Distances in metres; negative means penetration.
import {Vector3} from "three";
import {washDishesTake,washDishesState,washGeometry as g} from "./wash-dishes-motion.mjs";
import {plateSurfaceDistance,carryContactLimits as limits} from "./carry-contact-check.mjs";
import {hz} from "./joint-check.mjs";
const visible=o=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true;};
function capped(a,b,c=-Infinity){return Math.min(Math.max(a,b,c),0)+Math.hypot(Math.max(a,0),Math.max(b,0),Math.max(c,0));}
const [hx,hy,hz2]=g.spongeSize.map(v=>v/2);
export function spongeFaceDistance(p,side){
  if(side!==-1&&side!==1)throw RangeError("Invalid sponge face");
  return Math.hypot(p.x-side*hx,Math.max(0,Math.abs(p.y)-hy),Math.max(0,Math.abs(p.z)-hz2));
}
export function scanWashContact({hero,root,rig,scene,ticket,station}){
  if(!["Dorian","Vesper"].includes(hero)||!ticket||!station)throw Error("Wash contact needs fitted hero and reserved station");
  const hands={left:[],right:[]},clothing=[],sign=hero==="Vesper"?-1:1;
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
  if(!hands.left.length||!hands.right.length||!clothing.length)throw Error("Wash contact needs visible fitted hands and clothing");
  const parts=station.children.map(o=>{
    const g=o.geometry?.parameters;
    return o.geometry?.type==="BoxGeometry"?{position:o.position,size:[g.width,g.height,g.depth]}:
      o.geometry?.type==="CylinderGeometry"?{position:o.position,radius:Math.max(g.radiusTop,g.radiusBottom),height:g.height}:null;
  }).filter(Boolean);
  if(parts.length!==station.children.length||!parts.length)throw Error("Incomplete station collider bounds");
  const p=new Vector3(),local=new Vector3(),metrics={};let initialFeet,frames=0;
  function put(key,value,time,max=false){
    if(!Number.isFinite(value))throw Error("Invalid wash contact measurement "+key);
    if(!metrics[key]||(max?value>metrics[key].value:value<metrics[key].value))metrics[key]={value,time};
  }
  function distance(p){
    let min=Infinity;
    for(const {position,size,radius,height} of parts){
      const x=p.x-position.x,y=p.y-position.y,z=p.z-position.z;
      min=Math.min(min,size?capped(Math.abs(x)-size[0]/2,Math.abs(y)-size[1]/2,Math.abs(z)-size[2]/2):capped(Math.hypot(x,z)-radius,Math.abs(y)-height/2));
    }
    return min;
  }
  const spongeDistance=(p,q)=>capped(Math.abs(p.x-q.sponge[0])-hx,Math.abs(p.y-q.sponge[1])-hy,Math.abs(p.z-q.sponge[2])-hz2);
  for(let i=0;i<=Math.ceil(washDishesTake.duration*hz);i++){
    const t=Math.min(washDishesTake.duration,i/hz),q=washDishesState(t),pose=rig.seek("washDishes",t,false,washDishesTake);
    if(!ticket.draw(t))throw Error("Wash reservation interrupted at "+t.toFixed(3)+" s");
    scene.updateMatrixWorld(true);
    if(!initialFeet)initialFeet=pose.feet.map(v=>v.clone());
    for(const [j,foot] of pose.feet.entries())put("footDrift",foot.distanceTo(initialFeet[j]),t,true);
    for(const [side,vertices] of Object.entries(hands)){
      let plate=Infinity,sponge=Infinity,fixture=Infinity,thumb=Infinity,lower=Infinity,extra=Infinity,middle=Infinity;
      for(const [mesh,idx,name] of vertices){
        mesh.getVertexPosition(idx,p).applyMatrix4(mesh.matrixWorld);p.x*=sign;p.z*=sign;
        local.set(p.x-q.plate[0],p.y-q.plate[1],p.z-q.plate[2]);const d=plateSurfaceDistance(local);
        plate=Math.min(plate,d);
        if(side==="left"){
          if(name.includes("thumb")&&local.y>=.028)thumb=Math.min(thumb,Math.abs(d));
          if(/(index|middle|ring|pinky)/.test(name)&&local.y<.028)lower=Math.min(lower,Math.abs(d));
        }
        sponge=Math.min(sponge,spongeDistance(p,q));
        local.set(p.x-q.sponge[0],p.y-q.sponge[1],p.z-q.sponge[2]);
        if(side==="right"){
          // A pair of contacts on the TOP of a sponge is not a grip.
          // Require thumb on the near face, middle on its far face,
          // and another finger supporting the sponge.
          if(name.includes("thumb"))thumb=Math.min(thumb,spongeFaceDistance(local,-1));
          if(/(index|ring|pinky)/.test(name))extra=Math.min(extra,Math.abs(spongeDistance(p,q)));
          if(name.includes("middle"))middle=Math.min(middle,spongeFaceDistance(local,1));
        }
        fixture=Math.min(fixture,distance(p));
      }
      put(side+"Plate",plate,t);put(side+"Sponge",sponge,t);put(side+"Station",fixture,t);
      if(side==="left"&&q.steady===1){put("leftThumbGap",Math.min(thumb,.2),t,true);put("leftLowerGap",Math.min(lower,.2),t,true);}
      if(side==="right"&&q.grip===1){put("rightThumbGap",Math.min(thumb,.2),t,true);put("rightSupportGap",Math.min(extra,.2),t,true);put("rightMiddleGap",Math.min(middle,.2),t,true);}
    }
    let fixture=Infinity,plate=Infinity,sponge=Infinity;
    for(const [mesh,idx] of clothing){
      mesh.getVertexPosition(idx,p).applyMatrix4(mesh.matrixWorld);p.x*=sign;p.z*=sign;
      fixture=Math.min(fixture,distance(p));sponge=Math.min(sponge,spongeDistance(p,q));
      local.set(p.x-q.plate[0],p.y-q.plate[1],p.z-q.plate[2]);plate=Math.min(plate,plateSurfaceDistance(local));
    }
    put("clothingStation",fixture,t);put("clothingPlate",plate,t);put("clothingSponge",sponge,t);frames++;
  }
  if(!metrics.leftThumbGap||!metrics.rightThumbGap||!metrics.rightMiddleGap||!metrics.footDrift)throw Error("Wash scan missed contact or planting");
  const findings=[];
  for(const [key,metric] of Object.entries(metrics)){
    const max=key.endsWith("Gap")||key==="footDrift",limit=key.endsWith("Gap")?limits.contactGap:key==="footDrift"?limits.plantedDrift:-limits.penetration;
    if(max?metric.value>limit:metric.value<limit)findings.push({key,...metric,limit});
  }
  return {hero,hz,frames,unit:"m",vertices:{left:hands.left.length,right:hands.right.length,clothing:clothing.length},limits,metrics,findings};
}
