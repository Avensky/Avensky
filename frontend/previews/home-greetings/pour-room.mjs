import { CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { cupSeat, pourState, reservePour, spoutTip } from "./pour-motion.mjs";

export function pourRoom(room, cafeTable) {
  const setting=new Group(), jug=new Group(), cup=new Group(), table=new Group();
  setting.visible=false;
  room.add(setting);
  setting.add(table,jug,cup);
  cafeTable(table,true,.79);
  const brass=0xd5aa67, porcelain=0xf5e5c8, jade=0x26706b, tea=0x9c4620;
  function piece(parent,top,bottom,h,y,color,open=false) {
    const geometry=new CylinderGeometry(top,bottom,h,48,1,open);
    const material=new MeshStandardMaterial({color,roughness:.32,side:DoubleSide});
    const mesh=new Mesh(geometry,material);
    mesh.position.y=y;
    mesh.castShadow=mesh.receiveShadow=true;
    parent.add(mesh);
    return mesh;
  }
  cup.position.set(...cupSeat);
  for(const [x,z] of [[cupSeat[0],cupSeat[2]],[.192,-.142]]){
    piece(table,.063,.062,.007,.7935,0x78492f).position.set(x,.7935,z);
  }
  piece(cup,.042,.036,.09,.045,porcelain,true);
  piece(cup,.036,.036,.005,.0025,porcelain);
  piece(cup,.042,.042,.002,.091,brass,true);
  const drink=piece(cup,.041,.036,.08,.045,tea);
  const vessel=piece(jug,.042,.037,.092,0,jade);
  piece(jug,.031,.03,.012,-.052,brass);
  piece(jug,.032,.033,.014,.053,brass);
  piece(jug,.013,.019,.01,.065,jade);
  const root=new Vector3(-.026,.06,0), tip=new Vector3(...spoutTip);
  const neck=piece(jug,.006,.01,root.distanceTo(tip),0,brass);
  neck.position.copy(root).lerp(tip,.5);
  neck.quaternion.setFromUnitVectors(new Vector3(0,1,0),tip.clone().sub(root).normalize());
  const flow=piece(setting,1,1,1,0,tea);
  flow.castShadow=false;
  const occupied=new Map();
  function reserve(id,owner) {
    const ticket=reservePour(id,owner,occupied,{
      jug:jug.parent===setting && vessel.parent===jug && neck.parent===jug,
      cup:cup.parent===setting && drink.parent===cup,
      seat:table.parent===setting && setting.parent===room,
      fill:id==="milk" ? .68 : 0,
    });
    if(!ticket)return null;
    setting.rotation.y=owner==="Dorian"?Math.PI:0;
    setting.visible=true;
    return {release(){
      if(occupied.get("tea")!==ticket)return;
      ticket.release();
      setting.visible=flow.visible=false;
    }};
  }
  function draw(id,time) {
    if(!setting.visible)return;
    const q=pourState(id,time), [x,y,z,angle]=q.jug, milk=id==="milk";
    jug.position.set(x,y,z);
    jug.rotation.z=angle;
    vessel.material.color.setHex(milk?porcelain:jade);
    drink.visible=q.fill>0;
    const radius=.036+.006*(.005+.08*q.fill)/.09;
    drink.scale.set(radius/.041,q.fill,radius/.041);
    drink.position.y=.005+.04*q.fill;
    drink.material.color.setHex(tea);
    if(milk)drink.material.color.lerp(vessel.material.color,.55*q.progress);
    flow.visible=q.stream>0;
    if(flow.visible){
      const [u,v,w]=q.outlet, radius=q.stream*(milk ? .002 : .0034);
      flow.material.color.setHex(milk?porcelain:tea);
      flow.position.set(u,(v+q.surface)/2,w);
      flow.scale.set(radius,v-q.surface,radius);
    }
  }
  return {draw,reserve};
}
