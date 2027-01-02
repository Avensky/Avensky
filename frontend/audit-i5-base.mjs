// Sample only the frozen base pavement. Authored Palm surfaces and signed
// room overrides are not part of collision.bin. Never export private geometry.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";

const bin=x=>Math.floor(x/16);
const key=(i,j)=>i*65536+j;
const offsets=[0,-.85,.85,-3,3,-6,6];

export function sampleBase(bytes,rows) {
  if(bytes.toString("ascii",0,8)!=="AVMIX001")throw Error("Unexpected pack");
  const bins=new Map();
  const samples=rows.map((row,i)=>{
    const before=rows[i-1]?.[0]===row[0]?rows[i-1]:row;
    const after=rows[i+1]?.[0]===row[0]?rows[i+1]:row;
    const dx=after[2]-before[2],dz=after[3]-before[3],length=Math.hypot(dx,dz);
    if(!(length>0))throw Error("Missing trace direction");
    return offsets.map(d=>{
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
  return samples.map(levels=>{
    if(!levels[0].length)return "missing";
    if(levels.some(h=>h.length>1))return "multiple";
    const h=levels[0][0];
    const supported=(d,i)=>d.length===1&&Math.abs(d[0]-h)<=.12+.08*Math.abs(offsets[i]);
    if(!levels.slice(0,3).every(supported))return "wheelGap";
    return levels.every(supported)?"wide":"limited";
  });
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
  if(result.every(x=>x==="missing"))throw Error("No trace overlap");
}
