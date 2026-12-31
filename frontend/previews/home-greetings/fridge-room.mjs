import { Box3, Vector3, BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { island, jar, cabinet, hinge, pull, barRadius, fridgeState, fridgeTakes, leftoversState, groceryState, carton } from "./fridge-motion.mjs";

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

// Check the lid along the transfer as well as the resting spot. The
// peak horizontal speed is below 0.5 m/s, so inflate by half a 60 Hz step.
function transferClear(obstacles,inbound){
  if(!obstacles.length)return true;
  if(inbound && obstacles.some(o=>Math.hypot(
    Math.max(0,Math.abs(o.x-carton.x)-carton.width/2),
    Math.max(0,Math.abs(o.z-carton.z)-carton.depth/2))<=o.radius))return false;
  for(let i=4*60;i<=8*60;i++){
    const food=inbound?groceryState(i/60):leftoversState(i/60);
    if(obstacles.some(o=>Math.hypot(o.x-food.x,o.z-food.z)<=o.radius+.034+.005))return false;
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
  const counter=new Group(), food=new Group();
  root.add(counter);
  counter.name="island";
  counter.visible=false;
  food.name="leftovers";
  stock.add(food);
  const cx=island.end-island.length/2, cz=island.edge-island.width/2;
  const top=box(counter,[island.length,.044,island.width],[cx,island.height-.022,cz],0xe4d4b9);
  box(counter,[island.length-.09,island.height-.044,island.width-.09],
    [cx,(island.height-.044)/2,cz],0x87573b);
  const crate=new Group();
  crate.name="groceries";
  crate.position.set(carton.x,island.height,carton.z);
  counter.add(crate);
  const {width:cw,depth:cd,base,rim:lip}=carton;
  box(crate,[cw,base,cd],[0,base/2,0],0xb88050);
  for(const side of [-1,1]){
    box(crate,[base,lip,cd],[side*(cw-base)/2,lip/2,0],0xcc935f);
    box(crate,[cw-base*2,lip,base],[0,lip/2,side*(cd-base)/2],0xdaab70);
    mesh(crate,new CylinderGeometry(.042,.042,.115,32),[side*.056,base+.0575,-.118],
      side===1?0x5c8472:0xf4b966);
    mesh(crate,new CylinderGeometry(.043,.043,.006,32),[side*.056,base+.118,-.118],0xd7ccb6);
  }
  const packing=crate.children.slice();
  const body=mesh(food,new CylinderGeometry(jar.radius,jar.radius,jar.height-.008,48),
    [0,(jar.height-.008)/2,0],0xb75131);
  const lid=mesh(food,new CylinderGeometry(.034,.034,.008,48),[0,jar.height-.004,0],brass);
  food.position.set(...jar.shelf);
  const shelves=[.69,1.02,1.4,1.76].map(y=>
    box(root,[back-x-.035,.018,.361],[mid+.004,y-.009,z-.206],inside));
  for(const [y,tint] of [[1.02,0xe38847],[1.4,0x85b699]]){
    const centerX=x+(y===jar.shelf[1]?.334:.152);
    box(stock,[.198,.102,.246],[centerX,y+.051,z-.2],tint);
    box(stock,[.209,.015,.256],[centerX,y+.1095,z-.2],0xffefd2);
    box(stock,[.003,.044,.108],[centerX-.1,y+.051,z-.2],inside);
  }
  for(let i=0;i<3;i++)mesh(stock,new CylinderGeometry(.043,.044,.176,32),
    [x+.166,.778,z-.096-i*.107],i===1?brass:0xa24f33);

  const inventory=stock.children.slice();
  // Stock and the shelf share cabinet-local coordinates. Include space
  // above the final position for the lid and the release of the fingers.
  const approach=new Box3(new Vector3(.64,1.4,-.064),new Vector3(.785,1.63,.13));
  const bounds=new Box3();
  function blocksShelf(item){
    if(item===food)return false;
    if(!item.geometry)return true;
    item.updateMatrix();
    if(!item.geometry.boundingBox)item.geometry.computeBoundingBox();
    return bounds.copy(item.geometry.boundingBox).applyMatrix4(item.matrix).intersectsBox(approach);
  }
  const doorParts=[panel,bar,...posts];
  let active=null;
  function reserve(id,hero,{busyHand=false,leftBusy=false,obstacles=[]}={}){
    const inbound=id==="groceries",transfer=inbound || id==="leftovers";
    const keys=transfer?["fridge","island",inbound?"groceries":"leftovers"]:["fridge"];
    if(inbound)keys.push("shelf");
    if(!Object.hasOwn(fridgeTakes,id) || !["Dorian","Vesper"].includes(hero) ||
      active || busyHand || keys.some(k=>occupied.has(k)) || !swingClear(obstacles) ||
      (transfer && (leftBusy || !transferClear(obstacles,inbound))))return null;
    function available(){
      if(root.parent!==room || door.parent!==root || doorParts.some(p=>p.parent!==door) ||
        shelves.some(p=>p.parent!==root))return false;
      if(fridgeTakes[id].empty)return true;
      if(stock.parent!==root || inventory.some(p=>p.parent!==stock) ||
        body.parent!==food || lid.parent!==food)return false;
      if(transfer && (counter.parent!==root || top.parent!==counter ||
        stock.children.some(blocksShelf)))return false;
      return !inbound || (crate.parent===counter && packing.every(p=>p.parent===crate));
    }
    if(!available())return null;
    const ticket={hero,draw(time){
      if(active!==ticket)return false;
      if(keys.some(k=>occupied.get(k)!==ticket) || !available()){
        ticket.release();
        return false;
      }
      const q=fridgeState(id,time);
      door.rotation.y=q.angle;
      if(q.food)food.position.set(q.food.x,q.food.y,q.food.z);
      return true;
    },release(){
      if(active!==ticket)return;
      active=null;
      for(const key of keys)if(occupied.get(key)===ticket)occupied.delete(key);
      food.position.set(...jar.shelf);
      door.rotation.y=0;
      root.visible=false;
    }};
    active=ticket;
    for(const key of keys)occupied.set(key,ticket);
    counter.visible=transfer;
    crate.visible=inbound;
    root.rotation.y=hero==="Vesper"?Math.PI:0;
    stock.visible=!fridgeTakes[id].empty;
    root.visible=true;
    ticket.draw(0);
    return ticket;
  }
  return {reserve};
}
