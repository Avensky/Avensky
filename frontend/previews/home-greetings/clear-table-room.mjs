import {BoxGeometry,CylinderGeometry,TorusGeometry,Group,Mesh,MeshStandardMaterial} from "three";
import {clearTableTake,stackPlatesTake,clearTableState,clearTableTop,dirtyPlateRadius,collectionTray,plateStackPitch} from "./clear-table-motion.mjs";
function part(parent,name,geometry,color,x,y,z){
  const m=new Mesh(geometry,new MeshStandardMaterial({color,roughness:.66}));m.name=name;m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m;
}
const box=(g,n,w,h,d,x,y,z,c)=>part(g,n,new BoxGeometry(w,h,d),c,x,y,z);
export function clearTableRoom(scene,claims=new Map()){
  const layouts=new Map();let active=null;
  function layout(side,stack){
    const root=new Group(),table=new Group(),tray=new Group(),plate=new Group();
    root.name=(stack?"stack plates ":"clear table ")+side;root.visible=false;scene.add(root);root.add(table,tray,plate);
    table.name="dining table";tray.name="collection tray";plate.name="used plate";
    box(table,"top",.64,.04,.83,.56,clearTableTop-.02,0,0x272d2e);
    for(const x of [.28,.84])for(const z of [-.36,.36])box(table,"leg",.045,.75,.045,x,.375,z,0x343839);
    // No chair intersects the actor's standing approach; tray starts empty.
    tray.position.set(.47,clearTableTop,side*.17);
    const {width:w,depth:d,base,lip}=collectionTray;
    box(tray,"tray floor",w,base,d,0,base/2,0,0x35635d);
    for(const s of [-1,1]){
      box(tray,"tray wall",.006,lip,d,s*(w-.006)/2,lip/2,0,0x487d73);
      box(tray,"tray wall",w-.012,lip,.006,0,lip/2,s*(d-.006)/2,0x487d73);
    }
    part(plate,"plate foot",new CylinderGeometry(.074,.069,.018,48),0xe7dfce,0,.009,0);
    part(plate,"ceramic",new CylinderGeometry(dirtyPlateRadius,.074,.010,64),0xe7dfce,0,.023,0);
    part(plate,"rim",new TorusGeometry(dirtyPlateRadius-.003,.003,10,64),0x7d9e97,0,.028,0).rotation.x=Math.PI/2;
    // Two sauce marks are part of the used plate and travel with it.
    for(const [x,z,r] of [[-.018,.023,.014],[.027,-.026,.009]])part(plate,"sauce mark",new CylinderGeometry(r,r,.0005,20),0xb38456,x,.0283,z);
    const bases=[];
    for(let i=0;i<stack;i++){
      const support=new Group();support.name="stack plate "+(i+1);support.userData.owner="collection tray";tray.add(support);
      support.position.y=collectionTray.base+i*plateStackPitch;
      // Each lower plate is a real separate ceramic with its own identity.
      // No loose food between stacked plates; their elevated feet rest on the plate below.
      for(const child of plate.children.slice(0,3))support.add(child.clone());
      bases.push(support);
    }
    const fixed=[];for(const node of [table,tray,plate])node.traverse(o=>{if(o!==plate)fixed.push([o,o.parent,o.position.clone(),o.quaternion.clone(),o.scale.clone(),o.children.length]);});
    const take=stack?stackPlatesTake(side):clearTableTake(side),orientation=plate.quaternion.clone(),scale=plate.scale.clone(),expected=plate.position.clone();
    let owner;
    function position(t){const q=clearTableState(t,take),p=q.plate;plate.position.set(p.x,p.y,p.z);expected.copy(plate.position);owner=q.owner;plate.userData.owner=owner;return q;}
    position(0);
    function intact(){return root.parent===scene&&root.children.length===3&&root.position.lengthSq()===0&&root.rotation.x===0&&root.rotation.z===0&&root.scale.toArray().every(v=>v===1)
      &&plate.parent===root&&plate.visible&&plate.children.length===5&&plate.position.equals(expected)&&plate.quaternion.equals(orientation)&&plate.scale.equals(scale)&&plate.userData.owner===owner
      &&bases.every(b=>b.userData.owner==="collection tray")
      &&fixed.every(([o,p,pos,rot,s,n])=>o.parent===p&&o.visible&&o.position.equals(pos)&&o.quaternion.equals(rot)&&o.scale.equals(s)&&o.children.length===n);}
    return {root,plate,position,intact};
  }
  function reserve(take,hero,conditions={}){
    if(active||!["Dorian","Vesper"].includes(hero)||![-1,1].includes(take.side))return null;
    const stack=take.stack===2?2:0;
    if(take.stack!==undefined&&take.stack!==2)return null;
    const key=take.side+":"+stack;
    if(!layouts.has(key))layouts.set(key,layout(take.side,stack));
    const {root,position,intact}=layouts.get(key),heading=hero==="Dorian"?0:Math.PI;
    const keys=["table","used plate","collection tray","clear table approach",...(stack?["stack plate 1","stack plate 2"]:[])];
    const available=()=>conditions.available!==false&&conditions.actorAvailable!==false&&!conditions.leftBusy&&!conditions.rightBusy&&!conditions.seatOccupied
      &&!conditions.plateMissing&&!conditions.trayMissing&&!conditions.trayOccupied&&!conditions.plateHasLooseFood&&intact()
      &&(!stack||(!conditions.stackMissing&&!conditions.stackUnstable&&!conditions.stackHasLooseFood&&
        (conditions.stackCount===undefined||conditions.stackCount===stack)))
      &&!(conditions.obstacles??[]).some(({x,z,radius})=>Math.hypot(Math.max(0,Math.abs(x)-.29),Math.max(0,Math.abs(z)-.4))<=radius);
    if(!available()||keys.some(k=>claims.has(k)))return null;
    root.rotation.y=heading;root.visible=true;position(0);
    const ticket={hero,draw(t){
      if(active!==ticket)return false;
      if(!Number.isFinite(t)||!available()||!root.visible||root.rotation.y!==heading||keys.some(k=>claims.get(k)!==ticket)){ticket.release();return false;}
      position(t);return true;
    },release(){
      if(active!==ticket)return;active=null;
      for(const k of keys)if(claims.get(k)===ticket)claims.delete(k);
      if(intact())position(0); // local preview rollback, not a live commit
      root.visible=false;
    }};
    active=ticket;for(const k of keys)claims.set(k,ticket);return ticket;
  }
  return {reserve};
}
