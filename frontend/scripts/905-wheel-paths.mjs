// Planar no-slip screen only. The GPS path guides the front axle midpoint.
// No steering rate, suspension, body overhang, tire patch or speed model.
import { barrierReview } from "./905-barrier-screen.mjs";
import { trackReview } from "./ramp-end-seam.mjs";

const offset=(p,yaw,along,across)=>({
  x:p.x+along*Math.cos(yaw)-across*Math.sin(yaw),
  z:p.z+along*Math.sin(yaw)+across*Math.cos(yaw),
});

function separation(p,a,b) {
  const dx=b.x-a.x, dz=b.z-a.z;
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz)));
  return Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz);
}

export function sweepAxles(points,wheelbaseM,stepM=.1,rearAllowanceM=0) {
  if (!Number.isFinite(rearAllowanceM) || rearAllowanceM<0 ||
      points.length<2 || ![wheelbaseM,stepM].every(n=>Number.isFinite(n) && n>0))
    throw Error("Invalid wheel path inputs");
  let yaw, peakSteerDeg=0, maxOfftrackM=0;
  const poses=[];
  for (let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i], dx=b.x-a.x, dz=b.z-a.z;
    const heading=Math.atan2(dz,dx), length=Math.hypot(dx,dz);
    // Start with the rear axle or bumper at the first point. Do not assume support
    // behind the approach, or extrapolate past the stub at the other end.
    const begin=i===1 ? wheelbaseM+rearAllowanceM : 0;
    if (!Number.isFinite(length) || length<=begin) throw Error("Short or invalid approach chord");
    yaw ??= heading;
    const diff=heading-yaw;
    const steer=Math.atan2(Math.sin(diff),Math.cos(diff));
    peakSteerDeg=Math.max(peakSteerDeg,Math.abs(steer)*180/Math.PI);
    const steps=Math.ceil((length-begin)/stepM);
    if (poses.length+steps+(i===1 ? 1 : 0)>100000) throw Error("Wheel path sample budget exceeded");
    for (let j=i===1 ? 0 : 1;j<=steps;j++) {
      // Exact no-slip evolution on each straight chord. The body heading
      // stays continuous when the front wheel direction changes at a join.
      const run=(length-begin)*j/steps;
      const angle=2*Math.atan(Math.tan(steer/2)*Math.exp(-run/wheelbaseM));
      yaw=heading-angle;
      // Preserve axis-aligned endpoints exactly at survey cell boundaries.
      const at=t=>({x:a.x+t*dx,z:a.z+t*dz});
      const front=j===steps ? b : at((begin+run)/length);
      const rear=angle===0 ? at((begin+run-wheelbaseM)/length) : offset(front,yaw,-wheelbaseM,0);
      let nearest=separation(rear,a,front);
      for (let k=1;k<i;k++) nearest=Math.min(nearest,separation(rear,points[k-1],points[k]));
      maxOfftrackM=Math.max(maxOfftrackM,nearest);
      poses.push({front,rear,yaw});
    }
  }
  return {poses,peakSteerDeg,maxOfftrackM};
}

export function wheelPaths(owners,points,wheelbaseM,trackM,stepM=.1) {
  if (!Number.isFinite(trackM) || trackM<=0) throw Error("Invalid track width");
  const {poses,peakSteerDeg,maxOfftrackM}=sweepAxles(points,wheelbaseM,stepM);
  const wheels=[];
  for (const axle of ["front","rear"]) for (const lateral of [-trackM/2,trackM/2]) {
    const {check,tracks}=trackReview(owners);
    let prior;
    for (const pose of poses) {
      const center=pose[axle];
      const current={
        x:center.x-lateral*(pose.front.z-pose.rear.z)/wheelbaseM,
        z:center.z+lateral*(pose.front.x-pose.rear.x)/wheelbaseM,
      };
      if (prior) check(prior,current,lateral);
      prior=current;
    }
    wheels.push({axle,lateral,...tracks});
  }
  return {wheelbaseM,trackM,stepM,poses:poses.length,peakSteerDeg,maxOfftrackM,wheels};
}

// Stock cuboids from avenlab-server/src/vehicle_setup.rs at e3f1187.
// Both have zero longitudinal and lateral collider translation. BRZ
// inherits its central steering limit via GT86 from AE86.
export const stock = [
  {id:"brz",frontZ:1.38,rearZ:-1.22,halfWidth:.89,halfLength:2.12,lockRad:.60},
  {id:"sierra",frontZ:2.0058,rearZ:-1.703,halfWidth:1.045,halfLength:2.934,lockRad:.66},
];

export function sweepBarriers(barriers,poses,stepM,{halfLength,halfWidth,frontZ,rearZ}) {
  const boxes=poses.map(({front,yaw})=>[-halfLength,halfLength].flatMap(end=>
    [-1,1].map(side=>offset(front,yaw,end-frontZ,side*Math.sign(end)*halfWidth))));
  return barrierReview(barriers,boxes,stepM,Math.hypot(frontZ+halfLength,halfWidth),frontZ-rearZ);
}

// Check the pavement under each box corner, including both overhangs.
// This cannot exclude obstacles inside the swept area or predict handling.
export function chassisPaths(owners,points,stepM=.1,barriers=[]) {
  return stock.map(({id,frontZ,rearZ,halfWidth,halfLength,lockRad})=>{
    const wheelbaseM=frontZ-rearZ;
    const {poses,peakSteerDeg}=sweepAxles(points,wheelbaseM,stepM,halfLength+rearZ);
    const dx=points[1].x-points[0].x, dz=points[1].z-points[0].z;
    const length=Math.hypot(dx,dz);
    const corners=[];
    for (const end of [-halfLength,halfLength]) for (const lateral of [-halfWidth,halfWidth]) {
      const {check,tracks}=trackReview(owners);
      let previous;
      for (const {front,yaw} of poses) {
        // The first rear bumper lies exactly across the start point.
        // Avoid subtracting the full length at the boundary of a grid cell.
        const current=!previous && end<0
          ? {x:points[0].x-lateral*dz/length,z:points[0].z+lateral*dx/length}
          : offset(front,yaw,end-frontZ,lateral);
        if (previous) check(previous,current,lateral);
        previous=current;
      }
      corners.push({end,lateral,...tracks});
    }
    const lockDeg=lockRad*180/Math.PI;
    const supported=corners.every(c=>c.intervals>0 && !c.gaps.length && !c.steps.length);
    const result={id,peakSteerDeg,lockDeg,corners,supported,withinLock:peakSteerDeg<=lockDeg};
    if (barriers.length && supported && result.withinLock) {
      result.barriers=sweepBarriers(barriers,poses,stepM,{halfLength,halfWidth,frontZ,rearZ});
    }
    return result;
  });
}
