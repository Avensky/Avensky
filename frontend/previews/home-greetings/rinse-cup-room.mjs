import {BoxGeometry,CylinderGeometry,Group,LatheGeometry,Mesh,MeshStandardMaterial,TorusGeometry,Vector2} from "three";
import {rinseCupState,rinseCupGeometry as g} from "./rinse-cup-motion.mjs";
const piece=(p,n,geometry,color,x=0,y=0,z=0)=>{
  const m=new Mesh(geometry,new MeshStandardMaterial({color,roughness:.55}));m.name=n;m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;p.add(m);return m;
};
const box=(p,n,w,h,d,x,y,z,color)=>piece(p,n,new BoxGeometry(w,h,d),color,x,y,z);
export function rinseCupRoom(scene,claims=new Map(),kitchenClaims=claims){
  const root=new Group(),station=new Group(),cup=new Group();
  root.name="Rinse a cup";station.name="cup rinse station";cup.name="used rinse cup";root.visible=false;scene.add(root);root.add(station,cup);
  const top=g.top,base=g.basinFloor;
  box(station,"basin base",.58,.04,.48,.56,base-.02,-.04,0x889798);
  for(const x of [.282,.838])box(station,"basin wall",.035,top-base,.48,x,(top+base)/2,-.04,0xa2aeac);
  for(const z of [-.263,.183])box(station,"basin end",.52,top-base,.035,.56,(top+base)/2,z,0xa2aeac);
  box(station,"cabinet",.55,base-.04,.62,.56,(base-.04)/2,.03,0x315550);
  box(station,"drainboard",.46,.030,.24,.51,top-.015,.28,0x99a5a3);
  piece(station,"tap stem",new CylinderGeometry(.015,.015,.32,24),0xbac2c0,.79,top+.16,0);
  box(station,"tap arm",.33,.023,.024,.625,g.tap[1]+.018,0,0xbac2c0);
  piece(station,"tap outlet",new CylinderGeometry(.013,.013,.038,20),0xbac2c0,...g.tap);
  // Hollow open vessel, no opaque disc covering the mouth.
  const r=g.radius,h=g.height/2,w=g.wall;
  const profile=[[0,-h],[r,-h],[r,h],[r-w,h],[r-w,-h+w],[0,-h+w]].map(v=>new Vector2(...v));
  piece(cup,"ceramic cup",new LatheGeometry(profile,96),0x39837c);
  piece(cup,"cup rim",new TorusGeometry(r-w/2,w/2,10,96),0xd6dfcf,0,h,0).rotation.x=Math.PI/2;
  const residue=piece(cup,"coffee residue",new CylinderGeometry(.028,.028,.0005,32),0x805037,0,-h+w+.00025,0);
  // Water surfaces and streams are authored visual states, not fluid physics.
  const water=piece(cup,"rinse water",new CylinderGeometry(r-w-.001,r-w-.001,.001,48),0x87bac1);
  const stream=piece(root,"tap stream",new CylinderGeometry(.004,.007,1,16),0x88bfc5);
  const out=piece(root,"cup drain stream",new CylinderGeometry(.006,.009,1,16),0x88bfc5);
  for(const m of [water,stream,out]){m.material.transparent=true;m.material.opacity=.53;m.castShadow=false;}
  let active=null,expected,owner;
  function drawStream(m,x,y,z,end,amount){
    m.visible=amount>0;m.position.set(x,(y+end)/2,z);m.scale.y=Math.max(.0001,y-end);m.material.opacity=.53*amount;
  }
  function position(t){
    const q=rinseCupState(t);cup.position.set(...q.center);cup.rotation.x=q.tilt;cup.userData.owner=q.owner;owner=q.owner;
    residue.visible=q.residue>0;residue.scale.set(q.residue,1,q.residue);
    water.visible=q.fill>0&&Math.abs(q.tilt)<.7;
    water.position.y=-h+w+q.fill*(g.height-w);
    // During the small swirl, surface stays horizontal in world space.
    water.rotation.x=-q.tilt;
    const [x,y,z]=q.center,c=Math.cos(q.tilt),s=Math.sin(q.tilt);
    drawStream(stream,g.tap[0],g.tap[1]+-.019,g.tap[2],y+water.position.y,q.filling);
    const lipY=y+c*h+s*(r-w),lipZ=z+s*h-c*(r-w);
    drawStream(out,x,lipY,lipZ,base,q.draining);
    expected=[cup.position.clone(),cup.quaternion.clone()];return q;
  }
  position(0);
  const fixed=[];station.traverse(o=>fixed.push([o,o.parent,o.position.clone(),o.quaternion.clone(),o.scale.clone(),o.children.length]));
  const cupFixed=cup.children.filter(o=>![water,residue].includes(o)).map(o=>[o,o.position.clone(),o.quaternion.clone(),o.scale.clone()]);
  const intact=()=>root.parent===scene&&root.children.length===4&&root.position.lengthSq()===0&&root.scale.toArray().every(v=>v===1)&&root.rotation.x===0&&root.rotation.z===0
    &&cup.parent===root&&cup.visible&&cup.children.length===4&&cup.position.equals(expected[0])&&cup.quaternion.equals(expected[1])&&cup.userData.owner===owner&&cup.scale.toArray().every(v=>v===1)
    &&cupFixed.every(([o,p,q,s])=>o.parent===cup&&o.visible&&o.position.equals(p)&&o.quaternion.equals(q)&&o.scale.equals(s))&&water.parent===cup&&residue.parent===cup&&stream.parent===root&&out.parent===root
    &&fixed.every(([o,p,pos,q,s,n])=>o.parent===p&&o.visible&&o.position.equals(pos)&&o.quaternion.equals(q)&&o.scale.equals(s)&&o.children.length===n);
  function reserve(hero,conditions={}){
    if(active||!["Dorian","Vesper"].includes(hero))return null;
    const heading=hero==="Dorian"?0:Math.PI;
    const keys=[...["used cup","wash approach"].map(k=>[claims,k]),...["island","basin","sink","sink drainboard","tap"].map(k=>[kitchenClaims,k])];
    const blocked=()=>!Array.isArray(conditions.obstacles??[])||(conditions.obstacles??[]).some(o=>{
      const {x,z,radius}=o??{};return ![x,z,radius].every(Number.isFinite)||radius<0||Math.hypot(Math.max(0,Math.abs(x)-.27),Math.max(0,Math.abs(z)-.28))<=radius;
    });
    const available=()=>conditions.actorAvailable!==false&&conditions.available!==false&&!conditions.leftBusy&&!conditions.rightBusy&&!conditions.cupMissing&&!conditions.cupDropped&&!conditions.cupOccupied&&!conditions.sinkMissing&&!conditions.sinkOccupied&&!conditions.tapMissing&&!conditions.waterUnavailable&&!conditions.routeBlocked&&!blocked()&&intact();
    if(!available()||keys.some(([map,k])=>map.has(k)))return null;
    root.rotation.y=heading;root.visible=true;position(0);
    const ticket={hero,draw(t){
      if(active!==ticket)return false;
      if(!Number.isFinite(t)||!available()||!root.visible||root.rotation.y!==heading||keys.some(([m,k])=>m.get(k)!==ticket)){ticket.release();return false;}
      position(t);return true;
    },release(){
      if(active!==ticket)return;active=null;for(const [m,k] of keys)if(m.get(k)===ticket)m.delete(k);
      if(intact())position(0);stream.visible=out.visible=false;root.visible=false;
    }};
    active=ticket;for(const [m,k] of keys)m.set(k,ticket);return ticket;
  }
  return {reserve};
}
