// Full fitted post-IK contact; no skeleton proxy counts as mesh clearance.
import {Vector3} from "three";
import {rinseCupTake,rinseCupState,rinseCupGeometry as g} from "./rinse-cup-motion.mjs";
import {carryContactLimits as limits} from "./carry-contact-check.mjs";
import {hz} from "./joint-check.mjs";
const visible=o=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true;};
function capped(a,b,c=-Infinity){return Math.min(Math.max(a,b,c),0)+Math.hypot(Math.max(a,0),Math.max(b,0),Math.max(c,0));}
// The interior is empty, with a ceramic base and annular side plus rounded rim.
export function cupSurfaceDistance(p){
  const r=Math.hypot(p.x,p.z),h=g.height/2,w=g.wall;
  return Math.min(capped(r-g.radius,Math.abs(p.y+h-w/2)-w/2),
    capped(Math.max(r-g.radius,g.radius-w-r),Math.abs(p.y)-h),
    Math.hypot(r-(g.radius-w/2),p.y-h)-w/2);
}
export function cupGripDistance(p,side){
  const r=Math.hypot(p.x,p.z),x=p.x/(r||1);
  if(side==="thumb"?x>=-.45:side==="opposed"?x<=.30:false)return .2;
  return Math.hypot(r-g.radius,Math.max(0,Math.abs(p.y)-(g.height/2-(side==="thumb"?.008:0))));
}
export function scanRinseCupContact({hero,root,rig,scene,ticket,station,cup}){
  if(!["Dorian","Vesper"].includes(hero)||!ticket||!station||!cup)throw Error("Cup contact needs fitted hero and reserved fixture");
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
  if(!hands.left.length||!hands.right.length||!clothing.length)throw Error("Cup contact needs visible fitted hands and clothing");
  const parts=station.children.map(o=>{
    const p=o.geometry?.parameters;
    return o.geometry?.type==="BoxGeometry"?{position:o.position,size:[p.width,p.height,p.depth]}:
      o.geometry?.type==="CylinderGeometry"?{position:o.position,radius:Math.max(p.radiusTop,p.radiusBottom),height:p.height}:null;
  });
  if(parts.some(p=>!p)||!parts.length)throw Error("Incomplete station collider bounds");
  function distance(p){
    let d=Infinity;
    for(const {position,size,radius,height} of parts){
      const x=p.x-position.x,y=p.y-position.y,z=p.z-position.z;
      d=Math.min(d,size?capped(Math.abs(x)-size[0]/2,Math.abs(y)-size[1]/2,Math.abs(z)-size[2]/2):capped(Math.hypot(x,z)-radius,Math.abs(y)-height/2));
    }
    return d;
  }
  const p=new Vector3(),u=new Vector3(),metrics={};let feet,frames=0,gripFrames=0;
  function put(key,value,time,max=false){
    if(!Number.isFinite(value))throw Error("Invalid cup contact measurement: "+key);
    if(!metrics[key]||(max?value>metrics[key].value:value<metrics[key].value))metrics[key]={value,time};
  }
  const shell=cup.children.filter(o=>o.name==="ceramic cup"||o.name==="cup rim");
  if(shell.length!==2)throw Error("Missing cup mesh");
  for(let i=0;i<=Math.ceil(rinseCupTake.duration*hz);i++){
    const t=Math.min(rinseCupTake.duration,i/hz),q=rinseCupState(t),pose=rig.seek("rinseCup",t,false,rinseCupTake);
    if(!ticket.draw(t))throw Error("Cup reservation interrupted at "+t.toFixed(3)+" s");
    scene.updateMatrixWorld(true);
    if(!feet)feet=pose.feet.map(v=>v.clone());
    for(const [j,f] of pose.feet.entries())put("footDrift",f.distanceTo(feet[j]),t,true);
    const c=Math.cos(q.tilt),s=Math.sin(q.tilt);
    function local(p){
      p.x*=sign;p.z*=sign;
      const x=p.x-q.center[0],y=p.y-q.center[1],z=p.z-q.center[2];u.set(x,c*y+s*z,-s*y+c*z);
      return cupSurfaceDistance(u);
    }
    for(const [side,vertices] of Object.entries(hands)){
      let cupMin=Infinity,fixture=Infinity,thumb=.2,opposed=.2,support=.2;
      for(const [mesh,idx,name] of vertices){
        mesh.getVertexPosition(idx,p).applyMatrix4(mesh.matrixWorld);
        cupMin=Math.min(cupMin,local(p));fixture=Math.min(fixture,distance(p));
        if(side==="right"){
          if(name.includes("thumb"))thumb=Math.min(thumb,cupGripDistance(u,"thumb"));
          if(/(index|middle)/.test(name))opposed=Math.min(opposed,cupGripDistance(u,"opposed"));
          if(/(ring|pinky)/.test(name))support=Math.min(support,cupGripDistance(u,"support"));
        }
      }
      put(side+"Cup",cupMin,t);put(side+"Station",fixture,t);
      if(side==="right"&&q.grip===1){put("thumbGap",thumb,t,true);put("opposedGap",opposed,t,true);put("supportGap",support,t,true);gripFrames++;}
    }
    let garment=Infinity,fixture=Infinity;
    for(const [mesh,idx] of clothing){
      mesh.getVertexPosition(idx,p).applyMatrix4(mesh.matrixWorld);
      garment=Math.min(garment,local(p));fixture=Math.min(fixture,distance(p));
    }
    put("clothingCup",garment,t);put("clothingStation",fixture,t);
    let cupStation=Infinity;
    for(const o of shell){
      const a=o.geometry.attributes.position;
      for(let j=0;j<a.count;j++){p.fromBufferAttribute(a,j).applyMatrix4(o.matrixWorld);p.x*=sign;p.z*=sign;cupStation=Math.min(cupStation,distance(p));}
    }
    put("cupStation",cupStation,t);frames++;
  }
  if(!gripFrames||!metrics.footDrift)throw Error("Cup scan missed contact or planting");
  const findings=[];
  for(const [key,m] of Object.entries(metrics)){
    const max=key.endsWith("Gap")||key==="footDrift",limit=key.endsWith("Gap")?limits.contactGap:key==="footDrift"?limits.plantedDrift:-limits.penetration;
    if(max?m.value>limit:m.value<limit)findings.push({key,...m,limit});
  }
  return {hero,hz,frames,gripFrames,unit:"m",vertices:{left:hands.left.length,right:hands.right.length,clothing:clothing.length},limits,metrics,findings};
}
