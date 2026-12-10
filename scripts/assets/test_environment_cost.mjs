import test from "node:test";
import assert from "node:assert/strict";
import { auditEnvironment, placementCost, treeOutages, railCost, sceneryCost, tunnelCost } from "./environment_cost.mjs";
import { transportAssets } from "../../frontend/src/worldBuilder/models/modelCatalog.ts";
import { measuredPiece } from "../../frontend/src/worldBuilder/generation/transport.ts";

test("default fence batches, drivable tunnel floors and linked scenery retain catalog coverage", () => {
  const {rails,tunnels,groups,maps,outages}=auditEnvironment();
  assert.equal(outages.length,90);
  const coarse=outages.filter(r=>r.tier==="coarse");
  assert.equal(coarse.filter(r=>r.preflight).length,24);
  assert.ok(coarse.every(r=>r.loadFailure===null));
  assert.ok(outages.filter(r=>r.tier==="close").every(r=>r.loadFailure?.slot>0));
  const {american_three_cities: city, lake_aster: lake}=maps;
  assert.deepEqual(city.nonSolidProps,[{id:"taxi-fleet-fixture-4",piece:"stage-prop-214"}]);
  assert.equal(city.rails.panels,1094);
  assert.equal(lake.rails.panels,273);
  for (const map of [city,lake]) {
    assert.equal(map.rails.passThrough,0);
    assert.deepEqual(map.noCatalogCoarse,[]);
    assert.ok(map.nonSolidTrees < map.trees && map.nonSolidTrees > 0);
    assert.ok(map.speciesTiles > map.coarseFiles);
  }
  assert.equal(rails.parents,50);
  assert.equal(rails.instances,3455);
  assert.equal(rails.collisionBoxes,rails.instances);
  assert.equal(rails.passThrough,0);
  assert.equal(rails.matrixBytes,221120);
  assert.equal(tunnels.drivable,47);
  assert.equal(tunnels.paths,51);
  assert.equal(tunnels.samples,3006);
  assert.deepEqual(tunnels.gaps,[]);
  for (const group of Object.values(groups)) assert.deepEqual(group.missing,[]);
  assert.equal(groups.tree.noReduced,0);
  assert.equal(groups.tree.trees,30);
  assert.equal(groups.tree.passThrough.length,0);
  assert.equal(groups.prop.pieces,246);
  assert.equal(groups.prop.distinctFiles,1);
  assert.equal(groups.prop.declaredBytes,50388424);
  assert.ok(groups.prop.passThrough.includes("stage-prop-214"));
});

test("an explicitly noncolliding wall keeps its rail instances, a hidden wall drops them", () => {
  const piece=measuredPiece("audit","wb-bridgeset-bridge03",[0,0,0]);
  const initial=railCost([piece]);
  assert.ok(initial.instances>0);
  piece.model.collision.walls=false;
  const visual=railCost([piece]);
  assert.equal(visual.instances,initial.instances);
  assert.equal(visual.passThrough,initial.instances);
  assert.equal(visual.collisionBoxes,0);
  piece.model.visible.walls=false;
  assert.equal(railCost([piece]).instances,0);
});

test("a raised floor on another level cannot mask lost support in a tunnel", () => {
  const tunnel=structuredClone(transportAssets.find(a=>a.id==="wb-bridgeset-roadtunnel-30m"));
  const floor=tunnel.colliders.find(c=>c.role==="floor");
  for (const p of floor.vertices) p[1]+=4;
  const cost=tunnelCost([tunnel]);
  assert.ok(cost.samples>0);
  assert.equal(cost.gaps.length,cost.samples);
  assert.equal(cost.gaps[0].id,tunnel.id);
  assert.ok(cost.gaps[0].point.every(Number.isFinite));
});

test("missing LODs and empty URL lists are distinct from intentionally decorative parts", () => {
  const record={url:"near",sha256:"a".repeat(64),size:80};
  const items=[
    {id:"tree",kind:"tree",parts:[{}],urls:["near","missing"]},
    {id:"detail",kind:"prop",parts:[{solid:false}],urls:[]},
  ];
  const report=sceneryCost(items,[record]);
  assert.deepEqual(report.missing,[{id:"tree",slot:1},{id:"detail",slot:null}]);
  assert.deepEqual(report.passThrough,["detail"]);
  assert.equal(report.noReduced,1);
  assert.equal(report.declaredBytes,80);
});

test("distinct URLs sharing one payload count once, conflicting sizes fail closed", () => {
  const one={url:"first",sha256:"b".repeat(64),size:80};
  const two={...one,url:"alias"};
  const item={id:"prop",kind:"prop",parts:[{}],urls:["first","alias"]};
  assert.equal(sceneryCost([item],[one,two]).declaredBytes,80);
  assert.throws(()=>sceneryCost([item],[one,{...two,size:81}]),/Invalid asset/);
});

test("tile boundaries and collision masks do not multiply tree source bytes", async () => {
  const {default: scenery}=await import("../../frontend/src/worldBuilder/props/stagingScenery.json", {with:{type:"json"}});
  const tree=scenery.find(o=>o.kind==="tree" && o.urls.length>1);
  const trees=[0,95,96].map((x,i)=>({
    piece:tree.id,id:"tree-"+i,position:[x,0,0],solid:i!==1,parts:[{solid:true}]
  }));
  const catalog=[{url:tree.urls.at(-1),size:123,sha256:"a".repeat(64)}];
  const result=placementCost(trees,catalog);
  assert.equal(result.speciesTiles,2);
  assert.equal(result.nonSolidTrees,1);
  assert.equal(result.coarseBytes,123);
  assert.equal(result.coarseFiles,1);
  const missing=placementCost(trees,[]);
  assert.deepEqual(missing.noCatalogCoarse,[tree.id]);
  assert.equal(missing.coarseBytes,0);
});

test("preflight reselection and a late load error use different coarse fallback lists", () => {
  const tree = {id:"a",kind:"tree",urls:["near","mid","far"]};
  const catalog = tree.urls.map((url,i)=>({url,size:300-i*100}));
  const cases = treeOutages([tree],catalog);
  const coarse = cases.find(r=>r.tier==="coarse");
  assert.deepEqual(coarse.preflight,{slot:1,bytes:200});
  assert.equal(coarse.loadFailure,null);
  const middle = cases.find(r=>r.tier==="middle");
  assert.deepEqual(middle.loadFailure,{slot:2,bytes:100});
  const missing = treeOutages([tree],catalog.filter(row=>row.url!=="mid"));
  assert.equal(missing.find(r=>r.tier==="middle").preflight,null);
  assert.equal(missing.find(r=>r.tier==="close").loadFailure.slot,2);
  assert.throws(()=>treeOutages([{...tree,urls:["near","near","far"]}],catalog), /full-detail/);
});

test("coarse payload aliases share outage exposure but keep independent portable stands", async () => {
  const {portableCanopyCost} = await import("./portable_canopy_cost.mjs");
  const tree = id => ({id, urls:["original", id]});
  const a = tree("a"), b = tree("b"), c = tree("c");
  const stands = new Map([[a,Array(3)], [b,Array(2)], [c,Array(1)]]);
  const payload = {sha256:"a".repeat(64),size:42};
  const files = new Map([["a",payload], ["b",payload], ["original",payload]]);
  const cost = portableCanopyCost(stands, files);
  assert.equal(cost.payloads.length,1);
  assert.equal(cost.payloads[0].instances,5);
  assert.equal(cost.payloads[0].bytes,42);
  assert.deepEqual(cost.payloads[0].stands.map(s=>s.id),["a","b"]);
  assert.deepEqual(cost.unserved.map(s=>s.id),["c"]);
  assert.equal(cost.instances,6);
  assert.equal(cost.capacity,7);
  assert.equal(cost.matrixBytes,448);
  const one = portableCanopyCost(new Map([[a,[{}]]]),files);
  assert.ok(one.geometryBytes > 0 && one.triangles > 0);
  assert.equal(cost.payloads[0].stands[0].geometryBytes,one.geometryBytes);
  assert.equal(cost.payloads[0].stands[0].triangles,3*one.triangles);
  files.set("b",{...payload,size:43});
  assert.throws(()=>portableCanopyCost(stands,files),/Conflicting/);
});
