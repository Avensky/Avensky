// Offline matched-pose comparison. Both worlds get the closed graph's GPS turns.
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {copyFileSync,mkdirSync,mkdtempDisposableSync,readFileSync,symlinkSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {liveDrivingMap} from "../../frontend/src/navigation/lanes/liveDrivingMap.ts";
import {gardensPaths} from "../../frontend/tests/fixtures/gardensFootprint.mjs";
import {laneTurn} from "../../frontend/src/navigation/lanes/drivingLanes.ts";
import {checkWheelTrace} from "./check-wheel-trace.mjs";

const root=fileURLToPath(new URL("../../",import.meta.url));
const server=join(root,"avenlab-server");
const bytes=readFileSync(join(server,"src/assets/blocks/american_three_cities_colliders.json"));
const outbound=process.argv.includes("--from-gardens");
const vehicle=process.argv.includes("--pickup") ? "sierra" : "brz";
if (!outbound && vehicle!=="brz") throw Error("--pickup requires --from-gardens");

function fromGardens() {
  const {metadata,paths}=gardensPaths();
  return {...metadata,paths:paths.map(({path})=>path.map(({x,y,z,yaw})=>[x,y,z,yaw]))};
}

function toGardens() {
  const removed="inner-viaduct-ring-0", from="inner-viaduct-ring-1", to="inner-viaduct-gardens-approach";
  const {lanes}=liveDrivingMap(JSON.parse(bytes),removed);
  const paths=[];
  for(const a of lanes.filter(l=>l.road===from)) {
    for(const b of a.next.map(i=>lanes[i]).filter(l=>l.road===to)) {
      const poses=[];
      let p=a.end;
      for(const q of laneTurn(a,b)) {
        const dx=q.x-p.x, dz=q.z-p.z, steps=Math.ceil(Math.hypot(dx,dz)/.25);
        if(!Number.isSafeInteger(steps)||steps<1) throw Error("Invalid GPS segment");
        for(let i=0;i<steps;i++) {
          const t=(i+.5)/steps;
          poses.push([p.x+t*dx,p.y+t*(q.y-p.y),p.z+t*dz,Math.atan2(dx,dz)]);
        }
        p=q;
      }
      paths.push(poses);
    }
  }
  if(paths.length!==4 || paths.some(path=>path.length===0 || path.some(p=>!p.every(Number.isFinite))) || lanes.some(l=>l.road===removed)) throw Error("Unexpected Gardens routing contract");
  return {removed,from,to,paths};
}
const {removed,from,to,paths}=outbound ? fromGardens() : toGardens();

using temp=mkdtempDisposableSync(join(tmpdir(),"viaduct-contact-"));
const crate=join(temp.path,"avenlab-server");
mkdirSync(crate);
symlinkSync(join(root,"frontend"),join(temp.path,"frontend"),"dir");
const manifest=join(crate,"Cargo.toml");
symlinkSync(join(server,"src"),join(crate,"src"),"dir");
copyFileSync(join(server,"Cargo.lock"),join(crate,"Cargo.lock"));
copyFileSync(fileURLToPath(new URL("./viaduct-wheel-contact.rs",import.meta.url)),join(crate,"contact.rs"));
writeFileSync(manifest,readFileSync(join(server,"Cargo.toml"),"utf8")+
  '\n[[bin]]\nname="viaduct-contact"\npath="contact.rs"\n');
const input=join(crate,"poses.json");
writeFileSync(input,JSON.stringify(paths));
const log=execFileSync("cargo",["test","--offline","--locked","--manifest-path",manifest,
  "--bin","viaduct-contact","--","--exact","viaduct_validation::gardens_contact","--nocapture"],{
  cwd:root,encoding:"utf8",stdio:["ignore","pipe","inherit"],
  env:{...process.env,AVENSKY_CONTACT_POSES:input,AVENSKY_CONTACT_REMOVED:removed,AVENSKY_CONTACT_CAR:vehicle}
});
const results=JSON.parse(log.match(/^GARDENS (.+)$/m)?.[1]??"null");
if(results?.length!==2*paths.length) throw Error("Incomplete server comparison");
console.log(JSON.stringify({revision:execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),
  sha256:createHash("sha256").update(bytes).digest("hex"),removed,from,to,vehicle,results},null,2));
// Allow improvements without masking missing movements or new contact loss.
for(const [i,row] of results.entries()) {
  const turn=i%paths.length, closed=i>=paths.length, counts=row.contacts;
  if(row.turn!==turn || row.closed!==closed || counts.length!==5 ||
      !counts.every(n=>Number.isSafeInteger(n)&&n>=0) ||
      counts.reduce((sum,n)=>sum+n,0)!==paths[turn].length)
    throw Error("Invalid wheel sample accounting");
  checkWheelTrace(row,paths[turn],removed);
  const losses=paths[turn].length-counts[4];
  const known=!outbound && closed && turn===3 && !process.argv.includes("--strict");
  if(counts[0]+counts[1]>0 || counts[2]>(known?16:0) || losses>(known?36:0)) process.exitCode=1;
}
