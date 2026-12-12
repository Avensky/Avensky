import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildUnifiedSectorPackage, openSectorReader } from "../../scripts/prepare-unified-world-sectors.mjs";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { buildDrivingMap, distance } from "../src/navigation/lanes/drivingLanes.ts";
import { locateLane, lanePath, routePoints } from "../src/navigation/lanes/laneRoute.ts";

const installed = new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json", import.meta.url);
const navigation = new URL("../../avenlab-server/src/assets/navigation/binational_practice.json", import.meta.url);

const corridor = lane => lane.road.replace(/(?:-\d+)+$/, "");
function corridorPath(lanes, start, end, corridors) {
  const order = new Map(corridors.map((name, i) => [name, i]));
  const parent = new Map([[start, null]]), queue = [start];
  for (const index of queue) {
    if (index === end) {
      const path = [];
      for (let cursor = index; cursor !== null; cursor = parent.get(cursor)) path.push(cursor);
      return path.reverse();
    }
    const lane = lanes[index], stage = order.get(corridor(lane));
    for (const next of lane.next) {
      const target = lanes[next], nextStage = order.get(corridor(target));
      if (parent.has(next) || target.mode !== "road" || lane.to !== target.from) continue;
      if (nextStage !== stage && nextStage !== stage + 1) continue;
      parent.set(next, index);
      queue.push(next);
    }
  }
  return null;
}

test("both edges meet across the Chaparral and Otay through lanes", () => {
  const { objects } = JSON.parse(readFileSync(installed)).authored_layout;
  const edge = (id, start = false) => {
    const road = objects.find(o => o.id === id);
    assert.equal(road.terrain.columns, 2);
    assert.equal(road.yaw, 0);
    const row = start ? road.terrain.points.slice(0, 2) : road.terrain.points.slice(-2);
    return row.map(p => p.map((v, i) => road.position[i] + v * road.size[i]));
  };
  for (const [incoming, outgoing] of [
    [edge("bi-internacional-deck-1"), edge("bi-aeropuerto-deck-0", true)],
    [edge("bi-airport-otay-2"), edge("bi-otay-port-0").reverse()],
  ]) {
    // Independently quantized chunks can differ by a few millimeters.
    incoming.forEach((p, i) => assert.ok(Math.hypot(...p.map((v, j) => v - outgoing[i][j])) < 0.005));
  }
});

test("Chaparral has a level, unobstructed exit from the deck to the port", () => {
  const { objects } = JSON.parse(readFileSync(installed)).authored_layout;
  const deck = landSurvey(objects.filter(o => /^bi-internacional-deck-\d+$/.test(o.id)));
  const port = landSurvey(objects.filter(o => o.id === "bi-ysidro-port-0"));
  const rails = landSurvey(objects.filter(o => o.id.startsWith("bi-internacional-deck-parapet-")));
  // Sample the swept width on the previously blocked turn, including both wheel tracks.
  let overlap = 0;
  for (let i = 0; i <= 100; i++) {
    for (const offset of [-1, 0, 1]) {
      const x = 1558.491 - 10.655 * i / 100 + 0.653 * offset;
      const z = 2431.256 - 9.189 * i / 100 - 0.757 * offset;
      const a = deck(x, z), b = port(x, z);
      assert.ok(rails(x, z) == null, `blocked exit at ${x},${z}`);
      assert.ok(b != null, `missing port surface at ${x},${z}`);
      if (a != null) {
        overlap++;
        assert.ok(Math.abs(a - b) < 0.01, `deck step at ${x},${z}`);
      }
    }
  }
  assert.ok(overlap > 0);
});

test("the first departure seam has a directed route to an Imperial Beach curb bay", t => {
  const { objects } = JSON.parse(readFileSync(installed)).authored_layout;
  const map = buildDrivingMap(objects);
  const bay = objects.find(o => o.id === "curb-park-bin-ib-palm-3-0-0");
  assert.ok(bay, "installed curb marker missing");
  const [x, y, z] = bay.position;
  // Horizontal witness from the native drive. Constrain projection to the driven deck.
  const start = locateLane(map, { x: 1536.044, z: 2435.048 }, Math.PI / 2, "road", "bi-internacional-deck-0");
  const end = locateLane(map, { x, y, z });
  assert.ok(start && start.distance < 4, "departure crossing is off the deck lanes");
  assert.ok(end && end.distance < 4, "curb is outside the adjacent lane");
  assert.equal(map.lanes[end.lane].road, "bin-ib-palm-3");
  const path = lanePath(map, start, end);
  assert.ok(path, "no directed connection from the seam to the curb lane");
  const points = routePoints(map, path, start.point, end.point);
  const lengthM = points.slice(1).reduce((sum, point, i) => sum + distance(points[i], point), 0);
  const output = process.env.AVENSKY_GARAGE_TRIP_ROUTE;
  if (output) {
    const root = new URL("../../", import.meta.url);
    const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
    const mapPath = "avenlab-server/src/assets/blocks/binational_practice_colliders.json";
    git("diff", "--quiet", "HEAD", "--", mapPath, "frontend/src", "packages");
    const entry = points.findIndex(p => Math.hypot(p.x - 1558.491, p.z - 2431.256) < 0.02);
    const a = points[entry], b = points[entry + 1];
    assert.ok(a && b && Math.hypot(a.x - 1558.491, a.z - 2431.256, b.x - 1547.836, b.z - 2422.067) < 0.02,
      "the route changed; identify the deck exit again before using this diagnostic");
    const fraction = 0.615;
    const x = a.x + fraction * (b.x - a.x), z = a.z + fraction * (b.z - a.z);
    const heights = {};
    for (const id of ["bi-internacional-deck-1", "bi-ysidro-port-0", "bi-internacional-deck-parapet--1-20"]) {
      const object = objects.find(o => o.id === id);
      heights[id] = object ? landSurvey([object])(x, z) ?? null : null;
    }
    const report = {
      revision: git("rev-parse", "HEAD"), mapBlob: git("rev-parse", "HEAD:" + mapPath),
      bay: bay.id, waypoints: points.map(({ x, y, z }) => [x, y, z]),
      meshWitness: { segment: [entry, entry + 1], fraction, x, z, routeY: a.y + fraction * (b.y - a.y), heights },
    };
    writeFileSync(output, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    t.diagnostic(JSON.stringify(report.meshWitness));
  }
  t.diagnostic(JSON.stringify({ bay: bay.id, lanes: path.length, lengthM, curbOffsetM: end.distance,
    roads: [...new Set(path.map(i => map.lanes[i].road))] }));
});

test("garage diagnostic separates a passed target plane from a lateral miss",async()=>{
  const {evaluateWaypoint,measureApproach}=await import("../../docs/world-builder/diagnostics/garage-trip-approach.mjs");
  const path=[[0,16,0],[3,15,4]];
  // Four metres beyond the plane, three metres along the perpendicular.
  const result=measureApproach(path,1,3,9);
  assert.equal(result.horizontalDistanceM,5);
  assert.equal(result.pastTargetM,4);
  assert.equal(result.crossTrackM,3);
  const before=measureApproach(path,1,0,0);
  assert.equal(before.pastTargetM,-5);
  assert.equal(before.crossTrackM,0);
  assert.throws(()=>measureApproach(path,0,0,0),/preceding/);
  assert.throws(()=>measureApproach([path[0],path[0]],1,0,0),/Coincident/);

  // A follower may advance after crossing the target plane only while it is
  // still inside the same two-metre route corridor. This matches the retained
  // BRZ observation without allowing a lateral pass to skip a waypoint.
  assert.deepEqual(evaluateWaypoint(path,0,0,0),{
    target:0,horizontalDistanceM:0,acquired:true,reason:"radius",
  });
  assert.equal(evaluateWaypoint(path,1,3,9).acquired,false);
  const crossed=evaluateWaypoint(path,1,5.372,7.221);
  assert.ok(crossed.pastTargetM > 3.99);
  assert.ok(Math.abs(crossed.crossTrackM) < 0.04);
  assert.equal(crossed.acquired,true);
  assert.equal(crossed.reason,"target-plane");
  assert.throws(()=>evaluateWaypoint(path,1,3,4,0),/positive finite/);
});

test("two readers retain every garage-to-Palm road owner across outbound and return sector windows",t=>{
  const {objects}=JSON.parse(readFileSync(installed)).authored_layout;
  const map=buildDrivingMap(objects);
  const bay=objects.find(o=>o.id==="curb-park-bin-ib-palm-3-0-0");
  const start=locateLane(map,{x:1536.044,z:2435.048},Math.PI/2,"road","bi-internacional-deck-0");
  const end=locateLane(map,{x:bay.position[0],y:bay.position[1],z:bay.position[2]});
  const path=lanePath(map,start,end);
  assert.ok(path,"no retained route for the sector rehearsal");

  const temp=mkdtempDisposableSync(join(tmpdir(),"avensky-garage-route-sectors-"));
  t.after(()=>temp.remove());
  const manifest=buildUnifiedSectorPackage({out:temp.path});
  const cellFor=lane=>{
    const x=(lane.start.x+lane.end.x)/2;
    const z=(lane.start.z+lane.end.z)/2;
    return "s_"+Math.floor(x/manifest.cell_m)+"_"+Math.floor(z/manifest.cell_m);
  };
  const cells=[...new Set(path.map(i=>cellFor(map.lanes[i])))];
  assert.deepEqual(cells,["s_3_4","s_2_4","s_1_3"],
    "route sectors changed; review the native replay boundary sequence");
  for(let i=1;i<cells.length;i++){
    const previous=cells[i-1].slice(2).split("_").map(Number);
    const current=cells[i].slice(2).split("_").map(Number);
    assert.ok(Math.abs(current[0]-previous[0])<=1 && Math.abs(current[1]-previous[1])<=1,
      "route skips an adjacent sector window");
  }

  const outbound=openSectorReader(temp.path);
  const returning=openSectorReader(temp.path);
  const verify=(reader,indices)=>{
    for(const index of indices){
      const lane=map.lanes[index];
      const window=reader.load(cellFor(lane));
      assert.equal(window.world_map,manifest.world_map);
      assert.equal(window.source_map_sha256,manifest.source_map_sha256);
      assert.equal(window.objects.filter(o=>o.id===lane.road).length,1,
        lane.road+" missing from "+window.cell);
    }
    return reader.snapshot();
  };
  const returnDepartureWindow=verify(returning,path.toReversed());
  const outboundPalmWindow=verify(outbound,path);
  assert.equal(outboundPalmWindow.cell,cells.at(-1));
  assert.equal(returnDepartureWindow.cell,cells[0]);
  assert.equal(outbound.snapshot().cell,cells.at(-1),
    "the returning reader changed the outbound player's window");
  assert.equal(returning.snapshot().cell,cells[0],
    "the outbound reader changed the returning player's window");
  assert.ok(outboundPalmWindow.objects.some(o=>o.id===bay.id),
    "Palm parking bay is absent from the final route window");
  const root=new URL("../../",import.meta.url);
  const revision=execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim();
  t.diagnostic(JSON.stringify({revision,worldMap:manifest.world_map,
    sourceSha256:manifest.source_map_sha256,cells,lanes:path.length}));
});

test("two readers retain the full Bay Loop identity and road owners through the I-5 return",t=>{
  const {lanes}=JSON.parse(readFileSync(navigation));
  const downtown=5048, palm=5111;
  assert.equal(lanes[downtown].road,"bin-barrio-approach-0");
  assert.equal(lanes[palm].road,"bin-ib-palm-3");
  const outbound=corridorPath(lanes,downtown,palm,[
    "bin-barrio-approach","bay-bridge","bay-village","bay-strand","bin-ib-palm",
  ]);
  const returning=corridorPath(lanes,palm,downtown,[
    "bin-ib-palm","bi-i5","bin-downtown-feeder","bin-horton-avenue","bin-barrio-approach",
  ]);
  assert.ok(outbound && returning,"directed Bay Loop circuit is incomplete");

  const temp=mkdtempDisposableSync(join(tmpdir(),"avensky-bay-loop-sectors-"));
  t.after(()=>temp.remove());
  const manifest=buildUnifiedSectorPackage({out:temp.path});
  const cellFor=lane=>"s_"+Math.floor((lane.start.x+lane.end.x)/2/manifest.cell_m)+"_"+
    Math.floor((lane.start.z+lane.end.z)/2/manifest.cell_m);
  const routeCells=indices=>[...new Set(indices.map(i=>cellFor(lanes[i])))];
  const outboundCells=routeCells(outbound), returnCells=routeCells(returning);
  assert.ok(outboundCells.length>=3 && returnCells.length>=3,"loop must cross multiple sector windows");

  const first=openSectorReader(temp.path), second=openSectorReader(temp.path);
  const verify=(reader,indices)=>{
    for(const index of indices){
      const lane=lanes[index], window=reader.load(cellFor(lane));
      assert.equal(window.world_map,manifest.world_map);
      assert.equal(window.source_map_sha256,manifest.source_map_sha256);
      assert.equal(window.objects.filter(object=>object.id===lane.road).length,1,
        lane.road+" missing from "+window.cell);
    }
    return reader.snapshot();
  };
  const firstAtPalm=verify(first,outbound);
  const secondAtDowntown=verify(second,returning);
  assert.equal(firstAtPalm.cell,outboundCells.at(-1));
  assert.equal(secondAtDowntown.cell,returnCells.at(-1));
  assert.deepEqual(first.snapshot(),firstAtPalm,"returning reader changed outbound snapshot");
  assert.deepEqual(second.snapshot(),secondAtDowntown,"outbound reader changed return snapshot");
  assert.equal(firstAtPalm.world_map,secondAtDowntown.world_map);
  assert.equal(firstAtPalm.source_map_sha256,secondAtDowntown.source_map_sha256);
  t.diagnostic(JSON.stringify({revision:execFileSync("git",["rev-parse","HEAD"],{
    cwd:new URL("../../",import.meta.url),encoding:"utf8"}).trim(),outboundLanes:outbound.length,
    returnLanes:returning.length,outboundCells,returnCells,worldMap:manifest.world_map,
    sourceSha256:manifest.source_map_sha256}));
});
