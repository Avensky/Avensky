import type { LayoutObject, V3 } from "../document/layoutDocument.ts";

import { viaductPaint } from "./threeCityViaductPaint.ts";
import { districtAsphalt, downtownPavement, downtownAsphaltSlabs } from "../roads/threeCityStreet.ts";

type Row = [V3,V3];
type Segment = { a: Row; b: Row; style: "street"|"avenue"|"ramp"; station: number;
  x: number; z: number; dx: number; dz: number; length: number; width: number };
const mix = (a: V3,b: V3,t: number): V3 =>
  [a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])];
const width = (r: Row) => Math.hypot(r[0][0]-r[1][0],r[0][2]-r[1][2]);

function roadSegments(objects: LayoutObject[]) {
  const segments: Segment[]=[];
  for (const o of objects) {
    const yaw=o.yaw*Math.PI/180, c=Math.cos(yaw), s=Math.sin(yaw);
    const world = (u: number,h: number,v: number): V3 =>
      [o.position[0]+u*c+v*s,o.position[1]+h,o.position[2]-u*s+v*c];
    let station=0;
    function add(a: Row,b: Row,style: Segment["style"]) {
      const [x,,z]=mix(...a,.5), [u,,v]=mix(...b,.5);
      const length=Math.hypot(u-x,v-z);
      if(length<.05)return;
      segments.push({a,b,style,station,x,z,dx:(u-x)/length,dz:(v-z)/length,
        length,width:(width(a)+width(b))/2});
      station+=length;
    }
    // The regional survey used to serialize a separate non-solid grid
    // per centerline. Derive those stripes from the resident pavement.
    const regional = o.terrain?.traffic === "two-way" && /^(?:bi-|bay-)/.test(o.id) &&
      !/^bi-(matadero-bridge|soler-cut|soler-tunnel|internacional-approach|internacional-deck|aeropuerto-deck|aeropuerto-approach)-/.test(o.id);
    if(districtAsphalt(o) || regional) {
      const points=o.terrain!.points, scale=(p: V3)=>world(p[0]*o.size[0],p[1]*o.size[1],p[2]*o.size[2]);
      const style=o.id.includes("-gateway-") ? "ramp" : o.id.includes("-street-") ? "street" : "avenue";
      for(let i=0;i+3<points.length;i+=2) add([scale(points[i]),scale(points[i+1])],
        [scale(points[i+2]),scale(points[i+3])],style);
    } else if(downtownPavement(o)) {
      // The Downtown atlas groups perpendicular slabs, intersections and alleys
      // in a single object. Paint only the broad asphalt strips, in part space.
      for(const p of downtownAsphaltSlabs(o)) {
        const [w,h,d]=p.size.map((n,i)=>n*o.size[i]);
        if(Math.max(w,d)<1.6*Math.min(w,d))continue;
        const [u,y,v]=p.position.map((n,i)=>n*o.size[i]);
        const row=(t: number): Row => [-.5,.5].map(f=>
          world(u+w*(w>d?t:f),y+h/2+(p.rise??0)*o.size[1]*(w>d?t:f),v+d*(w>d?f:t))) as Row;
        add(row(-.5),row(.5),"avenue");
      }
    }
  }
  return segments;
}

// Return the distance interval of a stripe that overlaps a transverse road
// surface at the same elevation. A short terrain cell can lie entirely inside
// another road even when neither of its endpoints is the intersection center.
function crossing(a: Segment,b: Segment): [number,number]|undefined {
  if(Math.abs(a.dx*b.dx+a.dz*b.dz)>.82)return;
  const x=a.x-b.x, z=a.z-b.z, half=b.width/2+.35;
  if(Math.abs(x)>a.length+b.length+half || Math.abs(z)>a.length+b.length+half)return;
  let lo=0,hi=a.length;
  for(const [start,rate,min,max] of [
    [x*b.dx+z*b.dz,a.dx*b.dx+a.dz*b.dz,-.25,b.length+.25],
    [z*b.dx-x*b.dz,a.dz*b.dx-a.dx*b.dz,-half,half],
  ]) {
    if(Math.abs(rate)<1e-7) { if(start<min || start>max)return; }
    else {
      const p=(min-start)/rate,q=(max-start)/rate;
      lo=Math.max(lo,Math.min(p,q));hi=Math.min(hi,Math.max(p,q));
      if(lo>=hi)return;
    }
  }
  const mid=(lo+hi)/2, t=mid/a.length;
  const u=Math.max(0,Math.min(1,((x+mid*a.dx)*b.dx+(z+mid*a.dz)*b.dz)/b.length));
  const centerY=(s: Segment,v: number)=>(s.a[0][1]+s.a[1][1])*(1-v)/2+(s.b[0][1]+s.b[1][1])*v/2;
  if(Math.abs(centerY(a,t)-centerY(b,u))<.5)return [lo,hi];
}

/** Non-colliding top faces in metres, shared by the editor and live game. */
export function cityRoadPaint(objects: LayoutObject[]) {
  const {yellow,white,concrete}=viaductPaint(objects);
  const roads=roadSegments(objects);
  // The strips stream in city sectors. Limit crossing tests to shared cells,
  // including both widths, so rebuilding a sector never scans every pair.
  const cells=new Map<string,Segment[]>();
  function visitCells(seg: Segment,visit: (key: string)=>void) {
    const endX=seg.x+seg.dx*seg.length, endZ=seg.z+seg.dz*seg.length;
    const pad=seg.width/2+1;
    const x0=Math.floor((Math.min(seg.x,endX)-pad)/40), x1=Math.floor((Math.max(seg.x,endX)+pad)/40);
    const z0=Math.floor((Math.min(seg.z,endZ)-pad)/40), z1=Math.floor((Math.max(seg.z,endZ)+pad)/40);
    for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++)visit(x+","+z);
  }
  for(const seg of roads)visitCells(seg,key=>{
    const bucket=cells.get(key);
    if(bucket)bucket.push(seg);
    else cells.set(key,[seg]);
  });
  const quad=(out: number[],a: V3,b: V3,c: V3,d: V3)=>{
    for(const p of [a,b,c,c,b,d])out.push(p[0],p[1]+.026,p[2]);
  };
  for(const seg of roads) {
    const cuts: [number,number][]=[];
    const nearby=new Set<Segment>();
    visitCells(seg,key=>{for(const other of cells.get(key)!)nearby.add(other);});
    for(const other of nearby) {
      if(other===seg)continue;
      const interval=crossing(seg,other);
      if(interval)cuts.push(interval);
    }
    // The outer viaduct asphalt has its own authored paint and open turn bays.
    if(seg.style==="ramp" && seg.station<8)cuts.push([0,Math.min(seg.length,8-seg.station)]);
    cuts.sort((a,b)=>a[0]-b[0]);
    function paint(from: number,to: number) {
      if(to-from<.02)return;
      const stripe=(out: number[],l: number,r: number,offset: number)=>{
        const edge=(row: Row,side: number)=>mix(...row,.5+(offset+side*.08)/width(row));
        const at=(distance: number,side: number)=>mix(edge(seg.a,side),edge(seg.b,side),distance/seg.length);
        quad(out,at(l,-1),at(l,1),at(r,-1),at(r,1));
      };
      if(seg.style==="street") {
        const begin=seg.station+from,end=seg.station+to;
        for(let i=Math.floor(begin/9)*9;i<end;i+=9) {
          const l=Math.max(begin,i),r=Math.min(end,i+3);
          if(r>l)stripe(yellow,l-seg.station,r-seg.station,0);
        }
      } else {
        stripe(yellow,from,to,-.15);stripe(yellow,from,to,.15);
      }
      if(seg.style==="ramp") {
        stripe(white,from,to,-seg.width/2+.55);stripe(white,from,to,seg.width/2-.55);
      }
    }
    let start=0;
    for(const [l,r] of cuts) { if(l>start)paint(start,l);start=Math.max(start,r); }
    paint(start,seg.length);
  }
  // Draw a stop bar only on the incoming half of each controlled approach.
  const junctions=new Map<string,LayoutObject[]>();
  for(const o of objects) {
    if(o.piece!=="downtown-signal-post")continue;
    const key=o.id.replace(/-(?:east|west|north|south)bound-post$/,"");
    if(key===o.id)continue;
    if(!junctions.has(key))junctions.set(key,[]);
    junctions.get(key)!.push(o);
  }
  for(const posts of junctions.values()) {
    if(posts.length!==4)continue;
    const cx=posts.reduce((n,p)=>n+p.position[0]/4,0),cz=posts.reduce((n,p)=>n+p.position[2]/4,0);
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const x=cx-8*dx,z=cz-8*dz;
      const seg=roads.find(a=>Math.abs(a.dx*dx+a.dz*dz)>.98 &&
        Math.abs((x-a.x)*a.dz-(z-a.z)*a.dx)<.25 &&
        (x-a.x)*a.dx+(z-a.z)*a.dz>=0 && (x-a.x)*a.dx+(z-a.z)*a.dz<=a.length);
      if(!seg)continue;
      const t=((x-seg.x)*seg.dx+(z-seg.z)*seg.dz)/seg.length;
      const y=mix(mix(...seg.a,.5),mix(...seg.b,.5),t)[1];
      const at=(u: number,v: number): V3=>[x+dx*u-dz*v,y,z+dz*u+dx*v];
      const end=seg.width/2-.35;
      quad(white,at(-.2,.32),at(-.2,end),at(.2,.32),at(.2,end));
    }
  }
  return {white,yellow,concrete};
}
