import { BoxGeometry, CylinderGeometry, Group, LatheGeometry, TorusGeometry, Vector2 } from "three";
import { prepStation, reservePrep } from "./prep-station.mjs";
import { boardTop } from "./produce-motion.mjs";
import { flipState, skillet, pancake } from "./flip-motion.mjs";

export function flipRoom(scene,occupied=new Map()){
  const {root,part,box}=prepStation(scene,"hob");
  const ring=part(root,"burner",new TorusGeometry(.144,.002,8,80),0xd46434,
    skillet.x,boardTop,0);
  ring.rotation.x=Math.PI/2;
  box("heat",skillet.x,boardTop,.34,.04,.002,.009,0xe67436);
  const pan=new Group(),cake=new Group();
  pan.name="pan";
  cake.name="pancake";
  root.add(pan,cake);
  const lathe=points=>new LatheGeometry(points.map(p=>new Vector2(...p)),72);
  const metal=0x404750;
  part(pan,"skillet",lathe([[0,-.015],[.115,-.015],[.127,-.01],[.148,.028],
    [.142,.028],[.121,.003],[.111,0],[0,0]]),metal,0,0,0);
  return pancakeStation(root,part,pan,cake,occupied,flipState);
}

export function pancakeStation(root,part,pan,cake,occupied,state,claims=[]){
  const metal=0x404750;
  const lathe=points=>new LatheGeometry(points.map(p=>new Vector2(...p)),72);
  const grip=lathe([[0,-.06],[.018,-.06],[.026,-.055],[.032,-.047],
    [.033,-.04],[.033,.04],[.032,.048],[.028,.054],[.021,.058],[.012,.06],[0,.06]]);
  for(const side of [-1,1]){
    part(pan,"link",new BoxGeometry(.037,.015,.108),metal,0,.014,side*.18);
    part(pan,"post",new CylinderGeometry(.013,.013,.032,24),metal,0,.03,side*skillet.gripZ);
    part(pan,side>0?"right grip":"left grip",grip,0x26746f,0,skillet.gripY,side*skillet.gripZ);
  }
  const {radius:r,half:h}=pancake;
  part(cake,"edge",lathe([[r-.009,-h],[r-.006,-h],[r,-.004],[r,.004],[r-.006,h],[r-.009,h]]),
    0xf3bc62,0,0,0);
  // Inset the browned face into the underside. Rotation reveals it on landing.
  part(cake,"golden side",new CylinderGeometry(r-.008,r-.008,.001,64),0xb46730,0,-h+.00075,0);
  part(cake,"batter",new CylinderGeometry(r-.008,r-.008,.001,64),0xf3bc62,0,h-.00075,0);
  for(let i=0;i<13;i++){
    const a=i*2.4,d=.014*Math.sqrt(i);
    part(cake,"bubble",new CylinderGeometry(.003,.003,.001,12),0xde984a,
      d*Math.cos(a),h-.0005,d*Math.sin(a));
    const spot=.003+.001*(i%4);
    part(cake,"toast",new CylinderGeometry(spot,spot,.001,12),i%2?0xc37837:0x995227,
      d*Math.sin(a),-h+.0005,d*Math.cos(a));
  }
  const panAnchor=pan.position.clone(),cakeAnchor=cake.position.clone();
  function draw(t){
    const q=state(t);
    pan.position.set(q.pan.x,q.pan.y,0);
    pan.rotation.z=q.pan.tilt;
    cake.position.set(q.cake.x,q.cake.y,0);
    cake.rotation.z=q.cake.angle;
    panAnchor.copy(pan.position);
    cakeAnchor.copy(cake.position);
  }
  draw(0);
  const required=[root,...root.children,...pan.children,...cake.children].map(item=>({
    item,parent:item.parent,anchor:item===pan?panAnchor:item===cake?cakeAnchor:item.position.clone()}));
  return reservePrep(root,occupied,[...claims,"pan","pancake","left grip","right grip"],required,draw,"hob");
}
