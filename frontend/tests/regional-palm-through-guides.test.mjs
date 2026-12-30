import assert from "node:assert/strict";
import test from "node:test";
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import station from "../../avenlab-server/src/world/palmStation.json" with {type:"json"};
import west from "../../avenlab-server/src/world/palmWest.json" with {type:"json"};
import { avenueGrade, avenueLanes, samplePalm } from "../src/world/palmAvenue.ts";
import { palmStation } from "../src/world/palmStation.ts";
import { palmSection } from "../src/worldBuilder/roads/streetSection.ts";

test("Palm stop bars cover all turning and through lanes without crossing the bike lane",t=>{
  const layers=palmStation();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  const paint=layers.find(l=>l.layer===3).geometry.getAttribute("position");
  for(const j of station.junctions) for(const d of [-1,1]) {
    const x=j.x-d*(j.half+5.5);
    const [,,center,,north,south,west,east]=samplePalm(station.lanes,x);
    // Both sides of each rendered 38 cm bar, in the direction of travel.
    const limits=d===1?[-north,east]:[j.southName==="HARRIS AVE"?north:-south,west];
    for(const edge of [x-.19,x+.19]) {
      const offsets=[];
      for(let i=0;i<paint.count;i++) if(Math.abs(paint.getX(i)-edge)<.001)
        offsets.push(d*(paint.getZ(i)-center));
      assert.ok(Math.abs(Math.min(...offsets)-limits[0])<.001,"inner end at "+edge);
      assert.ok(Math.abs(Math.max(...offsets)-limits[1])<.001,"bike side at "+edge);
    }
  }
});

test("The eastbound guide holds lane two on the Saturn approach and through the I-5 split",()=>{
  const route=west.routes.east;
  const j=west.junctions.find(j=>j.name==="Saturn");
  const stop=j.x-j.half-5.5;
  for(let x=6400;x<=stop;x+=.5) {
    const [,,c]=samplePalm(west.sections,x);
    const z=samplePalm(route,x)[2];
    assert.ok(Math.abs(z-c-palmSection.edge(1.5))<.25,"Saturn approach at "+x);
  }
  for(let x=stop;x<6524;x+=.5) {
    const dz=samplePalm(route,x+.5)[2]-samplePalm(route,x)[2];
    assert.ok(Math.abs(dz)<.08,"abrupt offset at "+x);
  }
  for(let x=6524;x<=route.at(-1)[0];x+=.5) {
    const z=samplePalm(route,x)[2];
    assert.ok(Math.abs(z-avenueLanes(x).eb[1].center)<.1,"Palm lane two at "+x);
  }
  for(const [x,y,z] of route) if(x>=6520) assert.ok(Math.abs(y-avenueGrade(x,z))<.0001);
});

test("The native bridge interpolation stays in the same lane across the northbound I-5 signal",()=>{
  const start=west.routes.east.at(-1),end=station.routes.east[0];
  assert.equal(end[0],crossing.stations.at(-1)[0]);
  assert.ok(start[0]<7137 && end[0]>7183);
  for(let x=start[0];x<=end[0];x+=.5) {
    const z=samplePalm([start,end],x)[2];
    assert.ok(Math.abs(z-avenueLanes(x).eb[1].center)<.001,"signal approach at "+x);
  }
  for(const [x,y,z] of station.routes.east) {
    const [,h,c,fall,,inside,,outside]=samplePalm(station.lanes,x);
    assert.ok(Math.abs(z-c-inside-.75*(outside-inside))<.001,"outer lane at "+x);
    assert.ok(Math.abs(y-h+fall*(z-c))<.001,"crossfall at "+x);
  }
});

test("Hollister to 9th retains both graded guides and counts ramps separately from ordinary blocks",async()=>{
  const {palmCorridor}=await import("../src/worldBuilder/roads/palmCorridor.ts");
  const result=palmCorridor(west,station);
  assert.equal(result.blocks.length,12);
  assert.ok(result.blocks.every(b=>b.west===3 && b.east===3));
  assert.equal(result.blocks[0].from,"Saturn");
  assert.equal(result.blocks.at(-1).to,"9th");
  assert.deepEqual(result.fan.map(row=>[row.east,row.west]),[[2,2],[2,2],[2,3],[2,3],[5,3],[4,3],[3,6]]);
  for(const [{length,path},d] of [[result.east,1],[result.west,-1]]) {
    assert.ok(length>2835 && length<2840);
    assert.equal(path[0][0],d===1?4548:7383.3);
    assert.equal(path.at(-1)[0],d===1?7383.3:4548);
    for(const [x,y,z] of path) if(x>7110 && x<7238)assert.equal(y,avenueGrade(x,z));
  }
  const bad=structuredClone(station);
  bad.lanes[0][6]-=.5;
  assert.throws(()=>palmCorridor(west,bad),/station seam/);
  const shifted=structuredClone(west);
  shifted.routes.west[0][2]-=3.5;
  assert.throws(()=>palmCorridor(shifted,station),/west guide/);
});
