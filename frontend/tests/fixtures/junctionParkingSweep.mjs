// Offline envelope for the Junction Block's level straights and circular arc.
// Poses use game X/Z and heading from +X toward -Z. Reverse the pose order
// to back along the same path while retaining the vehicle's orientation.
import RAPIER from "@dimforge/rapier3d-compat";

export function junctionParkingSweep(world, poses) {
  const halfLength=2.2, halfWidth=.9;
  const cornerRadius=Math.hypot(halfLength,halfWidth);
  for (let i=1;i<poses.length;i++) {
    const [x,z,a]=poses[i-1], [nextX,nextZ,b]=poses[i];
    const dx=nextX-x, dz=nextZ-z;
    const turn=Math.abs(b-a), heading=(a+b)/2;
    // Every center on the circular arc is within the sagitta of the chord.
    // Each corner rotates through at most half the interval's angle from
    // this fixed heading. Expand only horizontally to enclose both motions.
    const sagitta=Math.hypot(dx,dz)*Math.tan(turn/4)/2;
    const padding=sagitta+2*cornerRadius*Math.sin(turn/4);
    const body=new RAPIER.Cuboid(halfLength+padding,.65,halfWidth+padding);
    const rotation={x:0,y:Math.sin(heading/2),z:0,w:Math.cos(heading/2)};
    const hit=world.castShape({x,y:4.8,z},rotation,{x:dx,y:0,z:dz},body,1,true);
    if (hit) return {from:i-1,to:i,objectId:hit.collider.parent().userData.id};
  }
  return null;
}
