import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { fitBendJoints } from "./bendJoints.ts";
import { colliderBox } from "./excavation.ts";
import { landscapeRoad } from "./lakeAster.ts";
import { roadEdges } from "./roadEdges.ts";

const radius=420;

// Grade the inside of the viaduct bend into the flat urban and marina
// borders. Leave a full grid diagonal clear on either side of the deck.
export function soundHills(summit:LayoutObject,terminal:LayoutObject) {
  const cx=summit.position[0]+radius, cz=terminal.position[2]+radius;
  const rows=Array.from({length:11},(_,j)=>Array.from({length:17},(_,i):V3=>{
    const x=-752+32*i,z=-508+29.4*j;
    const inland=radius-Math.hypot(x-cx,z-cz);
    const weight=Math.max(0,Math.min(1,(inland-54)/74));
    const slope=weight*Math.sin(Math.PI*j/10)*Math.sin(Math.PI*i/16);
    const folds=32+10*Math.cos(.033*x+.025*z)+6*Math.sin(.017*x-.056*z);
    return [x,-.16+folds*slope,z];
  }));
  return terrainPatch("regional-land-sound","Sound foothills",rows,"#597348","terrain-grid","grass");
}

// A quarter circle between two tangent approaches. Ease the grade in and
// out to meet the two existing circuits exactly at street level.
export function regionalViaduct(summit:LayoutObject,terminal:LayoutObject) {
  const [x,,z]=summit.position,[u,,v]=terminal.position;
  const cx=x+radius, cz=v+radius, steps=48;
  const path:V3[]=[];
  for(let i=0;i<18;i++) path.push([x,0,z-6+(cz-z+6)*i/18]);
  for(let i=0;i<steps;i++) {
    const a=Math.PI/2*i/steps;
    path.push([cx-radius*Math.cos(a),11*Math.sin(2*a)**2,cz-radius*Math.sin(a)]);
  }
  for(let i=0;i<=17;i++) path.push([cx+(u-6-cx)*i/17,0,v]);
  const neighbors:[V3,V3]=[[x,0,z],[u,0,v]];
  const roads=landscapeRoad(path,"skyway",()=>"Sound Viaduct");
  fitBendJoints(roads,path,neighbors);
  const rails=roadEdges(path,11,(side,i)=>"sky-rail-"+side+"-"+i,neighbors);
  // Only trim the physical floor. Preserve the lane sockets encoded by
  // the editing envelope where the approach parallels the Airfield grid.
  for(const road of roads) {
    const widthAxis=road.parts[0].rise?2:0;
    road.parts[0].size[widthAxis]=11.6/road.size[widthAxis];
  }
  // Interrupt the median at the start gantry instead of embedding a
  // detachable rail in its western support post.
  const end=rails.at(-1)!;
  const from=end.position[0]-end.size[0]/2, to=end.position[0]+end.size[0]/2;
  end.position[0]=(from-13)/2;
  end.size[0]=-13-from;
  rails.push(colliderBox("sky-rail-post","highway-guardrail",[(-11+to)/2,0,end.position[2]],
    [11+to,1.05,.4],"#9da9aa"));
  const piers:LayoutObject[]=[];
  for(let i=20;i<66;i+=4) {
    const [px,h,pz]=path[i];
    const yaw=90-(i-18)*90/steps;
    piers.push(colliderBox("sky-pier-"+i,"viaduct-pier",[px,-6,pz],[3,h+5.63,8],"#8c9292",yaw));
  }
  return [...roads,...rails,...piers];
}
