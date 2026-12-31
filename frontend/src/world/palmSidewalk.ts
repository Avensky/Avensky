import crossing from "../../../avenlab-server/src/world/palmCrossing.json" with { type:"json" };
import loop from "../../../avenlab-server/src/world/palmLoop.json" with { type:"json" };
import walks from "../../../avenlab-server/src/world/palmWalks.json" with { type:"json" };
import west from "../../../avenlab-server/src/world/palmWest.json" with { type:"json" };
import { northExits } from "../worldBuilder/roads/lotExit.ts";
import { palmWalkWidth } from "../worldBuilder/roads/palmWalks.ts";
import { avenueBrush, samplePalm } from "./palmAvenue.ts";
import { elevation } from "./palmNorthGarden.ts";
import { westSection } from "./palmWestSurface.ts";

const concrete=7, joint=20, white=3;

// The two-lane throat belongs to the walk layer between the outer
// westbound curb and the first side-street panel. Do not report the raised
// sections or the adjoining parcel driveway as road coverage.
export function onPalmApproach(x:number,z:number) {
  const exit=northExits.find(e=>Math.abs(x-e.x)<=e.width/2+e.radius);
  if(!exit)return false;
  const curb=westSection(x)[3];
  if(z>curb || z<curb-palmWalkWidth-exit.depth-1)return false;
  return z>=curb-palmWalkWidth || walks.lots.some(l=>Number.isFinite(elevation(l.deck,x,z)));
}

export function palmSidewalk() {
  const g=avenueBrush();
  // Keep the native strip's diagonal. The skirt is visual only, so it
  // cannot close a street mouth or snag wheels on an adjoining roadway.
  for(const run of walks.rows) for(let i=1;i<run.length;i++) {
    const a=run[i-1],b=run[i];
    const p=(r:number[],side:number,h=0)=>[r[0],r[1]+h,r[side]];
    g.quad(concrete,p(a,2),p(a,3),p(b,3),p(b,2));
    // The climbing shoulder falls by up to 1.4 m beyond Saturn. Seat
    // the retaining face into that bank but leave the clear span open.
    const bank=a[0]>=6515 && (b[0]<=7015.635 || a[0]>=7128);
    const bottom=bank?-1.8:-.45;
    for(const side of [2,3])
      g.quad(concrete,p(a,side),p(b,side),p(b,side,bottom),p(a,side,bottom));
    for(let x=Math.ceil(a[0]/3.5)*3.5;x+.018<b[0];x+=3.5) {
      const l=samplePalm([a,b],x),r=samplePalm([a,b],x+.018);
      g.quad(joint,p(l,2,.008),p(l,3,.008),p(r,3,.008),p(r,2,.008));
    }
  }
  // Fan asphalt only into the gap between the original two edges.
  // The flush concrete landing starts at the shared arc. Keep this
  // diagonal identical to the paging code even on a sloping corner.
  for(const {origin,arc,seam} of walks.corners) {
    const skirt=(p:number[],q:number[])=>{
      const low=([x,y,z]:number[])=>[x,y-.55,z];
      g.quad(concrete,p,q,low(q),low(p));
    };
    for(let i=1;i<arc.length;i++) {
      const a=arc[i-1].slice(0,3),b=arc[i].slice(0,3);
      const c=arc[i-1].slice(3),d=arc[i].slice(3);
      const up=(a[2]-origin[2])*(b[0]-origin[0])>(a[0]-origin[0])*(b[2]-origin[2]);
      // Split the first fan face at the surveyed seam. A separate
      // sliver along its edge would create a steep contact normal.
      const hinge=i===1 && seam ? seam : origin;
      if(hinge!==origin) g.tri(2,origin,hinge,b);
      if(up) {
        g.tri(2,hinge,a,b);
        g.quad(concrete,a,c,d,b);
      } else {
        g.tri(2,hinge,b,a);
        g.quad(concrete,a,b,d,c);
      }
      skirt(c,d);
      if(i===arc.length-1) skirt(b,d);
    }
  }
  // Project the paint onto the side street's own triangles, including
  // Saturn's crown, so the raised sidewalk stops before the crossing.
  function zebra(mesh:number[][][],x:number,strip:(u:number)=>number[]) {
    const point=(u:number,k:number)=>{
      const z=strip(u)[k];
      return [u,elevation(mesh,u,z)+.038,z];
    };
    g.quad(white,point(x-.22,0),point(x-.22,1),point(x+.22,1),point(x+.22,0));
  }
  for(const {x,half,north,south} of west.junctions) for(const d of [-1,1]) {
    if(!(d<0?north:south)) continue;
    for(let c=x-half+.5;c<x+half;c++)
      zebra(west.deck,c,u=>{
        const z=westSection(u)[d<0?3:4];
        return d<0?[z-palmWalkWidth+.06,z-.06]:[z+.06,z+palmWalkWidth-.06];
      });
  }
  // The southbound loop peels off at a shallow angle. Clip the crossing
  // to the two tapered landings without extending the curb onto asphalt.
  const left=walks.rows[walks.rows.length-2],right=walks.rows[walks.rows.length-1];
  for(let x=6986;x<=7014;x++)
    zebra(loop.deck,x,u=>{
      const n=samplePalm(crossing.stations,u)[3];
      const a=u<right[0][0]?n-palmWalkWidth:samplePalm(right,u)[3];
      const b=u>left[left.length-1][0]?n:samplePalm(left,u)[2];
      return [a+.045,b-.045];
    });
  const returns=avenueBrush();
  for(const lot of walks.lots) {
    for(const [a,b,c] of lot.deck) g.tri(2,a,b,c);
    // The upstand follows the outside of each return. The entire width
    // across the public walk is flush, including the two tangent points.
    for(const edge of lot.curbs) for(let i=1;i<edge.length;i++) {
      const a=edge[i-1],b=edge[i];
      const dx=b[0]-a[0],dz=b[2]-a[2],scale=.16/Math.hypot(dx,dz);
      const top=([x,y,z]:number[],k=0)=>[x+dz*k,y+.12,z-dx*k];
      returns.quad(concrete,a,top(a),top(b),b);
      returns.quad(concrete,top(a),top(a,scale),top(b,scale),top(b));
      returns.quad(concrete,top(a,scale),[a[0]+dz*scale,a[1]-.65,a[2]-dx*scale],
        [b[0]+dz*scale,b[1]-.65,b[2]-dx*scale],top(b,scale));
    }
  }
  return [...g.finish(),...returns.finish()];
}
