import { makePieceObject, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch, type StreetTraffic } from "../document/terrainGrid.ts";
import { roadProfile } from "../roads/roadProfiles.ts";
import { meterPieces, circleYieldSigns, circleYieldOffset } from "../roads/streetControls.ts";

const rad = Math.PI / 180;
const asphalt = "#474c4d", paint = "#f2f0dd";
const bearings = [0, 90, 180, 270];
const steps = 48;
const lane = 3.65;

// Local +Z points south. Positive tangential distance is the approaching driver's right.
function point(angle:number, r:number, t=0, y=0):V3 {
  const c=Math.cos(angle*rad), s=Math.sin(angle*rad);
  return [c*r-s*t, y, -s*r-c*t];
}

export const circleKits = [
  {id:"circle-1", lanes:1, name:"Residential circle · 1 lane", use:"Four two-lane streets. Yield at the planted island."},
  {id:"circle-2", lanes:2, name:"District roundabout · 2 lanes", use:"Four four-lane streets. Stay in your lane through the circle."},
  {id:"circle-3", lanes:3, name:"Tijuana glorieta · 3 lanes", use:"Four six-lane streets. Signals meter entry. Yield to circulating vehicles."},
] as const;

export function fourArmRoundabout(count:1|2|3) {
  if (![1,2,3].includes(count)) throw Error("Use one to three circulating lanes.");
  const objects:LayoutObject[]=[];
  const profile=roadProfile("section-street-"+(2*count))!;
  const inner=4+count*8, outer=inner+lane*count, fork=outer+19;
  const halfMedian=profile.median/2, travel=count*profile.laneWidth;
  function grid(name:string, rows:V3[][], color:string, traffic?:StreetTraffic) {
    const o=terrainPatch("circle-"+objects.length,name,rows,color,"terrain-grid",color==="#728459"?"grass":"firm");
    if (traffic) o.terrain!.traffic=traffic;
    if (color===paint) o.solid=false;
    objects.push(o);
  }
  const band=(r:number, width:number, top=0, bottom=0) => Array.from({length:steps+1},(_,i) =>
    [point(i*360/steps,r+width,0,bottom),point(i*360/steps,r,0,top)]);
  grid("Planted central island",Array.from({length:steps/2},(_,i) =>
    [point((i+1)*360/steps,inner-.4,0,.18),point(-i*360/steps,inner-.4,0,.18)]),"#728459");
  grid("Mountable island curb",band(inner-.4,.4,.18),"#c4bcab");
  for(let i=0;i<count;i++) {
    const r=inner+i*lane;
    grid("Circulating lane "+(i+1),band(r,lane),asphalt,"one-way");
    if(i) {
      const stripe=band(r-.075,.15,.025,.025);
      for(let j=0;j<steps;j+=2) grid("Circular lane dash",stripe.slice(j,j+2),paint);
    }
  }
  for(const bearing of bearings) {
    const at=(r:number,t=0,y=0)=>point(bearing,r,t,y);
    const yaw=90+bearing;
    objects.push(makePieceObject(profile.piece,"arm-"+bearing,"Roundabout approach",
      at(fork+profile.piece.size[2]/2,0,-profile.pavement),yaw));
    // Share each swept boundary between adjacent lanes. End on an exact ring
    // vertex, tangent to circulation. The exit mirrors the entry and reverses travel.
    function edge(side:number, i:number, t:number) {
      const r=inner+i*lane, a=22.5*rad, u=1-t, offset=halfMedian+i*profile.laneWidth;
      const x=r*Math.cos(a), z=r*Math.sin(a);
      const along=u**3*fork+3*u*u*t*(outer+5)+3*u*t*t*(x+6*Math.sin(a))+t**3*x;
      const across=(u**3+3*u*u*t)*offset+3*u*t*t*(z-6*Math.cos(a))+t**3*z;
      return at(along,side*across,-.012*t);
    }
    for(const side of [1,-1]) {
      for(let i=0;i<count;i++) {
        const rows=Array.from({length:9},(_,j)=>[edge(side,i+1,j/8),edge(side,i,j/8)]);
        if(side<0) rows.reverse();
        grid((side>0?"Yield entry ":"Exit ")+(i+1),rows,asphalt,side>0?"yield":"one-way");
        if(i) for(const j of [0,2,4]) {
          grid("Approach lane dash",(side===1?[j+1,j]:[j,j+1]).map(k=>[-.022,.022].map(d=>{
            const p=edge(side,i+d,k/8);
            p[1]+=.024;
            return p;
          })),paint);
        }
      }
    }
    grid("Raised splitter island",[[fork,halfMedian],[outer+6,halfMedian],[outer+1,.16]]
      .map(([r,w])=>[at(r,w,.14),at(r,-w,.14)]),"#c4bcab");
    // Meter the straight approach upstream. A green releases the queue to
    // the separate yield line, never granting priority over the ring.
    if(count===3) {
      const meter=meterPieces[bearing%180===0?0:1];
      objects.push(makePieceObject(meter,"meter-"+bearing,meter.label,at(fork+2,halfMedian+travel+1),yaw));
      grid("Meter stop line",[fork+5.2,fork+4.8].map(r=>[at(r,halfMedian+travel,.04),at(r,halfMedian,.04)]),paint);
    }
    // Align the sign detector and teeth to the actual swept lane, including
    // the turn toward the first merge. Keep the post outside the widest lane.
    const yieldAt=.375, a=edge(1,0,yieldAt), b=edge(1,count,yieldAt);
    const facing=Math.atan2(a[2]-b[2],b[0]-a[0]);
    const offset=circleYieldOffset(count);
    const sign:V3=[(a[0]+b[0])/2+offset*Math.cos(facing),0,(a[2]+b[2])/2-offset*Math.sin(facing)];
    objects.push(makePieceObject(circleYieldSigns[count-1],"yield-"+bearing,"Yield to circulating traffic",sign,facing/rad));
    for(let i=0;i<count*3;i++) {
      const tooth=(d:number,t:number)=>{
        const p=edge(1,(i+.5)/3+d,yieldAt+t);
        p[1]=.025;
        return p;
      };
      grid("Yield pavement marking",[[tooth(.01,-.015),tooth(-.01,-.015)],
        [tooth(.11,.015),tooth(-.11,.015)]],paint);
    }
  }
  return objects;
}
