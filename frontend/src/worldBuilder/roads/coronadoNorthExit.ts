import {i5NorthGrade} from "./i5NorthGrade.ts";
import {outerJunction as layout} from "./splitRampIntersection.ts";
import trace from "./palmGridTrace.json" with {type:"json"};
import {gradeStreet} from "./palmStreets.ts";
import {coronadoNorthExit as spec, ease,exitApproach} from "./exitApproach.ts";
import {samplePalm} from "../../world/palmAvenue.ts";

type P=number[];
type Row=(offset:number,h?:number)=>P;
type Quad=(layer:number,a:P,b:P,c:P,d:P)=>void;
type Tri=(layer:number,a:P,b:P,c:P)=>void;
const point=(...v:number[])=>v.map(k=>Math.round(k*10000)/10000);
const mid=15475.615, low=4.58,high=10.75, lip=mid+14,stop=mid+spec.stopSetback;
const split=15780,half=8.95;
const section=(z:number,x:number,h=low)=>[z,x,h,half,0];

// Change from the skewed section under the bridge to cuts at fixed Z.
// Scale the widths by heading to keep 3.65 m between lane centres.
function at(rows:P[],z:number):Row {
  const [,x,y]=samplePalm(rows,z),l=samplePalm(rows,z-3),r=samplePalm(rows,z+3);
  const scale=Math.hypot(1,(r[1]-l[1])/(r[0]-l[0]));
  return (d,h=0)=>point(x+d*scale,y+h,z);
}

export function buildNorthExit(seam:Row,westbound:P[],quad:Quad,tri:Tri,rim:P[]){
  const [x,,z]=seam(0), lamps:P[]=[];
  const survey=trace.i5CoronadoApproachNB;
  const highway=gradeStreet([section(z,x),section(z+15,x+.87*15),
    ...survey.filter(([,s])=>s>=15637).reverse().map(([u,s])=>section(s,u,low+.46*ease(15800,16110,s)))],5);
  // Return to the untouched southern approach upstream of the split.
  for(const r of highway)r[2]+=(i5NorthGrade(r[0])-low)*ease(15780,15592,r[0]);
  const fork=at(highway,split),cx=layout.exit.center;
  const ramp=gradeStreet([section(lip,cx,high),section(15510,cx,high),
    ...trace.exitCoronadoNB.filter(([,s])=>s>15510&&s<split).reverse()
      .map(([u,s])=>section(s,u,high+(low-high)*ease(15520,15760,s))),
    section(split,fork(12.25)[0])],4);
  const fan=exitApproach(spec);
  const main=(s:number)=>s===z?seam:at(highway,s);
  const off=(s:number):Row=>s===split?(d,h)=>fork(12.25+d,h):at(ramp,s);
  const width=(s:number)=>fan(s-stop).width/2;
  const shoulder=(s:number)=>width(s)+layout.shoulder+.725*ease(15565,15665,s);
  const bay=(s:number)=>3.65*ease(15960,15892,s)+2.95*ease(15892,split,s);
  function band(layer:number,a:Row,b:Row,u:number,v:number,l=u,r=v,h=0){
    quad(layer,a(u,h),b(l,h),b(r,h),a(v,h));
  }
  function slab(a:Row,b:Row,l:number,r:number,u=l,v=r){
    band(2,a,b,l,r,u,v);
    band(5,a,b,l,r,u,v,-.42);
  }
  function edge(a:Row,b:Row,l:number,r=l,color=3){
    band(color,a,b,l-.07,l+.07,r-.07,r+.07,.032);
  }
  function bank(a:Row,b:Row,l:number,r:number,d:number){
    quad(5,a(l,-.07),b(r,-.07),b(r+6*d,1.28),a(l+6*d,1.28));
  }
  function lamp(a:Row,d:number){
    const p=a(d+.93,.02),q=a(0),angle=Math.atan2(q[2]-p[2],q[0]-p[0]);
    lamps.push(point(...p,Math.cos(angle),Math.sin(angle)));
  }
  // A fifth lane opens outside four continuous freeway lanes. The ramp and
  // mainline share the fork vertices and separate onto independent grades.
  const last=survey[0][1],cuts=[z,z+15,split,last];
  for(let s=15580;s+3<last;s+=10)cuts.push(s,s+3);
  const stations=[...new Set(cuts)].sort((a,b)=>a-b);
  for(let i=1;i<stations.length;i++){
    const s=stations[i-1],t=stations[i],a=main(s),b=main(t);
    const l=half+(s<split?0:bay(s)),r=half+(s<split?0:bay(t));
    slab(a,b,-half,l,-half,r);
    // The opposite carriageway owns the shared median through its last row.
    if (s>=15592) bank(a,b,-half,-half,-1);
    edge(a,b,-7.3,-7.3,4);
    if(t-s===3)for(const d of [-3.65,0,3.65])edge(a,b,d);
    if(s<split||s>=15960||t-s===3)edge(a,b,7.3);
    if(s>=split){
      bank(a,b,l,r,1);
      if(s<15960)edge(a,b,l-1.65,r-1.65);
      if(s<15870)edge(a,b,l-5.3,r-5.3,4);
      if(s%80===0)lamp(a,l);
    }
  }

  const stops=[lip,stop,split,15520,15570,...rim.map(p=>p[2]),...ramp.map(r=>r[0]),...stations.filter(s=>s<split)];
  for(let s=15500;s<split;s+=10)stops.push(s,s+3);
  const rows=[...new Set(stops)].sort((a,b)=>a-b);
  for(let i=1;i<rows.length;i++){
    const s=rows[i-1],t=rows[i],a=off(s),b=off(t);
    const l=shoulder(s),r=shoulder(t);
    slab(a,b,-l,l,-r,r);
    if(s>=stop){
      edge(a,b,-width(s),-width(t),4);
      edge(a,b,width(s),width(t));
      if(fan(t-stop).count===2 && (s-stop<spec.solid||s%10<3))edge(a,b,0);
    }
    if(s>=15500)bank(a,b,l,r,1);
    if(s>=15570)quad(5,a(-l,-.07),b(-r,-.07),main(t)(half,-.07),main(s)(half,-.07));
    else if(s>=15520){
      // Stitch the gap to the outside of the loop. Independent fixed-width
      // embankments here can extend across the neighbouring driving lane.
      const seam=(v:number)=>{
        const i=rim.findIndex(p=>p[2]>=v);
        if(i===0)return rim[0];
        const base=rim.at(-1)!;
        const u=i<0?base:rim[i-1],w=i<0?main(15570)(half,-.07):rim[i];
        return u.map((n,j)=>n+(w[j]-n)*(v-u[2])/(w[2]-u[2]));
      };
      quad(5,a(-l,-.07),b(-r,-.07),seam(t),seam(s));
    }
  }
  for(const s of [15520,15590,15660,15730])lamp(off(s),shoulder(s));
  const paint=(d:number,s:number)=>off(s)(d,.036);
  quad(3,paint(-3.65,stop-.45),paint(3.65,stop-.45),paint(3.65,stop),paint(-3.65,stop));
  for(const distance of spec.arrows)for(const turn of [-1,1]){
    const p=(u:number,v:number)=>paint(turn*(1.825+u),stop+distance+v);
    quad(3,p(-.14,2.6),p(.14,2.6),p(.14,0),p(-.14,0));
    const curve=(a:number,w:number)=>p(.72-(.72+w)*Math.cos(a),-(.72+w)*Math.sin(a));
    for(let i=0;i<8;i++){
      const a=i*Math.PI/16,b=(i+1)*Math.PI/16;
      quad(3,curve(a,-.14),curve(a,.14),curve(b,.14),curve(b,-.14));
    }
    tri(3,p(.71,-1.54),p(.71,.1),p(1.58,-.72));
  }

  function turn(d:number){
    const guide:P[]=[];
    for(let s=16040;s>split;s-=5)guide.push(main(s)(5.475+3.65*ease(15950,15885,s)+3.125*ease(15885,split,s)));
    const radius=d<0?18:11, laneZ=mid+(d<0?-3.35:6.7), begin=laneZ+radius;
    for(let s=split;s>begin+.5;s-=4)guide.push(off(s)(d*(width(s)-1.825)));
    for(let j=0;j<=12;j++) {
      const a=j*Math.PI/24;
      guide.push(point(cx+1.825*d+d*radius*(1-Math.cos(a)),high,begin-radius*Math.sin(a)));
    }
    if(d<0)guide.push(...westbound.filter(([u])=>u<guide.at(-1)![0]-1&&u>=7405));
    else for(let u=7732;u<=7768;u+=4)guide.push(point(u,high,laneZ));
    return guide;
  }
  const under=stations.filter(s=>s>z+1&&s<=15630).reverse().map(s=>main(s)(-1.825));
  return {lamps,under,inside:stations.map(s=>main(s)(-half)),routes:{coronadoExitNorthWest:turn(-1),coronadoExitNorthEast:turn(1)}};
}
