import { CylinderGeometry, LatheGeometry, SphereGeometry, TorusGeometry, Vector2 } from "three";
import { prepStation, reservePrep } from "./prep-station.mjs";
import { boardTop } from "./produce-motion.mjs";
import { burntPan, burntState, burntParticle } from "./burnt-motion.mjs";

// Preview of a burnt meal already on an unpowered hob. The food and pan
// never move; the smoke is deterministic and not a fire simulation.
export function burntRoom(scene,occupied=new Map()){
  const {root,part,box}=prepStation(scene,"hob");
  const p=burntPan,r=p.radius,base=p.floor,lip=p.rim-base;
  part(root,"pan",new LatheGeometry([[0,-.012],[r-.018,-.012],[r,lip],
    [r-.005,lip],[r-.022,.001],[0,.001]].map(v=>new Vector2(...v)),64),0x424b52,p.x,base,p.z);
  part(root,"burner",new TorusGeometry(.148,.002,8,64),0x60686c,p.x,boardTop,p.z).rotation.x=Math.PI/2;
  box("heat status",.48,boardTop+.001,.33,.04,.002,.013,0x495357);
  box("handle link",p.x,base+.019,p.z+r+.019,.038,.019,.05,0x686f73);
  // A conventional skillet has one handle, not two upright bars.
  box("pan handle",p.x,base+.02,p.z+r+.098,.028,.025,.144,0x2d3538);
  const meal=part(root,"burnt meal",new CylinderGeometry(.09,.094,.016,48),0x372619,p.x,base+.009,p.z);
  for(let i=0;i<24;i++){
    const a=i*2.399,d=.074*Math.sqrt(i/24),rad=.007+.008*(i%5)/4;
    part(meal,"char",new CylinderGeometry(rad,rad,.002,12),i%3?0x221f1d:0x60412b,d*Math.cos(a),.009,d*Math.sin(a));
  }
  const required=[];
  root.traverse(item=>required.push({item,parent:item.parent,anchor:item.position.clone()}));
  const fixed=required.filter(({item})=>item!==root).map(({item})=>({item,rotation:item.quaternion.clone()}));
  const sphere=new SphereGeometry(1,12,9);
  const smoke=Array.from({length:16},()=>{
    const w=part(root,"residual smoke",sphere,0x77736c,0,0,0);
    w.material.transparent=true;w.material.depthWrite=false;
    w.castShadow=w.receiveShadow=false;return w;
  });
  function draw(t){
    const q=burntState(t);
    smoke.forEach((mesh,i)=>{
      const {x,y,z,size,opacity}=burntParticle(q,i);
      mesh.position.set(x,y,z);mesh.scale.set(size,size*1.7,size);
      mesh.material.opacity=opacity;mesh.visible=size>.0001;
    });
  }
  draw(0);
  const station=reservePrep(root,occupied,["pan","pan handle","burnt meal","burner","heat status"],
    required,draw,"hob",()=>fixed.every(({item,rotation})=>item.quaternion.equals(rotation)));
  return {reserve(hero,options={}){
    if(options.burnt===false||options.powerOn===true)return null;
    const ticket=station.reserve(hero,options);
    if(!ticket)return null;
    const run=ticket.draw;
    ticket.draw=t=>{
      if(options.burnt===false||options.powerOn===true){ticket.release();return false;}
      return run(t);
    };
    return ticket;
  }};
}
