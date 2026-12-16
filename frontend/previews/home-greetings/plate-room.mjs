import { BoxGeometry, CylinderGeometry, Group, TorusGeometry } from "three";
import { prepStation } from "./prep-station.mjs";
import { boardTop } from "./produce-motion.mjs";
import { pancakeStation } from "./flip-room.mjs";
import { plate, griddle, plateState } from "./plate-motion.mjs";

export function plateRoom(scene,occupied=new Map()){
  const {root,part}=prepStation(scene,"hob");
  const hob=root.getObjectByName("hob");
  hob.position.x=griddle.x;
  hob.scale.x=.25/.344;
  const ring=part(root,"burner",new TorusGeometry(.106,.002,8,64),0x858989,griddle.x,boardTop-.002,0);
  ring.rotation.x=Math.PI/2;
  part(root,"plate",new CylinderGeometry(plate.radius,.083,.02,72),
    0xe8f3ee,plate.x,plate.y-.01,0);
  const trim=part(root,"trim",new TorusGeometry(.098,.0017,8,72),0x26746f,plate.x,plate.y,0);
  trim.rotation.x=Math.PI/2;
  const pan=new Group(),cake=new Group();
  pan.name="pan";
  cake.name="pancake";
  root.add(pan,cake);
  // A flat blade without a raised lip lets the pancake slide onto the plate.
  part(pan,"griddle",new BoxGeometry(2*griddle.edge,.015,.27),0x404750,0,-.0075,0);
  for(const side of [-1,1]){
    part(pan,"bracket",new BoxGeometry(.037,.025,.016),0x404750,0,.005,side*.131);
  }
  return pancakeStation(root,part,pan,cake,occupied,plateState,["plate","griddle"]);
}
