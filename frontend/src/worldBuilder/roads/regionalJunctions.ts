import { gridCorner, gridCorners } from "./gridCorners.ts";
import { signalAssembly } from "./downtownFixtures.ts";
import { bayWidth, hasCurbParking } from "./regionalCurbs.ts";
import { signalPlans as plans } from "./regionalSignals.ts";
import { makePieceObject, pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { colliderBox } from "../generation/excavation.ts";

type Road = {id:string; points:V3[]; width:number};
type Arm = {road:Road; end:0|1; direction:[number,number]; run:number};
const degrees=180/Math.PI;
const key=(p:V3)=>p.join(",");
const half=(a:Arm)=>a.road.width/2;

function approach(road:Road,end:0|1):Arm {
  const a=road.points.at(end?-1:0)!, b=road.points.at(end?-2:1)!;
  const run=Math.hypot(b[0]-a[0],b[2]-a[2]);
  if(run<1)throw Error("Invalid junction approach "+road.id);
  return {road,end,direction:[(b[0]-a[0])/run,(b[2]-a[2])/run],run};
}

// Intersect the two outside curb lines. A skewed side road needs a deeper
// setback than a square corner. Opposing lanes share a single through axis.
function corner(arm:Arm,arms:Arm[]) {
  const [dx,dz]=arm.direction;
  let depth=half(arm);
  for(const other of arms){
    if(arm===other)continue;
    const [x,z]=other.direction, dot=dx*x+dz*z, sin=Math.abs(dx*z-dz*x);
    if(dot<-.90)continue;
    if(sin<.4)throw Error("Overlapping approaches at "+arm.road.id);
    depth=Math.max(depth,(half(other)+dot*half(arm))/sin);
  }
  return depth;
}

function crossing(id:string,arm:Arm,at:V3,angle:number,grid:boolean) {
  // The stop bar is the local origin and the server's detector reference.
  // Local +X points out of the junction, -Z toward the inbound curb.
  const width=arm.road.width;
  const paint=colliderBox(id,"lane-paint",at,[6,1,width],"#f3f1db",angle-90,false);
  paint.name="Stop line and crosswalk";
  paint.parts=[];
  function strip(mid:number,length:number,offset:number,breadth:number) {
    paint.parts.push({shape:"box",position:[mid/6,.025,-offset/width],
      size:[length/6,.012,breadth/width],solid:false});
  }
  strip(0,.36,width/4,width/2-.4);
  const count=Math.floor((width-.5)/(grid?1.04:1.35)), spacing=(width-.5)/count;
  const depth=grid?gridCorner.far-gridCorner.near:1.8;
  const mid=grid?(gridCorner.far+gridCorner.near)/2-gridCorner.bar:-1.85;
  for(let k=0;k<count;k++)strip(mid,depth,(k+.5-count/2)*spacing,spacing*.53);
  return paint;
}

// Labels for the compressed game grid. Opposite street segments share
// one name. At a T, read the through street from the terminating arm.
function crossStreet(arm:Arm,arms:Arm[]) {
  const [x,z]=arm.direction;
  const dot=(a:Arm)=>Math.abs(x*a.direction[0]+z*a.direction[1]);
  const other=arms.filter(a=>a!==arm).sort((a,b)=>dot(a)-dot(b))[0];
  const id=other.road.id;
  const grid=/^bin-horton-(avenue|cross)-(\d)-/.exec(id);
  const name=grid?(grid[1]==="avenue"?["4th Ave","5th Ave","6th Ave"]:["Broadway","F St","Market St"])[Number(grid[2])]
    :({"bin-university-avenue":"University Ave","bin-mid-city":"University Ave","bin-el-cajon-link":"30th St",
      "bin-downtown-feeder":"F St","bin-barrio-approach":"Logan Ave"} as Record<string,string>)[id];
  if(!name)throw Error("Missing cross street for "+id);
  return name;
}

function lights(id:string,arm:Arm,arms:Arm[],center:V3,angle:number) {
  const [dx,dz]=arm.direction;
  // Search the far-right corner, keeping the physical pole off every lane.
  for(let extra=0;extra<=7;extra+=.25)for(let back=5.6;back<=10;back+=.25) {
    const side=half(arm)+.8+extra;
    const x=-dx*back+dz*side, z=-dz*back-dx*side;
    if(arms.some(a=>{
      const [u,v]=a.direction;
      return x*u+z*v>=-1 && Math.abs(x*v-z*u)<half(a)+.55;
    }))continue;
    const y=center[1]+.09;
    const mount=(inset:number,rise:number):V3=>[center[0]+x-dz*inset,y+rise,center[2]+z+dx*inset];
    const assembly=signalAssembly(id,angle,mount,[2.8]);
    assembly[0].name="Signal · "+crossStreet(arm,arms);
    return assembly;
  }
  throw Error("No clear far-side pole at "+id);
}

export function regionalJunctions(roads:Road[]) {
  const sites=new Map<string,{center:V3;arms:Arm[]}>();
  for(const road of roads)for(const end of [0,1] as const) {
    const center=road.points.at(end?-1:0)!, k=key(center);
    const site=sites.get(k)??{center,arms:[]};
    site.arms.push(approach(road,end));
    sites.set(k,site);
  }
  const corners=new Set<string>();
  const stops=new Map<string,LayoutObject>();
  const controls:LayoutObject[]=[], trims=new Map<string,number>(), built=new Set<string>();
  for(const {center,arms} of sites.values()){
    if(arms.length<3)continue; // Never install a stop sign on an ordinary bend.
    const plan=plans.find(p=>p.paths.length===arms.length &&
      p.paths.every(path=>arms.some(a=>a.road.id==="bin-"+path)));
    if(!plan && !arms.every(a=>a.road.id.startsWith("bin-horton-")))continue;
    if(plan)built.add(plan.id);
    const grid=arms.every(a=>a.road.id.startsWith("bin-horton-") && a.road.width===arms[0].road.width
      && Math.abs(a.direction[0]*a.direction[1])<1e-8);
    if(grid){
      const id=arms[0].road.id.slice("bin-horton-".length)+"-"+arms[0].end;
      controls.push(...gridCorners(id,center,arms[0].road.width,arms.map(a=>a.direction)));
    }
    for(const a of arms){
      const [dx,dz]=a.direction, angle=Math.atan2(dx,dz)*degrees;
      const line=corner(a,arms)+(grid?gridCorner.bar:3.55);
      if(line+3>=a.run)throw Error("Approach too short for crossing at "+a.road.id);
      const at=(d:number,w:number,h=0):V3=>[center[0]+dx*d+dz*w,center[1]+h,center[2]+dz*d-dx*w];
      const tag=a.road.id+"-"+a.end;
      trims.set(tag,line+.48);
      if(grid)corners.add(tag);
      if(plan){
        const slot=plan.paths.indexOf(a.road.id.slice(4));
        const prefix="bin-"+plan.id+"-signal-";
        controls.push(crossing(prefix+"line-"+slot+"-"+plan.groups[slot],a,at(line,0),angle,grid),
          ...lights(prefix+"head-"+slot,a,arms,center,angle));
      }else{
        // Stop signs need no separate sensor object. Batch their paint into
        // the adjoining graded road so World Builder can move both together.
        stops.set(tag,crossing(tag+"-paint",a,at(line,0),angle,grid));
        controls.push(makePieceObject(pieceById("regional-stop")!,tag+"-stop","Stop · "+crossStreet(a,arms),at(line+.12,half(a)+1.05,.08),angle));
      }
    }
  }
  if(built.size!==plans.length)throw Error("Missing regional signal approaches");

  function finish(deck:LayoutObject,road:Road,index:number){
    const from=index===0?trims.get(road.id+"-0"):undefined;
    const to=index===road.points.length-2?trims.get(road.id+"-1"):undefined;
    const bike=road.id.startsWith("bin-horton-");
    const parking=hasCurbParking(deck.id);
    if(!bike && !parking && !from && !to)return;
    const a=road.points[index], b=road.points[index+1], length=Math.hypot(b[0]-a[0],b[2]-a[2]);
    const bend=bike?road.width/2+4.03:0;
    const start=from??bend, end=length-(to??bend);
    if(end<=start)throw Error("Overlapping paint at "+deck.id);
    const slab=deck.parts[0], tilted=!!slab.rise, span=deck.size[tilted?0:2], height=deck.size[1];
    const mid=(start+end-length)/2, run=end-start, slope=(b[1]-a[1])/run;
    const y=.52/height;
    deck.parts=[slab];
    if(tilted && (start || end<length)){
      // All arms must meet on one plane through the entire crosswalk.
      // Preserve the envelope and pin the central grade to the landings.
      const extra=(span-length)/2;
      const lo=start || -extra, hi=end===length?length+extra:end;
      slab.position[0]=((lo+hi-length)/2)/span;
      slab.position[1]=(.25+((lo+hi-length)/2-mid)*slope)/height;
      slab.size[0]=(hi-lo)/span;
      slab.rise=(hi-lo)*slope/height;
      for(const [left,right,level] of [[-extra,start,a[1]],[end,length+extra,b[1]]]){
        if(left===-extra?start===0:end===length)continue;
        deck.parts.push({shape:"box",solid:true,
          position:[(left+right-length)/2/span,(level-deck.position[1]-.25)/height,0],
          size:[(right-left)/span,.5/height,1]});
      }
    }
    for(const end of [0,1]){
      const tag=road.id+"-"+end, crossing=stops.get(tag);
      if(!crossing || (end===0?index!==0:index!==road.points.length-2))continue;
      const sign=end?-1:1;
      for(const part of crossing.parts){
        const along=sign*(trims.get(tag)!-.48+part.position[0]*crossing.size[0]-length/2);
        const side=-sign*part.position[2], depth=part.size[0]*crossing.size[0];
        const level=((end?b:a)[1]-deck.position[1]+.025)/height;
        deck.parts.push({shape:"box",solid:false,color:crossing.color,
          position:tilted?[along/span,level,-side]:[side,level,along/span],
          size:tilted?[depth/span,.012/height,part.size[2]]:[part.size[2],.012/height,depth/span],
        });
      }
    }
    function stripe(offset:number,width:number,color:string){
      const lateral=offset/road.width, across=width/road.width;
      deck.parts.push({shape:"box",solid:false,color,
        position:tilted?[mid/span,y,-lateral]:[lateral,y,mid/span],
        size:tilted?[run/span,.012/height,across]:[across,.012/height,run/span],
        ...(tilted?{rise:slope*run/height}:{})});
    }
    for(const side of [-1,1]){
      stripe(side*.13,.105,"#e9b949");
      const edge=parking?road.width/2-bayWidth:bike?road.width/2-1.6:(road.width-2)*Math.cos(Math.PI/6)/2-.2;
      stripe(side*edge,.12,"#e3e3d9");
      if(bike)stripe(side*(edge+.74),1.32,"#3a8976");
    }
    return {start,end,gridStart:!!from && corners.has(road.id+"-0"),gridEnd:!!to && corners.has(road.id+"-1")};
  }
  return {controls,finish};
}
