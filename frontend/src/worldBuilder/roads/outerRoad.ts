import trace from "./palmGridTrace.json" with {type:"json"};
import station from "../../../../avenlab-server/src/world/palmStation.json" with {type:"json"};
import {coastHeight} from "../../world/regionalRelief.ts";
import {avenueBrush,roadArrow} from "../../world/palmAvenue.ts";
import {elevation} from "../../world/palmNorthGarden.ts";
import {buildStreetCorner} from "./curbReturn.ts";
import {ease} from "./exitApproach.ts";
import {outerCorners,outerJunction} from "./splitRampIntersection.ts";
import {streetStandards} from "./streetSection.ts";

type P=number[];
type Quad=(layer:number,a:P,b:P,c:P,d:P)=>void;
const point=(...p:number[])=>p.map(v=>Math.round(v*10000)/10000);
const distance=(a:P,b:P)=>Math.hypot(b[0]-a[0],b[1]-a[1]);

// Sample the trace by distance. Each bend shares both its tangent and its
// transverse section with the following block.
function sections(path:P[],endDirection:P) {
  const tangent=(i:number)=>{
    if(i===0)return [0,1];
    if(i===path.length-1)return endDirection;
    const unit=(a:P,b:P)=>b.map((v,j)=>(v-a[j])/distance(a,b));
    const [x,z]=unit(path[i-1],path[i]),[u,v]=unit(path[i],path[i+1]);
    const n=Math.hypot(x+u,z+v);
    return [(x+u)/n,(z+v)/n];
  };
  const rows:P[]=[];
  let at=0;
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],d=distance(a,b),p=tangent(i-1),q=tangent(i);
    const count=Math.ceil(Math.max(d/14,distance(p,q)/.115));
    for(let j=0;j<count;j++){
      const t=j/count;
      const v=a.map((x,k)=>x+(b[k]-x)*ease(0,1,t)+d*t*(1-t)*((1-t)*p[k]-t*q[k]));
      const [dx,dz]=a.map((x,k)=>6*t*(1-t)*(b[k]-x)/d+(1-t)*(1-3*t)*p[k]+t*(3*t-2)*q[k]);
      const len=Math.hypot(dx,dz);
      rows.push([at+t*d,...v,dz/len,-dx/len]);
    }
    at+=d;
  }
  rows.push([at,...path.at(-1)!,endDirection[1],-endDirection[0]]);
  return rows;
}

// At the signal the double yellow is offset from the county centreline.
// Hold the receiving lane tangent to the crossing. Fit a circular bend
// back to the surveyed straight before widening the approach on its west.
const {doubles:endX,approachWidth:west,receivingWidth:east,laneWidth,shoulder}=outerJunction;
const endY=10.75,stop=5.55;
function approach(path:P[],lip:number,turn:number) {
  const [x,z]=path.at(-1)!;
  const radius=25,u=endX-radius,v=lip-14;
  const angle=Math.atan2(v-z,u-x)-Math.asin(radius/Math.hypot(u-x,v-z));
  const arc=(t:number)=>[u+radius*Math.sin(t),v-radius*Math.cos(t)];
  const rows=sections([...path,arc(angle)],[Math.cos(angle),Math.sin(angle)]);
  const s=rows.at(-1)![0],sweep=Math.PI/2-angle;
  for(let i=1;i<=16;i++){
    const t=angle+sweep*i/16;
    rows.push([s+radius*(t-angle),...arc(t),Math.sin(t),-Math.cos(t)]);
  }
  rows.push([s+radius*sweep+14-turn,endX,lip-turn,1,0]);
  return rows;
}

// The Palm block already owns the first part of Hollister. Only extend
// its south lip and finish the northbound drive on the existing asphalt.
export function buildOuterRoad(quad:Quad,walks:P[][],lip:number,avenueZ:number) {
  const {x,half,south}=station.junctions[0],start=station.rail.z+south;
  const y=elevation(station.deck,x,start),fall=(y-elevation(station.deck,x+half,start))/half;
  const path=[[x,start]];
  for(const p of trace.hollisterOuter) {
    if(p[1]>start+22 && p[1]<lip-50 && distance(path.at(-1)!,p)>3)path.push(p);
  }
  // The stop bar and the centreline grade stay fixed when the curb moves.
  const turn=outerCorners.west.radius-(avenueZ-lip);
  const rows=approach(path,lip,turn),length=rows.at(-1)![0]+turn-stop;
  const outerRoadNorth:P[]=[],outerLamps:P[]=[];
  // Survey grades blend into the two installed station heights. Keep
  // the last 35 m flat for the raised corner panels and the stop bar.
  function frame([s,u,v,nx,nz]:P) {
    const ground=coastHeight(u,v);
    const crown=ground+(y-ground)*ease(95,0,s)+(endY-ground)*ease(length-175,length-35,s);
    const w=5.5+(half-5.5)*ease(90,0,s);
    const edge=(d:number)=>d*(w+((d<0?west:east)-w)*ease(length-84,length-40,s));
    const slope=fall*ease(95,0,s);
    const rise=streetStandards.rise*ease(0,5,s),width=2.1+(streetStandards.walk-2.1)*ease(90,0,s);
    const at=(d:number,h=0)=>point(u+nx*d,crown+h-slope*Math.min(w,Math.abs(d)),v+nz*d);
    return {s,edge,rise,width,nx,nz,at};
  }
  const walk=(a:P,b:P,c:P,d:P)=>{
    walks.push([a,b,c,d]);
    quad(5,a,b,d,c);
  };
  const road=(a:P,b:P,c:P,d:P)=>{
    quad(2,a,b,c,d);
    const low=([u,h,v]:P)=>point(u,h-.42,v);
    quad(5,low(a),low(b),low(c),low(d));
  };
  const frames=rows.map(frame);
  let nextLamp=24,side=1;
  for(const [i,b] of frames.entries()){
    outerRoadNorth.push(b.at(laneWidth/2));
    if(b.s>=nextLamp && length-b.s>26){
      outerLamps.push(point(...b.at(b.edge(side)+side*1.32,b.rise-.12),-side*b.nx,-side*b.nz));
      side=-side;
      nextLamp+=50;
    }
    if(!i)continue;
    const a=frames[i-1];
    for(const d of [-1,1]){
      const curb=(r:typeof a)=>r.at(r.edge(d),r.rise);
      const back=(r:typeof a)=>r.at(r.edge(d)+d*r.width,r.rise);
      const toe=(r:typeof a)=>r.at(r.edge(d)+d*(r.width+4),-.38);
      road(a.at(0),a.at(a.edge(d)),b.at(b.edge(d)),b.at(0));
      walk(curb(a),curb(b),back(a),back(b));
      quad(5,back(a),back(b),toe(b),toe(a));
      const stripe=(r:typeof a,k:number)=>r.at(d*.14+k*.066,.032);
      quad(4,stripe(a,-1),stripe(a,1),stripe(b,1),stripe(b,-1));
    }
    if(length-a.s<34)
      quad(3,a.at(-laneWidth-.07,.032),a.at(-laneWidth+.07,.032),
        b.at(-laneWidth+.07,.032),b.at(-laneWidth-.07,.032));
  }
  const last=frames.at(-1)!;
  road(last.at(-west),last.at(east),point(endX+east,endY,avenueZ),point(endX-west,endY,avenueZ));
  for(const corner of [outerCorners.west,outerCorners.east])
    buildStreetCorner(quad,walks,corner,endY,avenueZ,6.1,-.38);
  for(const [layer,d,w] of [[4,-.14,.066],[4,.14,.066],[3,-laneWidth,.07]]){
    const at=(v:number)=>point(endX+v,endY+.032,lip-stop);
    quad(layer,last.at(d-w,.032),last.at(d+w,.032),at(d+w),at(d-w));
  }
  // Facing south: right-only beside the curb and shared left/through
  // against the double yellow. Keep the northbound receiver unmarked.
  const bar=(d:number,h:number)=>point(endX+d,endY+.035,lip-stop+h);
  quad(3,bar(shoulder-west,0),bar(-.21,0),bar(-.21,.4),bar(shoulder-west,.4));
  const brush={...avenueBrush(),quad,tri:(k:number,a:P,b:P,c:P)=>quad(k,a,b,c,a)};
  const [rightOnly,shared]=outerJunction.approaching;
  for(const [lane,move] of [[rightOnly,1],[shared,-1]])
    roadArrow(brush,(s,right)=>point(lane-right,endY+.044,lip-10+s),move,move<0);
  outerRoadNorth.push(point(outerJunction.receiving[0],endY,lip));
  outerRoadNorth.reverse();
  for(let z=start-5;z>station.rail.z+23;z-=5){
    const lane=x+laneWidth/2;
    outerRoadNorth.push(point(lane,elevation(station.deck,lane,z),z));
  }
  return {outerLamps,outerRoadNorth};
}
