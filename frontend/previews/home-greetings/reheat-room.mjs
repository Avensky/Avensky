import { BoxGeometry, CylinderGeometry, Group, PointLight, SphereGeometry } from "three";
import { prepStation, reservePrep } from "./prep-station.mjs";
import { microwave, reheatState } from "./reheat-motion.mjs";
import { island } from "./fridge-motion.mjs";

// The plate starts inside a closed microwave. The interlocked door
// never moves or releases a hot meal during the time-selection cycle.
export function reheatRoom(scene,occupied=new Map()){
  const {root,part,box}=prepStation(scene,null);
  const {front,depth,width,center,timer,start,face,travel}=microwave;
  const h=island.height,mid=front+depth/2,dark=0x292e32,steel=0x9a9c9d,caseColor=0x474d50;
  const shell=0x343b3e;
  box("microwave",mid,h+.033,center,depth,.066,width,caseColor);
  box("roof",mid,h+.352,center,depth,.048,width,caseColor);
  box("back",front+depth-.015,h+.198,center,.03,.30,width,shell);
  for(const side of [-1,1])box("wall",mid,h+.198,center+side*(width/2-.019),depth,.30,.038,shell);
  const glass=box("window",front-.003,h+.196,-.105,.010,.254,.407,0x3f5052);
  glass.material.transparent=true;glass.material.opacity=.32;glass.material.depthWrite=false;glass.castShadow=false;
  for(const y of [h+.067,h+.324])box("door",front-.004,y,-.105,.016,.032,.443,dark);
  for(const z of [-.318,.105])box("door",front-.004,h+.196,z,.016,.254,.022,dark);
  box("door handle",front-.032,h+.195,.085,.042,.164,.019,steel);
  box("panel",front-.004,h+.198,.202,.018,.299,.124,dark);
  const newButton=(name,b)=>box(name,face+.006,b.y,b.z,.012,.040,.073,0x646d6c);
  const timeButton=newButton("time button",timer),startButton=newButton("start button",start);
  // Distinct raised markings for the time and start controls.
  for(const [button,b,color] of [[timeButton,timer,0xa5c6c5],[startButton,start,0x84c990]]){
    part(button,"button mark",new BoxGeometry(.001,.005,.031),color,-.0065,0,0);
  }
  box("display",front-.016,h+.337,.199,.008,.035,.113,0x151d1d);
  const symbols=[[0,1,2,3,4,5],[1,2],[0,1,6,4,3],[0,1,2,3,6],[5,6,1,2],[0,5,6,2,3],[0,5,4,3,2,6],[0,1,2],[0,1,2,3,4,5,6],[0,1,2,3,5,6]];
  const bars=[[.010,0,.003,.014],[.005,.008,.009,.003],[-.005,.008,.009,.003],[-.010,0,.003,.014],[-.005,-.008,.009,.003],[.005,-.008,.009,.003],[0,0,.003,.014]];
  const digits=Array.from({length:2},(_,i)=>bars.map(([dy,dz,w,l],j)=>{
    const m=box("timer digit",front-.021,h+.337+dy,.188+i*.025+dz,.002,w,l,0x478b70);
    m.material.emissive.setHex(0x70efaa);return m;
  }));
  const lamp=box("interior light",mid,h+.303,-.24,.064,.012,.066,0xffce84);
  lamp.material.emissive.setHex(0xffbd66);
  const interior=new PointLight(0xffd29d,0,.55,2);
  interior.position.set(mid,h+.277,-.112);root.add(interior);
  const turntable=new Group();turntable.name="turntable";
  root.add(turntable);turntable.position.set(mid,h+.076,-.106);
  part(turntable,"glass plate",new CylinderGeometry(.146,.146,.009,48),0x83989b,0,.0045,0);
  part(turntable,"meal plate",new CylinderGeometry(.118,.113,.017,48),0xeee1c8,0,.0175,0);
  const food=new Group();food.name="meal";turntable.add(food);
  const sphere=new SphereGeometry(.018,16,12);
  for(let i=0;i<9;i++){
    const angle=i*Math.PI*2/9;
    const vegetable=part(food,"vegetable",sphere,0x76a84b,.059*Math.cos(angle),.035,.059*Math.sin(angle));
    vegetable.scale.set(.72,.68,.72);
  }
  const rice=part(food,"rice",new SphereGeometry(.060,30,18),0xe9d9ae,-.013,.039,0);
  rice.scale.set(1,.45,.85);
  const protein=part(food,"protein",new SphereGeometry(.041,24,16),0xb26735,.038,.041,0);
  protein.scale.set(.75,.42,1.1);
  const anchors=new Map([[timeButton,timeButton.position.clone()],[startButton,startButton.position.clone()]]);
  const required=[];
  root.traverse(item=>required.push({item,parent:item.parent,anchor:anchors.get(item)??item.position.clone()}));
  function draw(t){
    const q=reheatState(t);
    for(const [button,v] of [[timeButton,q.timerPress],[startButton,q.startPress]]){
      button.position.x=face+.006+travel*v;
      anchors.get(button).copy(button.position);
    }
    digits.forEach((group,i)=>group.forEach((bar,j)=>{
      const value=i? q.seconds%10:Math.floor(q.seconds/10);
      const on=symbols[value].includes(j);
      bar.material.emissiveIntensity=on?1.8:0;
      bar.material.color.setHex(on?0x478b70:0x151d1d);
    }));
    lamp.material.emissiveIntensity=q.heating?2.1:.04;
    interior.intensity=q.heating?.7:0;
    protein.material.color.setHex(q.warm?0xc57d48:0xb26735);
    rice.material.color.setHex(q.warm?0xf3dfaf:0xe9d9ae);
    turntable.rotation.y=q.rotation;
  }
  draw(0);
  const fixed=required.filter(({item})=>item!==root && item!==turntable).map(({item})=>({item,rotation:item.quaternion.clone()}));
  const station=reservePrep(root,occupied,["microwave","time button","start button","window","door","turntable","meal plate","meal"],
    required,draw,"reheat",obstacles=>fixed.every(({item,rotation})=>item.quaternion.equals(rotation)) && !obstacles.some(({x,z,radius})=>
      Math.hypot(Math.max(0,front-.13-x,x-front-depth),Math.max(0,Math.abs(z-center)-width/2))<=radius));
  return {reserve(hero,options={}){
    if(options.doorClosed===false || options.powerAvailable===false)return null;
    const ticket=station.reserve(hero,options);
    if(!ticket)return null;
    const draw=ticket.draw;
    ticket.draw=t=>{
      if(options.doorClosed===false || options.powerAvailable===false){ticket.release();return false;}
      return draw(t);
    };
    return ticket;
  }};
}
