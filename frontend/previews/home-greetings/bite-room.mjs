import {CylinderGeometry,CircleGeometry,Group,Mesh,MeshStandardMaterial,SphereGeometry} from "three";
import {biteState,bitePlate,biteTake} from "./bite-motion.mjs";

// Review fixture only. The world still owns real food quantities and claims.
export function biteRoom(scene,cafeTable,claims=new Map()){
  const root=new Group(),table=new Group();root.name="bite setting";root.visible=false;
  scene.add(root);root.add(table);cafeTable(table,false,.79);
  function mesh(parent,name,geo,color,x,y,z){
    const m=new Mesh(geo,new MeshStandardMaterial({color,roughness:.68}));m.name=name;
    m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m;
  }
  function plate(name,[x,y,z],radius){
    const group=new Group();group.name=name;root.add(group);group.position.set(x,0,z);
    mesh(group,"base",new CylinderGeometry(radius*.89,radius*.83,y-.79,48),0xe4dfd1,0,(y+.79)/2,0);
    mesh(group,"rim",new CylinderGeometry(radius,radius*.89,.012,48,1,true),0xe4dfd1,0,y+.006,0);
    return group;
  }
  const own=plate("personal plate",bitePlate,.106),guest=plate("other place",[-.205,.802,.135],.106);
  const food=new Group();food.name="bite food";root.add(food);
  // Two geometries represent the same food, not two items. After the bite
  // only the back of the original serving and exposed crumb are visible.
  const foodMeshes={};
  for(const [kind,r,h,color,inside] of [["roll",.039,.029,0xbb7739,0xeace97],["fruit",.035,.035,0x9c3020,0xf2d9a2]]){
    const whole=mesh(food,kind+" whole",new SphereGeometry(1,32,24),color,0,0,0);whole.scale.set(r,h,r);
    const cut=.45,geo=new SphereGeometry(1,40,28),pos=geo.attributes.position;
    for(let i=0;i<pos.count;i++)if(pos.getX(i)>cut)pos.setX(i,cut);
    pos.needsUpdate=true;geo.computeVertexNormals();
    const bitten=new Group();bitten.name=kind+" bitten";food.add(bitten);
    const shell=mesh(bitten,"remaining food",geo,color,0,0,0);shell.scale.set(r,h,r);
    const cap=mesh(bitten,"exposed interior",new CircleGeometry(Math.sqrt(1-cut*cut),40),inside,r*cut+.0001,0,0);
    cap.rotation.y=Math.PI/2;cap.scale.set(r,h,1);
    foodMeshes[kind]={whole,bitten};
  }
  const fixed=[];
  for(const obj of [table,own,guest])obj.traverse(item=>fixed.push([item,item.parent,item.position.clone(),item.quaternion.clone()]));
  const foodParts=[];
  food.traverse(o=>{if(o!==food)foodParts.push([o,o.parent,o.position.clone(),o.quaternion.clone(),o.scale.clone()]);});
  const keys=["table","personal plate","bite food","portion seat"];
  let active=null,last=null;
  function reserve(take,hero,conditions={}){
    if(!["Dorian","Vesper"].includes(hero)||active)return null;
    const spec=biteTake(take.kind),role=hero==="Vesper"?1:0;
    const available=()=>conditions.available!==false&&!conditions.occupiedSeat&&!conditions.rightBusy&&!conditions.leftBusy&&conditions.actorAvailable!==false
      &&!conditions.plateOccupied&&!conditions.emptyPlate&&root.parent===scene&&food.parent===root&&food.visible
      &&foodParts.every(([o,parent,pos,rot,scale])=>o.parent===parent&&(parent===food||o.visible)&&o.position.equals(pos)&&o.quaternion.equals(rot)&&o.scale.equals(scale))&&root.position.lengthSq()===0&&fixed.every(([o,parent,pos,rot])=>o.parent===parent&&o.visible&&o.position.equals(pos)&&o.quaternion.equals(rot))
      &&!(conditions.obstacles??[]).some(({x,z,radius})=>Math.hypot(Math.max(0,Math.abs(x-.33)-.24),Math.max(0,Math.abs(z)-.17))<=radius);
    if(!available()||keys.some(key=>claims.has(key)))return null;
    root.rotation.y=hero==="Dorian"?Math.PI:0;root.visible=true;
    const position=t=>{
      const q=biteState(t,role,spec);food.position.set(...q.center);food.userData.owner=q.owner;food.userData.bitten=q.bitten;
      for(const [kind,{whole,bitten}] of Object.entries(foodMeshes)){whole.visible=spec.kind===kind&&!q.bitten;bitten.visible=spec.kind===kind&&q.bitten;}
      last=q;return q;
    };
    const visible=()=>Object.entries(foodMeshes).every(([kind,{whole,bitten}])=>whole.visible===(spec.kind===kind&&!last.bitten)&&bitten.visible===(spec.kind===kind&&last.bitten));
    position(0);
    const ticket={hero,draw(t){
      if(active!==ticket)return false;
      if(!available()||!visible()||food.position.toArray().some((v,i)=>v!==last.center[i])||food.userData.owner!==last.owner||food.userData.bitten!==last.bitten||!root.visible||root.rotation.y!==(hero==="Dorian"?Math.PI:0)||keys.some(k=>claims.get(k)!==ticket)){ticket.release();return false;}
      position(t);return true;
    },release(){
      if(active!==ticket)return;
      active=null;for(const key of keys)if(claims.get(key)===ticket)claims.delete(key);
      // Reset the private review only; an interrupted world meal needs
      // authoritative return/drop and cannot restore consumed food.
      position(0);root.visible=false;
    }};
    active=ticket;for(const key of keys)claims.set(key,ticket);return ticket;
  }
  return {reserve};
}
