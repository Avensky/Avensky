import { BoxGeometry,CylinderGeometry,Group,Mesh,MeshStandardMaterial,TorusGeometry } from "three";
import { placePosition,tablePosition,settingTray,settingTop,setPlacesState } from "./set-places-motion.mjs";

function part(parent,name,geometry,colour,x,y,z){
  const mesh=new Mesh(geometry,new MeshStandardMaterial({color:colour,roughness:.64}));
  mesh.name=name;mesh.position.set(x,y,z);mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
const box=(g,name,w,h,d,x,y,z,colour)=>part(g,name,new BoxGeometry(w,h,d),colour,x,y,z);
const disk=(g,name,r,h,x,y,z,c)=>part(g,name,new CylinderGeometry(r,r,h,64),c,x,y,z);
function setting(root,slot){
  const g=new Group();g.name="setting "+slot;root.add(g);
  const {depth,width,base,lip}=settingTray,wood=0x98633c;
  box(g,"tray",depth,base,width,0,base/2,0,wood);
  for(const side of [-1,1]){
    box(g,"lip",.011,lip,width,side*(depth-.011)/2,lip/2,0,0xc18e5c);
    box(g,"lip",depth-.022,lip,.011,0,lip/2,side*(width-.011)/2,0xc18e5c);
  }
  disk(g,"plate",.095,.015,.012,base+.0075,-.011,0xf4eee2);
  disk(g,"plate well",.079,.003,.012,base+.0165,-.011,0xe2e9df);
  const rim=part(g,"plate rim",new TorusGeometry(.09,.003,12,72),0x3f7770,.012,base+.0175,-.011);
  rim.rotation.x=Math.PI/2;
  box(g,"napkin",.094,.005,.045,.046,base+.003,.123,0x3d7772);
  box(g,"knife handle",.061,.007,.013,-.005,base+.0105,.123,0x595e5c);
  box(g,"knife blade",.063,.003,.017,.057,base+.011,.123,0xa9b8b9);
  box(g,"fork handle",.074,.007,.009,-.002,base+.005,-.131,0x828988);
  box(g,"fork head",.029,.005,.021,.048,base+.006,-.131,0xc2cdcf);
  for(let j=0;j<4;j++)box(g,"tine",.027,.004,.003,.075,base+.006,-.14+j*.006,0xc2cdcf);
  return g;
}
export function setPlacesLayout(scene,take){
  const root=new Group();root.name="set places "+take.places+"/"+take.slot;root.visible=false;scene.add(root);
  const tb=tablePosition(take);
  const top=box(root,"dining table",2*tb.halfWidth,.045,2*tb.halfLength,tb.x,settingTop-.0225,tb.z,0xa36c48);
  for(const x of [-.31,.31])for(const z of [-tb.halfLength+.13,tb.halfLength-.13])
    box(root,"table leg",.056,settingTop-.045,.056,tb.x+x,(settingTop-.045)/2,tb.z+z,0x504239);
  const settings=[],chairs=[];
  for(let i=0;i<take.places;i++){
    const {x,z}=placePosition(take,i),near=i%2===take.slot%2;
    const chair=new Group();chair.name="chair "+i;
    // The active chair is already pulled out. The host doesn't walk
    // through a chair or sit with a setting in their hands.
    chair.position.set(near?(i===take.slot?-.58:-.35):1.46,0,z);
    chair.rotation.y=near?Math.PI:0;
    root.add(chair);chairs.push(chair);
    box(chair,"seat",.456,.08,.488,0,.415,0,0x295553);
    for(const a of [-.17,.19])for(const b of [-.205,.205])
      box(chair,"chair leg",.038,a>0?.945:.359,.033,a,a>0?.4725:.1795,b,0x965837);
    box(chair,"back",.047,.23,.483,.193,.815,0,0x295553);
    const tray=setting(root,i);tray.position.set(x,settingTop,z);tray.rotation.y=near?0:Math.PI;
    tray.visible=i<=take.slot;settings.push(tray);
  }
  const moving=settings[take.slot];
  const draw=time=>{const {tray}=setPlacesState(time);moving.position.set(tray.x,tray.y,tray.z);};
  draw(0);
  const required=[root,top,...root.children.filter(x=>x.name==="table leg"),...chairs,...chairs.flatMap(c=>c.children),...settings.slice(0,take.slot+1),...settings.slice(0,take.slot+1).flatMap(s=>s.children)];
  const anchors=required.map(item=>({item,parent:item.parent,position:item.position.clone(),rotation:item.quaternion.clone()}));
  return {root,settings,top,moving,anchors,draw};
}

// Local preview reservation. The selected dish and its utensils move
// together. Only the staged plate is available; no cloned plate on release.
export function setPlacesRoom(scene,occupied=new Map()){
  const cache=new Map();let active=null;
  function reserve(take,hero,conditions={}){
    if(active||!["Dorian","Vesper"].includes(hero)||![2,4,6].includes(take.places)||!Number.isInteger(take.slot)||take.slot<0||take.slot>=take.places)return null;
    const key=take.places+"/"+take.slot;
    if(!cache.has(key))cache.set(key,setPlacesLayout(scene,take));
    const station=cache.get(key),{root,moving,anchors,draw,settings}=station;
    const keys=["table","place:"+key,"setting:"+key];
    const available=()=>!conditions.leftBusy&&!conditions.rightBusy&&conditions.available!==false&&conditions.seatOccupied!==true&&settings.slice(take.slot+1).every(s=>!s.visible)&&
      !(conditions.obstacles??[]).some(({x,z,radius})=>Math.hypot(Math.max(0,Math.abs(x+.08)-.39),Math.max(0,Math.abs(z)-.38))<=radius)&&
      anchors.every(({item,parent,position,rotation})=>item.parent===parent&&(item===root||item.visible)&&
        (item===moving||item.position.equals(position))&&(item===root||item.quaternion.equals(rotation)));
    if(!available()||!moving.position.equals(anchors.find(a=>a.item===moving).position)||keys.some(key=>occupied.has(key)))return null;
    let expected=moving.position.clone();
    const heading=hero==="Dorian"?0:Math.PI;
    const ticket={draw(time){
      if(active!==ticket)return false;
      if(!available()||root.rotation.y!==heading||!moving.position.equals(expected)||keys.some(key=>occupied.get(key)!==ticket)){
        ticket.release();return false;
      }
      draw(time);expected.copy(moving.position);return true;
    },release(){
      if(active!==ticket)return;
      active=null;
      for(const key of keys)if(occupied.get(key)===ticket)occupied.delete(key);
      root.visible=false;draw(0);
    }};
    active=ticket;for(const key of keys)occupied.set(key,ticket);
    root.rotation.y=heading;root.visible=true;draw(0);expected.copy(moving.position);
    return ticket;
  }
  return {reserve};
}
