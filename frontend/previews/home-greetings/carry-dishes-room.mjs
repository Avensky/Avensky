import {BoxGeometry,CylinderGeometry,TorusGeometry,Group,Mesh,MeshStandardMaterial} from "three";
import {carryDishesTake,carryDishesState,carryGeometry as g} from "./carry-dishes-motion.mjs";
function part(parent,name,geometry,color,x,y,z){
  const m=new Mesh(geometry,new MeshStandardMaterial({color,roughness:.58}));m.name=name;m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m;
}
const box=(p,n,w,h,d,x,y,z,c)=>part(p,n,new BoxGeometry(w,h,d),c,x,y,z);
export function carryDishesRoom(scene,claims=new Map(),kitchenClaims=claims){
  const layouts=new Map();let active=null;
  function layout(side){
    const root=new Group(),counter=new Group(),plate=new Group();
    root.name="carry dishes "+side;root.visible=false;scene.add(root);root.add(counter,plate);
    counter.name="sink station";plate.name="used plate";
    // Separate drainboard from the basin opening; a single used plate
    // rests beside the basin, not on an invisible surface over its hole.
    const w=g.back-g.front,cx=(g.back+g.front)/2;
    box(counter,"collection and drainboard",w,.035,.86,cx,g.top-.0175,side*.31,0x414748);
    box(counter,"cabinet",w-.025,g.top-.035,.86,cx,(g.top-.035)/2,side*.31,0x315550);
    const basinZ=side*g.sinkOffset;
    box(counter,"sink base",w,.045,.49,cx,g.top-.205,basinZ,0x889798);
    for(const x of [g.front+.025,g.back-.025])
      box(counter,"sink side",.05,.20,.49,x,g.top-.10,basinZ,0xa2aeac);
    for(const z of [basinZ-.22,basinZ+.22])
      box(counter,"sink end",w-.10,.20,.05,cx,g.top-.10,z,0xa2aeac);
    box(counter,"under sink cabinet",w-.025,g.top-.25,.49,cx,(g.top-.25)/2,basinZ,0x315550);
    part(counter,"tap stem",new CylinderGeometry(.015,.015,.22,20),0xbac2c0,g.back-.045,g.top+.11,basinZ);
    const tap=part(counter,"tap spout",new CylinderGeometry(.013,.013,.16,20),0xbac2c0,g.back-.115,g.top+.217,basinZ);tap.rotation.z=Math.PI/2;
    part(plate,"plate foot",new CylinderGeometry(.074,.069,.018,48),0xe7dfce,0,.009,0);
    part(plate,"ceramic",new CylinderGeometry(g.radius,.074,.010,64),0xe7dfce,0,.023,0);
    part(plate,"rim",new TorusGeometry(g.radius-.003,.003,10,64),0x7d9e97,0,.028,0).rotation.x=Math.PI/2;
    for(const [x,z,r] of [[-.018,.023,.014],[.027,-.026,.009]])
      part(plate,"sauce mark",new CylinderGeometry(r,r,.0005,20),0xb38456,x,.0283,z);
    const take=carryDishesTake(side),fixed=[];
    for(const node of [counter,plate])node.traverse(o=>{if(o!==plate)fixed.push([o,o.parent,o.position.clone(),o.quaternion.clone(),o.scale.clone(),o.children.length]);});
    const expected=plate.position.clone(),orientation=plate.quaternion.clone(),scale=plate.scale.clone();let owner;
    function position(t){const q=carryDishesState(t,take),p=q.plate;plate.position.set(p.x,p.y,p.z);expected.copy(plate.position);owner=q.owner;plate.userData.owner=owner;return q;}
    position(0);
    const intact=()=>root.parent===scene&&root.children.length===2&&root.position.lengthSq()===0&&root.rotation.x===0&&root.rotation.z===0&&root.scale.toArray().every(v=>v===1)
      &&plate.parent===root&&plate.visible&&plate.children.length===5&&plate.position.equals(expected)&&plate.quaternion.equals(orientation)&&plate.scale.equals(scale)&&plate.userData.owner===owner
      &&fixed.every(([o,p,pos,rot,s,n])=>o.parent===p&&o.visible&&o.position.equals(pos)&&o.quaternion.equals(rot)&&o.scale.equals(s)&&o.children.length===n);
    return {root,position,intact};
  }
  function reserve(take,hero,conditions={}){
    if(active||!["Dorian","Vesper"].includes(hero)||![-1,1].includes(take?.side))return null;
    const side=take.side;
    if(!layouts.has(side))layouts.set(side,layout(side));
    const {root,position,intact}=layouts.get(side),heading=hero==="Dorian"?0:Math.PI;
    const reservations=[
      ...["used plate","collection tray","carry dishes approach"].map(k=>[claims,k]),
      ...["island","basin","sink","sink drainboard"].map(k=>[kitchenClaims,k])
    ];
    // Obstacles are in the actor's local facing frame; test the swept aisle,
    // not just the departure/arrival cells. Invalid obstacle data fail closed.
    const blocked=()=>!(Array.isArray(conditions.obstacles??[]))||(conditions.obstacles??[]).some(obstacle=>{
      const {x,z,radius}=obstacle??{};
      if(![x,z,radius].every(Number.isFinite)||radius<0)return true;
      return Math.hypot(Math.max(0,Math.abs(x)-.27),Math.max(0,-side*z-.28,side*z-g.travel-.28))<=radius;
    });
    const available=()=>conditions.available!==false&&conditions.actorAvailable!==false&&!conditions.leftBusy&&!conditions.rightBusy
      &&!conditions.plateMissing&&!conditions.collectionMissing&&!conditions.sinkMissing&&!conditions.sinkOccupied&&!conditions.drainboardOccupied
      &&!conditions.routeBlocked&&!conditions.plateUnstable&&!conditions.plateDropped&&!blocked()&&intact();
    if(!available()||reservations.some(([map,k])=>map.has(k)))return null;
    root.rotation.y=heading;root.visible=true;position(0);
    const ticket={hero,draw(t){
      if(active!==ticket)return false;
      if(!Number.isFinite(t)||!available()||!root.visible||root.rotation.y!==heading||reservations.some(([map,k])=>map.get(k)!==ticket)){ticket.release();return false;}
      position(t);return true;
    },release(){
      if(active!==ticket)return;active=null;
      for(const [map,k] of reservations)if(map.get(k)===ticket)map.delete(k);
      if(intact())position(0); // no live inventory commit
      root.visible=false;
    }};
    active=ticket;for(const [map,k] of reservations)map.set(k,ticket);return ticket;
  }
  return {reserve};
}
