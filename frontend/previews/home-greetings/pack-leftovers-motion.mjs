// Pack a remaining portion into an OPEN reusable food box. Closing/sealing
// and fridge storage are separate actions: no invisible lid or teleport.
import {portionTake,portionState,portionPose,portionKinds} from "./portion-motion.mjs";
export {portionKinds as packKinds};
export const packBox={x:.213,z:.061,width:.20,depth:.235,floor:.806,wallTop:.829};
export function packLeftoversTake(kind="roll"){
  const base=portionTake(kind);
  return {...base,title:"Pack leftovers",cues:[[.92,"Reach for leftovers"],[1.55,"Grip"],[2.27,"Lift"],
    [3.40,"Move over container"],[4.24,"Set in container"],[4.84,"Release"],[6.8,"Rest"]]};
}
export function packLeftoversState(time,take=packLeftoversTake()){
  const q=portionState(time,take);
  // Same individually fitted finger-food grasp; destination is the box
  // floor. The portion clears the rim while crossing, then lowers vertically.
  q.center[0]+=(packBox.x-.212)*q.carry;
  q.center[1]+=(packBox.floor-.802)*q.carry;
  q.center[2]+=(packBox.z-.024)*q.carry;
  const owner=q.owner==="personal plate"?"food box":q.owner==="serving dish"?"leftover dish":q.owner;
  return {...q,owner,count:1,label:q.t<1.15?"Reach for leftovers":q.t<1.64?"Grip":q.t<2.27?"Lift":
    q.t<3.40?"Move over container":q.t<4.24?"Lower into container":q.t<4.84?"Release":q.t<6.62?"Return":"Packed"};
}
export function packLeftoversPose(p,time,take){
  const q=packLeftoversState(time,take),pose=portionPose(p,time,take);
  return {...pose,id:"packLeftovers",portion:q,packLeftovers:q,feet:[[-.13,0,0],[-.13,0,0]]};
}
