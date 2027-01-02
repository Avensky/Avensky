// Sample only the frozen base pavement. Authored Palm surfaces and signed
// room overrides are not part of collision.bin. Never export private geometry.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";

const bin=x=>Math.floor(x/16);
const key=(i,j)=>i*65536+j;
const offsets=[0,-.85,.85,-3,3,-6,6];

function readLevels(bytes,rows,distances) {
  if(bytes.toString("ascii",0,8)!=="AVMIX001")throw Error("Unexpected pack");
  const bins=new Map();
  const samples=rows.map((row,i)=>{
    const before=rows[i-1]?.[0]===row[0]?rows[i-1]:row;
    const after=rows[i+1]?.[0]===row[0]?rows[i+1]:row;
    const dx=after[2]-before[2],dz=after[3]-before[3],length=Math.hypot(dx,dz);
    if(!(length>0))throw Error("Missing trace direction");
    return distances.map(d=>{
      const x=row[2]-dz*d/length,z=row[3]+dx*d/length;
      const p={x,z,levels:[]},id=key(bin(x),bin(z));
      if(!bins.has(id))bins.set(id,[]);
      bins.get(id).push(p);
      return p.levels;
    });
  });
  let cursor=32;
  const f=i=>bytes.readFloatLE(i);
  function triangle(a,b,c) {
    const x=f(a),y=f(a+4),z=f(a+8);
    const u=f(b)-x,v=f(b+8)-z,r=f(c)-x,s=f(c+8)-z;
    const det=u*s-r*v;
    if(Math.abs(det)<1e-8)return;
    const dy=f(b+4)-y,ey=f(c+4)-y;
    // Exclude walls and faces steeper than the native road normal limit.
    if(Math.abs(det)<.9*Math.hypot(det,dy*s-ey*v,u*ey-r*dy))return;
    const i0=bin(x+Math.min(0,u,r)),i1=bin(x+Math.max(0,u,r));
    const j0=bin(z+Math.min(0,v,s)),j1=bin(z+Math.max(0,v,s));
    if(!Number.isFinite(i0+i1+j0+j1+y+dy+ey)||i1-i0>128||j1-j0>128)
      throw Error("Invalid road bounds");
    for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){
      const bucket=bins.get(key(i,j));
      if(!bucket)continue;
      for(const p of bucket){
        const t=((p.x-x)*s-(p.z-z)*r)/det,w=((p.z-z)*u-(p.x-x)*v)/det;
        if(t< -1e-7||w< -1e-7||t+w>1.0000001)continue;
        const h=y+t*dy+w*ey;
        if(!p.levels.some(q=>Math.abs(q-h)<.12))p.levels.push(h);
      }
    }
  }
  for(let n=bytes.readUInt32LE(24);n>0;n--){
    const flags=bytes.readUInt32LE(cursor+8);
    cursor+=12;
    for(const layer of [1,2])if(flags&layer){
      const count=bytes.readUInt32LE(cursor),faces=bytes.readUInt32LE(cursor+4);
      const base=cursor+8,indices=base+12*count;
      cursor=indices+12*faces;
      if(cursor>bytes.length)throw Error("Incomplete layer");
      if(layer!==2)continue;
      const vertex=i=>{
        const index=bytes.readUInt32LE(i);
        if(index>=count)throw Error("Invalid face");
        return base+12*index;
      };
      for(let i=indices;i<cursor;i+=12)triangle(vertex(i),vertex(i+4),vertex(i+8));
    }
  }
  if(cursor+16*bytes.readUInt32LE(28)!==bytes.length)throw Error("Unexpected pack length");
  return samples;
}

export function sampleBase(bytes,rows) {
  return readLevels(bytes,rows,offsets).map(levels=>{
    if(!levels[0].length)return "missing";
    if(levels.some(h=>h.length>1))return "multiple";
    const h=levels[0][0];
    const supported=(d,i)=>d.length===1&&Math.abs(d[0]-h)<=.12+.08*Math.abs(offsets[i]);
    if(!levels.slice(0,3).every(supported))return "wheelGap";
    return levels.every(supported)?"wide":"limited";
  });
}


// Check a 25 m window around each station without jumping between parallel
// roads. Each candidate keeps the same lateral offset for all eleven cuts.
const shifts=[0,-1,1,-2,2,-3,3,-4,4,-5,5,-6,6];
const footprint=[0,-.85,.85,-1.6,1.6];
const distances=shifts.flatMap(x=>footprint.map(d=>x+d));

export function classifyWindow(cuts) {
  if(cuts.length!==11)throw Error("Incomplete station window");
  let central=false,any=false,stacked=false;
  for(const [i,shift] of shifts.entries()){
    let last,continuous=true;
    for(const [j,cut] of cuts.entries()){
      const band=cut.slice(i*footprint.length,(i+1)*footprint.length);
      if(band.length!==footprint.length)throw Error("Incomplete lateral cut");
      if(j===5){
        any ||= band.some(h=>h.length);
        stacked ||= band.some(h=>h.length>1);
      }
      const h=band[0][0];
      const fits=band.every((ys,k)=>ys.length===1&&Math.abs(ys[0]-h)<=.08+.08*Math.abs(footprint[k]));
      if(j===5 && fits)central=true;
      if(!fits || (last!==undefined && Math.abs(last-h)>.35))continuous=false;
      last=h;
    }
    if(continuous)return shift===0?"aligned":"shifted";
  }
  if(stacked)return "stacked";
  if(central)return "interrupted";
  return any?"partial":"absent";
}

export function screenAlignment(bytes,rows){
  const dense=[],stations=[];
  for(let i=0;i<rows.length;i++){
    const [side,s,x,z]=rows[i],next=rows[i+1];
    if(s>=10000 && s<14000){
      if(rows[i-1]?.[0]!==side || next?.[0]!==side)throw Error("Missing survey context");
      stations.push({side,s,index:dense.length});
    }
    if(next?.[0]!==side)continue;
    if(next[1]!==s+25)throw Error("Broken station interval");
    if(s<9975 || s>13975)continue;
    for(let k=0;k<10;k++)dense.push([side,s+2.5*k,x+(next[2]-x)*k/10,z+(next[3]-z)*k/10]);
  }
  const samples=readLevels(bytes,dense,distances);
  return stations.map(({side,s,index})=>({side,s,label:classifyWindow(samples.slice(index-5,index+6))}));
}

// Propagate every reachable centre across cuts. Restart only when all
// candidates have failed, even if a different parallel road is available.
const centres=Array.from({length:49},(_,i)=>(i-24)/4);
const probes=centres.flatMap(x=>footprint.map(d=>x+d));

export function traceSupport(cuts){
  let previous=[];
  return cuts.map(cut=>{
    if(cut.length!==probes.length)throw Error("Incomplete continuity cut");
    const valid=centres.map((_,i)=>{
      const start=i*footprint.length,h=cut[start][0];
      return footprint.every((d,k)=>{
        const ys=cut[start+k];
        return ys.length===1 && Math.abs(ys[0]-h)<=.08+.08*Math.abs(d);
      })?h:null;
    });
    const usable=h=>h!==null;
    const next=valid.map((h,i)=>usable(h)&&[-1,0,1].some(delta=>{
      const last=previous[i+delta];
      return Number.isFinite(last)&&Math.abs(last-h)<=.35;
    })?h:null);
    const linked=next.some(usable);
    const state=linked?"linked":!valid.some(usable)?"unsupported":
      previous.some(usable)?"break":"start";
    previous=linked?next:valid;
    return state;
  });
}

function continuityReport(bytes,rows){
  for(const side of ["west","east"]){
    const trace=rows.filter(r=>r[0]===side&&r[1]>=9975&&r[1]<=14025);
    const dense=[];
    for(const [i,[,s,x,z]] of trace.slice(0,-1).entries()){
      const next=trace[i+1];
      for(let k=0;k<10;k++)dense.push([side,s+k*2.5,x+(next[2]-x)*k/10,z+(next[3]-z)*k/10]);
    }
    const cuts=readLevels(bytes,dense,probes).slice(10,1611);
    if(cuts.length!==1601)throw Error("Incomplete continuity survey");
    const states=traceSupport(cuts);
    for(let i=0;i<1600;i+=100){
      const section=states.slice(i,i+101);
      const unsupported=section.filter(x=>x==="unsupported").length;
      const breaks=section.slice(1).filter(x=>x==="break").length;
      if(unsupported||breaks)console.log("I5 review",side,10000+i*2.5,JSON.stringify({unsupported,breaks}));
    }
    console.log("I5 continuity",side,JSON.stringify({
      unsupported:states.filter(x=>x==="unsupported").length,
      breaks:states.filter(x=>x==="break").length,
      linked:states.filter(x=>x==="linked").length
    }));
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const bytes=readFileSync(process.argv[2]);
  if(createHash("sha256").update(bytes).digest("hex")!=="3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c")
    throw Error("Unexpected base collision revision");
  const {rows}=JSON.parse(readFileSync(new URL("../scripts/gis/data/i5-bridge-screen.json",import.meta.url)));
  if(rows.length!==1302 || rows.some(([side,s],i)=>side!==(i<650?"west":"east")||s!==(i<650?i:i-650)*25))
    throw Error("Unexpected trace inventory");
  const result=sampleBase(bytes,rows),groups=new Map();
  rows.forEach(([side,s],i)=>{
    const id=side+" "+2*Math.floor(s/2000)+"km";
    if(!groups.has(id))groups.set(id,{wide:0,limited:0,multiple:0,wheelGap:0,missing:0});
    groups.get(id)[result[i]]++;
  });
  for(const [id,counts] of groups)console.log("I5 base",id,JSON.stringify(counts));
  const alignment=screenAlignment(bytes,rows);
  const bins=new Map();
  for(const {side,s,label} of alignment){
    const id=side+" "+Math.floor(s/500)*500+"m";
    if(!bins.has(id))bins.set(id,{aligned:0,shifted:0,interrupted:0,partial:0,absent:0,stacked:0});
    bins.get(id)[label]++;
  }
  if(bins.size!==16 || alignment.length!==320)throw Error("Invalid survey coverage");
  for(const [id,counts] of bins)console.log("I5 alignment",id,JSON.stringify(counts));
  continuityReport(bytes,rows);
  if(result.every(x=>x==="missing"))throw Error("No trace overlap");
}
