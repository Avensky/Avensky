// Run from repository root after installing the IB ground from #1214.
// Sample the terrain triangles in world metres, never extrapolate into gaps.
import { readFileSync, writeFileSync } from "node:fs";
import trace from "../../frontend/src/worldBuilder/roads/palmShoreTrace.json" with {type:"json"};
const {patches,unitsPerMetre}=JSON.parse(readFileSync("avenlab-server/src/world/ibGround.json","utf8"));
function ground([x,z]) {
  for(const p of patches) {
    const u=(x-p.x)/p.step,v=(z-p.z)/p.step;
    const i=Math.floor(u),j=Math.floor(v);
    if(i<0 || j<0 || i+1>=p.rows[0].length || j+1>=p.rows.length)continue;
    const a=u-i,b=v-j;
    const [nw,ne]=p.rows[j].slice(i,i+2),[sw,se]=p.rows[j+1].slice(i,i+2);
    return +((a+b<=1?nw*(1-a-b)+ne*a+sw*b:se*(a+b-1)+ne*(1-b)+sw*(1-a))/unitsPerMetre).toFixed(3);
  }
  return null;
}
const line=[trace.links.elmEast.find(p=>Math.abs(p[0]-trace.links.eighth[0][0])<1),...trace.links.eighth];
const profile=[];
let distance=0;
for(let i=1;i<line.length;i++){
  const [x,z]=line[i-1],dx=line[i][0]-x,dz=line[i][1]-z;
  const length=Math.hypot(dx,dz),n=Math.ceil(length/5);
  for(let k=i===1?0:1;k<=n;k++) {
    const height=ground([x+dx*k/n,z+dz*k/n]);
    if(height===null)throw Error("Incomplete 8th Street ground");
    profile.push([+(distance+length*k/n).toFixed(2),height]);
  }
  distance+=length;
}
const file="frontend/src/worldBuilder/roads/ibEighthGround.json";
const data=JSON.stringify(profile)+"\n";
if(process.argv.includes("--check")) {
  if(readFileSync(file,"utf8")!==data)throw Error("Rebuild "+file);
} else writeFileSync(file,data);
