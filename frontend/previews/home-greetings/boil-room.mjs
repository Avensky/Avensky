import { BoxGeometry, CylinderGeometry, Group, LatheGeometry, SphereGeometry,
  TorusGeometry, Vector2 } from "three";
import { prepStation, reservePrep } from "./prep-station.mjs";
import { boardTop } from "./produce-motion.mjs";
import { boilState, boilParticle, pot, dial } from "./boil-motion.mjs";

export function boilRoom(scene,occupied=new Map()){
  const {root,part,box}=prepStation(scene,"hob");
  const lathe=points=>new LatheGeometry(points.map(pair=>new Vector2(...pair)),72);
  const ring=part(root,"burner",new TorusGeometry(.141,.002,8,80),0x555d67,
    pot.x,boardTop,pot.z);
  ring.rotation.x=Math.PI/2;
  const r=pot.radius,h=pot.top-boardTop;
  part(root,"pot",lathe([[0,0],[r-.012,0],[r,.012],[r,h],[r-.007,h],
    [r-.007,.016],[0,.016]]),0x216165,pot.x,boardTop,pot.z);
  part(root,"rim",new TorusGeometry(r-.0035,.004,10,80),0xdab472,
    pot.x,pot.top,pot.z).rotation.x=Math.PI/2;
  for(const side of [-1,1]){
    for(const dx of [-.044,.044])box("link",pot.x+dx,pot.top-.031,
      pot.z+side*.14,.014,.014,.046,0xb4b8bd);
    box("handle",pot.x,pot.top-.031,pot.z+side*.166,.115,.026,.025,0x343d45);
  }
  part(root,"water",new CylinderGeometry(r-.007,r-.007,.004,72),
    0x7ebdc4,pot.x,pot.water-.002,pot.z);
  part(root,"socket",new CylinderGeometry(.044,.049,.015,48),0x53626d,
    dial.x,boardTop+.0075,dial.z);
  const knob=new Group();
  knob.name="dial";
  root.add(knob);
  knob.position.set(dial.x,dial.y,dial.z);
  part(knob,"grip",lathe([[0,-.053],[.024,-.053],[dial.radius,-.045],
    [dial.radius,.034],[.029,.038],[0,.038]]),0xd8ad67,0,0,0);
  part(knob,"pointer",new BoxGeometry(.023,.002,.005),0x273643,.016,.038,0);
  for(let i=0;i<=4;i++){
    const a=.14*i;
    box("mark",dial.x+.057*Math.cos(a),boardTop,dial.z+.057*Math.sin(a),
      .006,.002,.006,i===4?0xf07540:0xf4efe3);
  }
  const dots=Array.from({length:4},(_,i)=>box("power",dial.x+.105,boardTop,
    dial.z-.03+i*.02,.019,.002,.012,0x48545c));
  const required=[root,...root.children,...knob.children].map(item=>({
    item,parent:item.parent,anchor:item.position.clone()}));
  const sphere=new SphereGeometry(1,10,8);
  const particles=Array.from({length:52},(_,i)=>{
    const vapor=i>=40;
    const mesh=part(root,vapor?"steam":"bubble",sphere,vapor?0xf6fbff:0xc5eeee,0,0,0);
    mesh.castShadow=mesh.receiveShadow=false;
    if(vapor)Object.assign(mesh.material,{transparent:true,opacity:.26,depthWrite:false});
    return mesh;
  });
  function draw(time){
    const q=boilState(time);
    knob.rotation.y=q.right.yaw+.18;
    ring.material.color.setHex(0x555d67).lerp(hot,q.power);
    dots.forEach((dot,i)=>dot.material.color.setHex(q.power>i/4?0xf88743:0x48545c));
    particles.forEach((mesh,i)=>{
      const vapor=i>=40,{x,y,z,size}=boilParticle(q,i,vapor);
      mesh.visible=size>0;
      if(vapor)mesh.rotation.z=.26*Math.sin(q.t*4+i);
      mesh.position.set(x,y,z);
      mesh.scale.set(size,size*(vapor?3.1:.72),size);
    });
  }
  const hot=ring.material.color.clone().setHex(0xe9632a);
  draw(0);
  return reservePrep(root,occupied,["pot","water","dial","burner"],required,draw,"hob");
}
