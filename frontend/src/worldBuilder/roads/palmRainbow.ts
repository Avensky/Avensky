import { buildPalmBeach } from "./palmBeach.ts";
import { palmWalkWidth } from "./palmWalks.ts";
import { buildStrandJunctions, rainbowBend } from "./strandJunctions.ts";
import { delawareIsland } from "./channelizedAccess.ts";
import west from "../../../../avenlab-server/src/world/palmWest.json" with {type:"json"};

type Point=number[];
const round=(v:number)=>Math.round(v*10000)/10000;
const mix=(a:Point,b:Point,t:number)=>a.map((v,i)=>v+(b[i]-v)*t);
const ramp=(x:number,start:number,end:number)=>{
  const f=Math.min(1,Math.max(0,(x-start)/(end-start)));
  return f*f*(3-2*f);
};
// North lip of the installed Strand, in local game metres.
const curb=[
  [4215.635,6.0391,14572.732],
  [4204,5.995,14567.716],
  [4196,5.968,14564.125],
  [4189.635,5.893,14561.126],
  [4177.635,5.805,14555.109],
  [4166,5.719,14548.874],
  [4154,5.635,14542.157],
  [4144,5.606,14536.421],
  [4135.6,5.513,14531.525],
  [4127,5.436,14527.805],
  [4116,5.376,14522.896],
  [4106,5.365,14518.219],
  [4095,5.371,14512.363],
  [4085,5.319,14507.052],
  [4080,5.292,14504.691],
  [4075.8,5.274,14503.088],
  [4068,5.233,14497.452],
  [4060,5.19,14491.413],
  [4052,5.142,14485.192],
  [4044,5.088,14478.781],
  [4036,5.03,14472.174],
  [4028,4.967,14465.364],
  [4020,4.903,14458.342],
  [4012,4.84,14451.1],
  [4004,4.779,14443.629],
  [3996,4.716,14435.916],
  [3988,4.65,14427.954],
  [3980,4.583,14419.743],
  [3972,4.516,14411.327],
  [3964,4.451,14402.661],
  [3956,4.391,14393.401],
  [3948,4.332,14384.035],
  [3940,4.263,14373.949],
  [3932,4.18,14363.433],
  [3927,4.121,14356.627],
  [3924,4.084,14352.451],
  [3916,3.985,14340.96],
  [3908,3.902,14328.913],
  [3900,3.834,14316.247],
  [3892,3.765,14302.891],
  [3884,3.693,14288.756],
  [3880,3.659,14281.364],
];
function frontage() {
  const rows:Point[]=[];
  for(let i=1;i<curb.length;i++) {
    const a=curb[i-1],b=curb[i],n=Math.ceil((a[0]-b[0])/2);
    for(let k=i===1?0:1;k<=n;k++) {
      const [x,y,z]=mix(a,b,k/n);
      const p=curb[Math.max(0,i-2)],q=curb[Math.min(curb.length-1,i+1)];
      const angle=Math.atan((q[2]-p[2])/(q[0]-p[0]))*ramp(x,4177.635,4100);
      // A separate right turn before the access, a boarding bay after it.
      // Neither displaces the continuous northbound guides.
      const bay=3.35*ramp(rainbowBend.station(x,z),-82,-42)*ramp(x,3900,3918);
      const seventh=Math.max(0,4177.635-x,x-4189.635);
      const rise=.13*Math.min(1,seventh/2.15,Math.max(0,(x-3958)/3,(3942-x)/3));
      // Widen to route riders behind the boarding area at Rainbow.
      const width=(palmWalkWidth+2.85*ramp(x,3982,3966))*ramp(x,3908,3916);
      const cycle=-1.76+4.96*ramp(x,3952,3938);
      rows.push([x,y,z,Math.sin(angle),-Math.cos(angle),bay,rise,width,cycle].map(round));
    }
  }
  return rows;
}
export function rainbowPoint([x,y,z,dx,dz]:Point,s:number,h=0) {
  return [x+s*dx,y+h,z+s*dz].map(round);
}

function curve(points:Point[]) {
  const path=[points[0]];
  for(let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i],p=points[Math.max(i-2,0)],q=points[Math.min(i+1,points.length-1)];
    const count=Math.ceil(Math.hypot(b[0]-a[0],b[2]-a[2])/5);
    for(let j=1;j<=count;j++) {
      const t=j/count;
      path.push(a.map((v,k)=>v+(b[k]-v)*t*t*(3-2*t)+t*(1-t)*((1-t)*(b[k]-p[k])+t*(b[k]-q[k]))/2));
    }
  }
  return path;
}

export function buildPalmRainbow(sections:number[][]=west.sections) {
  const {street,deck,soil,beach}=buildPalmBeach();
  const edge=frontage();
  function face(mesh:Point[][],a:Point,b:Point,c:Point) {
    const side=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
    if(!Number.isFinite(side)) throw Error("Invalid Rainbow grade");
    if(Math.abs(side)>1e-6) mesh.push(side>0?[a,b,c]:[a,c,b]);
  }
  function band(mesh:Point[][],a:Point,b:Point,c:Point,d:Point) {
    face(mesh,a,b,d);face(mesh,a,d,c);
  }
  const lip=(r:Point,o:number,h=0)=>rainbowPoint(r,r[5]+o,h);
  const inner=(r:Point)=>lip(r,0,r[6]);
  const outer=(r:Point)=>lip(r,r[7],r[6]);
  const end=edge.findIndex(r=>r[0]===3916);
  const start=end-1;
  for(let i=1;i<edge.length;i++) {
    const a=edge[i-1],b=edge[i];
    if(a[0]<=4189.635 && b[0]>=4177.635) continue;
    if(a[5] || b[5]) band(street,rainbowPoint(a,-.045),lip(a,0),rainbowPoint(b,-.045),lip(b,0));
    if(a[0]<=3958 && b[0]>=3952) continue;
    if(a[7] || b[7]) band(deck,inner(a),outer(a),inner(b),outer(b));
    band(soil,rainbowPoint(a,-.2,-.38),lip(a,a[7],-.16),rainbowPoint(b,-.2,-.38),lip(b,b[7],-.16));
    if(i<start-2 || i>end+2)
      band(soil,lip(a,a[7],-.16),lip(a,a[7]+7,-.72),lip(b,b[7],-.16),lip(b,b[7]+7,-.72));
  }

  buildStrandJunctions(street,deck,soil,beach,edge);
  deck.push(...delawareIsland(sections));
  // Share the back edge of the stop and both lips at the T junction.
  const left=outer(edge[end]),right=outer(edge[start]);
  const dirt=curve([mix(left,right,.5),[3943,4,14322],[3980,3.76,14312],[4026,3.42,14296],
    [4071,3.15,14282],[4093,3,14259],[4095,2.79,14212],[4089,2.58,14139],
    [4071,2.42,14056],[4068,2.33,14000],[4068,2.3,13982]]);
  const highway=[...curve([[4260,2.63,13980],[4160,2.48,13980],[4100,2.33,13980],[4070,2.3,13980]]),
    ...curve([[4066,2.3,13980],[4036,2.29,13980],[3940,2.16,13980],[3877,2.1,13980],
      [3840,2.1,13980],[3821,2.1,13968],[3810,2.05,13900],[3802,1.87,13800],[3790,1.76,13700]])];
  const dirtStart=soil.length,asphaltStart=deck.length;
  function route(points:Point[],paved:boolean) {
    const mesh=paved?deck:soil;
    const rows=points.map((p,i)=>{
      const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];
      const x=b[0]-a[0],z=b[2]-a[2],len=Math.hypot(x,z);
      const at=(w:number,h=0)=>[p[0]+z*w/len,p[1]+h,p[2]-x*w/len].map(round);
      const width=paved?2:1.6;
      const pair=[at(width),at(-width)];
      if(!paved && i===0) pair.splice(0,2,left,right);
      if(!paved && i===points.length-1) pair.splice(0,2,[4066,2.3,13982],[4070,2.3,13982]);
      return [...pair,at(width+6,-.41),at(-width-6,-.41)];
    });
    for(let i=1;i<rows.length;i++) {
      const a=rows[i-1],b=rows[i];
      band(mesh,a[0],a[1],b[0],b[1]);
    }
    return rows;
  }
  const path=route(dirt,false),dirtEnd=soil.length;
  const lanes=route(highway,true);
  for(const rows of [path,lanes]) for(let i=1;i<rows.length;i++) {
    const a=rows[i-1],b=rows[i];
    for(const k of [0,1]) {
      if(rows===path && (i===1 || i===rows.length-1)) continue;
      if(rows===lanes && !k && b[0][0]<4076 && a[0][0]>4060) continue;
      band(soil,a[k],a[k+2],b[k],b[k+2]);
    }
  }
  return {street,deck,soil,beach,edge,dirtStart,dirtEnd,asphaltStart,
    path:path.map(r=>r.slice(0,2)),lanes:lanes.map(r=>r.slice(0,2))};
}
