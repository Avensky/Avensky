import {shoulderGain} from "./freewayShoulder.ts";
import {samplePalm} from "../../world/palmAvenue.ts";
import { northEntrance } from "./coronadoGrades.ts";
import { i5NorthGrade } from "./i5NorthGrade.ts";
import {northLink} from "./northLink.ts";
import {outerJunction as layout} from "./splitRampIntersection.ts";
import { buildNorthExit } from "./coronadoNorthExit.ts";
import {coronadoProfile} from "./coronadoOverpass.ts";
import { ease } from "./exitApproach.ts";

type Point=number[];
type Row=(right:number,lift?:number)=>Point;
type Paint=[number,Point,Point,Point];
const point=(...xyz:number[])=>xyz.map(v=>Math.round(v*10000)/10000);
const row=(x:number,y:number,z:number,dx:number,dz:number):Row=>
  (d,h=0)=>point(x+d*dx,y+h,z+d*dz);

// The Outer Rd ramp pair occupies the south side of the east bridge seat.
// Offsets are measured normal to I-5, positive to the northbound driver's right.
export function buildCoronadoNorth(westbound:Point[],eastbound:Point[],palm:Point[]) {
  const road:Point[][]=[],soil:Point[][]=[],paint:Paint[]=[];
  const coronadoUnderNorth:Point[]=[],coronadoLoopNorth:Point[]=[];
  function triangle(layer:number,a:Point,b:Point,c:Point) {
    const up=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
    if(Math.abs(up)<1e-6)return;
    if(up<0)[b,c]=[c,b];
    if(layer===2)road.push([a,b,c]);
    else if(layer===5)soil.push([a,b,c]);
    else paint.push([layer,a,b,c]);
  }
  function quad(layer:number,a:Point,b:Point,c:Point,d:Point) {
    triangle(layer,a,b,c);triangle(layer,a,c,d);
  }
  function slab(a:Row,b:Row,l:number,r:number,end=r) {
    quad(2,a(l),b(l),b(end),a(r));
    quad(5,a(l,-.42),b(l,-.42),b(end,-.42),a(r,-.42));
  }
  function stripe(a:Row,b:Row,d:number,color=3,end=d) {
    quad(color,a(d-.07,.032),b(end-.07,.032),b(end+.07,.032),a(d+.07,.032));
  }

  const x0=7553.04,z0=15475.615,high=10.75,lip=15489.615;
  const slope=.87,norm=Math.hypot(1,slope),nx=1/norm,nz=-slope/norm;
  const freeway=(s:number)=>row(x0+s*nz,i5NorthGrade(z0-s*nx),z0-s*nx,nx,nz);
  const join=-35,finish=175,half=8.95,rampHalf=3.3,entry=half+rampHalf;
  const lane=(s:number)=>entry+(9.125-entry)*ease(join,12,s);
  const outer=(s:number)=>lane(s)+1.825-3.65*ease(85,finish,s);
  const edge=(s:number)=>outer(s)+1.475+.175*ease(join,12,s);

  // Preserve four through lanes. At the gore a separate wedge takes over
  // the entire ramp cross section, holds a fifth lane, then tapers it out.
  const start=-100,stop=(z0-15285)*norm;
  const stations=[join,finish,stop];
  for(let s=start;s+3<stop;s+=10)stations.push(s,s+3);
  stations.sort((a,b)=>a-b);
  for(const [i,s] of stations.entries()) {
    const b=freeway(s);
    // Leave a full vehicle length of pavement beyond each guide endpoint.
    if(s<=stop-6)coronadoUnderNorth.push(b(-1.825));
    if(s>=join&&s<=stop-6)coronadoLoopNorth.push(b(lane(s)-3.65*ease(50,135,s)));
    if(!i)continue;
    const t=stations[i-1],a=freeway(t),dash=t%10===0;
    slab(a,b,-half,half);
    stripe(a,b,-7.3,4);
    if(dash)for(const d of [-3.65,0,3.65])stripe(a,b,d);
    if(t<join||s>finish)stripe(a,b,7.3);
    else {
      slab(a,b,half,edge(t),edge(s));
      stripe(a,b,outer(t),3,outer(s));
      if(dash&&s<=85)stripe(a,b,7.3);
    }
    // Continue the outside bank beyond the deck, including the merge taper.
    if(t>=20)quad(5,a(edge(t),-.05),b(edge(s),-.05),b(edge(s)+3,-.41),a(edge(t)+3,-.41));
  }

  const link=northLink(palm,freeway(stop),row);
  // Expand only after the projected Palm rows reach true normal width.
  // Return to the unchanged merge seat before the acceleration wedge.
  const outsideWidth=(r:Row)=>half+shoulderGain(r(0)[2],15142,15175,15252,15285);
  for(let i=1;i<link.length;i++){
    const {ring:a,dash}=link[i-1],b=link[i].ring;
    const l=outsideWidth(a),r=outsideWidth(b);
    slab(a,b,-half,l,r);
    stripe(a,b,-7.3,4);
    stripe(a,b,7.3);
    if(dash)for(const d of [-3.65,0,3.65])stripe(a,b,d);
    quad(5,a(l,-.05),b(r,-.05),b(r+3,-.41),a(l+3,-.41));
  }
  const mainEnd=road.length;
  const northToPalm=link.map(({ring})=>ring(5.475)).reverse();

  // Solve both limits from the road sections. The merge shares the exact
  // lane center, tangent, height and first grade of the acceleration wedge.
  const {center:mouth,half:throat}=layout.entrance,lead=15520-lip;
  const end=freeway(join)(entry),nextGrade=freeway(join+3)(entry)[1];
  const {section,length}=northEntrance(mouth,lip,end,nz,-nx,(nextGrade-end[1])/3);
  const arc=134;
  function loop(u:number) {
    if (u===length) return (d:number,h=0)=>freeway(join)(entry+d,h);
    const [x,y,z,dx,dz]=section(u);
    return row(x,y,z,dx,dz);
  }
  // Release the second lane before the single-lane acceleration wedge.
  const fade=(u:number)=>ease(arc-38,arc+6,u);
  const width=(u:number)=>throat+(rampHalf-throat)*fade(u);
  const track=(u:number)=>layout.laneWidth/2*(1-fade(u));
  const outside=(u:number)=>track(u)+layout.laneWidth/2;
  const bank=(r:Row,u:number)=>{
    const w=3.2*ease(lead,lead+24,u)*(1-ease(arc,length,u));
    return r(-width(u)-w,-.05-.25*w);
  };
  // Adjacent sectors share rings all the way from the crest to the shoulder.
  const hub=point(7659,12.15,15520);
  function hill(a:Point,b:Point) {
    const ring=(p:Point,t:number)=>point(hub[0]+t*(p[0]-hub[0]),
      hub[1]+ease(0,1,t)*(p[1]-hub[1]),hub[2]+t*(p[2]-hub[2]));
    for(let i=0;i<7;i++)quad(5,ring(a,i/7),ring(a,(i+1)/7),ring(b,(i+1)/7),ring(b,i/7));
  }
  // Approach from eastbound Coronado. Sweep the inside curb around the
  // corner so the back tire can clear it while the nose enters the ramp.
  const turn=12,corner=turn+track(0)-throat,gate=mouth-track(0)-turn;
  const startZ=z0+12.28,turnEnd=startZ+turn-lip;
  const guide:Point[]=[];
  const deckHeight=(x:number)=>samplePalm(eastbound,x)[1];
  for(let x=7590;x<gate;x+=4) {
    const {inside}=coronadoProfile(x);
    const z=inside+1.5*3.35;
    guide.push(point(x,deckHeight(x),z0+z+(12.28-z)*ease(7629,7667,x)));
  }
  for(let j=0;j<=14;j++){
    const t=j*Math.PI/28;
    const u=startZ+turn*(1-Math.cos(t))-lip;
    guide.push(point(gate+turn*Math.sin(t),loop(Math.max(u,0))(0)[1],lip+u));
  }
  const cuts=[0,turnEnd,lead,15,23];
  const rim:Point[]=[];
  const innerGuide:Point[]=[];
  const through=layout.approaching.at(-1)!;
  for(let u=-40;u<=0;u+=2)
    innerGuide.push(point(through+(mouth+track(0)-through)*ease(-31,0,u),high,lip+u));
  for(let i=1;i<=9;i++)cuts.push(corner*(1-Math.cos(i*Math.PI/18)));
  const steps=Math.ceil((length-turnEnd)/3);
  for(let i=1;i<=steps;i++)cuts.push(i===steps?length:turnEnd+(length-turnEnd)*i/steps);
  cuts.sort((a,b)=>a-b);
  const inner=(u:number)=>u>=corner ? width(u) : track(0)+turn-Math.sqrt(u*(2*corner-u));
  const white=(u:number)=>u>=turnEnd ? outside(u) : Math.min(inner(u)-.24,track(0)+turn-Math.sqrt((turn-1.825)**2-(turnEnd-u)**2));
  for(let i=1;i<cuts.length;i++) {
    const s=cuts[i-1],t=cuts[i],a=loop(s),b=loop(t);
    if(t>=lead && (rim.length===0 || bank(b,t)[2]>rim.at(-1)![2]))rim.push(bank(b,t));
    if(t>turnEnd)guide.push(b(track(t)));
    innerGuide.push(b(-track(t)));
    for(const layer of [2,5]){
      const h=layer===2?0:-.42;
      quad(layer,a(-width(s),h),b(-width(t),h),b(inner(t),h),a(inner(s),h));
    }
    stripe(a,b,-outside(s),4,-outside(t));
    if(s>=turnEnd && t<arc-38 && i%3===0)stripe(a,b,0);
    if(s>=.12)stripe(a,b,white(s),3,white(t));
    hill(a(inner(s),-.05),b(inner(t),-.05));
    quad(5,a(-width(s),-.05),b(-width(t),-.05),bank(b,t),bank(a,s));
  }
  const outerToNorth=[...innerGuide.slice(0,-1),...coronadoLoopNorth];
  coronadoLoopNorth.unshift(...guide.slice(0,-1));

  // Tie the landscaped interior to the south toe of the bridge approach.
  const gore=loop(length)(rampHalf,-.05),next=freeway(-30)(edge(-30));
  const toe=Math.ceil((gore[0]+(next[0]-gore[0])*(lip-gore[2])/(next[2]-gore[2]))*10000)/10000;
  let last=gore;
  for(const x of [toe,7600,7610,7620,7630,7640,7650,7660,gate]) {
    const p=point(x,gore[1]+(10.7-gore[1])*ease(7600,7660,x),lip);
    hill(last,p);
    last=p;
  }

  const approachStart=road.length;
  const exit=buildNorthExit(freeway(start),westbound,quad,triangle,rim);
  coronadoUnderNorth.unshift(...exit.under);
  // Use actual edge vertices, including the normal-to-travel sections.
  const inside=[...link.slice(0,-1).map(p=>p.ring(-half)),
    ...stations.slice(1).reverse().map(s=>freeway(s)(-half)),...exit.inside];
  // One full road quad per station interval before the off-ramp splits.
  const pavement=[[0,mainEnd],[approachStart,approachStart+2*(exit.inside.length-1)]];
  return {road,soil,paint,pavement,inside,lamps:exit.lamps,routes:{coronadoUnderNorth,coronadoLoopNorth,outerToNorth,northToPalm,...exit.routes}};
}
