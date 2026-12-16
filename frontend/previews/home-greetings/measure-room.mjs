import { CylinderGeometry, Group, LatheGeometry, SphereGeometry, Vector2 } from "three";
import { prepStation, reservePrep } from "./prep-station.mjs";
import { boardTop, pepperRadius } from "./produce-motion.mjs";
import { measureState, scaleTop } from "./measure-motion.mjs";

export function measureRoom(scene,occupied=new Map()){
  const {root,box,part}=prepStation(scene);
  box("scale",.409,boardTop+.013,0,.208,.026,.238,0x294447);
  box("platform",.425,scaleTop-.006,0,.16,.012,.222,0xcbcfcc);
  box("display",.325,boardTop+.026,0,.036,.002,.086,0x102129);
  // Seven segments per digit, read from the near edge of the counter.
  const digits=[63,6,91,79,102,109,125,7,127,111];
  const segments=[0,1,2].map(i=>[[1,0],[.5,1],[-.5,1],[-1,0],[-.5,-1],[.5,-1],[0,0]]
    .map(([x,z])=>box("segment",.325+x*.012,boardTop+.028,(i-1)*.021+z*.007,
      z?.01:.002,.001,z?.002:.013,0xa8fce7)));

  const profile=[[0,-.06],[.021,-.06],[.03,-.054],[pepperRadius,-.045],
    [pepperRadius,.045],[.03,.055],[.019,.06],[0,.055]].map(([x,y])=>new Vector2(x,y));
  function pepper(name,color){
    const fruit=new Group();
    fruit.name=name;
    root.add(fruit);
    part(fruit,"skin",new LatheGeometry(profile,48),color,0,0,0);
    for(let i=0;i<4;i++){
      const a=Math.PI*i/2;
      part(fruit,"crown",new SphereGeometry(.014,16,12),color,.016*Math.cos(a),.047,.016*Math.sin(a));
    }
    part(fruit,"stem",new CylinderGeometry(.005,.008,.023,12),0x497631,0,.067,0);
    return fruit;
  }
  const red=pepper("pepper",0xc83821),gold=pepper("goldPepper",0xffb526);
  const anchors=new Map([[red,red.position.clone()],[gold,gold.position.clone()]]);
  function draw(time){
    const {right,left,grams}=measureState(time);
    for(const [fruit,q] of [[red,right],[gold,left]]){
      fruit.position.set(q.x,q.y,q.z);
      anchors.get(fruit).copy(fruit.position);
      fruit.rotation.y=fruit===red?q.yaw:-q.yaw;
    }
    const display=String(grams).padStart(3);
    segments.forEach((bars,i)=>bars.forEach((bar,j)=>{
      bar.visible=Boolean(digits[display[i]] & (1<<j));
    }));
  }

  draw(0);
  const required=[root,...root.children,...red.children,...gold.children]
    .filter(item=>item.name!=="segment")
    .map(item=>({item,parent:item.parent,anchor:anchors.get(item) ?? item.position.clone()}));
  return reservePrep(root,occupied,["scale","pepper","goldPepper"],required,draw);
}
