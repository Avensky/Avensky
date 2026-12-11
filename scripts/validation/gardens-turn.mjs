import {execFileSync,spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {copyFileSync,mkdirSync,mkdtempDisposableSync,readFileSync,symlinkSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {gardensTurnCourse} from "./gardens-turn-course.mjs";
import {driveLane,pilotCourse} from "../../frontend/src/navigation/lanes/lanePilot.ts";
import {createInterface} from "node:readline";
import assert from "node:assert/strict";

const root=fileURLToPath(new URL("../../",import.meta.url));
const server=join(root,"avenlab-server");
const bytes=readFileSync(join(server,"src/assets/blocks/american_three_cities_colliders.json"));
const route=gardensTurnCourse(JSON.parse(bytes)), course=pilotCourse(route);
assert.equal(route.removed,"inner-viaduct-ring-1","physics and GPS closure IDs must agree");

using temp=mkdtempDisposableSync(join(tmpdir(),"gardens-turn-"));
const crate=join(temp.path,"avenlab-server");
mkdirSync(crate);
symlinkSync(join(root,"frontend"),join(temp.path,"frontend"),"dir");
symlinkSync(join(server,"src"),join(crate,"src"),"dir");
copyFileSync(join(server,"Cargo.lock"),join(crate,"Cargo.lock"));
copyFileSync(new URL("./gardens-turn.rs",import.meta.url),join(crate,"turn.rs"));
const manifest=join(crate,"Cargo.toml");
writeFileSync(manifest,readFileSync(join(server,"Cargo.toml"),"utf8")+
  '\n[[bin]]\nname="gardens-turn"\npath="turn.rs"\n');
const build=execFileSync("cargo",["test","--no-run","--offline","--locked","--manifest-path",manifest,
  "--bin","gardens-turn","--message-format=json-render-diagnostics"],{cwd:root,encoding:"utf8",stdio:["ignore","pipe","inherit"]});
const executable=build.trim().split("\n").map(l=>JSON.parse(l)).find(m=>m.target?.name==="gardens-turn" && m.executable)?.executable;
assert.ok(executable,"missing replay binary");
// The closure uses every input sampled on the intact run, even if its
// projected station or arrival time differs.
const commands=[];
async function replay(closed) {
  const child=spawn(executable,["--exact","gardens_turn::drive","--nocapture"],{env:{...process.env,
    GARDENS_POSE:JSON.stringify(route.pose),GARDENS_CLOSED:closed?"1":"0"},stdio:["pipe","pipe","inherit"]});
  const exit=new Promise((resolve,reject)=>{child.once("error",reject);child.once("exit",resolve);});
  let metres=0, firstLoss=null, last=null, finished=false, poses=0, maxOffsetM=0;
  try {
    for await (const line of createInterface({input:child.stdout})) {
      if(!line.startsWith("POSE ")) continue;
      const p=JSON.parse(line.slice(5));
      assert.equal(p.tick,poses++);
      assert.ok([p.x,p.y,p.z,p.yaw,p.speed].every(Number.isFinite));
      const control=driveLane(course,p,metres);
      metres=control.metres;
      const sample=course.sample(metres);
      const offsetM=Math.hypot(p.x-sample.x,p.z-sample.z);
      maxOffsetM=Math.max(maxOffsetM,offsetM);
      if(!firstLoss && p.loss.length) firstLoss={...p,stationM:metres,offsetM};
      last=p;
      finished=control.finished;
      if(closed ? p.tick===commands.length : finished || p.tick===900) {
        child.stdin.end("stop\n");
      } else {
        const command=closed?commands[p.tick]:[control.steering,control.throttle,control.brake];
        if(!closed) commands.push(command);
        child.stdin.write(JSON.stringify(command)+"\n");
      }
    }
    assert.equal(await exit,0,"Rust replay failed");
    assert.equal(poses,commands.length+1);
    assert.ok(commands.length>0);
    return {closed,ticks:commands.length,finished,stationM:metres,maxOffsetM,last,firstLoss};
  } finally { if(child.exitCode===null) child.kill(); }
}
const runs=[await replay(false),await replay(true)];
console.log(JSON.stringify({revision:execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),
  mapSha256:createHash("sha256").update(bytes).digest("hex"),inputsSha256:createHash("sha256").update(JSON.stringify(commands)).digest("hex"),
  from:route.from,to:route.to,removed:route.removed,lengthM:course.length,runs},null,2));
if(runs.some(r=>!r.finished || r.firstLoss)) process.exitCode=1;
