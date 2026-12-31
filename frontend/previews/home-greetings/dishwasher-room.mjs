import {BoxGeometry,CylinderGeometry,Group,LatheGeometry,Mesh,MeshStandardMaterial,TorusGeometry,Vector2} from "three";
import {dishwasherState,dishwasherUnloadState,dishwasherGeometry as g} from "./dishwasher-motion.mjs";
const piece=(parent,n,geometry,color,x=0,y=0,z=0)=>{
  const m=new Mesh(geometry,new MeshStandardMaterial({color,roughness:.52}));m.name=n;m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m;
};
const box=(p,n,w,h,d,x,y,z,c)=>piece(p,n,new BoxGeometry(w,h,d),c,x,y,z);
export function dishwasherRoom(scene,claims=new Map(),kitchenClaims=claims,mode="load"){
  if(!["load","unload"].includes(mode))throw Error("Unknown dishwasher preview mode");
  const unloading=mode==="unload",state=unloading?dishwasherUnloadState:dishwasherState;
  const root=new Group(),station=new Group(),cup=new Group();
  root.name=unloading?"Unload dishwasher":"Load dishwasher";station.name=unloading?"unload dishwasher station":"dishwasher station";cup.name=unloading?"dishwasher clean cup":"dishwasher used cup";
  root.visible=false;scene.add(root);root.add(station,cup);
  const floor=g.rackFloor,top=g.top;
  // Pre-opened upper dishwasher drawer in a mock island section. The open
  // rack has a dished cradle/locating tine, not a floating target.
  box(station,"cabinet back",.026,top,.46,.947,top/2,-.045,0x365653);
  box(station,"cabinet counter",.344,.025,.46,.79,top-.0125,-.045,0xa3aaa4);
  for(const z of [-.265,.175])box(station,"cabinet side",.33,top-.025,.018,.795,(top-.025)/2,z,0x365653);
  box(station,"dishwasher lower",.33,.54,.42,.795,.27,-.045,0x81908f);
  box(station,"counter alongside",.32,top-.025,.22,.47,(top-.025)/2,.285,0x365653);
  box(station,"counter top",.34,.025,.25,.46,top-.0125,.285,0xa3aaa4);
  box(station,"drawer front",.028,.13,.43,.274,floor-.055,-.045,0x9ba6a4);
  // Open wire basket: one rail directly beneath the low edge of the
  // inverted rim, the others leave drainage gaps. The perpendicular
  // braces and raised sides make the free slot and pull-out rack readable.
  box(station,"rack floor",.322,.012,.012,.453,floor-.006,-.002,0x9bafb0);
  for(const z of [-.23,-.19,-.15,-.11,-.08,-.04,.037,.075,.112,.145]){
    box(station,"rack wire",.322,.012,.008,.453,floor-.006,z,0x9bafb0);
  }
  for(const x of [.304,.383,.455,.533,.605]){
    box(station,"rack cross brace",.008,.012,.41,x,floor-.018,-.045,0x9bafb0);
  }
  box(station,"rack front rail",.014,.028,.41,.296,floor+.030,-.045,0x9baeb0);
  for(const z of [-.25,.154])box(station,"rack side rail",.32,.028,.013,.453,floor+.030,z,0x9baeb0);
  box(station,"rack rear rail",.014,.028,.41,.607,floor+.030,-.045,0x9baeb0);
  // Locating post inside the mouth, angled along the inverted cup axis.
  const [x,y,z]=g.slot,c=Math.cos(g.tilt),s=Math.sin(g.tilt),length=.106,along=.062;
  const peg=piece(station,"cup locating tine",new CylinderGeometry(.005,.005,length,16),0xc2c8c3,x,y+c*along,z+s*along);
  peg.rotation.x=g.tilt;
  const r=g.radius,h=g.height/2,w=g.wall;
  piece(cup,"ceramic cup",new LatheGeometry([[0,-h],[r,-h],[r,h],[r-w,h],[r-w,-h+w],[0,-h+w]].map(v=>new Vector2(...v)),96),0x39837c);
  piece(cup,"cup rim",new TorusGeometry(r-w/2,w/2,10,96),0xd6dfcf,0,h,0).rotation.x=Math.PI/2;
  if(!unloading)piece(cup,"used cup residue",new CylinderGeometry(.025,.025,.0005,32),0x805037,0,-h+w+.00025,0);
  let active=null,expected,owner;
  function position(t){const q=state(t);cup.position.set(...q.center);cup.rotation.x=q.tilt;cup.userData.owner=owner=q.owner;expected=[cup.position.clone(),cup.quaternion.clone()];return q;}
  position(0);
  const fixed=station.children.map(o=>[o,o.position.clone(),o.quaternion.clone(),o.scale.clone()]);
  const cupFixed=cup.children.map(o=>[o,o.position.clone(),o.quaternion.clone(),o.scale.clone()]);
  const stable=(o,p,q,s,parent)=>o.parent===parent&&o.visible&&o.position.equals(p)&&o.quaternion.equals(q)&&o.scale.equals(s);
  const intact=()=>root.parent===scene&&root.children.length===2&&root.position.lengthSq()===0&&root.scale.toArray().every(v=>v===1)&&root.rotation.x===0&&root.rotation.z===0&&
    cup.parent===root&&cup.visible&&cup.position.equals(expected[0])&&cup.quaternion.equals(expected[1])&&cup.userData.owner===owner&&cup.scale.toArray().every(v=>v===1)&&
    station.parent===root&&station.visible&&station.position.lengthSq()===0&&station.quaternion.x===0&&station.quaternion.y===0&&station.quaternion.z===0&&station.quaternion.w===1&&station.scale.toArray().every(v=>v===1)&&
    station.children.length===fixed.length&&cup.children.length===cupFixed.length&&fixed.every(([o,p,q,s])=>stable(o,p,q,s,station))&&cupFixed.every(([o,p,q,s])=>stable(o,p,q,s,cup));
  function reserve(hero,conditions={}){
    if(active||!["Dorian","Vesper"].includes(hero))return null;
    const heading=hero==="Dorian"?0:Math.PI;
    const keys=[...[ "used cup","wash approach"].map(k=>[claims,k]),...["island","dishwasher","dishwasher rack","dishwasher upper slot"].map(k=>[kitchenClaims,k])];
    const blocked=()=>!Array.isArray(conditions.obstacles??[])||(conditions.obstacles??[]).some(o=>{
      const {x,z,radius}=o??{};return ![x,z,radius].every(Number.isFinite)||radius<0||Math.hypot(Math.max(0,Math.abs(x)-.26),Math.max(0,Math.abs(z)-.28))<=radius;
    });
    const available=()=>conditions.actorAvailable!==false&&conditions.available!==false&&!conditions.leftBusy&&!conditions.rightBusy&&!conditions.cupMissing&&!conditions.cupDropped&&!conditions.cupOccupied&&!conditions.dishwasherMissing&&!conditions.dishwasherOccupied&&!conditions.running&&conditions.drawerOpen!==false&&(unloading?(conditions.clean===true&&conditions.cycleComplete===true&&conditions.slotHasCup!==false&&conditions.counterClear!==false):conditions.slotAvailable!==false)&&!conditions.routeBlocked&&!blocked()&&intact();
    if(!available()||keys.some(([map,k])=>map.has(k)))return null;
    root.rotation.y=heading;root.visible=true;position(0);
    const ticket={hero,draw(t){if(active!==ticket)return false;
      if(!Number.isFinite(t)||!available()||!root.visible||root.rotation.y!==heading||keys.some(([m,k])=>m.get(k)!==ticket)){ticket.release();return false;}position(t);return true;
    },release(){if(active!==ticket)return;active=null;for(const [m,k] of keys)if(m.get(k)===ticket)m.delete(k);if(intact())position(0);root.visible=false;}};
    active=ticket;for(const [m,k] of keys)m.set(k,ticket);return ticket;
  }
  return {reserve};
}
