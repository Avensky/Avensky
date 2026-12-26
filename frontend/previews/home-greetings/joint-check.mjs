// Thresholds are review tolerances on the Avensky rigs, in degrees and mm.
// A warning is a request for inspection. It does not certify mesh contact.
export const limits = {
  jointStep: [20,45], fingerStep: [28,55], fingerAngle: [110,145], handStep: [20,45],
  wristRoll: [55,90], forearmRoll: [120,160], wristBend: [58,68],
  reachMiss: [12,35], torsoDepth: [5,35], returnDrift: [15,40], returnAngle: [12,30],
};
export const titles = {
  jointStep:"Joint jump", fingerStep:"Finger jump", fingerAngle:"Finger rotation", handStep:"Hand flip",
  wristRoll:"Wrist twist", forearmRoll:"Forearm twist", wristBend:"Wrist bend",
  reachMiss:"Reach error", torsoDepth:"Inside torso estimate", returnDrift:"Hand return", returnAngle:"Return rotation",
};
export const units = key => ["reachMiss","torsoDepth","returnDrift"].includes(key) ? "mm" :
  key.endsWith("Step") ? "°/frame" : "°";
export const hz = 60;
const deg=180/Math.PI;
const cycles=new Set(["unloadDishwasher","loadDishwasher","rinseCup","washDishes","carryDishes","scrapeScraps","clearTable","stackPlates","packLeftovers","thankCook","lastPiece","raiseGlass","mealTalk","dishPass","napkin","bite","portion","dinnerCall","setPlaces","cookTogether","burnt","reheat","hotDish","ovenCheck","oven","plate","drain","boil","flip","seal","taste","season","batter","measure","sandwich","produce","groceries","leftovers","fridge","emptyFridge","wipe","stir","tea","milk","collar","makeup","facewash","mirror","rinse","brush","wash","dry","supper","photo","reply","selfie","novel","story","sip","pass","toast","chair","talk","showdown","five","dap"]);

// Use the shortest rotation. Equivalent q and -q must not trigger flips.
export function angle(a,b) {
  const dot=a.x*b.x+a.y*b.y+a.z*b.z+a.w*b.w;
  const size=q=>q.x*q.x+q.y*q.y+q.z*q.z+q.w*q.w;
  return 2*deg*Math.acos(Math.min(1,Math.abs(dot)/Math.sqrt(size(a)*size(b))));
}

// Swing/twist decomposition of inverse(bind) * current, projected onto
// the bone's own longitudinal axis in its prepared local coordinate system.
export function signedTwist(bind,q,axis) {
  const x=bind.w*q.x-bind.x*q.w-bind.y*q.z+bind.z*q.y;
  const y=bind.w*q.y-bind.y*q.w-bind.z*q.x+bind.x*q.z;
  const z=bind.w*q.z-bind.z*q.w-bind.x*q.y+bind.y*q.x;
  const w=bind.w*q.w+bind.x*q.x+bind.y*q.y+bind.z*q.z;
  const axial=x*axis.x+y*axis.y+z*axis.z;
  if (Math.abs(w)+Math.abs(axial)<1e-8) return NaN;
  return 2*deg*Math.atan2(w<0?-axial:axial,Math.abs(w));
}

export function twist(bind,q,axis) {
  return Math.abs(signedTwist(bind,q,axis));
}

export function torsoDepth(point,base,neck,radius=.15) {
  const dx=neck.x-base.x,dy=neck.y-base.y,dz=neck.z-base.z;
  const x=point.x-base.x,y=point.y-base.y,z=point.z-base.z;
  const k=Math.min(1,Math.max(0,(dx*x+dy*y+dz*z)/(dx*dx+dy*dy+dz*dz)));
  return 1000*(radius-Math.hypot(x-dx*k,y-dy*k,z-dz*k));
}

export function tracker() {
  const peaks=new Map();
  function record(key,part,value,t) {
    if(!Number.isFinite(value)) throw Error("Invalid "+key+" at "+part+" · "+t.toFixed(3)+" s");
    const [warn,fail]=limits[key], tag=key+"/"+part;
    let item=peaks.get(tag);
    if(!item) {
      item={key,part,value:0,time:0,hits:0,level:0};
      peaks.set(tag,item);
    }
    if(value>warn) item.hits++;
    if(value>item.value) {
      item.value=value;
      item.time=t;
      item.level=value>fail?2:value>warn?1:0;
    }
  }
  function result(){
    const rows=Array.from(peaks.values());
    const round=v=>Math.round(v*1000)/1000;
    const findings=rows.filter(v=>v.level).sort((a,b)=>b.level-a.level||a.time-b.time)
      .map(v=>({...v,value:round(v.value),unit:units(v.key)}));
    const maxima={};
    for(const r of rows) maxima[r.key]=round(Math.max(maxima[r.key]||0,r.value));
    return { findings,maxima };
  }
  return {record,result};
}

const point = bone => bone.position.clone().setFromMatrixPosition(bone.matrixWorld);

// Bind once, before any seeks. Reading final joint transforms matters here:
// hand targets alone cannot see an elbow roll or an IK discontinuity.
export function prepareProbe({sides,spine,neck,stage}) {
  const axis=(from,to)=>point(to).sub(point(from)).normalize()
    .applyQuaternion(from.getWorldQuaternion(from.quaternion.clone()).invert());
  const joints=[["Spine",spine],["Neck",neck]];
  const arms=sides.map(s=>{
    const side=s.right?"Right":"Left";
    for(const [name,joint] of [["shoulder",s.shoulder],["elbow",s.elbow],["wrist",s.hand],
      ["hip",s.thigh],["knee",s.calf],["ankle",s.foot]]) joints.push([side+" "+name,joint]);
    for(const {joint,name,segment} of s.fingers)joints.push([side+" "+name+" "+(segment+1),joint,joint.quaternion.clone()]);
    return {s,side,armAxis:axis(s.elbow,s.hand),handAxis:axis(s.hand,s.middle),
      elbow:s.elbow.quaternion.clone(),wrist:s.hand.quaternion.clone()};
  });
  return (id,returnFrom=null)=>{
    // A service clip begins standing and ends seated. Compare the hands
    // against the first seated frame before the invitation or transfer.
    const returnChecked=cycles.has(id) || ((id==="service" || id==="refill") && returnFrom!=null);
    const {record,result}=tracker();
    const earlier=joints.map(([,bone])=>bone.quaternion.clone());
    const hands=arms.map(()=>({}));
    let frames=0;
    function sample(frame,t,last) {
      const base=point(spine),top=point(neck);
      for(let i=0;i<joints.length;i++){
        const [part,bone,finger]=joints[i], q=bone.quaternion;
        if(!Number.isFinite(q.lengthSq()) || Math.abs(1-q.lengthSq())>.002) throw Error("Bad rotation on "+part);
        if(finger) record("fingerAngle",part,angle(finger,q),t);
        if(frames) record(finger?"fingerStep":"jointStep",part,angle(earlier[i],q),t);
        earlier[i].copy(q);
      }
      for(const [i,a] of arms.entries()){
        const {s,side}=a, hand=hands[i], f=frame[s.right?"right":"left"];
        const rotation=s.hand.getWorldQuaternion(s.hand.quaternion.clone());
        if(!frames || (returnFrom!=null && !hand.seated && t>=returnFrom)) {
          hand.seated=returnFrom!=null && t>=returnFrom;
          // The carry ends at another station. Compare return in the
          // actor's own frame, retaining the same millimetre tolerance;
          // all other clips still use their original room-space check.
          hand.start=id==="carryDishes"?stage.worldToLocal(f.center.clone()):f.center.clone();
          hand.first=rotation.clone();
        }
        if(frames) record("handStep",side,angle(hand.previous,rotation),t);
        hand.previous=rotation;
        record("forearmRoll",side,twist(a.elbow,s.elbow.quaternion,a.armAxis),t);
        record("wristRoll",side,twist(a.wrist,s.hand.quaternion,a.handAxis),t);
        const forearm=f.wrist.clone().sub(f.elbow),along=f.center.clone().sub(f.wrist);
        record("wristBend",side,deg*forearm.angleTo(along),t);
        record("reachMiss",side,1000*f.error,t);
        let depth=torsoDepth(f.center,base,top,.154);
        const p=f.wrist.clone();
        for(let j=0;j<=10;j++)depth=Math.max(depth,torsoDepth(p.lerpVectors(f.wrist,f.elbow,j/10),base,top));
        record("torsoDepth",side,depth,t);
        if(last && returnChecked) {
          record("returnDrift",side,1000*hand.start.distanceTo(id==="carryDishes"?stage.worldToLocal(f.center.clone()):f.center),t);
          record("returnAngle",side,angle(hand.first,rotation),t);
        }
      }
      frames++;
    }
    return {sample,report:()=>({frames,joints:joints.length,returnChecked,...result()})};
  };
}
