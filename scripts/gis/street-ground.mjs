// node scripts/gis/street-ground.mjs /path/to/verified/normal/collision.bin
// The only output is the estimated dry ground grid shared by both runtimes.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const data = name => new URL("../../avenlab-server/src/world/"+name+".json", import.meta.url);
const [plan,west,walks,baja,junction] = ["palmStreets","palmWest","palmWalks","bajaTrail","palmCrossing"]
  .map(name => JSON.parse(readFileSync(data(name),"utf8")));
const reducer = fileURLToPath(new URL("street-ground-controls.py",import.meta.url));
// Shared boundary with the 5 m coast and channel patches. Lock these
// reviewed 10 m samples before smoothing, so the midpoints also agree.
const boundary = JSON.parse(readFileSync(new URL("ib-perimeter.json",import.meta.url),"utf8"));
const native = JSON.parse(execFileSync(process.env.PYTHON || "python3",[reducer,process.argv[2]],{
  input: JSON.stringify([...west.cut,...plan.cut]), encoding:"utf8",
}));

// Work in native metres with the same SW-NE diagonal as collision.
const hole = -32768;
function patch(x0,z0,east,south,step,mask,add) {
  const x=x0-0.3651178514, z=z0+0.3866035114;
  const width=(east-x0)/step+1, depth=(south-z0)/step+1;
  const h=new Float64Array(width*depth), weights=new Float64Array(h.length);
  const constraints=[];
  function constrain(tri,y) {
    for(const [n,w] of tri) {
      weights[n]+=w**3;
      h[n]+=y*w**3;
    }
    constraints.push([tri,y]);
  }
  function sample([u,y,v], clearance=0.065) {
    const a=(u-x)/step, b=(v-z)/step, i=Math.floor(a), j=Math.floor(b);
    if(i<0 || j<0 || i>=width-1 || j>=depth-1) return;
    const k=j*width+i, t=a-i, q=b-j;
    const tri=t+q<=1
      ? [[k,1-t-q],[k+1,t],[k+width,q]]
      : [[k+1+width,t+q-1],[k+width,1-t],[k+1,1-q]];
    constrain(tri,y-clearance);
  }
  add(sample);
  for(const [u,v,cm] of native) {
    if(u<x0 || u>east || v<z0 || v>south) continue;
    constrain([[((v-z0)*width+u-x0)/step,1]],cm/100);
  }
  const adjacent=k=>[
    ...(k>=width?[k-width]:[]), ...(k+width<h.length?[k+width]:[]),
    ...(k%width?[k-1]:[]), ...(k%width<width-1?[k+1]:[]),
  ];
  // Initialize by distance from the street, then smooth the interior
  // with each boundary height fixed.
  const queue=[],fixed=new Set();
  for(let k=0;k<h.length;k++) if(weights[k]>=0.001) {
    h[k]/=weights[k];
    fixed.add(k);
    queue.push(k);
  }
  if(!queue.length) throw Error("Missing grade controls");
  for(let i=0;i<queue.length;i++) for(const k of adjacent(queue[i])) {
    if(weights[k]>=0.001) continue;
    weights[k]=1;
    h[k]=h[queue[i]];
    queue.push(k);
  }
  // Project high corners below their surfaces. Each change only lowers
  // soil and therefore preserves all preceding clearance constraints.
  for(const [tri,y] of constraints) {
    const excess=tri.reduce((sum,[k,w])=>sum+h[k]*w,0)-y;
    if(excess<=0) continue;
    const norm=tri.reduce((sum,[,w])=>sum+w*w,0);
    for(const [k,w] of tri) if(w>0) {
      fixed.add(k);
      h[k]-=excess*w/norm;
    }
  }
  const ties=new Map();
  if(step===10) for(const {x:u,z:v,dx,dz,cm} of boundary) {
    cm.forEach((height,m)=>{
      const col=(u+dx*m-x0)/step, row=(v+dz*m-z0)/step, k=row*width+col;
      if(!Number.isInteger(col)||!Number.isInteger(row)||!mask(u+dx*m,v+dz*m)||ties.has(k))
        throw Error("Invalid IB ground edge");
      ties.set(k,height);
      fixed.add(k);
      h[k]=height/100;
    });
  }
  const interior=queue.filter(k=>!fixed.has(k)).map(k=>[k,adjacent(k)]);
  for(let pass=0;pass<160;pass++) for(const [k,near] of interior) {
    h[k]=near.reduce((sum,n)=>sum+h[n],0)/near.length;
  }
  // The garage roof and the slab overlap. Only the slab bounds earth.
  if(step===5) for(let u=2966;u<=3016;u+=5) for(let v=1585;v<=1625;v+=5) {
    const k=((v-z0)*width+u-x0)/step;
    h[k]=Math.min(h[k],30.20);
  }
  // Limit lateral and longitudinal slopes without raising a road node.
  for(const stride of [1,width]) {
    for(let k=stride;k<h.length;k++) if(stride!==1 || k%width)
      h[k]=Math.min(h[k],h[k-stride]+step*0.105);
    for(let k=h.length-1;k>=stride;k--) if(stride!==1 || k%width)
      h[k-stride]=Math.min(h[k-stride],h[k]+step*0.105);
  }
  const rows=Array.from({length:depth},(_,j)=>Array.from({length:width},(_,i)=>
    mask(x0+i*step,z0+j*step) ? Math.floor(h[j*width+i]*100+1e-7) : hole));
  for(const [k,height] of ties) {
    if(rows[Math.floor(k/width)][k%width]!==height) throw Error("IB ground edge exceeded grade limit at "+k);
  }
  return {x,z,step,rows};
}

function streets(sample) {
  function line(a,b,clearance) {
    const n=Math.max(1,Math.ceil(Math.hypot(a[0]-b[0],a[2]-b[2])/2));
    for(let i=0;i<=n;i++) sample(a.map((v,j)=>v+(b[j]-v)*i/n),clearance);
  }
  function strip(rows,profile) {
    let previous;
    for(const row of rows) {
      const points=profile(row);
      for(const [i,p] of points.entries()) {
        if(i) line(points[i-1],p);
        if(previous) line(previous[i],p);
      }
      previous=points;
    }
  }
  for(const [roads,east] of [[plan.roads,false],[plan.links,true]]) {
    for(const {rows} of roads) {
      strip(rows,([s,c,y,w,g])=>[-w,0,w].map(d=>{
        const h=y-Math.abs(d)*g;
        return east ? [s,h,c+d] : [c+d,h,s];
      }));
    }
  }
  // Beyond Saturn the replacement grade owns the full turn lane, down
  // to the southern curb. The old surface and eastbound guide run higher.
  for(const sections of [west.sections,junction.stations]) {
    strip(sections,([u,h,c,n,s,,,fall])=>[n,c,s].map(v=>[u,h-Math.abs(v-c)*fall,v]));
  }
  for(const p of west.northSplits) sample(p);
  for(const {deck} of [west,...walks.lots]) {
    for(const face of deck) for(let i=0;i<3;i++) line(face[i],face[(i+1)%3]);
  }
  for(const run of walks.rows) strip(run,([u,h,n,s])=>[[u,h,n],[u,h,s]]);
  for(const run of [...walks.side.runs,...[...walks.corners,...walks.side.corners].map(c=>c.arc)]) {
    strip(run,p=>[p.slice(0,3),p.slice(3)]);
  }
  // Leave the Baja launch, sand and apron above this foundation.
  for(const row of baja.rows) for(const point of row) sample(point,0.23);
  for(const face of baja.fill) for(let i=0;i<3;i++) line(face[i],face[(i+1)%3],0.18);
}

// East of the Strand fork, south of the river, west of I-5. A missing
// corner excludes the entire cell on both client and server.
function dry(u,v) {
  if(u<4486) return v>=14525 && v<=14735;
  if(u>6636) return (v>=15405 && v<=15555 && u<=7326)
    || (v>=14405 && v<=14525 && u<=6746);
  if(v<14525) return (u>=5176 && u<=5426) || (u>=6336 && u<=6636);
  return true;
}
const patches=[
  patch(2756,1555,3106,1755,5,()=>true,()=>{}),
  patch(4216,14195,7326,15575,10,dry,streets),
];

// Shape the 8.25 m gap opposite the garage. The first open row is
// 3.25 m beyond the asphalt. Round the transition into the existing
// downhill slope and leave the next surveyed dirt row untouched.
const logan=patches[0];
for(let u=2946;u<=3011;u+=5) {
  const i=(u-2756)/5, j=(1650-1555)/5;
  logan.rows[j][i]+=u===2946 || u===3011 ? 6 : 11;
}

const compiled=JSON.stringify({patches}).replaceAll("],[","],\n[")+"\n";
if(process.argv.includes("--check")) {
  if(compiled!==readFileSync(data("streetGround"),"utf8")) throw Error("Rebuild street ground");
} else {
  writeFileSync(data("streetGround"),compiled);
}
