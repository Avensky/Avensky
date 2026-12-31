import {CylinderGeometry,DoubleSide,Group,Mesh,MeshStandardMaterial,TorusGeometry} from "three";
import {glassHeroes,glassRadius,glassHeight,glassHome,glassFill,raiseGlassTake,raiseGlassState} from "./raise-glass-motion.mjs";

// Private replay fixture only. No changes to inventory, drink consumption,
// or network authority; each place has one persistent glass and coaster.
export function raiseGlassRoom(scene,cafeTable,claims=new Map()){
  const root=new Group(),table=new Group();root.name="glass invitation setting";root.visible=false;
  scene.add(root);root.add(table);cafeTable(table,false,.79);
  function piece(parent,name,geometry,material,x=0,y=0,z=0){
    const mesh=new Mesh(geometry,new MeshStandardMaterial(material));mesh.name=name;
    mesh.position.set(x,y,z);mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);return mesh;
  }
  const seats=glassHeroes.map((hero,role)=>{
    const [x,,z]=glassHome(role),glass=new Group();
    glass.name=hero+" personal glass";root.add(glass);
    const coaster=piece(root,hero+" coaster",new CylinderGeometry(.064,.064,.007,48),{color:0x78492f,roughness:.78},x,.7935,z);
    const shell=piece(glass,"glass wall",new CylinderGeometry(glassRadius,.037,glassHeight,48,1,true),
      {color:0xc5e6e6,roughness:.16,transparent:true,opacity:.36,depthWrite:false,side:DoubleSide});
    shell.castShadow=false;
    piece(glass,"thick glass base",new CylinderGeometry(.0373,.037,.006,48),{color:0xc5dedb,roughness:.26,transparent:true,opacity:.8},0,-.043,0);
    const rim=piece(glass,"rim",new TorusGeometry(glassRadius-.001,.001,8,48),{color:0xd8eeea,roughness:.18},0,.045,0);
    rim.rotation.x=Math.PI/2;rim.castShadow=false;
    const h=(glassHeight-.008)*glassFill;
    const water=piece(glass,"water",new CylinderGeometry(.039,.035,h,48),{color:0x92cbd0,roughness:.2,transparent:true,opacity:.82},0,-.038+h/2,0);
    water.castShadow=false;
    return {hero,role,glass,coaster,water};
  });
  const fixed=[];
  const snapshot=o=>fixed.push([o,o.parent,o.position.clone(),o.quaternion.clone(),o.scale.clone(),o.visible]);
  table.traverse(snapshot);
  for(const {glass,coaster} of seats){snapshot(coaster);for(const o of glass.children)o.traverse(snapshot);}
  const keys=["table",...glassHeroes.flatMap(h=>["glass:actor:"+h,"glass:item:"+h])];
  const initial=raiseGlassState(0);
  let pending=null,active=null,last=initial;
  function position(q){
    for(const {role,glass} of seats){
      const p=q.people[role];glass.position.set(...p.center.slice(0,3));
      glass.userData.owner=p.owner;glass.userData.fill=p.fill;
    }
    last=q;
  }
  position(initial);
  function intact(){
    return root.parent===scene&&root.position.lengthSq()===0&&root.quaternion.w===1&&root.scale.toArray().every(v=>v===1)&&
      fixed.every(([o,parent,pos,rot,scale,visible])=>o.parent===parent&&o.position.equals(pos)&&o.quaternion.equals(rot)&&o.scale.equals(scale)&&o.visible===visible)&&
      seats.every(({role,glass})=>{
        const p=last.people[role];
        return glass.parent===root&&glass.visible&&glass.position.toArray().every((v,i)=>v===p.center[i])&&
          glass.quaternion.w===1&&glass.scale.toArray().every(v=>v===1)&&glass.userData.owner===p.owner&&glass.userData.fill===p.fill;
      });
  }
  function offer(take,conditions={}){
    if(pending||active)return null;
    const {lead}=raiseGlassTake(take.lead,take.reply),receiver=glassHeroes[1-lead];
    const available=()=>conditions.available!==false&&intact()&&seats.every(({hero,role})=>{
      const c=conditions[hero]??{},side=role?1:-1;
      return c.available!==false&&!c.occupiedSeat&&!c.rightBusy&&!c.leftBusy&&!c.missingGlass&&!c.glassOccupied&&!c.emptyGlass&&
        !conditions.blockedSeats?.has(role)&&!(conditions.obstacles??[]).some(({x,z,radius})=>
          Math.hypot(Math.max(0,Math.abs(x-.33*side)-.24),Math.max(0,Math.abs(z)-.17))<=radius);
    });
    if(!available()||keys.some(k=>claims.has(k)))return null;
    function respond(name,reply){
      if(pending!==invite||name!==receiver)return null;
      pending=null;
      if(!available()||keys.some(k=>claims.has(k)))return null;
      const spec=raiseGlassTake(lead,reply);root.visible=true;position(raiseGlassState(0,spec));
      const ticket={take:spec,draw(t){
        if(active!==ticket)return false;
        if(!available()||!root.visible||keys.some(k=>claims.get(k)!==ticket)){ticket.release();return false;}
        position(raiseGlassState(t,spec));return true;
      },release(){
        if(active!==ticket)return;active=null;
        for(const k of keys)if(claims.get(k)===ticket)claims.delete(k);
        if(intact())position(initial);root.visible=false;
      }};
      active=ticket;for(const k of keys)claims.set(k,ticket);return ticket;
    }
    const invite={accept:name=>respond(name,"accept"),decline:name=>respond(name,"decline"),cancel(){if(pending===invite)pending=null;}};
    pending=invite;return invite;
  }
  return {offer};
}
