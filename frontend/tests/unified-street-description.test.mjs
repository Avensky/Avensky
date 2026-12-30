import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import test from "node:test";
import {describeStreet} from "../src/worldBuilder/generation/streetDescription.ts";
import {buildStreetBlock, streetPresets} from "../src/worldBuilder/generation/streetBlock.ts";
import {streetFlow} from "../src/worldBuilder/roads/streetSection.ts";

const sample="3 lanes each way, 2 blocks, 115 m, traffic lights, bike lanes, parallel parking left, no parking right, driveway right 6.5 m block 2 offset -8 m";

test("A short description generates the same junction, walks and parking as manual settings",()=>{
  const {recipe,template,yaw}=describeStreet(sample);
  const expected={...streetPresets[3].recipe,reserve:"driveway",driveway:{side:"right",width:6.5,block:2,offset:-8}};
  assert.deepEqual(recipe,expected);
  assert.deepEqual(template,buildStreetBlock(expected));
  assert.equal(yaw,undefined);
  assert.equal(template.objects.filter(o=>o.terrain?.traffic==="apron").length,1);
  assert.ok(template.spaces>0);
});

test("Counts and opposed compass pairs preserve the requested directions",()=>{
  for(const [phrase,forward,backward,yaw] of [
    ["2 lanes",1,1],["one-way 2 lanes",2,0],["3+1",3,1],["0 forward and 4 backward",0,4],
    ["3 backward, 1 forward",1,3],["2 lanes eastbound and 3 westbound",2,3,90],
    ["3 westbound, 2 eastbound",3,2,-90],["1 northbound, 4 southbound",1,4,180],
    ["3 southbound and 0 northbound",3,0,0],
  ]) {
    const plan=describeStreet(phrase);
    assert.deepEqual(streetFlow(plan.recipe.lanes),{forward,backward});
    assert.equal(plan.yaw,yaw);
  }
  const {recipe}=describeStreet("4-lane street with a T junction left and side street stop, diagonal parking right.");
  assert.equal(recipe.join,"tee-left");
  assert.equal(recipe.control,"minor-stop");
  assert.equal(recipe.right,"diagonal");
  assert.equal(describeStreet("6 lanes with a four-way stop").recipe.control,"stop");
  assert.equal(describeStreet("three lanes each way with a signalized four-way intersection").recipe.control,"signal");
  assert.equal(describeStreet("3+3, one block, no parking, curb cut left").recipe.join,"continuous");
});

test("Ambiguous lane totals, partial directions and impossible features cannot silently change a street",()=>{
  for(const text of ["","traffic lights","3 lanes","0+0","5 lanes each way","2 westbound","2 westbound and 2 southbound",
    "2+2, 3 lanes each way","4 lanes, 1 block, T right","4 lanes, 4-way stop, signals","2 lanes, bike lanes, no bike lanes",
    "2 lanes, bus stop, lot exit", "4 lanes, driveway right 13 m","4 lanes, driveway right block 3",
    "4 lanes, driveway right offset 44 m","4 lanes, continuous, signals","4 lanes, no parking, bus stop",
    "2 lanes, parallel parking, diagonal parking left","2 lanes, driveway on the shoulder","2 lanes with a bike tunnel"]) {
    assert.throws(()=>describeStreet(text),Error,text);
  }
});

test("Offline batches mix descriptions with count parameters, and reject the whole batch before writing",t=>{
  const dir=mkdtempSync(join(tmpdir(),"street-recipes-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const src=join(dir,"streets.json"), out=join(dir,"out");
  const run=(...args)=>execFileSync(process.execPath,[fileURLToPath(new URL("../build-palm-blocks.mjs",import.meta.url)),...args],{encoding:"utf8",stdio:"pipe"});
  assert.deepEqual(JSON.parse(run("--describe",sample)).recipe,describeStreet(sample).recipe);
  writeFileSync(src,JSON.stringify([sample,"3 lanes"]));
  assert.throws(()=>run("--streets",src,out));
  assert.ok(!existsSync(out));
  writeFileSync(src,JSON.stringify([{lanes:2},"2 eastbound and 3 westbound, T right, no parking, driveway left block 1"]));
  run("--streets",src,out);
  const data=JSON.parse(readFileSync(join(out,"street-002.json"),"utf8"));
  assert.equal(data.yaw,90);
  assert.equal(data.recipe.join,"tee-right");
  assert.equal(data.objects.filter(o=>o.terrain?.traffic==="apron").length,1);
  assert.ok(data.lanes.length>0 && data.junctions.length>0);
});
