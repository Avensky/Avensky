import {BoxGeometry,CylinderGeometry,TorusGeometry,Group,Mesh,MeshStandardMaterial} from "three";
import {washDishesState,washGeometry as g} from "./wash-dishes-motion.mjs";
function part(p,n,geometry,color,x,y,z){
  const m=new Mesh(geometry,new MeshStandardMaterial({color,roughness:.63}));m.name=n;m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;p.add(m);return m;
}
const box=(p,n,w,h,d,x,y,z,c)=>part(p,n,new BoxGeometry(w,h,d),c,x,y,z);
export function washDishesRoom(scene,claims=new Map(),kitchenClaims=claims){
  const root=new Group(),station=new Group(),plate=new Group();
  root.name="Wash dishes";station.name="wash station";plate.name="wash plate";root.visible=false;scene.add(root);root.add(station,plate);
  const top=g.top;
  // Open shallow bowl with a removable wash platform flush with counter.
  box(station,"basin base",.58,.045,.54,.56,top-.205,0,0x889798);
  for(const x of [.282,.838])box(station,"basin wall",.035,.20,.54,x,top-.10,0,0xa2aeac);
  for(const z of [-.253,.253])box(station,"basin end",.52,.20,.035,.56,top-.10,z,0xa2aeac);
  box(station,"cabinet",.55,top-.25,.54,.56,(top-.25)/2,0,0x315550);
  // The removable platform spans the bowl on two rails. No unsupported
  // tabletop floating over the opening; the plate foot rests on the rack.
  for(const z of [-.116,.116])box(station,"rack support rail",.57,.016,.023,.56,top-.034,z,0x82918e);
  box(station,"wash rack",.26,.026,.26,.43,top-.013,0,0x99a5a3);
  box(station,"sponge rest",.15,.025,.115,.40,top-.0125,.235,0x737e80);
  part(station,"tap stem",new CylinderGeometry(.015,.015,.278,20),0xbac2c0,.79,top+.139,0);
  box(station,"tap arm",.33,.023,.024,.625,g.tap[1]+.018,0,0xbac2c0);
  part(station,"tap outlet",new CylinderGeometry(.013,.013,.038,20),0xbac2c0,...g.tap);
  plate.position.set(...g.plate);plate.userData.owner="wash rack";
  part(plate,"plate foot",new CylinderGeometry(.074,.069,.018,48),0xe7dfce,0,.009,0);
  part(plate,"ceramic",new CylinderGeometry(g.radius,.074,.010,64),0xe7dfce,0,.023,0);
  part(plate,"rim",new TorusGeometry(g.radius-.003,.003,10,64),0x7d9e97,0,.028,0).rotation.x=Math.PI/2;
  const marks=[[.025,.031],[-.028,.030]].map(([x,z],i)=>part(plate,"food mark "+i,new CylinderGeometry(.012,.012,.0005,20),0xb38456,x,.0283,z));
  const sponge=box(root,"wash sponge",...g.spongeSize,...g.dock,0xd5ad51);
  const water=part(root,"rinse stream",new CylinderGeometry(.005,.009,g.tap[1]-(top+.028),16),0x88bfc5,g.tap[0],(g.tap[1]+top+.028)/2,g.tap[2]);
  water.material.transparent=true;water.material.opacity=.55;water.castShadow=false;
  let active=null,expected,owner;
  function position(t){
    const q=washDishesState(t);sponge.position.set(...q.sponge);expected=sponge.position.clone();owner=q.owner;sponge.userData.owner=owner;
    marks.forEach((m,i)=>{m.visible=q.dirt[i]>0;m.scale.set(q.dirt[i],1,q.dirt[i]);});
    water.visible=q.water>0;water.material.opacity=.55*q.water;return q;
  }
  position(0);
  const fixed=[];for(const o of [station,plate])o.traverse(n=>{if(!marks.includes(n))fixed.push([n,n.parent,n.position.clone(),n.quaternion.clone(),n.scale.clone(),n.children.length]);});
  const intact=()=>root.parent===scene&&root.children.length===4&&root.position.lengthSq()===0&&root.rotation.x===0&&root.rotation.z===0&&root.scale.toArray().every(v=>v===1)
    &&sponge.parent===root&&sponge.visible&&sponge.position.equals(expected)&&sponge.userData.owner===owner&&sponge.rotation.x===0&&sponge.rotation.y===0&&sponge.rotation.z===0&&sponge.scale.toArray().every(v=>v===1)
    &&plate.userData.owner==="wash rack"&&marks.every(m=>m.parent===plate)&&water.parent===root&&fixed.every(([o,p,pos,rot,s,n])=>o.parent===p&&o.visible&&o.position.equals(pos)&&o.quaternion.equals(rot)&&o.scale.equals(s)&&o.children.length===n);
  function reserve(hero,conditions={}){
    if(active||!["Dorian","Vesper"].includes(hero))return null;
    const heading=hero==="Dorian"?0:Math.PI;
    const keys=[...[ "used plate","wash approach" ].map(k=>[claims,k]),...["island","basin","sink","sink drainboard","sponge","tap"].map(k=>[kitchenClaims,k])];
    // Local approach occupies a finite standing footprint in the actor's
    // facing frame. Reject malformed obstacle data rather than opening it.
    const blocked=()=>!Array.isArray(conditions.obstacles??[])||(conditions.obstacles??[]).some(o=>{
      const {x,z,radius}=o??{};
      if(![x,z,radius].every(Number.isFinite)||radius<0)return true;
      return Math.hypot(Math.max(0,Math.abs(x)-.27),Math.max(0,Math.abs(z)-.28))<=radius;
    });
    const available=()=>conditions.available!==false&&conditions.actorAvailable!==false&&!conditions.leftBusy&&!conditions.rightBusy&&!conditions.plateMissing&&!conditions.spongeMissing&&!conditions.tapMissing&&!conditions.sinkMissing&&!conditions.sinkOccupied&&!conditions.routeBlocked&&!conditions.waterUnavailable&&!conditions.plateUnstable&&!conditions.spongeDropped&&!blocked()&&intact();
    if(!available()||keys.some(([map,k])=>map.has(k)))return null;
    root.rotation.y=heading;root.visible=true;position(0);
    const ticket={hero,draw(t){
      if(active!==ticket)return false;
      if(!Number.isFinite(t)||!available()||!root.visible||root.rotation.y!==heading||keys.some(([map,k])=>map.get(k)!==ticket)){ticket.release();return false;}
      position(t);return true;
    },release(){
      if(active!==ticket)return;active=null;for(const [map,k] of keys)if(map.get(k)===ticket)map.delete(k);
      if(intact())position(0);water.visible=false;root.visible=false;
    }};
    active=ticket;for(const [map,k] of keys)map.set(k,ticket);return ticket;
  }
  return {reserve};
}
