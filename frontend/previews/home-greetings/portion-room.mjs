import {CylinderGeometry,Group,Mesh,MeshStandardMaterial,SphereGeometry} from "three";
import {portionState,portionPlate,servingPlate,portionTake} from "./portion-motion.mjs";

// Preview-only claims; no inventory credit or server-owned food is created.
export function portionRoom(scene,cafeTable,claims=new Map()){
  const root=new Group(),table=new Group();root.name="portion setting";root.visible=false;
  scene.add(root);root.add(table);cafeTable(table,false,.79);
  function mesh(parent,name,geo,color,x,y,z){
    const m=new Mesh(geo,new MeshStandardMaterial({color,roughness:.68}));
    m.name=name;m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m;
  }
  function plate(name,[x,y,z],radius){
    const group=new Group();group.name=name;root.add(group);group.position.set(x,0,z);
    mesh(group,"base",new CylinderGeometry(radius*.89,radius*.83,y-.79,48),0xe4dfd1,0,(y+.79)/2,0);
    const edge=mesh(group,"rim",new CylinderGeometry(radius,radius*.89,.012,48,1,true),0xe4dfd1,0,y+.006,0);
    return group;
  }
  const own=plate("personal plate",portionPlate,.106),shared=plate("serving dish",servingPlate,.112);
  const guest=plate("other place",[-.205,.802,.135],.106);
  const food=new Group();food.name="selected portion";root.add(food);
  const roll=mesh(food,"roll",new SphereGeometry(1,32,20),0xbb7739,0,0,0);roll.scale.set(.039,.029,.039);
  const fruit=mesh(food,"fruit",new SphereGeometry(1,32,20),0x9c3020,0,0,0);fruit.scale.set(.035,.035,.035);
  // A second serving stays on the platter; the selected item is never cloned.
  const other=mesh(shared,"remaining portion",new SphereGeometry(1,24,16),0xbb7739,-.045,servingPlate[1]+.028,.04);
  other.scale.set(.033,.028,.033);
  const fixed=[];
  for(const obj of [table,own,shared,guest])obj.traverse(item=>fixed.push([item,item.parent,item.position.clone(),item.quaternion.clone()]));
  const keys=["table","serving dish","selected portion","personal plate","portion seat"];
  let active=null;
  function reserve(take,hero,conditions={}){
    if(!["Dorian","Vesper"].includes(hero)||active)return null;
    const spec=portionTake(take.kind);
    const available=()=>conditions.available!==false&&!conditions.occupiedSeat&&!conditions.rightBusy&&!conditions.leftBusy&&conditions.actorAvailable!==false
      &&!conditions.plateOccupied&&!conditions.emptyServing&&root.parent===scene&&food.parent===root
      &&food.visible&&roll.parent===food&&fruit.parent===food&&root.position.lengthSq()===0&&fixed.every(([o,parent,pos,rot])=>o.parent===parent&&o.visible&&o.position.equals(pos)&&o.quaternion.equals(rot))
      &&!(conditions.obstacles??[]).some(({x,z,radius})=>Math.hypot(Math.max(0,Math.abs(x-.16)-.25),Math.max(0,Math.abs(z+.16)-.17))<=radius);
    if(!available()||keys.some(key=>claims.has(key)))return null;
    root.rotation.y=hero==="Dorian"?Math.PI:0;root.visible=true;roll.visible=spec.kind==="roll";fruit.visible=!roll.visible;
    const position=t=>{const q=portionState(t,spec);food.position.set(...q.center);food.userData.owner=q.owner;return q;};
    position(0);
    const ticket={hero,draw(t){
      if(active!==ticket)return false;
      if(!available()||!root.visible||root.rotation.y!==(hero==="Dorian"?Math.PI:0)||roll.visible!==(spec.kind==="roll")||fruit.visible===roll.visible||keys.some(k=>claims.get(k)!==ticket)){ticket.release();return false;}
      position(t);return true;
    },release(){
      if(active!==ticket)return;
      active=null;
      for(const key of keys)if(claims.get(key)===ticket)claims.delete(key);
      // Reset the review fixture only. In-world interruption needs a
      // server-owned drop/return and hand recovery, not a cloned portion.
      position(0);root.visible=false;
    }};
    active=ticket;for(const key of keys)claims.set(key,ticket);return ticket;
  }
  return {reserve};
}
