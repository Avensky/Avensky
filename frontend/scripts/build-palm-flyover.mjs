// Node 24. Read the existing interchange as the boundary condition, then
// rebuild the two files shared by the road renderer and Rust collision.
import assert from "node:assert/strict";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {resolve} from "node:path";
import {buildPalmFlyover,palmReturn} from "../src/worldBuilder/roads/flyover.ts";
import {bridgeApproach,palmBearing,palmLanding} from "../src/worldBuilder/roads/bridgeApproach.ts";
import {buildPalmCycle} from "../src/worldBuilder/roads/palmCycle.ts";
import {elevation} from "../src/world/palmNorthGarden.ts";
import cycle from "../../avenlab-server/src/world/palmCycle.json" with {type:"json"};
import {samplePalm} from "../src/world/palmAvenue.ts";
import seats from "../../avenlab-server/src/world/palmSeats.json" with {type:"json"};

const out=process.argv[2]??"--check";
const read=name=>readFileSync(new URL("../../avenlab-server/src/world/"+name+".json",import.meta.url),"utf8");
const source=read("palmCrossing"), inventory=read("palmNorth");
const p=JSON.parse(source),n=JSON.parse(inventory);
const snap=x=>+x.toFixed(5);
const gameY=h=>snap(h-.765);

// USGS San Diego County D24, 11SMS491605, class 17. Smooth the upper
// ribbon independently of Palm Ave beneath it. Coordinates are local
// metres, heights below are NAVD88. Estimate the open approach west of
// X 6975 and tie the northern end back to the freeway at Z 14230.
const climb=new Map([[6850,12.95],[6860,13.62],[6880,14.72],
  [6900,15.59],[6920,16.35],[6935.635,16.89]]);
p.flyover=p.flyover.map(([x,y,z,w])=>[x,climb.get(x)??y,z,w]);
// Control format [x, height, z, grade, east tangent, south tangent].
n.controls=[
  // Blend the western approach into the first observation while keeping
  // six metres above the retained cycleway, including the outer fascia.
  [6954.25503,18.43,14691.53,.034,1,-.07],
  [6971,18.86,14690.15,.019,1,-.166],
  [6975,18.945,14689.42,.022,1,-.193],
  [6984.23352,19.19,14687.33,.03,1,-.263],
  [7005,19.77,14680.4,.02,1,-.414],
  [7025,20.06,14670.3,.011,1,-.607],
  [7041.1,20.16,14659.5,0,1,-.756],
  [7055,19.98,14647.92,-.017,1,-.949],
  [7065,19.7,14637.39,-.022,1,-1.15],
  [7079.81,19.14,14620,-.036,.69,-1],
  [7091.67,18.2,14600,-.045,.51,-1],
  [7098.61,17.35,14585,-.054,.393,-1],
].map(([x,h,...rest])=>[x,gameY(h),...rest]);
// The exposed landing follows the D24 ground profile. Begin easing
// above the raster at Z 14420 so the deck can reach its first class
// 17 observation without exceeding 6%. Keep both taper edges welded.
const oldSeat=palmLanding(p,n,seats.depth);
const start=n.banks.findIndex(face=>JSON.stringify(face)===JSON.stringify(oldSeat[0]));
assert.ok(start>=0,"Missing landing");
assert.deepEqual(n.banks.slice(start,start+oldSeat.length),oldSeat);
const common=[[14260,5.255],[14300,5.39],[14350,5.78],[14370,5.92],
  [14385,6.17],[14400,6.53],[14420,7.24],[14440,8.34]];
function fit(rows,extra) {
  const heights=new Map([...common,...extra]);
  return rows.map(([z,l,r,a,b])=>[z,l,r,heights.get(z)??a,heights.get(z)??b]);
}
n.entry=fit(n.entry,[[14450,8.845],[14460,9.27],[14480,9.92],[14500,10.35],[14520,10.65]]);
n.upper=fit(n.upper,[[14450,8.92],[14460,9.51]]);
// Give the descent its own vertical curve. Its outer edge must remain
// separate from the right-turn return until the two align at Z 14440.
const descent=[
  [14480,7104.3,11.455],[14490,7105.95,12.045],
  [14500,7107.63,12.64],[14510,7109.1,13.23],[14520,7110.18,13.82],
  [14525,7110.38,14.08],[14530,7110.36,14.36],[14535,7110.06,14.64],
  [14540,7109.69,14.93],[14545,7109.06,15.19],[14550,7108.25,15.46],
  [14555,7107.37,15.73],[14560,7106.37,15.98],[14565,7104.93,16.2],
  [14570,7103.69,16.49],[14575.387,7101.9,16.78]
];
const half=n.laneWidth+n.shoulder;
n.upper=[...n.upper.filter(([z])=>z<=14460),
  ...descent.map(([z,x,h])=>[z,snap(x-half),snap(x+half),gameY(h),gameY(h)])];
for(const rows of [n.upper,n.entry]) for(let i=1;i<rows.length;i++) {
  const a=rows[i-1],b=rows[i];
  for(const k of [3,4])assert.ok(Math.abs(a[k]-b[k])<.06*(b[0]-a[0]),"Steep ramp at "+b[0]);
}
// The raised bearing, wing walls, flanking earth and return route must
// all follow the same corrected shoulder elevations.
n.banks.splice(start,oldSeat.length,...palmLanding(p,n,seats.depth));
for(const face of n.banks) for(const point of face) {
  const [x,,z]=point;
  if(z<=14230 || z>14520 || (z>14440 && z<14480)) continue;
  const [,left]=samplePalm(n.upper,z);
  const [,west,right,y]=samplePalm(n.entry,z);
  if(x===right || x===(z<=14440?left:west)) point[1]=snap(y-.25);
}
for(const name of ["straight","westRight"]) {
  const route=n.routes[name].map(row=>{
    const [x,,z]=row;
    return z>=14480 && z<14540?[x,snap(samplePalm(n.entry,z)[3]),z]:row;
  });
  n.routes[name]=palmReturn(route,n);
}
const {span,flyoverLeft,flyoverRight}=buildPalmFlyover(p,n);
n.span=span;
Object.assign(n.routes,{flyoverLeft,flyoverRight});
assert.deepEqual(buildPalmCycle(p,span),cycle);

// Cut each support at the actual deck triangle, including the shafts
// constrained by the I-5 median and the lower Palm Avenue median.
const faces=[];
function strip(rows,edges) {
  for(let i=1;i<rows.length;i++) {
    const [a,b]=edges(rows[i-1]),[d,c]=edges(rows[i]);
    faces.push([a,b,c],[a,c,d]);
  }
}
strip(span,([x,y,z,dx,dz])=>[[x-dx,y,z-dz],[x+dx,y,z+dz]]);
strip(n.upper,([z,l,r,y,h])=>[[l,y,z],[r,h,z]]);
const pier=([x,z,r])=>{
  const top=elevation(faces,x,z)-seats.depth;
  if(!Number.isFinite(top)) throw Error("Pier outside flyover at "+[x,z]);
  return [x,z,r,snap(top)];
};
p.piers=[[7041.1,14659.5,1.18],[7002.65,14681.38,1.08]].map(pier);
p.approachPiers=p.approachPiers.map(pier);
n.piers=n.piers.map(pier);
const west=palmBearing(p,seats.depth);
const open=n.hill.filter(row=>row.length===7);
const face=new Map([[6936,15.59],[6939,14.47],[6942,13.11],[6945,11.82],[6948,10.74]]);
for(const row of open) {
  const x=row[0];
  if(face.has(x))row[4]=face.get(x);
  row[3]=snap(samplePalm(span,x)[2]);
}
n.hill=[...west,...open];
n.grid=bridgeApproach(n.hill,cycle.route.filter(([x])=>x>=cycle.crossing[0]),5,.28,.57,3.6);

// Preserve hand-authored sections and their compact row layout.
function save(name,original,model,keys) {
  if(out==="--check") return assert.deepEqual(model,JSON.parse(original));
  let text=original;
  for(const key of keys) {
    const rows=model.routes?.[key]??model[key];
    const indent=model.routes?.[key]?"    ":"  ";
    const start=indent+'"'+key+'": [\n',end="\n"+indent+"]";
    const first=text.indexOf(start),last=text.indexOf(end,first);
    if(first<0 || last<0) throw Error("Missing section "+key);
    text=text.slice(0,first+start.length)+rows.map(row=>indent+"  "+JSON.stringify(row)).join(",\n")+text.slice(last);
  }
  assert.deepEqual(JSON.parse(text),model);
  mkdirSync(out,{recursive:true});
  writeFileSync(resolve(out,name+".json"),text);
}
save("palmNorth",inventory,n,["upper","entry","controls","span","grid","hill","piers","banks","straight","westRight","flyoverLeft","flyoverRight"]);
save("palmCrossing",source,p,["flyover","approachPiers","piers"]);
