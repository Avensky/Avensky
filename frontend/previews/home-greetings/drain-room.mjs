import { BoxGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial, Vector2 } from "three";
import { island } from "./fridge-motion.mjs";
import { reservePrep } from "./prep-station.mjs";
import { drainDrop, drainState, strainer } from "./drain-motion.mjs";

// Preview insert with two rails spanning the Loft 13 sink opening.
export function drainRoom(scene,occupied=new Map()){
  const root=new Group(),pot=new Group(),water=new Group();
  scene.add(root);
  root.visible=false;
  function part(parent,name,geometry,color,x,y,z){
    const obj=new Mesh(geometry,new MeshStandardMaterial({color,roughness:.49}));
    obj.name=name;
    obj.position.set(x,y,z);
    obj.castShadow=obj.receiveShadow=true;
    parent.add(obj);
    return obj;
  }
  const box=(name,x,y,z,w,h,d,color)=>part(root,name,new BoxGeometry(w,h,d),color,x,y,z);
  const h=island.height,front=.245,back=front+island.width,stone=0xe4d4b9;
  box("base",front+island.width/2,(h-.142)/2,0,island.width-.06,h-.142,island.length-.06,0x87573b);
  for(const s of [-1,1]){
    const width=island.length/2-.22;
    box("counter",front+island.width/2,h-.071,s*(.22+width/2),island.width,.142,width,stone);
  }
  box("rim",front+.028,h-.071,0,.056,.142,.44,stone);
  box("back",(.68+back)/2,h-.071,0,back-.68,.142,.44,stone);
  box("basin",.4905,h-.129,0,.379,.026,.44,0x819a9b);
  part(root,"drain",new CylinderGeometry(.033,.033,.003,24),0x3d5558,.515,h-.115,0);
  const metal=0x424956,brass=0xddad67;
  pot.name="pot";
  water.name="water";
  root.add(pot,water);
  const lathe=points=>new LatheGeometry(points.map(p=>new Vector2(...p)),72);
  const {radius:r,bottom,top,z}=strainer;
  part(pot,"vessel",lathe([[0,bottom],[r-.014,bottom],[r,bottom+.014],[r,top],[0,top]]),
    0x206260,0,0,0);
  part(pot,"strainer",new CylinderGeometry(r+.002,r+.002,.012,64),brass,0,top,0);
  part(pot,"lock",new CylinderGeometry(.026,.021,.016,32),metal,0,top+.014,0);
  for(let i=-3;i<=3;i++){
    part(pot,"slot",new BoxGeometry(.023,.002,.006),metal,.092,top+.006,i*.011);
  }
  part(pot,"lip",new BoxGeometry(.025,.013,.041),metal,.118,top,0);
  const grip=lathe([[0,-.06],[.018,-.06],[.026,-.055],[.032,-.047],
    [.033,-.04],[.033,.04],[.032,.048],[.028,.054],[.021,.058],[.012,.06],[0,.06]]);
  // The insulated handles pivot on the pot's axle to limit wrist extension.
  const handles=[-1,1].map(side=>{
    box("rack",.489,h+.012,side*.068,.424,.024,.02,metal);
    part(pot,"link",new CylinderGeometry(.01,.01,.08,24),brass,0,0,side*.154).rotation.x=Math.PI/2;
    return part(root,side>0?"right grip":"left grip",grip,0x364353,0,0,side*z);
  });
  const required=[root,...root.children,...pot.children].map(item=>({
    item,parent:item.parent,anchor:item.position.clone()}));
  const moving=required.filter(({item})=>item===pot || handles.includes(item));
  const segment=new CylinderGeometry(1,1,1,12);
  const stream=Array.from({length:36},()=>part(water,"flow",segment,0x78cae4,0,0,0));
  function draw(t){
    const {pan,gripFrame}=drainState(t);
    for(const {item,anchor} of moving){
      item.position.set(pan.x,pan.y,item.position.z);
      item.rotation.z=item===pot?pan.tilt:gripFrame.tilt;
      anchor.copy(item.position);
    }
    let a=drainDrop(t,0);
    for(const [i,mesh] of stream.entries()){
      const b=drainDrop(t,(i+1)/120);
      mesh.visible=!!(a && b && a.y>strainer.basin);
      if(mesh.visible){
        const y=Math.max(strainer.basin,b.y),dx=b.x-a.x,dy=y-a.y;
        mesh.position.set((a.x+b.x)/2,(a.y+y)/2,0);
        mesh.scale.set(a.radius,Math.hypot(dx,dy)+.0004,a.radius);
        mesh.rotation.z=Math.atan2(-dx,dy);
      }
      a=b;
    }
  }
  draw(0);
  return reservePrep(root,occupied,["pot","rack","strainer","water","left grip","right grip"],
    required,draw,"sink");
}
