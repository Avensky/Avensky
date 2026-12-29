// Public South Bay roads only. Profile the land under a road as an estimate.
// Never convert a terrain sample to a bridge height or a permitted turn.
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { coastHeight } from "../../frontend/src/world/regionalRelief.ts";

const inside=([lon,lat])=>-117.195<=lon && lon<=-117.04 && 32.535<=lat && lat<=32.73;
const round=n=>Math.round(n*100)/100;
function locate([lon,lat]){
  const dz=(32.716-lat)*110855;
  const dx=(lon+117.163)*(93714+.0094*dz)-.00154*dz;
  return [round(dx+.25),round(dz+.00154*dx-5e-8*dx*dx+.25)];
}
function profile({id,name,mtfcc,lonlat}) {
  const ground=[], warnings=new Set(["unverified-level"]);
  if(mtfcc==="S1100")warnings.add("review-carriageways");
  if(mtfcc==="S1630")warnings.add("review-ramp");
  let run=0,peak=0,prev=null;
  const record=(x,z)=>{
    const y=coastHeight(x,z);
    if(!Number.isFinite(y))throw Error("Invalid land height for "+id);
    if(y<=0)warnings.add("water-or-low-ground");
    if(prev) {
      const distance=Math.hypot(x-prev.x,z-prev.z);
      if(distance===0)return;
      run+=distance;
      peak=Math.max(peak,100*Math.abs(y-prev.y)/distance);
    }
    prev={x,y,z};
    ground.push([round(run),round(x),round(y),round(z)]);
  };
  const xy=lonlat.map(locate);
  record(...xy[0]);
  for(let i=1;i<xy.length;i++) {
    const [x,z]=xy[i-1],[bx,bz]=xy[i];
    const count=Math.ceil(Math.hypot(bx-x,bz-z)/10);
    for(let j=1;j<=count;j++)record(x+(bx-x)*j/count,z+(bz-z)*j/count);
  }
  if(run<1)warnings.add("short-geometry");
  if(peak>6)warnings.add("steep-terrain");
  return {id,name,mtfcc,lengthM:round(run),maxGroundGradePct:round(peak),ground,warnings:[...warnings]};
}

const input=process.argv[2];
if(!input)throw Error("Pass the county NDJSON produced by logan-census.py --index.");
const lines=createInterface({input:createReadStream(input,"utf8"),crlfDelay:Infinity});
const summary={segments:0,stations:0,flags:{}};
for await (const line of lines) {
  if(!line.trim())continue;
  const edge=JSON.parse(line);
  if(!edge.lonlat.some(inside))continue;
  const candidate=profile(edge);
  summary.segments++;
  summary.stations+=candidate.ground.length;
  for(const flag of candidate.warnings)summary.flags[flag]=(summary.flags[flag]||0)+1;
  if(!process.stdout.write(JSON.stringify(candidate)+"\n"))await once(process.stdout,"drain");
}
if(!summary.segments)throw Error("No street geometry in the South Bay survey window.");
console.error(JSON.stringify(summary));
