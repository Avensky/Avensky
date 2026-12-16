import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { cabinet, hinge, pull, barRadius, fridgeState, fridgeTakes } from "./fridge-motion.mjs";

// Floor obstacles in appliance coordinates. Check the moving panel, both
// brackets and the pull. One degree of travel is under 7 mm at the tip.
export function swingClear(obstacles){
  for(const {x,z,radius} of obstacles){
    for(let i=0;i<=90;i++){
      const angle=1.44*i/90,c=Math.cos(angle),s=Math.sin(angle);
      const u=(x-hinge[0])*c-(z-hinge[1])*s;
      const w=(x-hinge[0])*s+(z-hinge[1])*c;
      const pad=radius+.007;
      if(Math.hypot(Math.max(0,Math.abs(u+.021)-.021),Math.max(0,Math.abs(w+.193)-.193))<=pad ||
        Math.hypot(u-pull[0],w-pull[1])<=pad+barRadius ||
        Math.hypot(Math.max(0,Math.abs(u+.086)-.044),Math.max(0,Math.abs(w-pull[1])-.014))<=pad)
        return false;
    }
  }
  return true;
}

export function fridgeRoom(room,occupied=new Map()){
  const root=new Group(),door=new Group(),stock=new Group();
  root.visible=false;
  room.add(root);
  root.add(door,stock);
  function mesh(parent,geometry,pos,color){
    const part=new Mesh(geometry,new MeshStandardMaterial({color,roughness:.47}));
    part.position.set(...pos);
    part.receiveShadow=part.castShadow=true;
    parent.add(part);
    return part;
  }
  const box=(parent,size,pos,color)=>mesh(parent,new BoxGeometry(...size),pos,color);
  const enamel=0x35605f,rim=0x233c40,inside=0xe7f0e6,brass=0xd7ad69;
  const [x,z]=hinge,{width,height,depth}=cabinet;
  const back=x+depth-.13, mid=(x+back)/2;
  door.position.set(x,0,z);
  const panel=box(door,[.042,1.48,.386],[-.021,1.42,-.193],enamel);
  box(door,[.005,1.41,.355],[.002,1.42,-.193],inside);
  const bar=mesh(door,new CylinderGeometry(barRadius,barRadius,.434,48),[pull[0],1.3,pull[1]],brass);
  const posts=[-.203,.203].map(d=>box(door,[.088,.028,.028],[-.086,1.3+d,pull[1]],brass));
  const cavity=height-.024-.6705, center=.6705+cavity/2;
  box(root,[.024,cavity,width],[back-.012,center,z-width/2],inside);
  for(const side of [z-.012,z-.405,z-width+.012])
    box(root,[back-x-.024,cavity,.024],[mid-.012,center,side],inside);
  box(root,[back-x,.024,width],[mid,height-.012,z-width/2],rim);
  box(root,[back-x,.08,width],[mid,.04,z-width/2],rim);
  const fixed=width-.391;
  for(let i=0;i<2;i++){
    const offset=z-.391-(i+.5)*fixed/2;
    box(root,[.042,1.48,fixed/2-.005],[x-.021,1.42,offset],enamel);
    box(root,[.014,.38,.022],[x-.049,1.3,offset+(i?1:-1)*.162],brass);
  }
  box(root,[back-x+.042,.585,width],[mid-.021,.378,z-width/2],enamel);
  box(root,[.017,.027,.38],[x-.05,.575,z-.211],brass);
  const shelves=[.69,1.02,1.4,1.76].map(y=>
    box(root,[back-x-.035,.018,.361],[mid+.004,y-.009,z-.206],inside));
  for(const [y,tint] of [[1.02,0xe38847],[1.4,0x85b699]]){
    box(stock,[.198,.102,.246],[x+.152,y+.051,z-.2],tint);
    box(stock,[.209,.015,.256],[x+.152,y+.1095,z-.2],0xffefd2);
    box(stock,[.003,.044,.108],[x+.052,y+.051,z-.2],inside);
  }
  for(let i=0;i<3;i++)mesh(stock,new CylinderGeometry(.043,.044,.176,32),
    [x+.166,.778,z-.096-i*.107],i===1?brass:0xa24f33);

  const inventory=stock.children.slice();
  function reserve(id,hero,{busyHand=false,obstacles=[]}={}){
    if(!Object.hasOwn(fridgeTakes,id) || !["Dorian","Vesper"].includes(hero) ||
      busyHand || occupied.has("fridge") || !swingClear(obstacles) ||
      root.parent!==room || door.parent!==root || [panel,bar,...posts].some(p=>p.parent!==door) ||
      shelves.some(p=>p.parent!==root) || (!fridgeTakes[id].empty && (stock.parent!==root || inventory.some(p=>p.parent!==stock))))return null;
    const ticket={hero,draw(time){
      if(occupied.get("fridge")===ticket)door.rotation.y=fridgeState(id,time).angle;
    },release(){
      if(occupied.get("fridge")!==ticket)return;
      door.rotation.y=0;
      root.visible=false;
      occupied.delete("fridge");
    }};
    occupied.set("fridge",ticket);
    root.rotation.y=hero==="Vesper"?Math.PI:0;
    stock.visible=!fridgeTakes[id].empty;
    root.visible=true;
    ticket.draw(0);
    return ticket;
  }
  return {reserve};
}
