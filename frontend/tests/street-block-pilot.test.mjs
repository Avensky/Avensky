import test from "node:test";
import assert from "node:assert/strict";
import { streetBlock, flatExample, palmConcept, readSections, sampleRoadReturns } from "../src/worldBuilder/generation/streetBlockPilot.ts";
import { parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
const build=(csv=flatExample,offset="0",options=palmConcept)=>streetBlock("binational_practice",options,csv,offset);
test("Palm concept round-trips through editor with six directed lanes",()=>{
  const {layout,report}=build();
  const parsed=parseLayoutText(JSON.stringify(layout),layout.map_id);
  assert.deepEqual(parsed,JSON.parse(JSON.stringify(layout)));
  assert.equal(parsed.objects.filter(o=>o.terrain?.traffic && !o.id.startsWith("ninth-")).length,6);
  const graph=buildDrivingMap(parsed.objects);
  const crossing=graph.lanes.filter(l=>Math.min(l.start.x,l.end.x)<=-10 && Math.max(l.start.x,l.end.x)>-10);
  assert.equal(crossing.length,6);
  for(const lane of crossing) assert.ok((lane.end.x-lane.start.x)*lane.start.z>0);
  assert.equal(parsed.objects.filter(o=>o.id.startsWith("ninth-through-")).length,2);
  assert.equal(parsed.objects.filter(o=>o.id.startsWith("ninth-signal-")).length,2);
  assert.ok(report.every(p=>p.residual===0));
});
test("registered section heights survive normalization",()=>{
  const {report}=build("0,2,2.15,1.95\n40,2.3,2.45,2.25\n120,3,3.15,2.95","-2");
  assert.equal(report.length,9);
  for(const p of report) assert.ok(p.residual!==null && Math.abs(p.residual)<1e-5,JSON.stringify(p));
});
test("reject gaps, duplicate stations, missing offset and unsupported geometry",()=>{
  for(const csv of ["0,0,0,0\n100,,0,0","0,0,0,0\n0,0,0,0\n60,0,0,0","0,0,0,0\n80,10,10,10"])
    assert.throws(()=>build(csv));
  assert.throws(()=>readSections(flatExample,""));
  assert.throws(()=>build(flatExample,"0",{...palmConcept,buffer:.3}));
});

test("sloped separators follow both ends in world metres, no flat apron across a bank",()=>{
  const {layout,apron}=build("0,2,2.15,1.95\n120,3,3.15,2.95","-2");
  assert.equal(apron,false);
  const o=layout.objects.find(o=>o.id==="north-separator-1");
  const p=o.parts[0];
  const bottom=t=>o.position[1]+o.size[1]*(p.position[1]-p.size[1]/2+t*p.rise);
  assert.ok(Math.abs(bottom(-.5))<1e-8);
  assert.ok(Math.abs(bottom(.5)-1)<1e-8);
  assert.ok(Math.abs(p.size[1]*o.size[1]-.16)<1e-8);
});
test("a second section changes lanes and planting without changing the preset",()=>{
  const {layout}=build(flatExample,"0",{...palmConcept,lanes:2,planting:false});
  assert.equal(layout.objects.filter(o=>o.id.includes("-lane-")).length,4);
  assert.equal(layout.objects.filter(o=>o.piece==="street-tree").length,0);
  assert.ok(!layout.objects.some(o=>o.piece==="coastal-feather-palm"));
  assert.equal(palmConcept.lanes,3);
});

test("return sampling preserves source heights and rejects mixed layers and holes",()=>{
  const clip=[0,60,120].flatMap(s=>[-10,0,10].flatMap(z=>
    [-.1,0,.1].map(x=>[s+x,z,2+s/100+x/10].join(",")))).join("\n");
  const stations=[0,60,120];
  const {samples,csv}=sampleRoadReturns(clip,stations,10);
  assert.equal(samples[1][1].count,3);
  assert.equal(samples[1][1].median,2.6);
  const block=build(csv,"-2",{...palmConcept,lanes:4,laneWidth:2.5});
  assert.ok(block.report.every(p=>Math.abs(p.residual)<1e-5));
  assert.throws(()=>sampleRoadReturns(clip+"\n60,0,9",stations,10),/mixed layers/);
  assert.throws(()=>sampleRoadReturns(clip,[30],10),/coverage/);
});
