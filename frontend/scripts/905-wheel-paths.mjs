// Planar no-slip screen only. The GPS path guides the front axle midpoint.
// No steering rate, suspension, body overhang, tire patch or speed model.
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

export function sweepAxles(points,wheelbaseM,stepM=.1) {
  if (points.length<2 || ![wheelbaseM,stepM].every(n=>Number.isFinite(n) && n>0))
    throw Error("Invalid wheel path inputs");
  let yaw, peakSteerDeg=0, maxOfftrackM=0;
  const poses=[];
  for (let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i], dx=b.x-a.x, dz=b.z-a.z;
    const heading=Math.atan2(dz,dx), length=Math.hypot(dx,dz);
    // Start with the rear axle on the first point. Do not assume support
    // behind the approach, or extrapolate past the stub at the other end.
    const begin=i===1 ? wheelbaseM : 0;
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
