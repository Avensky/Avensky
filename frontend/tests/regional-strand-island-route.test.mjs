import test from "node:test";
import assert from "node:assert/strict";
import { buildCoronadoIslandRoute, islandStreets } from "../src/worldBuilder/roads/coronadoIsland.ts";
import { buildCoronadoIslandPavement } from "../src/worldBuilder/roads/coronadoIslandPavement.ts";
import { corridorPavement } from "../src/worldBuilder/roads/streetCorridor.ts";
import old from "../src/worldBuilder/roads/coronadoTrace.json" with {type:"json"};
import strandNorth from "../src/worldBuilder/roads/strandNorth.json" with {type:"json"};

const to = buildCoronadoIslandRoute("toBridge"), from = buildCoronadoIslandRoute("fromBridge");

test("separate Orange carriageways tie to the two Strand guides and both bridge entrances", () => {
  assert.deepEqual(to.points[0],strandNorth.at(-1));
  assert.deepEqual(from.points.at(-1),old.orange.at(-1));
  assert.notDeepEqual(to.points[0],from.points.at(-1));
  assert.deepEqual(from.points[0],old.landing[0]);
  assert.notDeepEqual(to.points.at(-1),from.points[0]);
  assert.ok(Math.hypot(to.points.at(-1)[0]-from.points[0][0],to.points.at(-1)[1]-from.points[0][1])<15);
  assert.ok(Math.abs(to.lengthM - 3084.61)<.1 && Math.abs(from.lengthM - 3340.04)<.1);
  for (const route of [to,from]) {
    const nodes = new Set(islandStreets.flatMap(s=>[s.points[0].join(","),s.points.at(-1).join(",")]));
    assert.ok(route.stops.every(s=>nodes.has(s.point.join(","))));
    assert.equal(route.stops[0].distanceM,0);
    assert.equal(route.stops.at(-1).distanceM,route.lengthM);
    assert.ok(route.stops.slice(1).every((s,i)=>s.distanceM>route.stops[i].distanceM));
    assert.equal(new Set(route.stops.map(s=>s.id)).size,route.stops.length);
  }
});

test("4th leads to the bay while the returning carriageway turns at Pomona and 3rd", () => {
  const ids = r=>r.stops.map(s=>s.id);
  assert.deepEqual(ids(to).slice(12),["orange-4th","fourth-c","fourth-b","fourth-a","fourth-adella",
    "fourth-pomona-south","fourth-pomona-north","fourth-escondido","fourth-glorietta","bridge-plaza","bridge-landing"]);
  assert.deepEqual(ids(from).slice(0,12),["bridge-landing","bridge-plaza","fourth-glorietta","fourth-escondido",
    "fourth-pomona-north","pomona-glorietta","pomona-a","third-pomona","third-b","third-c","orange-3rd","orange-4th"]);
  for (const route of [to,from]) {
    assert.ok(route.stops.find(s=>s.id==="orange-adella").streets.includes("R.H. Dana Place"));
    assert.equal(route.stops.find(s=>s.id==="orange-adella").signal,true);
    assert.equal(route.stops.find(s=>s.id==="orange-9th").signal,undefined);
  }
});

test("the editor fits carriageway-centered, directed pavement at every mapped junction", () => {
  for (const direction of ["toBridge","fromBridge"]) {
    const route = buildCoronadoIslandPavement(direction), pieces = [...corridorPavement(route)];
    assert.ok(route.maxGradePct>0 && route.maxGradePct<6);
    assert.ok(Math.abs(route.lengthM-route.mappedLengthM)<20);
    assert.ok(route.stops.slice(1).every((s,i)=>s.pavementM>route.stops[i].pavementM));
    for (const part of pieces) {
      assert.equal(part.input.follow.centered,true);
      assert.ok(part.built.lanes.every(l=>l.points.length===part.input.guide.length));
      for (let i=0;i<part.input.guide.length;i++) {
        const [x,,z] = part.input.guide[i];
        const right = part.built.lanes.at(-1).points[i];
        const left = part.built.lanes[0].points[part.input.profile==="avenue"?part.input.guide.length-1-i:i];
        assert.ok(Math.hypot((left[0]+right[0])/2-x,(left[2]+right[2])/2-z)<.001);
      }
    }
    for (const stop of route.stops) {
      const local = [...corridorPavement(route,stop.pavementM-5,stop.pavementM+5)];
      assert.ok(local.length>0);
      assert.ok(local.some(p=>p.input.guide.some(([x,,z])=>Math.hypot(x-stop.point[0],z-stop.point[1])<11)),stop.id);
    }
  }
});

test("native review uses five bounded approach stations and accepts only a complete set of public IDs", async () => {
  const {islandAuditRows,verifiedIslandRows} = await import("../build-coronado-island-audit.mjs");
  const rows=islandAuditRows();
  assert.equal(rows.length,47);
  for (const [r,route] of [[rows.slice(0,23),to],[rows.slice(23),from]]) {
    for (const [i,row] of r.entries()) {
      assert.deepEqual([row.direction,row.id],[route.direction,route.stops[i].id]);
      assert.equal(row.probes.length,5);
      for (const p of row.probes) {
        assert.ok(p.every(Number.isFinite) && Math.abs(Math.hypot(p[3],p[4])-1)<.00001);
        assert.ok(Math.hypot(p[0]-route.stops[i].point[0],p[2]-route.stops[i].point[1])<=24.001);
      }
      const target=row.probes[i?4:0];
      assert.ok(Math.hypot(target[0]-route.stops[i].point[0],target[2]-route.stops[i].point[1])<.0001);
    }
  }
  const counts=["road=3 ground=2 unmatched=0 unavailable=0",
    "road=1 ground=1 unmatched=1 unavailable=2", "road=0 ground=0 unmatched=0 unavailable=5"];
  const lines=rows.map((row,i)=>`Island approach ${row.direction} ${row.id} ${counts[i%counts.length]}`);
  assert.deepEqual(verifiedIslandRows("other output\n"+lines.join("\r\n")+"\nraw fixture text"),lines);
  const first=lines[0], rest=lines.slice(1);
  for (const invalid of [rest,[...lines,first],[first+" raw",...rest],
    [first.replace("orange-del-sol","unlisted-stop"),...rest],
    [first.replace(" unavailable=0",""),...rest], [first.replace("road=3","road=2"),...rest],
    [first.replace("unavailable=0","unavailable=6"),...rest]]) {
    assert.throws(()=>verifiedIslandRows(invalid.join("\n")),/island approach result/);
  }
});
