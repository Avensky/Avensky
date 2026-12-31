// Two signalized road junctions flanking a level crossing, in the installed
// coastal frame (east, up, south). See docs/road-reviews.md for provenance.
import { atGradeCrossings } from "../generation/railCrossings.ts";
import { approachPlan } from "./approachPlan.ts";
import { gradeStreet } from "./palmStreets.ts";
import { stationParking } from "./stationParking.ts";
import { intersectionMedians } from "./intersectionMedian.ts";
import { fitStreetWalks } from "./sideStreetFit.ts";
import { streetStandards } from "./streetSection.ts";
import { samplePalm } from "../../world/palmAvenue.ts";

type P=number[];
type Faces=P[][];
const {walk}=streetStandards;
// DOT 662042N. The signals, road grades and platform dimensions are fits.
export const palmStationSite={
  rail:{x:7410.74,z:14661.51,y:12.4,spacing:4.6},
  streets:[
    {x:7383.3,half:6.6,north:106,south:94,northName:"HOLLISTER ST",southName:"HOLLISTER ST",westWalk:true},
    {x:7458,half:5.6,north:156,south:85,northName:"STATION ACCESS",southName:"HARRIS AVE",westWalk:false},
  ],
  end:7558,
};

export function buildPalmStation(crossing:{stations:P[];bike:P[]},site=palmStationSite) {
  const [start,h,c,n,s,mn,ms,fall]=crossing.stations.at(-1)!;
  const [bx,by,bz]=crossing.bike.at(-1)!;
  const {x:track,z,y,spacing}=site.rail, width=12, end=site.end;
  if(c-n!==width || s-c!==width || bx!==start || bz<=s || ![h,c,fall,by,bz,track,z,y,end,spacing].every(Number.isFinite)
    || spacing<4 || spacing>5 || site.streets.length!==2) throw Error("Invalid station block tie-in");
  const junctions=site.streets.map(street=>{
    const {id,arms}=approachPlan(street,4,"signal",true);
    if(arms.length!==4 || street.half<5 || Math.min(street.north,street.south)<35 ||
       Math.abs(street.x-track)<street.half+17) throw Error("Signal overlaps rail clearance or lacks an approach");
    return {...street,id,arms};
  });
  const [first,last]=junctions;
  if(!(first.x<track && track<last.x && first.x-start>125 && end-last.x>60)) throw Error("Invalid signal order");
  const row=(x:number)=>[x,z,y,width,0];
  // Ease out of the four percent downgrade and flatten both junctions
  // and both rails. Preserve the lane crossfall at the old seam.
  const rows=gradeStreet([
    [start,c,h,width,fall],[start+5,c,h-.2,width,fall],
    [start+12,c,h-.29,width,fall],[start+29,c+.14,h+.12,width,.014],
    [start+66,c+.92,h+2,width,.009],[first.x-37,z,y-.94,width,.002],
    row(first.x-16),row(first.x-first.half),row(first.x+first.half),
    row(track-10.5),row(track),row(track+10.5),
    row(last.x-last.half),row(last.x+last.half),row(last.x+16),
    [end-20,z+.45,y+1.08,width,.012],[end,z+.6,y+1.08,width,.012],
  ],12);
  const link={rows,openings:junctions.map(j=>[j.x,j.half,1,1,1])};
  const north=z-134,south=z+96;
  // Use the editor's detector even when the survey stops exactly on rail.
  const hits=atGradeCrossings([[track,y,north],[track,y,south]],
    [{id:"Palm",width:2*width,elevated:false,points:rows.map(([x,v,h])=>[x,h,v])}],spacing/2);
  if(hits.length!==1 || Math.abs(hits[0].point[2]-z)>.001) throw Error("Missing level crossing");
  const rail={...site.rail,north,south,offset:hits[0].offset,
    opposite:[track-spacing/2-6.6,track-spacing/2-1.6,z-115,z-24,y+.4],
    platform:[track+spacing/2+1.6,track+spacing/2+6.6,z-115,z-24,y+.4]};
  const parking=stationParking(rail,last);
  const roads=junctions.flatMap(({x,north,south,half})=>[-1,1].map(d=>{
    if(x===last.x && d<0) return parking.access;
    const length=d<0?north:south;
    const controls=[[z+d*width,x,y,half,0],[z+d*24,x,y,half,0],[z+d*length,x,y-.45,half,.01]];
    return {rows:gradeStreet(d<0?controls.reverse():controls,12),openings:[]};
  }));
  const deck:Faces=[],soil:Faces=[],walks:Faces=[],bank:P[]=[],cut:P[]=[];
  function face(target:Faces,a:P,b:P,c:P) {
    const normal=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
    if(!(Math.abs(normal)>.0001)) throw Error("Degenerate station triangle");
    target.push(normal>0?[a,b,c]:[a,c,b]);
  }
  function quad(target:Faces,a:P,b:P,c:P,d:P) {
    face(target,a,b,c);face(target,a,c,d);
  }

  // One owner for each flush intersection. Side streets start at the
  // main street's edges and share both height and grade at the join.
  const extra=(x:number)=>Math.max(0,1-(x-start)/66);
  const pathWidth=bz+1.5-s;
  for(const street of [link,...roads]) {
    const main=street===link;
    const point=([u,v,l,w,g]:P,k:number,down=0)=>{
      const offset=w*k;
      return main?[u,l-Math.abs(offset)*g-down,v+offset]:[v+offset,l-Math.abs(offset)*g-down,u];
    };
    for(let i=1;i<street.rows.length;i++) {
      const a=street.rows[i-1],b=street.rows[i];
      for(const d of [-1,1]) quad(deck,point(a,0),point(a,d),point(b,d),point(b,0));
      if(main && extra(a[0])>0) {
        const path=(p:P)=>{
          const [u,l,v]=point(p,1),f=extra(u);
          return [u,l+f*(by-h+width*fall),v+f*pathWidth];
        };
        face(deck,point(a,1),path(a),point(b,1));
        if(extra(b[0])>0) face(deck,path(a),path(b),point(b,1));
      }
      const shoulder=(p:P,d:number)=>{
        const q=point(p,d,.38);
        q[main?2:0]+=d*(8+(main && d>0?extra(p[0])*pathWidth:0));
        return q;
      };
      quad(soil,shoulder(a,-1),shoulder(a,1),shoulder(b,1),shoulder(b,-1));
      const [u,,l,w]=a,[v,,m]=b;
      const [left,right,top,bottom]=main?[u,v,Math.min(a[1],b[1])-w,Math.max(a[1],b[1])+w+extra(u)*pathWidth]
        :[a[1]-w,a[1]+w,u,v];
      // Include every corner of a ten-metre source cell touching the outer walk.
      const margin=10+walk+.1;
      bank.push([left-margin,right+margin,top-margin,bottom+margin,Math.min(l,m)-.7]);
      cut.push([left-(main?0:2),right+(main?0:2),top-(main?2:0),bottom+(main?2:0)]);
    }
  }

  parking.install({deck,soil,walks,bank,cut,quad});

  // Lower the sidewalk beside the rail panels and platform ramp.
  const {runs,corners}=fitStreetWalks(roads,[link],[]);
  const strip=(run:P[])=>{
    for(let i=1;i<run.length;i++) {
      const a=run[i-1],b=run[i];
      quad(walks,a.slice(0,3),a.slice(3),b.slice(3),b.slice(0,3));
    }
  };
  for(const run of runs) {
    for(const p of run) {
      const f=extra(p[0]);
      if(f>0 && p[2]>c) {
        p[2]+=f*pathWidth;p[5]+=f*pathWidth;
        p[1]+=f*(by-h+width*fall);p[4]=p[1];
      }
      if(Math.abs(p[0]-track)<=10.501) p[1]=p[4]=y;
    }
    strip(run);
  }
  for(const {origin,arc} of corners) {
    strip(arc);
    for(let i=1;i<arc.length;i++) face(deck,origin,arc[i-1].slice(0,3),arc[i].slice(0,3));
  }
  // The rail bed stops at each walk. Neither carriageway gets a second
  // collision plane. The station ramp joins the outer edge of the walk.
  const edge=width+walk;
  for(const [a,b] of [[rail.north,z-edge],[z+edge,rail.south]]) {
    const w=track-(a===north?15:10),e=track+10;
    // Keep the verge below the ballast and the platform ramp toe.
    const base=y-.04;
    quad(soil,[w,base,a],[w,base,b],[e,base,b],[e,base,a]);
    bank.push([w-10,e+10,a-10,b+10,y-.45]);
    cut.push([w,e,a,b]);
  }
  for(const [left,right,top,bottom,high] of [rail.platform,rail.opposite])
    strip([[left,high,top,right,high,top],[left,high,bottom,right,high,bottom],[left,y,z-edge,right,y,z-edge]]);
  // Westbound drivers are already in the Hollister pocket at the first
  // gate. Keep both gate pads on the same alignment across the track gap.
  const from=first.x+first.half+6.4, to=last.x-last.half-6.4;
  const gap=spacing/2+2.2;
  const eastPad=track+rail.offset+4, westPad=track-rail.offset-.75;
  const startTurn=Math.min(eastPad+17,to-5);
  if(track-from<gap+6 || startTurn-eastPad<13) throw Error("No clearance for crossing islands");
  const beds=intersectionMedians({from,to,openings:[{x:track,half:gap}],
    stations:[track-rail.offset,track+rail.offset,westPad,
      ...Array.from({length:18},(_,i)=>eastPad+(startTurn-eastPad)*i/17)],
    limits:x=>{
      // The long S runs entirely east of the rails. Only the short,
      // shallow return at the Hollister crosswalk lies to the west.
      const east=x>track;
      const f=east?(x-eastPad)/(startTurn-eastPad):(westPad-x)/(westPad-from);
      const t=f<=0?0:f>=1?1:f*f*(3-2*f);
      const north=east?-1.93:.9, south=east?-1.25:1.58;
      return [z+.95+(north-.95)*t,z+1.95+(south-1.95)*t];
    },grade:()=>y});
  for(const bed of beds) strip(bed.map(([u,h,l,v,r])=>[u,h,l,u,v,r]));
  // Keep the I-5 lane boundaries before tapering to 3.55 m through lanes.
  const lanes=rows.map(([x,v,l,,g])=>{
    const f=extra(x);
    return [x,l,v,g,2.2+(c-mn-2.2)*f,2.2+(ms-c-2.2)*f,9.3,9.3+.5*f];
  });
  const guide=(dir:number)=>{
    const count=Math.ceil((end-20-start)/6);
    return Array.from({length:count+1},(_,i)=>{
      const x=start+(end-20-start)*i/count;
      const [,l,v,g,north,south,w,e]=samplePalm(lanes,x);
      // Continue the I-5 guides in their existing lanes through the signal.
      // Eastbound uses the outer lane, westbound uses the inner lane.
      const d=dir>0?(south+3*e)/4:(north*3+w)/4;
      return [x,l-d*g,v+dir*d];
    });
  };
  // Westbound curb lane, right into the two-way access, then left
  // into the first aisle. Refit the BRZ guide when the entrance moves.
  const lane=last.x+last.half/2, entry=lane+10.5, drive:P[]=[];
  for(const [x,l,v,g,n,,w] of lanes.slice().reverse()) {
    if(x<entry || x>last.x+49) continue;
    const d=(n+3*w)/4;
    drive.push([x,l-d*g,v-d]);
  }
  const turn=(x:number,v:number,r:number,angle:number,sign:number)=>{
    for(let i=0;i<=20;i++) {
      const a=angle+sign*i*Math.PI/40;
      drive.push([x+r*Math.cos(a),y,v+r*Math.sin(a)]);
    }
  };
  turn(entry,z-7.525-10.5,10.5,Math.PI/2,1);
  const aisle=parking.lot.aisles[1]-1.4;
  turn(lane-12,aisle+12,12,0,-1);
  drive.push([parking.lot.west+3.8,y,aisle]);
  const routes={east:guide(1),west:guide(-1).reverse(),parking:drive};
  return JSON.parse(JSON.stringify({junctions,rail,lanes,deck,soil,walks,bank,cut,beds,routes,lot:parking.lot},
    (_,v)=>typeof v==="number"?Math.round(v*10000)/10000:v));
}
