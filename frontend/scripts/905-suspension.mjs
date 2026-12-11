import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {copyFileSync,mkdirSync,mkdtempDisposableSync,readFileSync,symlinkSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {apronTrial,apronSurfaces} from "./905-apron-trial.mjs";
import {binationalRoads} from "../src/worldBuilder/roads/binationalRoads.ts";
import {departureTrials,westboundTurn} from "./905-departure.mjs";
import {emptyLayout,parseLayout} from "../src/worldBuilder/document/layoutDocument.ts";
import {parseMapDocument,withLayoutMap} from "../src/worldBuilder/document/mapDocument.ts";
import {landSurvey} from "../src/worldBuilder/generation/landSurvey.ts";
const westbound=process.argv.includes("--moving-west");
const moving=westbound || process.argv.includes("--moving");
const rails=process.argv.includes("--rails");
const medianFlags=process.argv.filter(arg=>arg==="--solid-median" || arg==="--intact-median");
if (medianFlags.length>1 || (medianFlags.length && !moving)) throw Error("Choose one median layout and a moving replay");
const medianMode=medianFlags[0]==="--solid-median"?"medianFitted":medianFlags.length?"medianIntact":null;
if (rails && !moving) throw Error("Use --rails with --moving or --moving-west");
const built=binationalRoads(),{trials}=await apronTrial(built);
const data=[];
const alignments=new Map();
if (rails || medianMode) {
  const {railTrial,clearSharedFit}=await import("./905-rail-trial.mjs");
  const {alternatives}=await railTrial(built,(keepWest,fitted,intact,kind)=>{
    if (!alignments.has(keepWest)) alignments.set(keepWest,{fitted:[],intact:[],medianFitted:[],medianIntact:[]});
    const group=alignments.get(keepWest);
    group[kind==="median"?"medianFitted":"fitted"].push(...fitted);
    group[kind==="median"?"medianIntact":"intact"].push(...intact);
  });
  assert.equal(alignments.size,2);
  assert.ok(alternatives.every(a=>clearSharedFit(a.shared)));
}
const ramp="bi-i5-905-ramp-0",n="bi-i5-1-0",s="bi-i5-0-1",e="bi-sr905-0";
for(const trial of trials.filter(a=>a.fraction===.52)){
  const pavement=new Map(built.objects.filter(o=>o.solid && o.terrain?.traffic).map(o=>[o.id,o]));
  const surfaces=apronSurfaces(pavement,"bi-sr905-west-0",trial.keepWest,trial.fraction);
  const paths=[];
  for(const roads of [[s,ramp,e],[e,ramp,n],[e,ramp,s]]){
    const turn=roads[0]===s?departureTrials(trial,surfaces,roads,.1).find(c=>c.radiusM===8):westboundTurn(trial,surfaces,roads,8,.1);
    const height=landSurvey(turn.owners.map(id=>surfaces.get(id)));
    for(const {id,poses,frontZ} of turn.paths){
      paths.push([id,poses.map(({front,yaw})=>{
        const x=front.x-frontZ*Math.cos(yaw), z=front.z-frontZ*Math.sin(yaw);
        const y=height(x,z);
        if(!Number.isFinite(y))throw Error("No centre support");
        return [x,y,z,Math.PI/2-yaw];
      })]);
    }
  }
  for(const duplicate of [false,true]){
    const id="binational_practice";
    const objects=[...surfaces.values()].filter(o=>duplicate||o.id!==ramp);
    if (medianMode) objects.push(...alignments.get(trial.keepWest)[medianMode]);
    const layout=parseLayout({...emptyLayout(id),title:"Synthetic 905",base:"replace",repeat:false,ground:false,spawns:built.spawns,objects});
    const map=parseMapDocument(withLayoutMap({schema_version:2,map_id:id,sky:"foggy_day",
      coordinate_system:{units:"meters",up_axis:"y",forward_axis:"+z"},cell:[1000,1000],surface:{road_y:0},
      layout:{kind:"fixed_grid",origin:[0,0],size:[1,1]},visuals:[],roads:[],buildings:[],
      metadata:{name:layout.title,description:"Offline test"}},layout));
    data.push({keepWest:trial.keepWest,duplicate,map,paths});
  }
}

const root=fileURLToPath(new URL("../../",import.meta.url));
const server=join(root,"avenlab-server");
using temp=mkdtempDisposableSync(join(tmpdir(),"junction-"));
const crate=join(temp.path,"avenlab-server");
mkdirSync(crate);
symlinkSync(join(root,"frontend"),join(temp.path,"frontend"),"dir");
symlinkSync(join(server,"src"),join(crate,"src"),"dir");
copyFileSync(join(server,"Cargo.lock"),join(crate,"Cargo.lock"));
copyFileSync(new URL("./905-suspension.rs",import.meta.url),join(crate,"junction.rs"));
copyFileSync(new URL("./905-moving.rs",import.meta.url),join(crate,"905-moving.rs"));
const manifest=join(crate,"Cargo.toml");
writeFileSync(manifest,readFileSync(join(server,"Cargo.toml"),"utf8")+
  '\n[[bin]]\nname="junction"\npath="junction.rs"\n');
const input=join(crate,"input.json"), bytes=JSON.stringify(data);
writeFileSync(input,bytes);
const log=execFileSync("cargo",["test","--locked","--offline","--manifest-path",manifest,
  "--bin","junction","--","--exact",westbound?"junction::moving_west":moving?"junction::moving":"junction::suspension","--nocapture"],{
  cwd:root,encoding:"utf8",maxBuffer:8*1024*1024,stdio:["ignore","pipe","inherit"],env:{...process.env,JUNCTION_INPUT:input,JUNCTION_RAIL_TRACE:rails?"1":undefined}
});
const reports=JSON.parse(log.match(/^JUNCTION (.*)$/m)?.[1]??"null");
assert.equal(reports?.length,4);
const {measureRailTraces}=rails?await import("./905-driven-rails.mjs"):{};
const results=data.map(({duplicate,keepWest,paths},i)=>{
  const rows=reports[i];
  if (moving) {
    assert.equal(duplicate,i%2===1);
    if (duplicate) assert.equal(keepWest,data[i-1].keepWest);
    assert.equal(rows.length,westbound?4:2);
    for (const [k,row] of rows.entries()) {
      assert.equal(row.car,paths[(westbound?2:0)+k][0]);
      if (westbound) row.roads=[e,ramp,k<2?n:s];
      assert.equal(row.counts.reduce((a,b)=>a+b,0),row.ticks);
      assert.equal(row.minimumWheelLoadN.length,4);
      assert.equal(new Set(row.wheelOrder).size,4);
      assert.ok(row.minimumWheelLoadN.every(v=>Number.isFinite(v) && v>=0));
      assert.equal(row.zeroLoadTicks.length,4);
      assert.deepEqual(row.zeroLoadTicks.map(n=>n>0),row.minimumWheelLoadN.map(n=>n===0));
      assert.equal(row.firstZeroLoad!==null,row.zeroLoadTicks.some(n=>n>0));
      if (row.firstZeroLoad) {
        assert.ok(row.firstZeroLoad.tick>=1 && row.firstZeroLoad.tick<=row.ticks);
        assert.deepEqual(row.firstZeroLoad.wheels.map(w=>w.id),row.wheelOrder);
        assert.ok(row.firstZeroLoad.wheels.some(w=>w.loadN===0));
        for (const wheel of row.firstZeroLoad.wheels) {
          assert.ok(wheel.verticalFaces.every((f,j,a)=>Number.isFinite(f.y) && (!j || f.y<=a[j-1].y)));
        }
      }
      const blockedControl=medianMode==="medianIntact" && westbound && k>=2;
      if (medianMode) {
        const expected=alignments.get(data[i].keepWest)[medianMode];
        assert.equal(row.medianCollision.colliderCount,expected.length,"loaded fixed median colliders");
        if (!duplicate && !blockedControl) assert.equal(row.medianCollision.contactTicks,0);
        if (!duplicate && blockedControl)
          assert.ok(row.medianCollision.contactTicks>0,"intact median must obstruct the southbound turn");
      }
      if (!duplicate && !blockedControl && (row.minimumWheelLoadN.includes(0) || row.stationM<row.targetM || row.nearestAnchorM>1 ||
          row.maxPathErrorM>1 || row.counts[4]!==row.ticks)) process.exitCode=1;
    }
    if (rails) {
      const layout=alignments.get(keepWest);
      for (const [name,objects] of Object.entries(layout)) {
        const measurements=measureRailTraces(objects,rows.map(row=>row.railTrace),
          {clearanceToleranceM:name === "medianFitted" ? .003 : null});
        rows.forEach((row,k)=>{
          row.rails??={};
          row.rails[name]=measurements[k];
          assert.equal(row.ticks,measurements[k].samples);
          if (!duplicate && (name==="fitted" || name==="medianFitted") && (measurements[k].contactTicks>0 || measurements[k].intervals.clear!==measurements[k].samples-1)) process.exitCode=1;
        });
      }
      for (const row of rows) delete row.railTrace;
    }
    return westbound?{duplicate,keepWest,rows}:{duplicate,keepWest,roads:[s,ramp,e],rows};
  }
  assert.equal(rows.length,6);
  for (const [k,row] of rows.entries()) {
    const movement=k%3;
    const [car,poses]=paths[movement*2+Math.floor(k/3)];
    assert.equal(row.car,car);
    row.roads=[[s,ramp,e],[e,ramp,n],[e,ramp,s]][movement];
    assert.equal(row.counts.reduce((a,b)=>a+b,0),poses.length);
    if (!duplicate && row.counts[4]!==poses.length) process.exitCode=1;
  }
  return {duplicate,keepWest,rows};
});
console.log(JSON.stringify({basis:moving?"synthetic_moving_server_suspension":"synthetic_static_server_suspension",
  ...(medianMode?{medianMode}:{}),revision:execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),
  sha256:createHash("sha256").update(bytes).digest("hex"),results},null,2));
