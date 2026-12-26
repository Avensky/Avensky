// Optional fitted-mesh diagnostic, complementary to (not a replacement for)
// the joint audit. It samples actual visible skinned vertices, not IK targets.
import {Vector3} from "three";
import {scrapeGeometry as g,scrapeState,scrapeTake} from "./scrape-scraps-motion.mjs";
import {hz} from "./joint-check.mjs";

export const scrapeContactLimits={penetration:.0005,contactGap:.0025,footDrift:.001};
export function rimDistance(p){
  const radial=Math.hypot(p.x-g.plate[0],p.z-g.plate[2]);
  return Math.hypot(radial-(g.radius-.003),p.y-g.plate[1])-.003;
}
export function handleDistance(p){
  const radial=Math.hypot(p.y,p.z)-.007,axial=Math.abs(p.x)-.038;
  return Math.min(Math.max(radial,axial),0)+Math.hypot(Math.max(radial,0),Math.max(axial,0));
}
const visible=o=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true;};
function handVertices(root){
  const hands={right:[],left:[]};
  root.traverse(o=>{
    if(!o.isSkinnedMesh||!visible(o))return;
    const {skinIndex,skinWeight}=o.geometry.attributes;
    for(let i=0;i<skinIndex.count;i++){
      let k=0;
      for(let j=1;j<4;j++)if(skinWeight.getComponent(i,j)>skinWeight.getComponent(i,k))k=j;
      const name=o.skeleton.bones[skinIndex.getComponent(i,k)]?.name||"";
      if(/(hand|thumb|index|middle|ring|pinky).*_[rl]$/.test(name))
        hands[name.endsWith("_r")?"right":"left"].push([o,i]);
    }
  });
  if(!hands.left.length||!hands.right.length)throw Error("Scrape contact check needs both visible fitted hands");
  return hands;
}

// Caller owns the reservation and restores its original pose in finally.
// All results are in metres. A positive distance is clearance, not contact.
export function scanScrapeContact({hero,root,rig,scene,ticket,tool}){
  if(!["Dorian","Vesper"].includes(hero)||!ticket||!tool)throw Error("Scrape contact requires a fitted hero and reserved scraper");
  const hands=handVertices(root),p=new Vector3(),local=new Vector3(),sign=hero==="Dorian"?1:-1;
  const metrics={};let firstFeet,frames=0;
  function put(key,value,time,maximum=false){
    if(!Number.isFinite(value))throw Error("Invalid scrape contact measurement: "+key);
    if(!metrics[key]||(maximum?value>metrics[key].value:value<metrics[key].value))metrics[key]={value,time};
  }
  for(let i=0;i<=Math.ceil(scrapeTake.duration*hz);i++){
    const t=Math.min(i/hz,scrapeTake.duration),q=scrapeState(t);
    const pose=rig.seek("scrapeScraps",t,false,scrapeTake);
    if(!ticket.draw(t))throw Error("Scrape reservation interrupted at "+t.toFixed(3)+" s");
    scene.updateMatrixWorld(true);
    if(!firstFeet)firstFeet=pose.feet.map(v=>v.clone());
    put("footDrift",Math.max(...pose.feet.map((v,j)=>v.distanceTo(firstFeet[j]))),t,true);
    for(const [side,vertices] of Object.entries(hands)){
      const active=side==="right"?q.grip===1:q.steady===1;
      let nearest=Infinity,penetration=Infinity;
      for(const [mesh,index] of vertices){
        mesh.getVertexPosition(index,p).applyMatrix4(mesh.matrixWorld);
        local.copy(p);tool.worldToLocal(local);
        p.x*=sign;p.z*=sign;
        // Table-top clearance only where a vertex projects over the table.
        if(p.x>=.24&&p.x<=.88&&Math.abs(p.z)<=.415)
          put(side+"Table",p.y-g.top,t);
        const d=side==="right"?handleDistance(local):rimDistance(p);
        nearest=Math.min(nearest,Math.abs(d));penetration=Math.min(penetration,d);
      }
      // Penetration is relevant during approach and release too. Only
      // require proximity during the intended fully-held phase.
      put(side+"Surface",penetration,t);
      if(active)put(side+"Gap",nearest,t,true);
    }
    frames++;
  }
  if(!metrics.leftGap||!metrics.rightGap)throw Error("No held contact phase was sampled");
  const findings=[];
  for(const [key,metric] of Object.entries(metrics)){
    const limit=key==="footDrift"?scrapeContactLimits.footDrift:key.endsWith("Gap")?scrapeContactLimits.contactGap:-scrapeContactLimits.penetration;
    if((key==="footDrift"||key.endsWith("Gap"))?metric.value>limit:metric.value<limit)findings.push({key,...metric,limit});
  }
  return {hero,hz,frames,unit:"m",vertices:{right:hands.right.length,left:hands.left.length},limits:scrapeContactLimits,metrics,findings};
}
