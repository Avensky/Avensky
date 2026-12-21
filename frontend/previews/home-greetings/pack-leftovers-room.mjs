import {BoxGeometry,CylinderGeometry,Group,Mesh,MeshStandardMaterial,SphereGeometry} from "three";
import {servingPlate} from "./portion-motion.mjs";
import {packBox,packLeftoversTake,packLeftoversState} from "./pack-leftovers-motion.mjs";

// Local preview reservation only. One food mesh, one physical resting dish,
// one open box. A future authoritative action must commit the transfer once.
export function packLeftoversRoom(scene,cafeTable,claims=new Map()){
  const root=new Group(),table=new Group();root.name="pack leftovers setting";root.visible=false;scene.add(root);root.add(table);cafeTable(table,false,.79);
  function mesh(parent,name,geometry,color,x,y,z){
    const m=new Mesh(geometry,new MeshStandardMaterial({color,roughness:.68}));m.name=name;m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m;
  }
  const dish=new Group();dish.name="leftover dish";root.add(dish);
  const [x,y,z]=servingPlate;dish.position.set(x,0,z);
  mesh(dish,"base",new CylinderGeometry(.099,.093,y-.79,48),0xe4dfd1,0,(y+.79)/2,0);
  mesh(dish,"rim",new CylinderGeometry(.112,.099,.012,48,1,true),0xe4dfd1,0,y+.006,0);
  const container=new Group();container.name="food box";container.position.set(packBox.x,0,packBox.z);root.add(container);
  const {width:w,depth:d,floor,wallTop}=packBox,h=wallTop-floor,edge=.004;
  mesh(container,"floor",new BoxGeometry(w,floor-.79,d),0x4c8c87,0,(floor+.79)/2,0);
  for(const sign of [-1,1]){
    mesh(container,"side wall "+sign,new BoxGeometry(edge,h,d),0x36716e,sign*(w-edge)/2,(floor+wallTop)/2,0);
    mesh(container,"end wall "+sign,new BoxGeometry(w-2*edge,h,edge),0x36716e,0,(floor+wallTop)/2,sign*(d-edge)/2);
  }
  const food=new Group();food.name="leftover portion";root.add(food);
  const roll=mesh(food,"roll",new SphereGeometry(1,32,20),0xbb7739,0,0,0);roll.scale.set(.039,.029,.039);
  const fruit=mesh(food,"fruit",new SphereGeometry(1,32,20),0x9c3020,0,0,0);fruit.scale.set(.035,.035,.035);
  const fixed=[];for(const obj of [table,dish,container])obj.traverse(o=>fixed.push([o,o.parent,o.position.clone(),o.quaternion.clone(),o.scale.clone(),o.visible,o.children.length]));
  const rootSize=root.children.length,keys=["table","leftover dish","food box","leftover portion","pack seat"];
  let active=null,expected=packLeftoversState(0),expectedKind="roll";
  fruit.visible=false;food.position.set(...expected.center);food.userData.owner=expected.owner;
  const foodIntact=()=>food.parent===root&&food.visible&&roll.parent===food&&fruit.parent===food&&food.children.length===2
    &&food.position.toArray().every((v,i)=>v===expected.center[i])&&food.userData.owner===expected.owner
    &&roll.visible===(expectedKind==="roll")&&fruit.visible!==roll.visible
    &&food.quaternion.w===1&&food.scale.toArray().every(v=>v===1)
    &&roll.scale.equals({x:.039,y:.029,z:.039})&&fruit.scale.equals({x:.035,y:.035,z:.035})
    &&roll.position.lengthSq()===0&&fruit.position.lengthSq()===0;
  function reserve(take,hero,conditions={}){
    if(active||!["Dorian","Vesper"].includes(hero))return null;
    const spec=packLeftoversTake(take.kind),heading=hero==="Dorian"?Math.PI:0;
    const available=()=>conditions.available!==false&&conditions.actorAvailable!==false&&!conditions.occupiedSeat&&!conditions.rightBusy&&!conditions.leftBusy
      &&!conditions.emptyServing&&!conditions.boxOccupied&&!conditions.boxClosed&&!conditions.boxMissing&&!conditions.foodMissing
      &&root.parent===scene&&root.children.length===rootSize&&root.position.lengthSq()===0&&root.scale.toArray().every(v=>v===1)
      &&foodIntact()
      &&fixed.every(([o,p,pos,rot,scale,visible,n])=>o.parent===p&&o.position.equals(pos)&&o.quaternion.equals(rot)&&o.scale.equals(scale)&&o.visible===visible&&o.children.length===n)
      &&!(conditions.obstacles??[]).some(({x,z,radius})=>Math.hypot(Math.max(0,Math.abs(x-.17)-.25),Math.max(0,Math.abs(z+.04)-.30))<=radius);
    if(!available()||keys.some(k=>claims.has(k)))return null;
    root.rotation.y=heading;root.visible=true;expectedKind=spec.kind;roll.visible=spec.kind==="roll";fruit.visible=!roll.visible;
    function position(t){const q=packLeftoversState(t,spec);food.position.set(...q.center);food.userData.owner=q.owner;expected=q;return q;}
    position(0);
    const ticket={hero,draw(t){
      if(active!==ticket)return false;
      if(!Number.isFinite(t)||!available()||!root.visible||root.rotation.y!==heading||roll.visible!==(spec.kind==="roll")||fruit.visible===roll.visible
        ||!food.position.toArray().every((v,i)=>v===expected.center[i])||food.userData.owner!==expected.owner||keys.some(k=>claims.get(k)!==ticket)){ticket.release();return false;}
      position(t);return true;
    },release(){
      if(active!==ticket)return;active=null;
      for(const key of keys)if(claims.get(key)===ticket)claims.delete(key);
      // Preview rollback only; an external moved/deleted prop is not repaired.
      if(foodIntact())position(0);
      root.visible=false;
    }};
    active=ticket;for(const key of keys)claims.set(key,ticket);return ticket;
  }
  return {reserve};
}
