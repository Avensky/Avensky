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

function crossing(id:string,arm:Arm,at:V3,angle:number) {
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
  const count=Math.floor((width-.5)/1.35), spacing=(width-.5)/count;
  for(let k=0;k<count;k++)strip(-1.85,1.8,(k+.5-count/2)*spacing,spacing*.53);
  return paint;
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
    const post=pieceById("downtown-signal-post")!;
    // The pole is at local -X. Aim its arm across the lane, independently
    // of the lantern, whose illuminated face is also on local -X.
    const pole=makePieceObject(post,id.replace("-head-","-post-"),"Traffic signal",mount(.443*post.size[0],0),angle+180);
    const inset=2.8, bottom=4.85;
    const head=makePieceObject(pieceById("downtown-signal-head")!,id,"Signal head",mount(inset,bottom),angle+90);
    head.size=head.size.map(v=>v*1.45) as V3;
    // The Roadworks GLB's curved upper arm holds a street lamp. Its signal
    // is a separate mesh with two short brackets at local Z = +0.50.
    const reach=inset-head.size[2]*.44;
    for(const h of [.02,.98]){
      pole.parts.push({shape:"box",solid:false,
        position:[reach/2/post.size[0]-.443,(bottom+h*head.size[1])/post.size[1],.16*head.size[0]/post.size[2]],
        size:[reach/post.size[0],.072/post.size[1],.078/post.size[2]]});
    }
    // Keep the kit's bright lenses in front of the proxy during asset loading.
    head.parts=[{shape:"box",position:[.16,.5,-.16],size:[.48,1,.66],solid:false}];
    return [pole,head];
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
  const stops=new Map<string,LayoutObject>();
  const controls:LayoutObject[]=[], trims=new Map<string,number>(), built=new Set<string>();
  for(const {center,arms} of sites.values()){
    if(arms.length<3)continue; // Never install a stop sign on an ordinary bend.
    const plan=plans.find(p=>p.paths.length===arms.length &&
      p.paths.every(path=>arms.some(a=>a.road.id==="bin-"+path)));
    if(!plan && !arms.every(a=>a.road.id.startsWith("bin-horton-")))continue;
    if(plan)built.add(plan.id);
    for(const a of arms){
      const [dx,dz]=a.direction, angle=Math.atan2(dx,dz)*degrees;
      const line=corner(a,arms)+3.55;
      if(line+3>=a.run)throw Error("Approach too short for crossing at "+a.road.id);
      const at=(d:number,w:number,h=0):V3=>[center[0]+dx*d+dz*w,center[1]+h,center[2]+dz*d-dx*w];
      const tag=a.road.id+"-"+a.end;
      trims.set(tag,line+.48);
      if(plan){
        const slot=plan.paths.indexOf(a.road.id.slice(4));
        const prefix="bin-"+plan.id+"-signal-";
        controls.push(crossing(prefix+"line-"+slot+"-"+plan.groups[slot],a,at(line,0),angle),
          ...lights(prefix+"head-"+slot,a,arms,center,angle));
      }else{
        // Stop signs need no separate sensor object. Batch their paint into
        // the adjoining graded road so World Builder can move both together.
        stops.set(tag,crossing(tag+"-paint",a,at(line,0),angle));
        controls.push(makePieceObject(pieceById("regional-stop")!,tag+"-stop","Horton · stop",at(line+.12,half(a)+1.05,.08),angle));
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
    return {start,end};
  }
  return {controls,finish};
}
