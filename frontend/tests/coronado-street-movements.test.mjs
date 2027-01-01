import assert from "node:assert/strict";
import test from "node:test";
import grid from "../src/worldBuilder/roads/coronadoStreetGrid.json" with {type:"json"};
import {buildNetworkMovements,roundRoadTrace} from "../src/worldBuilder/roads/coronadoNetworkGeometry.ts";

const fit=buildNetworkMovements(grid);
const roads=new Map(grid.roads.map(r=>[r.tlid,r]));
const networkNodes=new Map(grid.nodes.map(n=>[n.id,n]));
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const xyEqual=(a,b)=>distance(a,b)<1e-7;
const stop=(junction,road,dir)=>fit.approaches.find(a=>a.junction===junction&&a.road===road&&a.direction===dir);

test("bounded fillets preserve survey endpoints, directions and short edges",()=>{
  const input=[[0,0],[2,0],[2,0],[2,4],[12,12]], rounded=roundRoadTrace(input);
  assert.ok(rounded.length>input.length);
  assert.deepEqual(rounded[0],input[0]);
  assert.deepEqual(rounded.at(-1),input.at(-1));
  assert.ok(rounded.every((p,i)=>i===0 || distance(p,rounded[i-1])>.00001));
  assert.equal(rounded[1][1],0);
  for (const joint of input) assert.ok(Math.min(...rounded.map(p=>distance(joint,p)))<=.351);
  const reverse=roundRoadTrace([...input].reverse()).reverse();
  assert.equal(reverse.length,rounded.length);
  assert.ok(reverse.every((p,i)=>xyEqual(p,rounded[i])));
  assert.deepEqual(roundRoadTrace([[0,0],[1,0],[0,0]]),[[0,0],[1,0],[0,0]]);
  assert.throws(()=>roundRoadTrace([[0,0],[NaN,2]]));
});

test("stop-line evidence stays with its own carriageway and rejects opposite-side turns",()=>{
  const nb=stop("7th","75","NB"), sb=stop("7th","75","SB");
  assert.equal(nb.evidence,"user-confirmed");
  assert.deepEqual(nb.lanes,["T","T","T","R"]);
  assert.deepEqual(sb.lanes,nb.lanes);
  assert.notEqual(nb.node,sb.node);
  assert.deepEqual(nb.forbidden,["left","u-turn"]);
  assert.equal(nb.auxiliary,"right");
  assert.equal(sb.auxiliary,"exit");
  assert.deepEqual(fit.turns.filter(t=>t.from===nb.incoming).map(t=>t.movement).sort(),["right","through"]);
  const rainbow=stop("Rainbow","75","NB");
  assert.deepEqual(rainbow.lanes,["L","T","T","R"]);
  assert.deepEqual(stop("Rainbow","75","SB").lanes,["L","T","T"]);
  assert.deepEqual(fit.turns.filter(t=>t.from===rainbow.incoming).map(t=>t.movement),["through"]);
  assert.ok(fit.approaches.filter(a=>a.evidence==="requires-review").every(a=>a.lanes===null));
  assert.ok(fit.profiles.every(p=>p.throughTotal===4 && p.scope.includes("Typical")));
});

test("signed movement paths preserve the source graph and the separate island return",()=>{
  assert.ok(fit.turns.some(t=>t.from===-636006701 && t.to===636006697 && t.movement==="right"));
  assert.ok(fit.turns.some(t=>t.from===-636006674 && t.to===195344068 && t.movement==="left"));
  assert.equal(new Set(fit.turns.map(t=>t.from+"/"+t.to)).size,fit.turns.length);
  for (const t of fit.turns) {
    const a=roads.get(Math.abs(t.from)), b=roads.get(Math.abs(t.to)), n=networkNodes.get(t.node);
    assert.notEqual(a,b);
    assert.equal(t.from>0?a.to:a.from,n.id);
    assert.equal(t.to>0?b.from:b.to,n.id);
    assert.ok(t.points.length>=3 && t.points.flat().every(Number.isFinite));
    for (const p of t.points) assert.ok(distance(p,n.point)<=20.000001);
  }
  const nb=stop("7th","75","NB");
  const altered=grid.roads.map(r=>r.tlid===Math.abs(nb.incoming)?{...r,to:987654321}:r);
  const disconnected=buildNetworkMovements({...grid,roads:altered});
  assert.equal(disconnected.approaches.find(a=>a.junction==="7th"&&a.road==="75"&&a.direction==="NB").incoming,null);
  assert.ok(!disconnected.turns.some(t=>t.from===nb.incoming));
});

test("rounded junction paths are tangent and never exceed half a short adjacent leg",()=>{
  for (const t of fit.turns.filter(t=>t.movement!=="through")) {
    const a=roads.get(Math.abs(t.from)), b=roads.get(Math.abs(t.to));
    const n=networkNodes.get(t.node).point;
    const incoming=t.from>0?a.points.slice().reverse():a.points;
    const outgoing=t.to>0?b.points:b.points.slice().reverse();
    for (const [q,p,r] of [[incoming,t.points[0],t.points[1]],
                           [outgoing,t.points.at(-1),t.points.at(-2)]]) {
      const far=q.find(point=>distance(point,n)>.01);
      const determinant=(far[0]-n[0])*(r[1]-p[1])-(far[1]-n[1])*(r[0]-p[0]);
      assert.ok(Math.abs(determinant)<1e-6);
      assert.ok(distance(p,n)<=distance(far,n)*.45+.000001);
    }
  }
});

test("federal inventory attaches observed section totals without inventing turn lanes",()=>{
  const inventory=fit.laneInventory;
  assert.equal(inventory.year,2023);
  assert.ok(inventory.edges.length>0);
  for (const e of inventory.edges) {
    assert.ok(roads.has(e.tlid) && e.objects.length);
    assert.ok(e.maxDistanceM<=inventory.maxDistanceM);
    assert.equal(e.scope,e.facility===1?"one-way-facility":"both-directions-combined");
    assert.ok(!("forward" in e || "backward" in e || "turns" in e));
  }
  const projectedStreet=inventory.edges.find(e=>e.facility===1 && e.route===75 &&
    roads.get(e.tlid).name==="4th St");
  assert.equal(projectedStreet.throughTotal,3);
  const orange=inventory.edges.find(e=>roads.get(e.tlid).name==="Orange Ave");
  assert.equal(orange.scope,"both-directions-combined");
  assert.equal(orange.throughTotal,4);
});

test("both Cays terminal records keep their own source connections",()=>{
  const has=(from,to)=>fit.turns.some(t=>t.from===from && t.to===to);
  assert.ok(has(636468036,636005456));
  assert.ok(has(-195709648,-195709645));
  assert.ok(!has(636005456,-195709648));
  const incoming=roads.get(636005456),outgoing=roads.get(195709648);
  assert.notEqual(incoming.to,outgoing.to);
});
