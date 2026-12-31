import { CatmullRomCurve3, Color, CylinderGeometry, Group, LatheGeometry, TorusGeometry, TubeGeometry,
  Vector2, Vector3 } from "three";
import { prepStation, reservePrep } from "./prep-station.mjs";
import { boardTop } from "./produce-motion.mjs";
import { batterState, bowl, whiskLength } from "./batter-motion.mjs";

export function batterRoom(scene,occupied=new Map(),options={}){
  const {root,box,part}=prepStation(scene,"board",options);
  const {x,z,radius,floor,top}=bowl,lip=top-boardTop;
  const profile=[[0,0],[.096,0],[.115,.023],[.135,.066],[radius,lip-.004],
    [radius-.003,lip],[radius-.011,lip],[.123,.067],[.107,.029],[.091,floor-boardTop],
    [0,floor-boardTop]].map(pair=>new Vector2(...pair));
  const enamel=0x277576,metal=0xc9d5db;
  part(root,"bowl",new LatheGeometry(profile,80),enamel,x,boardTop,z);
  const rim=part(root,"rim",new TorusGeometry(radius-.007,.004,12,80),0xffe7bb,x,top-.004,z);
  rim.rotation.x=Math.PI/2;
  // Keep the fitted contact band cylindrical, then taper away from the fingers.
  const grip=new LatheGeometry([[0,-.06],[.018,-.06],[.026,-.055],[.032,-.047],
    [.033,-.04],[.033,.04],[.032,.048],[.028,.054],[.021,.058],[.012,.06],[0,.06]]
    .map(pair=>new Vector2(...pair)),64);
  const {left}=batterState(0);
  box("bracket",left.x,boardTop+.041,-.12,.044,.018,.154,enamel);
  part(root,"brace",grip,enamel,left.x,left.y,left.z);

  const whisk=new Group();
  whisk.name="whisk";
  root.add(whisk);
  part(whisk,"handle",grip,0xb9642e,0,0,0);
  part(whisk,"shaft",new CylinderGeometry(.009,.009,.056,24),metal,0,-.088,0);
  part(whisk,"collar",new CylinderGeometry(.022,.013,.012,24),metal,0,-.066,0);
  const wire=.002;
  // Flat-bottom loops rest on the floor when the whisk is unattended.
  const loop=[[-.004,.085],[-.022,.057],[-.029,.026],[-.019,.006],[0,wire],
    [.019,.006],[.029,.026],[.022,.057],[.004,.085]]
    .map(([u,h])=>new Vector3(u,h-whiskLength,0));
  const cage=new TubeGeometry(new CatmullRomCurve3(loop),64,wire,8,false);
  for(let i=0;i<5;i++)part(whisk,"wire",cage,metal,0,0,0).rotation.y=i*Math.PI/5;

  const cream=new Color(0xffdf9a),chocolate=new Color(0x96502c);
  const batter=part(root,"batter",new CylinderGeometry(.121,.091,.055,80),
    cream,x,floor+.0275,z);
  const ripple=part(root,"ripple",new TorusGeometry(.037,.009,12,48),cream,x,floor+.055,z);
  ripple.rotation.x=Math.PI/2;
  ripple.material.roughness=batter.material.roughness=.42;
  const swirls=new Group();
  root.add(swirls);
  swirls.position.set(x,floor+.055,z);
  const spiral=Array.from({length:46},(_,i)=>{
    const a=i*.118,r=.016+.002*i;
    return new Vector3(Math.cos(a)*r,0,Math.sin(a)*r);
  });
  const cocoa=new Color(0x66301c);
  const stripe=new TubeGeometry(new CatmullRomCurve3(spiral),80,.006,8,false);
  for(let i=0;i<3;i++)part(swirls,"cocoa",stripe,cocoa,0,0,0).rotation.y=i*2*Math.PI/3;

  const anchor=whisk.position.clone(),wave=ripple.position.clone();
  function draw(time){
    const {right,mixed,angle,lift}=batterState(time);
    whisk.position.set(right.x,right.y,right.z);
    whisk.rotation.y=right.yaw;
    anchor.copy(whisk.position);
    batter.material.color.copy(cream).lerp(chocolate,mixed);
    ripple.material.color.copy(batter.material.color);
    ripple.position.set(right.x,floor+.055,right.z);
    wave.copy(ripple.position);
    ripple.scale.z=.001+lift*(.55+.17*Math.sin(angle));
    swirls.rotation.y=.48*angle;
    for(const band of swirls.children)band.material.color.copy(cocoa).lerp(chocolate,mixed);
    swirls.scale.setScalar(1-.97*mixed);
    swirls.scale.y=Math.max(.001,1-mixed);
  }
  draw(0);
  const required=[root,...root.children,...whisk.children,...swirls.children]
    .map(item=>({item,parent:item.parent,anchor:item===whisk?anchor:item===ripple?wave:item.position.clone()}));
  return reservePrep(root,occupied,["bowl","whisk","batter"],required,draw,"board",undefined,options.fixedHeading);
}
