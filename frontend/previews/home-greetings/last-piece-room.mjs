import {CylinderGeometry,DoubleSide,Group,Mesh,MeshStandardMaterial,SphereGeometry} from "three";
import {portionPlate,servingPlate} from "./portion-motion.mjs";
import {lastPieceHeroes,lastPieceTake,lastPieceState} from "./last-piece-motion.mjs";

// One item, three support/owner states. The fixture and its claims remain
// private; the world server must authorize actual inventory or consumption.
export function lastPieceRoom(scene,cafeTable,claims=new Map()){
  const root=new Group(),table=new Group();root.name="last piece setting";root.visible=false;
  scene.add(root);root.add(table);cafeTable(table,false,.79);
  const mesh=(parent,name,geometry,color,x,y,z)=>{
    const m=new Mesh(geometry,new MeshStandardMaterial({color,roughness:.68}));
    m.name=name;m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m;
  };
  function plate(name,[x,y,z],radius){
    const p=new Group();p.name=name;p.position.set(x,0,z);root.add(p);
    mesh(p,"base",new CylinderGeometry(radius*.89,radius*.83,y-.79,48),0xe4dfd1,0,(y+.79)/2,0);
    mesh(p,"rim",new CylinderGeometry(radius,radius*.89,.002,48,1,true),0xe4dfd1,0,y+.001,0).material.side=DoubleSide;
    return p;
  }
  const own=plate("recipient plate",portionPlate,.106),shared=plate("serving dish",servingPlate,.112);
  const other=plate("sender plate",[-portionPlate[0],portionPlate[1],-portionPlate[2]],.106);
  const food=mesh(root,"last bread roll",new SphereGeometry(1,32,24),0xbb7739,0,0,0);
  food.scale.set(.039,.029,.039);
  const fixed=[];
  function snapshot(o){fixed.push([o,o.parent,o.position.clone(),o.quaternion.clone(),o.scale.clone(),o.visible,o.children.length]);}
  for(const o of [table,own,shared,other])o.traverse(snapshot);
  const shape=food.scale.clone(),rotation=food.quaternion.clone(),size=root.children.length;
  const keys=["table","serving dish","selected portion","personal plate","portion seat",...lastPieceHeroes.map(h=>"lastPiece:actor:"+h)];
  let pending=null,active=null,last=lastPieceState(0),heading=0;
  function position(q){
    food.position.set(...q.food.center);food.userData.owner=q.owner;food.userData.count=q.count;last=q;
  }
  position(last);
  function intact(){
    return root.parent===scene&&root.children.length===size&&root.position.lengthSq()===0&&root.rotation.x===0&&root.rotation.y===heading&&root.rotation.z===0&&root.scale.toArray().every(v=>v===1)
      &&fixed.every(([o,parent,pos,rot,scale,visible,n])=>o.parent===parent&&o.position.equals(pos)&&o.quaternion.equals(rot)&&o.scale.equals(scale)&&o.visible===visible&&o.children.length===n)
      &&food.parent===root&&food.visible&&food.scale.equals(shape)&&food.quaternion.equals(rotation)&&food.children.length===0
      &&food.position.toArray().every((v,i)=>v===last.food.center[i])&&food.userData.owner===last.owner&&food.userData.count===1;
  }
  function offer(take,conditions={}){
    if(pending||active)return null;
    const {sender}=lastPieceTake(take.sender,take.reply),receiver=lastPieceHeroes[1-sender];
    const available=()=>conditions.available!==false&&(conditions.lastPieceCount??1)===1&&intact()
      &&lastPieceHeroes.every((hero,role)=>{
        const c=conditions[hero]??{},side=role?1:-1;
        return c.available!==false&&!c.occupiedSeat&&!c.rightBusy&&!c.leftBusy&&!(hero===receiver&&c.plateOccupied)&&!conditions.blockedSeats?.has(role)
          &&!(conditions.obstacles??[]).some(({x,z,radius})=>Math.hypot(Math.max(0,Math.abs(x-.33*side)-.24),Math.max(0,Math.abs(z)-.24))<=radius);
      });
    if(!available()||keys.some(k=>claims.has(k)))return null;
    function respond(name,reply){
      if(pending!==invite||name!==receiver)return null;
      pending=null;
      if(!available()||keys.some(k=>claims.has(k)))return null;
      const spec=lastPieceTake(sender,reply);
      heading=sender===1?Math.PI:0;root.rotation.y=heading;root.visible=true;position(lastPieceState(0,spec));
      const ticket={take:spec,draw(t){
        if(active!==ticket)return false;
        if(!root.visible||!available()||keys.some(k=>claims.get(k)!==ticket)){ticket.release();return false;}
        position(lastPieceState(t,spec));return true;
      },release(){
        if(active!==ticket)return;active=null;
        for(const k of keys)if(claims.get(k)===ticket)claims.delete(k);
        // Only restore a still-intact review fixture, never external state.
        if(intact())position(lastPieceState(0,spec));
        root.visible=false;
      }};
      active=ticket;for(const k of keys)claims.set(k,ticket);return ticket;
    }
    const invite={accept:name=>respond(name,"accept"),decline:name=>respond(name,"decline"),cancel(){if(pending===invite)pending=null;}};
    pending=invite;return invite;
  }
  return {offer};
}
