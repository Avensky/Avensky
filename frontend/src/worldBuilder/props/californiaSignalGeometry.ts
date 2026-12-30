import { BoxGeometry, BufferGeometry, CylinderGeometry, TorusGeometry, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { combine, sweep } from "./californiaArm.ts";
import type { SignalPart } from "../roads/downtownFixtures.ts";
import { mastHardware } from "../roads/signalMast.ts";
import { signalLenses } from "./trafficSignal.ts";

export function californiaMast(post:SignalPart) {
  const m=mastHardware(post)!;
  const [w,h,d]=post.size;
  const {length,elevation,lampReach,lampHeight}=m;
  const neck=lampHeight-.28;
  const parts:BufferGeometry[]=[
    new CylinderGeometry(.076,.15,neck,12).translate(0,neck/2,0),
    new CylinderGeometry(.155,.23,.47,12).translate(0,.235,0),
    new CylinderGeometry(.244,.25,.085,12).translate(0,.0425,0),
    new CylinderGeometry(.093,.096,.19,12).translate(0,neck,0),
    new CylinderGeometry(.142,.148,.39,12).translate(0,elevation(0),0),
    new BoxGeometry(.21,.32,.30).translate(.089,elevation(0),.057),
    sweep(length,elevation,.122,.053,.135),
    sweep(lampReach,t=>neck-.05+.33*t/lampReach+.16*Math.sin(Math.PI*t/lampReach),.056,.032),
    new RoundedBoxGeometry(.66,.13,.32,2,.06).translate(lampReach,lampHeight+.075,0),
  ];
  if(post.name.startsWith("Signal · ")){
    for(const x of m.hangers){
      const a=new Vector3(x,m.top,0), b=new Vector3(x,elevation(x),.135);
      const rod=new CylinderGeometry(.016,.016,a.distanceTo(b),6);
      const delta=b.clone().sub(a);
      rod.rotateX(Math.atan2(delta.z,delta.y));
      parts.push(rod.translate(x,m.top+delta.y/2,delta.z/2),
        new BoxGeometry(.11,.06,.06).translate(x,m.top,0));
    }
  }
  return combine(parts).translate(-.443*w,0,0).scale(1/w,1/h,1/d);
}

// Work in the same normalized -X-facing frame as Downtown signal lenses.
// Recess the unlit glass, with individual cylindrical hoods and a dark border.
export function californiaHead(curb:boolean) {
  const parts:BufferGeometry[]=[
    new RoundedBoxGeometry(.075,.955,.96,1,.035).translate(.33,.514,-.189),
    new RoundedBoxGeometry(.39,.858,.716,1,.047).translate(.11,.514,-.189),
  ];
  for(const {y} of signalLenses){
    const hood=new CylinderGeometry(1,1,1,20,1,true,-Math.PI*.61,1.22*Math.PI);
    hood.rotateZ(Math.PI/2).rotateX(-Math.PI/2);
    hood.scale(.36,.117,.259);
    parts.push(hood.translate(-.26,y,-.189),
      new TorusGeometry(1,.068,5,20).rotateY(-Math.PI/2).scale(.08,.109,.244).translate(-.098,y,-.189));
  }
  if(curb){
    for(const y of [.25,.78])parts.push(new BoxGeometry(.61,.051,.09).translate(.66,y,-.189));
  }
  return combine(parts);
}
