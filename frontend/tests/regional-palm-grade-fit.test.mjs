import assert from "node:assert/strict";
import test from "node:test";
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import loop from "../../avenlab-server/src/world/palmLoop.json" with {type:"json"};
import west from "../../avenlab-server/src/world/palmWest.json" with {type:"json"};
import medians from "../../avenlab-server/src/world/palmMedians.json" with {type:"json"};
import walks from "../../avenlab-server/src/world/palmWalks.json" with {type:"json"};
import {buildPalmMedians,palmGrade} from "../src/worldBuilder/roads/palmMedians.ts";
import {buildPalmWalks} from "../src/worldBuilder/roads/palmWalks.ts";
import {gradedStreet} from "../src/worldBuilder/roads/gradedStreet.ts";
import {palmOptions} from "../src/worldBuilder/roads/streetSection.ts";

test("A changed grade raises both walks, the divider and six lane centers on the first build",()=>{
  const next=structuredClone(west);
  // Change a small patch of road without touching the disk or side street joins.
  for(const row of next.sections)if(row[0]>4910 && row[0]<4965)row[1]+=.4;
  const beds=buildPalmMedians(next).beds;
  const sides=buildPalmWalks(next,crossing,loop).rows;
  for(const [old,changed,columns,count] of [[medians.beds,beds,[1,3],1],[walks.rows,sides,[1],2]]) {
    const runs=old.map((run,i)=>[run,i]).filter(([run])=>run[0][0]<4935 && run.at(-1)[0]>4935);
    assert.equal(runs.length,count);
    for(const [run,i] of runs) {
      const k=run.findIndex(([x])=>x>4923 && x<4952);
      assert.ok(k>=0);
      for(const j of columns)assert.ok(Math.abs(changed[i][k][j]-run[k][j]-.4)<.0002);
    }
  }
  const previous=palmGrade(west).paths(4895,5010);
  const rebuilt=palmGrade(next).paths(4895,5010);
  assert.equal(rebuilt.length,6);
  for(const [i,lane] of rebuilt.entries()) {
    assert.ok(lane.length>115);
    const k=lane.path.findIndex(([x])=>x>4923 && x<4952);
    assert.ok(Math.abs(lane.path[k][1]-previous[i].path[k][1]-.4)<1e-8);
  }
});

test("Directional paths follow a bending, crowned crest with unequal and one-way counts",()=>{
  const points=[{x:50,y:3,center:7,fall:.01},{x:70,y:4,center:8,fall:.02},{x:100,y:2,center:7,fall:.01}];
  for(const [forward,backward] of [[2,3],[0,3],[4,2],[1,0]]) {
    const fit=gradedStreet(points,{...palmOptions,lanes:{forward,backward}});
    const paths=fit.paths(55,97);
    assert.equal(paths.length,forward+backward);
    assert.equal(paths.filter(p=>p.dir>0).length,forward);
    for(const {path,dir,length} of paths) {
      assert.ok(length>42);
      assert.equal(path[0][0],dir>0?55:97);
      const [x,y,z]=path[1];
      assert.equal(x,70);
      assert.ok(Math.abs(y-(4-Math.abs(z-8)*.02))<1e-8);
      assert.ok((z-fit.row(x).divider)*dir>0);
    }
    assert.throws(()=>fit.row(45));
  }
  assert.throws(()=>gradedStreet(points.reverse(),palmOptions));
});
