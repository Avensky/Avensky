import { delawareAccess } from "../worldBuilder/roads/channelizedAccess.ts";
import { forkApproach, palmFork } from "../worldBuilder/roads/palmFork.ts";
import { roadArrow,type avenueBrush } from "./palmAvenue.ts";
import { westSection } from "./palmWestSurface.ts";
import west from "../../../avenlab-server/src/world/palmWest.json" with {type:"json"};

export function delawareMarkings(g:ReturnType<typeof avenueBrush>) {
  const {point,length}=delawareAccess(west.sections);
  // One lane away from the highway, one right-only return. Stop the
  // centre stripe at the tip of the island, clear of the Palm approach.
  const cross=(s:number,r:number)=>point(s,r,.067);
  g.quad(3,cross(6,-.97),cross(6,-.52),cross(6.37,-.52),cross(6.37,-.97));
  for(let s=20.5;s<length;s+=2) {
    const end=Math.min(s+2,length);
    g.quad(3,cross(s,-.015),cross(s,.015),cross(end,.015),cross(end,-.015));
  }
  for(const dir of [-1,1])
    roadArrow(g,(s,d)=>cross(32+s*dir,dir*(.5+d/3.95)),dir===1?0:1);
  // The departing curb lane curves across the far-side shoulder and
  // merges into the existing outer through lane after the gore.
  const edge=(x:number,k:number)=>{
    const a=westSection(x),z=a[3]+k;
    return [x,a[1]-(a[2]-z)*a[7]+.051,z];
  };
  // Stop only the four signal-controlled lanes. The curb branch has
  // already peeled away before the signal line.
  const bar=(x:number,inside:boolean)=>{
    const row=westSection(x), {outer,yellow}=forkApproach(row);
    return edge(x,(inside?yellow-.15:outer+.15)-row[3]);
  };
  const limit=palmFork.opening[1]+.85;
  g.quad(3,bar(limit,false),bar(limit,true),bar(limit+.37,true),bar(limit+.37,false));
  for(let x=palmFork.right.rejoin;x<4306;x+=4) {
    const k=(u:number)=>3.65*Math.min(1,(u-4260)/32);
    g.quad(3,edge(x,k(x)-.08),edge(x,k(x)+.08),edge(x+2,k(x+2)+.08),edge(x+2,k(x+2)-.08));
  }
}
