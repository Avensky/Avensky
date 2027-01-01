import {execFileSync} from "node:child_process";
import {mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import {freewaySections} from "../src/worldBuilder/roads/freewaySections.mjs";

const edge=(s,d,ground)=>({stripe:[d*18,10,s],normal:[d,0],ground,run:14});
const rows=[0,20,40].map(s=>({s,left:edge(s,-1,7),right:edge(s,1,13)}));
const passage={id:"passage",freeway:"over",from:14,to:26,lower:3,soffit:9,required:5};
const plan=(crossing=passage)=>freewaySections({rows,crossings:[crossing],shoulder:3.05});

test("Logan pattern keeps the lower street open between two fills",()=>{
  const {bands,abutments}=plan();
  assert.deepEqual(abutments.map(a=>a.s),[14,26]);
  assert.deepEqual(bands.filter(b=>b.side==="left").map(b=>b.kind),["fill","bridge","bridge","fill"]);
  assert.deepEqual(bands.filter(b=>b.side==="right").map(b=>b.kind),["cut","bridge","bridge","cut"]);
  for(const b of bands){
    assert.ok(Math.abs(Math.abs(b.asphalt[2][0])-21.05)<1e-6);
    if(b.crossing) {assert.equal(b.bank.length,0);assert.equal(b.plants.length,0);}
    else assert.equal(b.plants[0].kind,b.side==="left"?"tree":"flower");
  }
});
test("Coronado pattern preserves lower I-5 and suppresses planting below deck",()=>{
  const {bands,abutments}=plan({...passage,freeway:"under",lower:10,soffit:16});
  assert.equal(abutments.length,0);
  assert.ok(bands.every(b=>b.bank.length===4 && (!b.crossing || !b.plants.length)));
});
test("reject inadequate headroom, missing ground and folded stations",()=>{
  assert.throws(()=>plan({...passage,soffit:7}),/crossing/);
  assert.throws(()=>freewaySections({rows:[...rows,rows[0]],shoulder:3}),/station/);
  assert.throws(()=>freewaySections({rows:[rows[0],{...rows[1],left:edge(20,-1,NaN)}],shoulder:3}),/survey/);
});

test("a terrain cut cannot silently fill a short opening between samples",()=>{
  const {bands}=plan({...passage,from:1,to:3});
  const bridges=bands.filter(b=>b.kind==="bridge");
  assert.equal(bridges.length,2);
  assert.ok(bridges.every(b=>b.from===1 && b.to===3 && !b.bank.length));
});

test("Palm study uses the street parser, measured outside stripes and garden catalog",()=>{
  const here=path=>fileURLToPath(new URL(path,import.meta.url));
  const dir=mkdtempSync(join(tmpdir(),"freeway-study-"));
  try {
    const survey=join(dir,"survey.json");
    const run=()=>execFileSync(process.execPath,[here("../scripts/freeway-sections.mjs"),
      here("../../scripts/gis/data/i5-palm-coronado.json"),survey],{encoding:"utf8",stdio:"pipe"});
    const write=auxiliary=>writeFileSync(survey,JSON.stringify({
      segment:"I-5 Palm Avenue to Coronado Avenue",source:"synthetic test",frame:"regional-metres",
      crossings:[passage],rows:rows.map(r=>({...r,forward:{through:4,auxiliary:0},
        backward:{through:4,auxiliary}}))
    }));
    write(1);
    const result=JSON.parse(run());
    const models=result.bands.flatMap(b=>b.plants.map(p=>p.model));
    assert.ok(models.includes("sycamore"));
    assert.ok(models.some(m=>m==="rose" || m==="oleander"));
    write(0);
    assert.throws(run,/auxiliary lane extent/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
