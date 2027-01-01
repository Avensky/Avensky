import { type avenueBrush, roadArrow, samplePalm } from "./palmAvenue.ts";
import { ease, rainbowBend, rainbowFlare, rowPoint, seventhBend, seventhEdges, seventhOpening,
  seventhStation, seventhStreet, sideRainbow, strandSideRows, strandStops } from "../worldBuilder/roads/strandJunctions.ts";

type P=number[];
type Brush=ReturnType<typeof avenueBrush>;
type Surface=(u:number,v:number)=>P;
const white=3,concrete=7,green=18,yellow=4;
const raised=([x,h,z]:P,lift=.049)=>[x,h+lift,z];
const blend=(p:P,q:P,t:number)=>p.map((v,i)=>v+(q[i]-v)*t);
const rb=rainbowBend.at, sb=seventhBend.at;

// Render quads above the local crown. Each edge follows the approach grade,
// even where a crossing is skewed or passes over a shoulder extension.
function panel(g:Brush,layer:number,a:P,b:P,c:P,d:P,h=.049) {
  const [p,q,r,s]=[a,b,c,d].map(t=>raised(t,h));
  if((q[2]-p[2])*(r[0]-p[0])>(q[0]-p[0])*(r[2]-p[2])) g.quad(layer,p,q,r,s);
  else g.quad(layer,s,r,q,p);
}
function ribbon(g:Brush,layer:number,at:Surface,lo:number,hi:number,
    width=.135,dashed=false,lift=.049) {
  const n=Math.ceil(Math.abs(hi-lo)),w=width/2;
  for(let i=0;i<n;i++) {
    if(dashed && i%10>=3) continue;
    const a=lo+(hi-lo)*i/n,b=lo+(hi-lo)*(i+1)/n;
    panel(g,layer,at(a,-w),at(a,w),at(b,w),at(b,-w),lift);
  }
}

function crosswalk(g:Brush,at:Surface,lo:number,hi:number,zebra=false) {
  const w=1.33;
  if(!zebra) for(const d of [-w,w]) ribbon(g,white,(u,v)=>at(u,d+v),lo,hi,.14,false,.065);
  const count=Math.floor((hi-lo)/1.22);
  for(let i=0;i<count;i++) {
    const u=lo+.12+(hi-lo-1.2)*i/(count-1);
    if(zebra) panel(g,white,at(u,-w),at(u+.62,-w),at(u+.62,w),at(u,w),.065);
    else panel(g,white,at(u,-w),at(u+.28,-w),at(u+1.08,w),at(u+.8,w),.065);
  }
}
function stops(g:Brush,beach:P[]) {
  for(const stop of strandStops) {
    if(stop.control!=="signal") continue;
    const {surface,cuts}=stop.markings;
    const {lanes,junction,dir}=stop;
    for(const [i,[a,b]] of cuts.entries()) {
      ribbon(g,white,(s,d)=>surface(d,s),a,b,.34,false,.064);
      const move=lanes[i];
      if(stop.provisional) continue;
      // Keep the widest turn tip clear of the double stripe even on
      // the connector's 3 m lanes.
      const scale=junction==="7th"?Math.min(1,(b-a-.66)/3):1;
      const p=(u:number,v:number)=>raised(surface(u-7,(a+b)/2+v*scale),.069);
      roadArrow(g,p,move.includes("L")?-1:move.includes("R")?1:0,move.includes("T"));
      if(move==="LTR") roadArrow(g,p,1);
    }
    if(!stop.crosswalk) continue;
    if(junction==="Rainbow") {
      if(dir==="NB") crosswalk(g,(v,u)=>rb(-9.25+u,v),-11.9,11.85);
      if(dir==="EB") crosswalk(g,(u,v)=>sideRainbow(-13.88+v,u),-6.28,6.28);
      if(dir==="WB") crosswalk(g,(u,v)=>sideRainbow(13.88+v,u),-4.4,4.4);
    } else if(junction==="Palm7th") {
      if(stop.road==="Palm") {
        const at=(z:number,d:number)=>{
          const x=(dir==="EB"?4176.13:4191.12)+d;
          return [x,samplePalm(beach,x)[1],z];
        };
        if(dir==="EB")crosswalk(g,at,14639.15,14656.7,true);
        else crosswalk(g,at,14645.8,14652.2,true);
      } else {
        const z=dir==="SB"?14637.3:14659.6;
        crosswalk(g,(x,d)=>dir==="SB"?seventhStreet(z+d,x):[x,samplePalm(beach,x)[1],z+d],
          4177.8,4189.46,true);
      }
    } else if(stop.road==="75") {
      crosswalk(g,(v,u)=>sb(seventhStation(4192.05+u,v),v),-16.9,17.15,true);
    } else {
      const north=dir==="NB";
      crosswalk(g,(x,d)=>seventhStreet((north?14597:14552.86)+(north?.44:.5)*(x-4177.635)+d,x),
        4177.8,4189.46,true);
    }
  }
}

function sideStreets(g:Brush,beach:P[]) {
  const {rainbow,north,south}=strandSideRows(beach);
  const across=(rows:typeof north,s:number,d:number)=>{
    const j=Math.max(0,Math.min(11,Math.floor(d+6)));
    return blend(rowPoint(rows[j],s),rowPoint(rows[j+1],s),d+6-j);
  };
  // Keep the four-lane connector distinct from the narrower outer legs.
  const seventh:Surface=(s,d)=>{
    const x=4183.635+d, cap=14526.188+.501*d-.0018*d*d;
    if(s<cap) return across(north,(cap-s)/(cap-14471.53),d);
    if(s>=14662) {
      const [, , ,z]=samplePalm(beach,x);
      return across(south,(s-z)/(14734.8-z),d);
    }
    return seventhStreet(s,x);
  };
  for(const [lo,hi] of [[14472,14550],[14605,14635],[14662,14734]]) {
    for(const sign of [-1,1]) {
      const lane=(u:number)=>lo<14500?1.75*ease(u,14483,14523):0;
      ribbon(g,yellow,(u,d)=>seventh(u,lane(u)+.13*sign+d),lo,hi);
      if(lo===14605) ribbon(g,white,(u,d)=>seventh(u,3*sign+d),lo,hi,.14,true);
      else ribbon(g,white,(u,d)=>seventh(u,4.95*sign+d),lo,hi);
    }
  }
  ribbon(g,white,(u,d)=>seventh(u,-1.6+d),14516,14550);
  // Rainbow tapers into a two-way street beyond the bend. Follow the
  // same edge pairs as the drivable ribbon, including both curve ends.
  for(let i=1;i<rainbow.length;i++) {
    const a=rainbow[i-1],b=rainbow[i];
    if(i<3) continue;
    const trace=(row:typeof a,v:number)=>rowPoint(row,.5+v/(10.3+2.6*row.extra));
    for(const sign of [-1,1]) {
      const mid=(r:typeof a,d:number)=>trace(r,1.65*r.extra+sign*.13+d);
      panel(g,yellow,mid(a,-.06),mid(a,.06),mid(b,.06),mid(b,-.06));
      const bike=(r:typeof a,d:number)=>trace(r,sign*(3.65+1.3*r.extra)+d);
      const line=(l:number,x:number,y:number)=>panel(g,l,bike(a,x),bike(a,y),bike(b,y),bike(b,x));
      if(i<=18) line(green,.1*sign,1.29*sign);
      line(white,-.06,.06);
    }
    if(a.extra>.5) panel(g,white,trace(a,-1.72),trace(a,-1.58),trace(b,-1.58),trace(b,-1.72));
  }
  for(const sign of [-1,1]) ribbon(g,yellow,(u,v)=>sideRainbow(u,v+.13*sign),16.5,39);
}

function rainbowApproach(g:Brush) {
  // Fixed through guides on the northeast. Both opposing pockets are
  // released by moving the southwest lanes into the extra asphalt.
  for(const [lo,hi] of [[-88,-11.8],[8.7,74]]) {
    const shifted=(u:number,v:number)=>rb(u,v-3.35*rainbowFlare(u));
    ribbon(g,white,(u,d)=>rb(u,d+3.55),lo,hi,.14,true);
    ribbon(g,white,(u,d)=>shifted(u,d-3.7),lo,hi,.14,true);
    ribbon(g,white,(u,d)=>shifted(u,d-7.05),lo,hi);
    const median=(u:number,d:number)=>rb(u,d+(lo<0?-.075-3.35*rainbowFlare(u):-.075));
    ribbon(g,concrete,median,lo,hi,.47);
    if(lo<0) {
      ribbon(g,white,(u,d)=>rb(u,.2+d),-57,hi);
      ribbon(g,white,(u,d)=>rb(u,.2+d),-70,-57,.14,true);
    } else {
      ribbon(g,white,(u,d)=>shifted(u,d-.35),lo,44);
      ribbon(g,white,(u,d)=>shifted(u,d-.35),44,56,.14,true);
    }
  }
}

// Section from the wide, skew 7th intersection into the narrower curve.
// Calibrate crossfall on each side separately at the change of crown.
const taper=[
  [4016,17.4,0,.13],[4074,17.45,0,.13],[4080,18.87,.013,.13],
  [4087,19.92,-.01,.057],[4095,21.83,-.06,-.012],[4106,25.19,-.052,.021],
  [4116,28.57,-.043,.061],[4128.72,32.68,-.067,.084],[4139,35.88,-.088,.104],
  [4144,36.99,-.085,.122],[4146,37.21,-.057,.143],
];
function seventhApproach(g:Brush,edge:P[]) {
  const at=(x:number,v:number)=>sb(seventhStation(x,v),v);
  const divider=(a:P,b:P,c:P,d:P)=>panel(g,concrete,a,b,c,d,.033);
  const {NB,SB}=seventhEdges;
  // Carry three lanes across both sides. Only the upstream side of
  // each stop bar has an auxiliary. Rejoin Palm at its actual edges.
  for(const [lo,hi] of [[4146,4175.6],[4195,4215.635]]) {
    const west=lo===4146;
    const south=(x:number,k:number)=>-SB[k]-(west?0:(1-seventhOpening(x))*1.94);
    for(const k of [1,2]) {
      ribbon(g,white,(x,d)=>at(x,NB[k]+d),lo,hi,.14,true);
      ribbon(g,white,(x,d)=>at(x,south(x,k)+d),lo,hi,.14,true);
    }
    if(west) {
      for(const k of [3,4]) ribbon(g,white,(x,d)=>at(x,-SB[k]+d),lo,hi);
    } else {
      ribbon(g,white,(x,d)=>at(x,NB[3]+d),lo,4204);
      ribbon(g,white,(x,d)=>at(x,NB[3]+d),4204,4214,.14,true);
      ribbon(g,white,(x,d)=>at(x,south(x,3)+d),lo,hi);
    }
    for(let x=lo;x<hi;x++) {
      const u=Math.min(x+1,hi);
      divider(at(x,south(x,0)),at(x,0),at(u,0),at(u,south(u,0)));
      divider(at(x,0),at(x,NB[0]),at(u,NB[0]),at(u,0));
    }
  }
  const rows=edge.filter(r=>r[0]<=4146 && r[0]>=4018);
  const section=([x,y,z,dx,dz]:P)=>{
    const [,width,drop,crown]=samplePalm(taper,x);
    const position=(depth:number)=>{
      const t=depth/width;
      return [x-depth*dx,y+(t<.5?2*t*crown:crown+(2*t-1)*(drop-crown)),z-depth*dz];
    };
    const t=ease(x,4080,4146),bay=ease(x,4108,4146);
    const oncoming=width-1.65-t*2-3.85*bay;
    const v=[NB[2],NB[1],NB[0],-SB[0],-SB[1],-SB[2],-SB[3],-SB[4]];
    const north=8.5+3.9*t,south=oncoming-6.7-.45*t;
    const cuts=[5.15+3*t,north,north+(NB[1]-NB[0])*t,south-(SB[1]-SB[0])*t,
      south,oncoming-3.35-.2*t,oncoming,oncoming+3.85*bay];
    return cuts.map((d,i)=>blend(position(d),at(x,v[i]),ease(x,4128,4146)));
  };
  const traces=rows.map(section);
  traces.push([3.55,.2,.2,-.35,-.35,-3.7,-7.05,-7.05].map(v=>rb(-88,v)));
  let run=0;
  for(let i=1;i<traces.length;i++) {
    const a=traces[i-1],b=traces[i];
    const x=rows[i-1][0];
    for(const k of [0,1,4,5,6,7]) {
      if(k<6 && run%10>3.5) continue;
      if((k===1 || k===4) && x<4120) continue;
      if(k===7 && x<=4108) continue;
      const stripe:Surface=(s,w)=>{
        const p=blend(a[k],b[k],s);
        const dx=b[k][0]-a[k][0], dz=b[k][2]-a[k][2],length=Math.hypot(dx,dz);
        return [p[0]+w*dz/length,p[1],p[2]-w*dx/length];
      };
      ribbon(g,white,stripe,0,1);
    }
    for(const [l,h] of [[0,.5],[.5,1]]) {
      const mid=(r:P[],t:number)=>{
        const p=blend(r[2],r[3],t);
        if(t===.5) p[1]+=Math.max(0,Math.hypot(r[3][0]-r[2][0],r[3][2]-r[2][2])*.006);
        return p;
      };
      divider(mid(a,l),mid(a,h),mid(b,h),mid(b,l));
    }
    run+=Math.hypot(b[0][0]-a[0][0],b[0][2]-a[0][2]);
  }
}

export function paintStrandJunctions(g:Brush,beach:P[],edge:P[]) {
  stops(g,beach);
  sideStreets(g,beach);
  seventhApproach(g,edge);
  rainbowApproach(g);
}
