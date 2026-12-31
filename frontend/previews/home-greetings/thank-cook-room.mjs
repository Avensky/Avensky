import {CylinderGeometry,DoubleSide,Group,Mesh,MeshStandardMaterial} from "three";
import {portionPlate} from "./portion-motion.mjs";
import {thankCookHeroes,thankCookTake} from "./thank-cook-motion.mjs";

// Private conversation fixture: no plate, serving or inventory changes.
// A ticket only owns the local preview and cannot grant relationship credit.
export function thankCookRoom(scene,cafeTable,claims=new Map()){
  const root=new Group(),table=new Group();
  root.name="thank cook setting";root.visible=false;scene.add(root);root.add(table);
  cafeTable(table,false,.79);
  const plates=thankCookHeroes.map((hero,role)=>{
    const sign=role?1:-1,[x,y,z]=portionPlate,p=new Group();
    p.name=hero+" empty plate";p.position.set(sign*x,0,sign*z);p.userData.owner=hero;root.add(p);
    for(const [name,geo,h] of [["base",new CylinderGeometry(.094,.088,y-.79,48),(y+.79)/2],
       ["rim",new CylinderGeometry(.106,.094,.002,48,1,true),y+.001]]){
      const m=new Mesh(geo,new MeshStandardMaterial({color:0xe4dfd1,roughness:.68,side:DoubleSide}));
      m.name=name;m.position.y=h;m.castShadow=m.receiveShadow=true;p.add(m);
    }
    return p;
  });
  const fixed=[];
  for(const o of [table,...plates])o.traverse(x=>fixed.push([x,x.parent,x.position.clone(),x.quaternion.clone(),x.scale.clone(),x.visible,x.children.length]));
  const keys=["table",...thankCookHeroes.map(h=>"thankCook:actor:"+h)];
  const size=root.children.length;
  let pending=null,active=null;
  function intact(){
    return root.parent===scene&&root.children.length===size&&root.position.lengthSq()===0&&root.quaternion.w===1&&root.scale.toArray().every(v=>v===1)
      &&fixed.every(([o,parent,pos,rot,scale,visible,n])=>o.parent===parent&&o.position.equals(pos)&&o.quaternion.equals(rot)&&o.scale.equals(scale)&&o.visible===visible&&o.children.length===n)
      &&plates.every((p,r)=>p.userData.owner===thankCookHeroes[r]);
  }
  function offer(take,conditions={}){
    if(pending||active)return null;
    const {sender}=thankCookTake(take.sender,take.reply),cook=thankCookHeroes[1-sender];
    const available=()=>conditions.available!==false&&conditions.mealFinished!==false&&intact()
      &&thankCookHeroes.every((hero,role)=>{
        const c=conditions[hero]??{},side=role?1:-1;
        return c.available!==false&&!c.occupiedSeat&&!c.rightBusy&&!c.leftBusy&&!c.plateOccupied&&!c.missingPlate&&!conditions.blockedSeats?.has(role)
          &&!(conditions.obstacles??[]).some(({x,z,radius})=>Math.hypot(Math.max(0,Math.abs(x-.33*side)-.24),Math.max(0,Math.abs(z)-.24))<=radius);
      });
    if(!available()||keys.some(k=>claims.has(k)))return null;
    function respond(name,reply){
      if(pending!==invite||name!==cook)return null;
      pending=null;
      if(!available()||keys.some(k=>claims.has(k)))return null;
      const spec=thankCookTake(sender,reply);root.visible=true;
      const ticket={take:spec,draw(t){
        if(active!==ticket)return false;
        if(!Number.isFinite(t)||!root.visible||!available()||keys.some(k=>claims.get(k)!==ticket)){ticket.release();return false;}
        return true;
      },release(){
        if(active!==ticket)return;active=null;
        for(const k of keys)if(claims.get(k)===ticket)claims.delete(k);
        root.visible=false;
      }};
      active=ticket;for(const k of keys)claims.set(k,ticket);return ticket;
    }
    const invite={accept:name=>respond(name,"accept"),decline:name=>respond(name,"decline"),cancel(){if(pending===invite)pending=null;}};
    pending=invite;return invite;
  }
  return {offer};
}
