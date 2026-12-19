import { regionalSection } from "../roads/regionalSections.ts";
import { excavationRun } from "../generation/excavationProfile.ts";
import type { LayoutObject, V3 } from "../document/layoutDocument.ts";

import { viaductPaint } from "./threeCityViaductPaint.ts";
import { districtAsphalt, downtownPavement, downtownAsphaltSlabs } from "../roads/threeCityStreet.ts";
import { southBayPaintSection, southBayTerminal, type SouthBayPaintSection } from "../roads/southBayStreet.ts";

import { deckStations, type DeckRow } from "./southBayStation.ts";

type Row = [V3,V3];
type Segment = { profile?: ReturnType<typeof regionalSection>; southBay?: SouthBayPaintSection; a: Row; b: Row; style: "street"|"avenue"|"ramp"|"crossing"; station: number;
  deck?: [DeckRow,DeckRow];
  x: number; z: number; dx: number; dz: number; length: number; width: number };
const mix = (a: V3,b: V3,t: number): V3 =>
  [a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])];
const width = (r: Row) => Math.hypot(r[0][0]-r[1][0],r[0][2]-r[1][2]);

function roadSegments(objects: LayoutObject[]) {
  const segments: Segment[]=[];
  const legacy=new Set(objects.filter(o=>o.piece==="road-markings").map(o=>o.id.split("-paint-")[0]));
  for (const o of objects) {
    const yaw=o.yaw*Math.PI/180, c=Math.cos(yaw), s=Math.sin(yaw);
    const world = (u: number,h: number,v: number): V3 =>
      [o.position[0]+u*c+v*s,o.position[1]+h,o.position[2]-u*s+v*c];
    const profile=o.terrain?.traffic==="two-way" ? regionalSection(o.id) : undefined;
    const southBay=southBayPaintSection(o);
    let station=southBay?.startStation??profile?.station??0;
    function add(a: Row,b: Row,style: Segment["style"],deck?: [DeckRow,DeckRow]) {
      const [x,,z]=mix(...a,.5), [u,,v]=mix(...b,.5);
      const length=Math.hypot(u-x,v-z);
      if(length<.05)return;
      if (deck && southBay?.lanes.backward) {
        deck=[{...deck[0],station},{...deck[1],station:station+length}];
      }
      segments.push({a,b,profile,southBay,style,deck,station:deck?.[0].station??station,x,z,dx:(u-x)/length,dz:(v-z)/length,
        length,width:(width(a)+width(b))/2});
      station+=length;
    }
    // The regional survey used to serialize a separate non-solid grid
    // per centerline. Derive those stripes from the resident pavement.
    const regional = o.terrain?.traffic === "two-way" && /^(?:bi-|bay-)/.test(o.id) &&
      !legacy.has(o.id.slice(0,o.id.lastIndexOf("-")));
    if(southBay || districtAsphalt(o) || regional) {
      const points=o.terrain!.points, scale=(p: V3)=>world(p[0]*o.size[0],p[1]*o.size[1],p[2]*o.size[2]);
      const style=southBay ? southBay.kind==="ramp" ? "ramp" : southBay.lanes.backward ? "street" : "avenue" :
        o.id.includes("-gateway-") ? "ramp" : o.id.includes("-street-") ? "street" : "avenue";
      const deck=southBay && deckStations(o,southBay);
      for(let i=0;i+3<points.length;i+=2) add([scale(points[i]),scale(points[i+1])],
        [scale(points[i+2]),scale(points[i+3])],style,deck && [deck[i/2],deck[i/2+1]]);
    } else if(o.piece==="excavated-road" && o.id.startsWith("bin-")) {
      // Local street paint is authored on its slab. Include the street only
      // as a cutout so the freeway edge opens at its actual feeder mouth.
      const run=excavationRun(o);
      if(!run)continue;
      const edge=o.size[o.parts[0].rise?2:0]/2;
      const row=(p:V3):Row=>[-edge,edge].map(d=>[p[0]+d*(o.parts[0].rise?s:c),p[1],
        p[2]+d*(o.parts[0].rise?c:-s)]) as Row;
      add(row(run.a),row(run.b),"crossing");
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
    if(seg.style==="crossing")continue;
    const cuts: [number,number][]=[];
    const nearby=new Set<Segment>();
    visitCells(seg,key=>{for(const other of cells.get(key)!)nearby.add(other);});
    for(const other of nearby) {
      if(other===seg)continue;
      const interval=crossing(seg,other);
      if(interval)cuts.push(interval);
    }
    // The outer viaduct asphalt has its own authored paint and open turn bays.
    if(seg.style==="ramp" && !seg.southBay && seg.station<8)cuts.push([0,Math.min(seg.length,8-seg.station)]);
    // Leave the ends of local approaches and merge ramps open. The source
    // overhang caps join collision; they are not additional marked lane length.
    const metric=seg.deck ? (seg.deck[1].station-seg.station)/seg.length : 1;
    if(metric<1e-6)continue;
    if(seg.southBay && !["freeway","transition"].includes(seg.southBay.kind)) {
      const gap=seg.southBay.kind==="ramp" ? 5 : 6;
      if(seg.southBay.first && seg.station<gap)cuts.push([0,Math.min(seg.length,(gap-seg.station)/metric)]);
      if(seg.southBay.last) {
        const end=(seg.southBay.endStation-gap-seg.station)/metric;
        if(end<seg.length)cuts.push([Math.max(0,end),seg.length]);
      }
    }
    cuts.sort((a,b)=>a[0]-b[0]);
    function paint(from: number,to: number) {
      if(seg.profile){
        from=Math.max(from,seg.profile.begin-seg.station);
        to=Math.min(to,seg.profile.end-seg.station);
      }
      if(to-from<.02)return;
      const stripe=(out: number[],l: number,r: number,offset: number)=>{
        const edge=(row: Row,side: number)=>mix(...row,.5+(offset+side*.08)/width(row));
        const at=(distance: number,side: number)=>mix(edge(seg.a,side),edge(seg.b,side),distance/seg.length);
        quad(out,at(l,-1),at(l,1),at(r,-1),at(r,1));
      };
      if(seg.southBay && seg.deck) {
        const section=seg.southBay, count=section.lanes.forward+section.lanes.backward;
        const span=section.width, laneWidth=Math.min(3.65,span/count), oneWay=!section.lanes.backward;
        // Use fractions of the actual two-edge rows. Each painted polygon is
        // split on the native collision diagonal, including on banked/resized grids.
        const [start,end]=seg.deck;
        const fraction=(row:DeckRow,x:number)=>Math.min(1,Math.max(0,(x-row.left)/(row.right-row.left)));
        // A taper changes width on one side. Interpolating the two
        // fractions across a whole triangle can bow a stripe into a car.
        // Intersect the straight lane in XZ, then lift each piece to its face.
        const b=seg.a[1],c=seg.b[0],dx=c[0]-b[0],dz=c[2]-b[2];
        const side=(p:V3)=>Math.abs((p[0]-b[0])*dz-(p[2]-b[2])*dx);
        const trace=(across:number)=>{
          const p=mix(...seg.a,fraction(start,across)),q=mix(...seg.b,fraction(end,across));
          const u=side(p),t=u/Math.max(1e-10,u+side(q)),hit=mix(p,q,t);
          const along=((hit[0]-b[0])*dx+(hit[2]-b[2])*dz)/Math.max(1e-10,dx*dx+dz*dz);
          hit[1]=b[1]+along*(c[1]-b[1]);
          const split=t*seg.length;
          return {split,at:(d:number)=>d<split?mix(p,hit,d/split):
            split>=seg.length?q:mix(hit,q,(d-split)/(seg.length-split))};
        };
        const line=(out:number[],offset:number,l=from,r=to)=>{
          if(r<=l)return;
          const lo=trace(offset-.075),hi=trace(offset+.075);
          const x=Math.max(l,Math.min(r,lo.split)),y=Math.max(l,Math.min(r,hi.split));
          if(x>l || y>l)quad(out,lo.at(l),hi.at(l),lo.at(x),hi.at(y));
          if(x<r || y<r)quad(out,lo.at(x),hi.at(y),lo.at(r),hi.at(r));
        };
        const dash=(offset:number)=>{
          const period=["freeway","transition"].includes(section.kind) ? 14 : 9, markLength=period===14 ? 4 : 3;
          for(let mark=Math.floor((seg.station+from*metric)/period)*period-seg.station;mark<to*metric;mark+=period) {
            const a=Math.max(from,mark/metric),b=Math.min(to,(mark+markLength)/metric);if(b>a+.001)line(white,offset,a,b);
          }
        };
        const edge=Math.min(span/2-.22,count*laneWidth/2);
        if(oneWay) {
          // US directional carriageways and single-lane ramps: yellow inside,
          // white outside; never a yellow centre line through a one-way ramp.
          // The SR-54 right fork shares pavement with the outside lane
          // twice. Leave each overlapping shoulder open until the gore.
          const branch=section.roadId==="ramp-sr54-e-street";
          const terminal=(southBayTerminal(section)-36-seg.station)/metric;
          const mouth=(35-seg.station)/metric;
          line(yellow,-edge,branch?Math.max(from,mouth):from,branch?Math.min(to,terminal):to);
          line(white,edge,section.roadId==="ramp-sr54-i5-landing"?Math.max(from,mouth):from,
            section.roadId==="ramp-i5-e-street"?Math.min(to,terminal):to);
          for(let lane=1;lane<count;lane++)dash(-count*laneWidth/2+lane*laneWidth);
        } else {
          line(yellow,-.13);line(yellow,.13);line(white,-edge);line(white,edge);
          for(let lane=1;lane<section.lanes.forward;lane++)dash(lane*laneWidth);
          for(let lane=1;lane<section.lanes.backward;lane++)dash(-lane*laneWidth);
        }
      } else if(seg.profile) {
        const {width:span,median,lanes,laneWidth,shoulder}=seg.profile;
        // Parameterize by fractions of each mitered row. Clip against the
        // same diagonal as the collision triangles on changes in grade.
        const point=(distance:number,across:number):V3=>{
          const t=distance/seg.length, f=.5+across/span;
          const [a,b]=seg.a, [c,d]=seg.b;
          return [0,1,2].map(i=>t+f<=1
            ? a[i]+t*(c[i]-a[i])+f*(b[i]-a[i])
            : d[i]+(1-t)*(b[i]-d[i])+(1-f)*(c[i]-d[i])) as V3;
        };
        const line=(out:number[],offset:number,l=from,r=to)=>{
          const lo=offset-.075,hi=offset+.075;
          const split=(x:number)=>Math.max(l,Math.min(r,seg.length*(.5-x/span)));
          const a=split(lo),b=split(hi);
          if(b>l || a>l)quad(out,point(l,lo),point(l,hi),point(a,lo),point(b,hi));
          if(a<r || b<r)quad(out,point(a,lo),point(b,hi),point(r,lo),point(r,hi));
        };
        for(const side of [-1,1]){
          line(yellow,side*median/2);
          line(white,side*(span/2-shoulder));
          for(let lane=1;lane<lanes/2;lane++) {
            const offset=side*(median/2+lane*laneWidth);
            for(let mark=Math.floor((seg.station+from)/14)*14-seg.station;mark<to;mark+=14){
              const a=Math.max(from,mark),b=Math.min(to,mark+4);
              if(b>a+.001)line(white,offset,a,b);
            }
          }
        }
      } else if(seg.style==="street") {
        const begin=seg.station+from,end=seg.station+to;
        for(let i=Math.floor(begin/9)*9;i<end;i+=9) {
          const l=Math.max(begin,i),r=Math.min(end,i+3);
          if(r>l)stripe(yellow,l-seg.station,r-seg.station,0);
        }
      } else {
        stripe(yellow,from,to,-.15);stripe(yellow,from,to,.15);
      }
      if(seg.style==="ramp" && !seg.southBay) {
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
