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
export function buildCoronadoNorth() {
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

  const x0=7553.04,z0=15475.615,low=4.58,high=10.75,lip=15489.615;
  const slope=.87,norm=Math.hypot(1,slope),nx=1/norm,nz=-slope/norm;
  const freeway=(s:number,d=0,y=low)=>row(x0+s*nz+d*nx,y,z0-s*nx+d*nz,nx,nz);
  const join=-35,finish=175,half=8.95,rampHalf=3.3,entry=half+rampHalf;
  const lane=(s:number)=>entry+(9.125-entry)*ease(join,12,s);
  const outer=(s:number)=>lane(s)+1.825-3.65*ease(85,finish,s);
  const edge=(s:number)=>outer(s)+1.475+.175*ease(join,12,s);

  // Preserve four through lanes. At the gore a separate wedge takes over
  // the entire ramp cross section, holds a fifth lane, then tapers it out.
  const start=(z0-15635)*norm,stop=(z0-15285)*norm;
  const stations=[start,join,finish,stop];
  for(let s=-210;s+3<stop;s+=10)stations.push(s,s+3);
  stations.sort((a,b)=>a-b);
  for(const [i,s] of stations.entries()) {
    const b=freeway(s);
    // Leave a full vehicle length of pavement beyond each guide endpoint.
    if(s>=start+6&&s<=stop-6)coronadoUnderNorth.push(b(-1.825));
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

  // Start tangent to Outer Rd. Solve the arc radius from the required
  // lateral clearance, then close the last four metres on the straight.
  const mouth=7699,bend=15520,theta=Math.PI-Math.atan(slope),clearance=entry+4;
  const radius=((mouth-x0)*nx+(bend-z0)*nz-clearance)/(1+nx);
  const arcEnd=(mouth-radius-x0)*nz-(bend-z0)*nx;
  const lead=bend-lip,arc=lead+radius*theta,length=arc+join-arcEnd;
  function loop(u:number) {
    const y=high+(low-high)*ease(0,length,u);
    if(u<=lead)return row(mouth,y,lip+u,-1,0);
    if(u>=arc) {
      const s=arcEnd+u-arc;
      return freeway(s,clearance-4*ease(arcEnd,join,s),y);
    }
    const angle=(u-lead)/radius,c=Math.cos(angle),v=Math.sin(angle);
    return row(mouth+radius*(c-1),y,bend+radius*v,-c,-v);
  }
  const hub=point(7659,8,15520);
  // Keep a low outer bank beneath the loop, pinching it out at the gore.
  const bank=(r:Row,u:number)=>{
    const width=3.2*(1-ease(arc,length,u));
    return r(-rampHalf-width,-.05-.25*width);
  };
  // Approach from eastbound Coronado. Sweep the inside curb around the
  // corner so the back tire can clear it while the nose enters the ramp.
  const turn=12,corner=turn-rampHalf,gate=mouth-turn;
  const startZ=z0+12.28,turnEnd=startZ+turn-lip;
  const guide:Point[]=[];
  for(let x=7590;x<gate;x+=4) {
    const {inside}=coronadoProfile(x);
    const z=inside+1.5*3.35;
    guide.push(point(x,high+1.6*ease(7680,7590,x),z0+z+(12.28-z)*ease(7629,7667,x)));
  }
  for(let j=0;j<=14;j++){
    const t=j*Math.PI/28;
    const u=startZ+turn*(1-Math.cos(t))-lip;
    guide.push(point(gate+turn*Math.sin(t),loop(Math.max(u,0))(0)[1],lip+u));
  }
  const cuts=[0,turnEnd];
  for(let i=1;i<=9;i++)cuts.push(corner*(1-Math.cos(i*Math.PI/18)));
  const steps=Math.ceil((length-turnEnd)/3);
  for(let i=1;i<=steps;i++)cuts.push(turnEnd+(length-turnEnd)*i/steps);
  cuts.sort((a,b)=>a-b);
  const inner=(u:number)=>u>=corner ? rampHalf : turn-Math.sqrt(u*(2*corner-u));
  const white=(u:number)=>u>=turnEnd ? 1.825 : Math.min(inner(u)-.24,turn-Math.sqrt((turn-1.825)**2-(turnEnd-u)**2));
  for(let i=1;i<cuts.length;i++) {
    const s=cuts[i-1],t=cuts[i],a=loop(s),b=loop(t);
    if(t>turnEnd)guide.push(b(0));
    slab(a,b,-rampHalf,inner(s),inner(t));
    if(s>=corner)stripe(a,b,-1.825,4);
    if(s>=.12)stripe(a,b,white(s),3,white(t));
    triangle(5,hub,a(inner(s),-.05),b(inner(t),-.05));
    quad(5,a(-rampHalf,-.05),b(-rampHalf,-.05),bank(b,t),bank(a,s));
  }
  coronadoLoopNorth.unshift(...guide.slice(0,-1));

  // Tie the landscaped interior to the south toe of the bridge approach.
  const gore=loop(length)(rampHalf,-.05),next=freeway(-30)(edge(-30));
  const toe=Math.ceil((gore[0]+(next[0]-gore[0])*(lip-gore[2])/(next[2]-gore[2]))*10000)/10000;
  let last=gore;
  for(const x of [toe,7600,7610,7620,7630,7640,7650,7660,gate]) {
    const p=point(x,low+(10.7-low)*ease(7600,7660,x),lip);
    triangle(5,hub,last,p);
    last=p;
  }

  // Northbound exit stub, two separate turn lanes at the stop line.
  const exit=(u:number)=>row(7715.8+8*ease(20,140,u),high+(low-high)*ease(20,140,u),lip+u,1,0);
  for(let u=0;u<140;u+=5) {
    const a=exit(u),b=exit(u+5);
    slab(a,b,-4.4,4.4);
    for(const d of [-1,1])quad(5,a(d*4.4,-.06),b(d*4.4,-.06),b(d*8,-.5),a(d*8,-.5));
    stripe(a,b,-3.65,4);
    stripe(a,b,3.65);
    if(u>=5&&(u<35||u%10===0))stripe(a,b,0);
  }
  const mark=(d:number,u:number)=>exit(u)(d,.04);
  quad(3,mark(-3.65,4.55),mark(3.65,4.55),mark(3.65,5),mark(-3.65,5));
  for(const turn of [-1,1]) {
    const p=(x:number,z:number)=>mark(turn*(1.825+x),12+z);
    quad(3,p(-.14,2.6),p(.14,2.6),p(.14,0),p(-.14,0));
    const curve=(angle:number,w:number)=>p(.72-(.72+w)*Math.cos(angle),-(.72+w)*Math.sin(angle));
    for(let i=0;i<8;i++) {
      const a=i*Math.PI/16,b=(i+1)*Math.PI/16;
      quad(3,curve(a,-.14),curve(a,.14),curve(b,.14),curve(b,-.14));
    }
    triangle(3,p(.71,-1.54),p(.71,.1),p(1.58,-.72));
  }
  return {road,soil,paint,routes:{coronadoUnderNorth,coronadoLoopNorth}};
}
