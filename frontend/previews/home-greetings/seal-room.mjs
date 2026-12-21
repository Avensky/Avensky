import { CylinderGeometry, LatheGeometry, Vector2 } from "three";
import { prepStation, reservePrep } from "./prep-station.mjs";
import { boardTop } from "./produce-motion.mjs";
import { sealState, canister } from "./seal-motion.mjs";

export function sealRoom(scene,occupied=new Map()){
  const {root,box,part}=prepStation(scene);
  const {x,z,top}=canister,{left}=sealState(0),jade=0x235963,cream=0xf7e6c4;
  const disc=(name,r,h,y,color)=>part(root,name,new CylinderGeometry(r,r,h,64),color,x,y,z);
  disc("container",.12,.135,boardTop+.0675,jade);
  disc("base trim",.121,.006,boardTop+.012,cream);
  disc("lid",.125,.018,top-.017,cream);
  const collar=[[.056,-.008],[.073,-.008],[.073,0],[.056,0],[.056,-.008]];
  part(root,"collar",new LatheGeometry(collar.map(pair=>new Vector2(...pair)),64),jade,x,top,z);
  const pump=disc("pump",.055,.035,0,0xd89c56);
  const light=box("indicator",x-.004,top-.007,z+.094,.046,.004,.016,0xd47542);
  const grip=new LatheGeometry([[0,-.06],[.018,-.06],[.026,-.055],[.032,-.047],
    [.033,-.04],[.033,.04],[.032,.048],[.028,.054],[.021,.058],[.012,.06],[0,.06]]
    .map(pair=>new Vector2(...pair)),64);
  box("bracket",left.x,boardTop+.041,-.12,.044,.018,.154,jade);
  part(root,"brace",grip,jade,left.x,left.y,left.z);
  const anchor=pump.position.clone();
  function draw(time){
    const q=sealState(time);
    pump.position.y=q.height-.0175;
    anchor.y=pump.position.y;
    light.material.color.setHex(q.locked?0x26ae75:0xd47542);
  }
  draw(0);
  const required=[root,...root.children].map(item=>({item,parent:item.parent,
    anchor:item===pump?anchor:item.position.clone()}));
  return reservePrep(root,occupied,["container","brace","lid","pump"],required,draw);
}
