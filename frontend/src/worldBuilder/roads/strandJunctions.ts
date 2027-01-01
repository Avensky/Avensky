import { samplePalm } from "../../world/palmAvenue.ts";
import { seventhRamp } from "./palmBeach.ts";
import { curbReturn } from "./curbReturn.ts";

type Point = number[];
type Mesh = Point[][];
type Surface = (along:number,right:number)=>Point;
const rounded = (p:Point)=>p.map(n=>Math.round(n*10000)/10000);
const interpolate = (p:Point,q:Point,t:number)=>p.map((n,i)=>n+t*(q[i]-n));
export const ease = (x:number,a:number,b:number)=>{
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
};

// Local metres. Stations grow in the direction of Coronado. The sideways
// coordinate is positive to the driver's right. Keep the road crown separate
// from the curb so that adding a turn bay cannot move a through lane.
function bend(x:number,z:number,c:number,s:number,curvature:number,grades:Point[],pavedHalf=Infinity) {
  const len=Math.hypot(c,s);
  c/=len; s/=len;
  const station=(east:number,south:number)=>c*(x-east)+s*(z-south);
  const offset=(east:number,south:number)=>s*(east-x)-c*(south-z)-curvature*station(east,south)**2;
  function at(u:number,v:number) {
    const [,h,left,right]=samplePalm(grades,u);
    const d=v+curvature*u*u;
    return [x-c*u+s*d,h-Math.min(pavedHalf,Math.abs(v))*(v<0?left:right),z-s*u-c*d];
  }
  return {at,station,offset,c,s};
}

export const rainbowBend=bend(3948.55,14398,.6476,.762,.00075,[
  [-92,5.03,.0155,.0135],[-30,4.675,.0155,.0145],[-12,4.573,.015,.015],
  [0,4.515,.015,.015],[18,4.429,.015,.015],[36,4.324,.015,.015],
  [60,4.153,.0145,.015],[76,4.05,.014,.014],
],8.7);
export const seventhBend=bend(4183.635,14577.82,.90038,.435,.001,[
  [-49,6.24,.012,.007],[-32,6.18,.011,.007],[-20,6.151,.012,.008],
  [-15,6.135,.014,.008],[-6,6.047,.012,.004],[0,6.005,.012,.0055],
  [24,5.85,.012,.006],[36,5.77,.011,.006],[48,5.727,.012,.006],
  [60,5.59,.011,.005],[76,5.455,.011,.005],
]);

// Resolve skew stop bars against each approach, never a world-aligned box.
// The control can be known even when a particular turn pocket is provisional.
type Junction = "7th"|"Rainbow"|"Palm7th"|"PalmRainbow";
type Road = "75"|"7th"|"Rainbow"|"Palm"|"access";
type Direction = "NB"|"SB"|"EB"|"WB";
type Rules={auxiliary?:"exit"|"right"|null;forbidden?:("left"|"u-turn")[]};
function stop(junction:Junction,road:Road,dir:Direction,lanes:string[],
    surface:Surface,cuts:number[][],crosswalk:boolean,provisional=false,
    {auxiliary=null,forbidden=[]}:Rules={}) {
  if(cuts.length!==lanes.length || (auxiliary && lanes.at(-1)!=="R") ||
      (forbidden.includes("left") && lanes.some(l=>l.includes("L"))))
    throw Error("Conflicting approach at "+junction+" "+road+" "+dir);
  const left=surface(0,cuts[0][0]),right=surface(0,cuts.at(-1)![1]);
  const centers=cuts.map(([a,b])=>surface(0,(a+b)/2));
  const [x,,z]=surface(0,0), [u,,v]=surface(1,0);
  return {junction,road,dir,lanes,left,right,centers,crosswalk,provisional,auxiliary,forbidden,
    markings:{surface,cuts},
    heading:[(u-x)/Math.hypot(u-x,v-z),(v-z)/Math.hypot(u-x,v-z)],
    control:junction==="PalmRainbow"?"unverified":"signal"};
}

const rb=rainbowBend.at, sb=seventhBend.at;
export const sideRainbow:Surface=(u,v)=>{
  return rb(-v,u);
};
const radius=17, angle=Math.atan2(rainbowBend.s,rainbowBend.c);
function bendPoint(t:number,d:number) {
  const start=sideRainbow(-16.25,0),a=angle*(1-t);
  return [start[0]+radius*rainbowBend.c-(radius-d)*Math.cos(a),
    start[1]+t*.15+(1-t)*(sideRainbow(-16.25,d)[1]-start[1]),
    start[2]+radius*rainbowBend.s-(radius-d)*Math.sin(a)];
}
export function seventhStreet(z:number,x:number) {
  if(z>=14626 && z<14662) {
    const ramp=seventhRamp(x,z);
    if(ramp)return ramp;
  }
  const north=z<14577;
  const skew=x-4183.635;
  const rise=north?z-14526.175-skew*.5:14629.197+skew*.45-z;
  return [x,5.687+.007*skew+.005*rise,z];
}
export const seventhStation=(x:number,v:number)=>{
  const {s,c}=seventhBend;
  const u=(4183.635-x+s*v)/c;
  return u+s*.001*u*u/c;
};
// Travel order, starting at the median. The inbound guides on SR 75
// remain fixed. A short curb pocket ends at the near side of the crossing.
export const seventhEdges={NB:[3.05,6.45,10.25,13.4,16.4],SB:[1,4.2,7.65,11.1,14.55]};
// Open the right pocket within the old buffer. At the upstream seam
// the outer motor edge returns to the 3.65 m buffered cycle shoulder.
export const seventhOpening=(x:number)=>ease(x,4215.635,4204);
function seventhHighway(dir:"NB"|"SB") {
  const edges=seventhEdges[dir], north=dir==="NB";
  const sign=north?1:-1, x=north?4194.8:4175.8;
  return stop("7th","75",dir,["T","T","T","R"],
    (a,b)=>sb(seventhStation(x,sign*b)+sign*a,sign*b),
    edges.slice(1).map((v,i)=>[edges[i],v]),north,false,
    north?{auxiliary:"right",forbidden:["left","u-turn"]}:{auxiliary:"exit"});
}
const linkLanes=[[0,3],[3,6]];
export const strandStops=[
  seventhHighway("SB"),seventhHighway("NB"),
  // The SB left pocket is a planning assumption, not a surveyed stripe.
  stop("7th","7th","SB",["L","TR"],(a,b)=>seventhStreet(14550+a,4183.635-b),
    [[-1.75,1.6],[1.6,4.95]],true,true),
  stop("7th","7th","NB",["L","TR"],(a,b)=>seventhStreet(14605-a,4183.635+b),
    linkLanes,true),
  stop("Rainbow","75","NB",["L","T","T","R"],(a,b)=>rb(a-11.6,b),
    [[-3.15,.2],[.2,3.55],[3.55,6.9],[8.7,11.85]],true),
  stop("Rainbow","75","SB",["L","T","T"],(a,b)=>rb(8.5-a,-b),
    [[.35,3.7],[3.7,7.05],[7.05,10.4]],false),
  stop("Rainbow","Rainbow","EB",["L","LTR"],(a,b)=>a<0?
    bendPoint(Math.min(1,-a/(radius*angle)),b):sideRainbow(-16.25+a,b),
    [[-4.95,-1.65],[-1.65,1.65]],true),
  stop("Rainbow","access","WB",["LTR"],(a,b)=>sideRainbow(16.25-a,-b),
    [[0,3.6]],true,true),
  // The two intersections use separate controls and share a four-lane link.
  stop("Palm7th","7th","SB",["T","R"],(a,b)=>seventhStreet(14635+a,4183.635-b),
    linkLanes,true,true),
  stop("Palm7th","7th","NB",["LT"],(a,b)=>[4183.635+b,6.05,14662-a],
    [[0,4.95]],true,true),
  // The one-way beach arm cannot receive eastbound traffic from Old Palm.
  stop("Palm7th","Palm","EB",["L","R"],(a,b)=>[4174+a,6.075+.195*(3.635-a)/17.635,14647.9+b],
    [[1.55,4.65],[4.65,7.75]],true,true),
  stop("Palm7th","Palm","WB",["LT","TR"],(a,b)=>[4193-a,6.044,14649-b],
    [[-3.3,0],[0,3.3]],true,true),
  stop("PalmRainbow","Rainbow","SB",["LR"],(a,b)=>[3934.3-b,6.59,14635+a],
    [[0,3.6]],false,true),
];

// Both sides of each roadway are fitted at the same stations. Side ribbons
// connect the actual skew lips, even when their two ends are at different
// grades. Offset d runs left to right looking down the chain of stations.
type Row={a:Point,b:Point,divider:number,extra:number};
export function rowPoint(row:Row,t:number) {
  return interpolate(row.a,row.b,t);
}
export function strandSideRows(beach:Point[]) {
  const row=(a:Point,b:Point,divider=.5,extra=0):Row=>({a:rounded(a),b:rounded(b),divider,extra});
  const old=(x:number,i:number)=>{
    const [,y,n,s]=samplePalm(beach,x);
    return [x,y,i===2?n:s];
  };
  // 7th already crosses the signed Strand. Only extend the exposed ends,
  // following the slanted cap so there is no second coincident road deck.
  const north:Row[]=[],south:Row[]=[];
  for(let i=0;i<=12;i++) {
    const k=i-6,x=4183.635+k;
    const tip=[x,5.687+.007*k+.0005*Math.max(k-3,0)**2,14526.188+.501*k-.0018*k*k];
    const lip=old(x,3);
    north.push(row(tip,[x,5.5,14471.53]));
    south.push(row(lip,[x,6.21,14734.8]));
  }
  // Rainbow arrives obliquely, rotates to its north/south alignment and
  // sheds the second approach lane. No inferred through leg beyond Palm.
  const rainbow:Row[]=[];
  const cross=(f:(d:number)=>Point,t=1)=>{
    const w=5.15+1.3*t;
    rainbow.push(row(f(-w),f(w),.5+1.65*t/(2*w),t));
  };
  for(const a of [12.05,14,16.25]) cross(d=>sideRainbow(-a,d));
  for(let i=1;i<=12;i++) cross(d=>bendPoint(i/12,d));
  const [x0,y0,z0]=bendPoint(1,0);
  for(let i=1;i<=24;i++) {
    const z=z0+i*(14630-z0)/24;
    const x=x0+(3934.3-x0)*ease(z,z0,14480);
    const h=y0+(6.53-y0)*(z-z0)/(14630-z0);
    cross(d=>[x+d,h,z],ease(z,14473,14438));
  }
  rainbow.push(row(old(3929.15,2),old(3939.45,2)));
  const access=[16.25,23,31,39].map(a=>row(sideRainbow(a,-4.5),sideRainbow(a,4.5)));
  return {north,south,rainbow,access};
}

// Distance north of the signal where the far turn-lane taper has fully closed.
export const rainbowHighwayStart = 74;
export const rainbowFlare=(u:number)=>ease(u,-88,-46)*ease(u,rainbowHighwayStart,38);
export function buildStrandJunctions(street:Mesh,deck:Mesh,soil:Mesh,beach:Point[],edge:Point[]) {
  function add(mesh:Mesh,a:Point,b:Point,c:Point) {
    const [p,q,r]=[a,b,c].map(v=>v.map(Math.fround));
    const area=(q[2]-p[2])*(r[0]-p[0])-(q[0]-p[0])*(r[2]-p[2]);
    if(Math.abs(area)>.00001) mesh.push((area>0?[a,b,c]:[a,c,b]).map(rounded));
  }
  const shift=([x,y,z]:Point,h:number)=>[x,y+h,z];
  function band(mesh:Mesh,a:Point,b:Point,c:Point,d:Point) {
    add(mesh,a,b,d);add(mesh,a,d,c);
  }
  function road(a:Point,b:Point,c:Point,d:Point) {
    band(street,a,b,c,d);
    band(soil,shift(a,-.45),shift(b,-.45),shift(c,-.45),shift(d,-.45));
  }
  // Take the space for both left pockets from a tapered widening on the
  // southwest, preserving both of the signed northbound driving guides.
  const shoulder=(u:number)=>[shift(rb(u,u>=56?-7.75:-8.25),-.015),sideRainbow(-8.7-3.35*rainbowFlare(u),-u)];
  for(let u=-88;u<74;u+=2) {
    const [a,b]=shoulder(u),[c,d]=shoulder(u+2);
    road(a,b,c,d);
    band(soil,shift(b,-.36),shift(sideRainbow(-17,-u),-.68),
      shift(d,-.36),shift(sideRainbow(-17,-u-2),-.68));
  }
  const {north,south,rainbow,access}=strandSideRows(beach);
  for(const rows of [north,south,rainbow,access]) {
    for(let i=1;i<rows.length;i++) {
      const {a,b}=rows[i-1], {a:c,b:d}=rows[i];
      road(a,b,c,d);
      if(rows===north || rows===south) continue;
      for(const sign of [-1,1]) {
        const x=sign<0?a:b,y=sign<0?c:d;
        const limit=(u:Point,v:Point)=>shift(interpolate(u,v,-.45),-.7);
        band(soil,shift(x,-.19),limit(x,sign<0?b:a),shift(y,-.19),limit(y,sign<0?d:c));
      }
    }
  }
  // Share every vertex across the apartment throat with the actual
  // widened curb. No sidewalk or traffic deck spans the opening.
  const opening=edge.filter(([x])=>x>=3952 && x<=3958).reverse();
  const lip=([x,h,z,dx,dz,bay]:Point)=>rounded([x+bay*dx,h,z+bay*dz]);
  for(let i=1;i<opening.length;i++) {
    const t=(i-1)/(opening.length-1),u=i/(opening.length-1);
    road(lip(opening[i-1]),lip(opening[i]),rowPoint(access[0],t),rowPoint(access[0],u));
  }

  // Reuse the street builder's curved, graded return instead of cutting a
  // rectangular notch at the local T. Keep both ends flush for pedestrians.
  for(const [x,sign] of [[3929.15,-1],[3939.45,1]]) {
    const curb=(u:number)=>{
      const [,h,z]=samplePalm(beach,u);
      return [u,h,z];
    };
    const origin=curb(x), along=curb(x+sign*7);
    const side=sign<0?rainbow.at(-2)!.a:rainbow.at(-2)!.b;
    const {arc}=curbReturn(origin,along,side,1.8,5);
    for(let i=1;i<arc.length;i++) {
      const a=arc[i-1],b=arc[i];
      add(street,origin,a.slice(0,3),b.slice(0,3));
      band(deck,a.slice(0,3),a.slice(3),b.slice(0,3),b.slice(3));
    }
  }
}
