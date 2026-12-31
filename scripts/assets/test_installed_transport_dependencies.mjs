import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import { apronAssetComparison, compareReceiverAssets, compareTransportDependencyReceipts, exitTaperAssetComparison, planTransportDiscoveryTransition, planTransportResourceTransition, profiledLaneAssets, projectTransportResourceReferences, projectTransportRouteResourceUnion, transportDependencyDetail, transportDependencyDiscoveryIndex, transportDependencyReceipt, transportRouteSpec } from "./installed_transport_dependencies.mjs";

const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const base = (id, overrides={}) => ({ id, name:id, piece:"terrain-grid", position:[510,2,-2], size:[8,2,8],
  yaw:0, color:"#445566", locked:false, solid:true, parts:[],
  terrain:{traffic:"two-way",surface:"firm",columns:2,points:[[-.5,0,-.5],[-.5,0,.5],[.5,0,-.5],[.5,0,.5]]}, ...overrides });
const noPaint = () => ({white:[], yellow:[]});

test("a disposable apron adds one placement over fitted supports and rejects mismatched inputs", () => {
  const source = world(), original = structuredClone(source);
  const ids = ["test-surface","test-pier"];
  const fitted = {...source.authored_layout.objects[0], position:[100,3,20]};
  const fit = {replacements:[fitted]}, apron = base("study");
  const receipt = {worldRevision:"world", candidateSha256:hash(fit.replacements),
    candidate:{placementIds:ids}, profiledNavigation:{navigationOverlaySha256:"nav"}};
  const fixture = {revision:"world", collisionOverlaySha256:receipt.candidateSha256,
    navigationOverlaySha256:"nav", sourceSupports:ids, fixtureId:apron.id, apron, apronSha256:hash(apron)};
  const run = patch => apronAssetComparison(source,noPaint,receipt,fit,{...fixture,...patch});
  const {before,after} = run({});
  assert.deepEqual(source,original);
  assert.ok(before.bounds.min[0] < 100, "fitted support used in both views");
  assert.equal(after.authored.terrainTriangles,before.authored.terrainTriangles + 2);
  assert.equal(after.resources.measured.colliderInstances,3);
  assert.equal(after.resources.measured.uniqueColliderDefinitions,2, "same immutable apron and surface definition");
  assert.throws(()=>run({navigationOverlaySha256:"stale"}), /navigation overlay/);
  assert.throws(()=>run({collisionOverlaySha256:"stale"}), /collision overlay/);
  assert.throws(()=>run({apronSha256:"stale"}), /placement digest/);
  assert.throws(()=>run({sourceSupports:[ids[0],ids[0]]}), /two release supports/);
  const changedFit = {replacements:[{...fitted, position:[101,3,20]}]};
  assert.throws(() => apronAssetComparison(source,noPaint,receipt,changedFit,fixture),
    /fitted support digest/);
  const missingSupportWorld = structuredClone(source);
  missingSupportWorld.authored_layout.objects = missingSupportWorld.authored_layout.objects.filter(o => o.id !== ids[1]);
  assert.throws(() => apronAssetComparison(missingSupportWorld,noPaint,receipt,fit,fixture),
    /source supports/);
  const ghost = {...apron, solid:false};
  assert.throws(()=>run({apron:ghost,apronSha256:hash(ghost)}), /firm road study collision/);
});

test("an outer-lane taper is revision-bound to fitted visual and collider resources", () => {
  const source = world(), original = structuredClone(source);
  const ids = ["test-surface", "test-pier"];
  const fitted = {...source.authored_layout.objects[0], position:[100,3,20]};
  const fit = {replacements:[fitted]}, patch = base("exit-taper", {size:[9,1,20]});
  const receipt = {worldRevision:"world", candidateSha256:hash(fit.replacements),
    candidate:{placementIds:ids}};
  const fixture = {revision:"world", sourceSupports:ids, fixtureId:patch.id, patch,
    patchSha256:hash(patch), sourceShoulderSha256:"a".repeat(64), sourceAdjacency:[3602,4290]};
  const run = change => exitTaperAssetComparison(source,noPaint,receipt,fit,{...fixture,...change});
  const result = run({});
  assert.deepEqual(source,original);
  assert.equal(result.patchSha256,fixture.patchSha256);
  assert.deepEqual(result.sourceAdjacency,[3602,4290]);
  assert.equal(result.after.authored.terrainTriangles,result.before.authored.terrainTriangles + 2);
  assert.equal(result.after.resources.measured.colliderInstances,3);
  assert.equal(result.after.resources.measured.uniqueColliderDefinitions,3);
  assert.throws(()=>run({patchSha256:"stale"}), /placement digest/);
  assert.throws(()=>run({sourceShoulderSha256:"stale"}), /source shoulder digest/);
  assert.throws(()=>run({sourceAdjacency:[3602]}), /source adjacency/);
  const ghost = {...patch,solid:false};
  assert.throws(()=>run({patch:ghost,patchSha256:hash(ghost)}), /firm road study collision/);
});
const spec = {id:"test-route",label:"Test route",kind:"bridge",match:o=>o.id.startsWith("test-"),
  requiredRoles:["surface","markings","barrier","support"]};
const barrierTerrain = () => ({traffic:"two-way",surface:"firm",columns:2,
  points:[[-.5,0,0],[-.5,1,0],[.5,0,0],[.5,1,0]]});
const world = () => ({map_id:"binational_practice",authored_layout:{map_id:"binational_practice",objects:[
  base("test-surface"),
  base("test-mark",{piece:"road-markings",solid:false,parts:[{shape:"box",position:[0,.5,0],size:[1,.1,.1]}]}),
  base("test-parapet",{terrain:barrierTerrain()}),
  base("test-pier",{piece:"viaduct-pier",parts:[{shape:"box",position:[0,.5,0],size:[1,1,1]}]}),
]}});

test("metadata-only route receipts separate visual and collision revisions", () => {
  const source = world(), original = structuredClone(source);
  const a = transportDependencyReceipt(source,noPaint,[spec]).routes[0];
  const visual = structuredClone(source);
  visual.authored_layout.objects[2].color = "#ffffff";
  const b = transportDependencyReceipt(visual,noPaint,[spec]).routes[0];
  assert.notEqual(a.visualRevisionSha256,b.visualRevisionSha256);
  assert.equal(a.colliderRevisionSha256,b.colliderRevisionSha256);
  const collision = structuredClone(source);
  collision.authored_layout.objects[2].solid = false;
  const c = transportDependencyReceipt(collision,noPaint,[{...spec,requiredRoles:["surface","markings","support"]}]).routes[0];
  assert.equal(a.visualRevisionSha256,c.visualRevisionSha256);
  assert.notEqual(a.colliderRevisionSha256,c.colliderRevisionSha256);
  assert.deepEqual(source,original);
  assert.deepEqual(a.coverage,{cellSizeM:512,minCell:[0,-1],maxCell:[1,0]});
  assert.equal(a.authored.terrainTriangles,6);
  assert.deepEqual(a.missingRoles,[]);
  assert.equal(JSON.stringify(a.discoveryCard).includes(".glb"),false);
  assert.equal(a.resources.schema,"avensky-installed-transport-resources-v1");
  assert.equal(a.resources.measured.visualInstances,4);
  assert.equal(a.resources.measured.placementVisualInstances,4);
  assert.equal(a.resources.measured.generatedPaintInstances,0);
  assert.equal(a.resources.measured.colliderInstances,3);
  assert.equal(a.resources.measured.placementPairInstances,4);
  assert.equal(a.resources.measured.colliderPairedPlacementInstances,3);
  assert.equal(a.resources.measured.visualOnlyPlacementInstances,1);
  const aBarrierPair = a.resources.placementPairs.find(pair => pair.placementId === "test-parapet");
  const bBarrierPair = b.resources.placementPairs.find(pair => pair.placementId === "test-parapet");
  const cBarrierPair = c.resources.placementPairs.find(pair => pair.placementId === "test-parapet");
  assert.notEqual(aBarrierPair.visualRevisionSha256,bBarrierPair.visualRevisionSha256);
  assert.equal(aBarrierPair.colliderRevisionSha256,bBarrierPair.colliderRevisionSha256);
  assert.notEqual(aBarrierPair.pairRevisionSha256,bBarrierPair.pairRevisionSha256);
  assert.equal(cBarrierPair.colliderRevisionSha256,null);
  assert.notEqual(aBarrierPair.pairRevisionSha256,cBarrierPair.pairRevisionSha256);
});

test("moving a pass-through marking changes only the route visual revision", () => {
  const source = world();
  const marking = source.authored_layout.objects.find(object => object.id === "test-mark");
  delete marking.terrain;
  marking.solid = true;
  marking.parts[0].solid = false;
  const audit = () => transportDependencyReceipt(source, noPaint, [spec]).routes[0];
  const before = audit();
  marking.position[0] += 512;
  const moved = audit();
  assert.notEqual(moved.visualRevisionSha256, before.visualRevisionSha256);
  assert.equal(moved.colliderRevisionSha256, before.colliderRevisionSha256);
  assert.deepEqual(moved.resources.colliderDefinitions, before.resources.colliderDefinitions);

  marking.parts[0].solid = true;
  const enabled = audit();
  assert.notEqual(enabled.colliderRevisionSha256, moved.colliderRevisionSha256);
  assert.equal(enabled.resources.measured.colliderInstances, moved.resources.measured.colliderInstances + 1);
});

test("immutable definitions are counted separately from placement instances", () => {
  const source = world();
  const repeated = structuredClone(source.authored_layout.objects[0]);
  repeated.id = "test-surface-copy";
  repeated.position = [1030,2,510];
  repeated.yaw = 90;
  source.authored_layout.objects.push(repeated);
  const receipt = transportDependencyReceipt(source,noPaint,[spec]);
  const route = receipt.routes[0];
  const visual = route.resources.visualDefinitions.find(resource =>
    resource.placementIds.includes("test-surface"));
  const collider = route.resources.colliderDefinitions.find(resource =>
    resource.placementIds.includes("test-surface"));
  assert.deepEqual(visual.placementIds,["test-surface","test-surface-copy"]);
  assert.equal(visual.instances,2);
  assert.deepEqual(visual.authoredVisualPerInstance,
    {partBoxes:0,passThroughPartBoxes:0,terrainTriangles:2});
  assert.deepEqual(collider.placementIds,["test-surface","test-surface-copy"]);
  assert.equal(collider.instances,2);
  assert.deepEqual(collider.authoredCollisionPerInstance,
    {solidPartBoxes:0,terrainTriangles:2});
  assert.equal(route.resources.measured.visualInstances,5);
  assert.equal(route.resources.measured.colliderInstances,4);
  assert.equal(receipt.measured.visualInstances,5);
  assert.equal(receipt.measured.colliderInstances,4);
  assert.equal(receipt.measured.uniqueVisualDefinitions,route.resources.measured.uniqueVisualDefinitions);
  assert.equal(receipt.measured.uniqueColliderDefinitions,route.resources.measured.uniqueColliderDefinitions);
});

test("a cross-sector receipt rejects split records for one immutable revision", () => {
  const west = base("test-surface-west", {position:[100,2,100]});
  const east = base("test-surface-east", {position:[700,2,100]});
  function resourcesFor(objects) {
    const source = world();
    source.authored_layout.objects = objects;
    return transportDependencyReceipt(source, noPaint, [{...spec, requiredRoles:[]}]).routes[0].resources;
  }
  const complete = resourcesFor([west, east]);
  for (const field of ["visualDefinitions", "colliderDefinitions"]) {
    const split = {...complete, [field]:[...resourcesFor([west])[field], ...resourcesFor([east])[field]]};
    assert.equal(split[field].length, 2);
    assert.equal(split[field][0].revisionSha256, split[field][1].revisionSha256);
    assert.throws(() => projectTransportResourceReferences(split, [[0,0],[1,0]]), /duplicate .* definition revision/);
    assert.throws(() => planTransportResourceTransition(split, [[0,0]], [[1,0]]), /duplicate .* definition revision/);
  }
});

test("one sector reader retains a shared immutable definition once across route receipts", () => {
  const source = {map_id:"binational_practice", authored_layout:{map_id:"binational_practice", objects:[
    base("route-a", {position:[100,2,100]}),
    base("route-b", {position:[120,2,100]}),
  ]}};
  const specs = ["route-a","route-b"].map(id => ({id,label:id,kind:"barrier",
    match:object => object.id === id, requiredRoles:[]}));
  const receipt = transportDependencyReceipt(source,noPaint,specs);
  const union = projectTransportRouteResourceUnion(receipt,[
    {routeId:"route-a",activeCells:[[0,0]]},
    {routeId:"route-b",activeCells:[[0,0]]},
  ]);
  assert.deepEqual(union.activeCells,[[0,0]]);
  assert.equal(union.visualDefinitions.length,1);
  assert.equal(union.colliderDefinitions.length,1);
  assert.deepEqual(union.visualDefinitions[0].routeIds,["route-a","route-b"]);
  assert.deepEqual(union.visualDefinitions[0].instanceIds,["route-a","route-b"]);
  assert.equal(union.visualDefinitions[0].sectorReferences,1,
    "one world sector reader owns the shared definition once");
  assert.equal(union.colliderDefinitions[0].sectorReferences,1);
  assert.deepEqual(union.measured,{
    activeVisualDefinitions:1, visualSectorReferences:1,
    generatedPaintTriangleReferences:0,
    activePlacementVisualSourceInstances:2, authoredVisualPartBoxInstances:0,
    authoredPassThroughPartBoxInstances:0, authoredVisualTerrainTriangleInstances:4,
    activeColliderDefinitions:1, colliderSectorReferences:1,
    activeColliderSourceInstances:2, authoredSolidPartBoxInstances:0,
    authoredTerrainTriangleInstances:4,
    activePlacementPairs:2, placementPairSectorReferences:2,
  });
  assert.equal(union.placementPairs.length,2,"placement state remains independent");
  assert.equal(union.measured.placementPairSectorReferences,2);
  const discovery = transportDependencyDiscoveryIndex(receipt);
  assert.equal(discovery.measured.uniqueVisualDefinitions,1,
    "the card index deduplicates a shared immutable definition across routes");
  assert.equal(discovery.measured.routeVisualDefinitionReferences,2);
  assert.equal(discovery.measured.uniqueColliderDefinitions,1);
  assert.equal(discovery.measured.routeColliderDefinitionReferences,2);

  const split = structuredClone(source);
  split.authored_layout.objects[1].position = [700,2,100];
  const splitReceipt = transportDependencyReceipt(split,noPaint,specs);
  const twoReaders = projectTransportRouteResourceUnion(splitReceipt,[
    {routeId:"route-a",activeCells:[[0,0]]},
    {routeId:"route-b",activeCells:[[1,0]]},
  ]);
  assert.deepEqual(twoReaders.activeCells,[[0,0],[1,0]]);
  assert.equal(twoReaders.visualDefinitions[0].sectorReferences,2);
  assert.equal(twoReaders.colliderDefinitions[0].sectorReferences,2);
  assert.equal(twoReaders.measured.activePlacementVisualSourceInstances,2);
  assert.equal(twoReaders.measured.authoredVisualTerrainTriangleInstances,4);
  assert.equal(twoReaders.measured.activeColliderSourceInstances,2);
  assert.equal(twoReaders.measured.authoredTerrainTriangleInstances,4);
  assert.equal(projectTransportRouteResourceUnion(receipt,[]).measured.activeVisualDefinitions,0);
  assert.throws(() => projectTransportRouteResourceUnion(receipt,[
    {routeId:"route-a",activeCells:[]},{routeId:"route-a",activeCells:[]},
  ]), /duplicate transport route selection/);
  assert.throws(() => projectTransportRouteResourceUnion(receipt,[
    {routeId:"missing",activeCells:[]},
  ]), /unknown transport route/);

  const conflict = structuredClone(receipt);
  const duplicate = structuredClone(conflict.routes[0]);
  duplicate.id = "route-conflict";
  duplicate.resources.visualDefinitions[0].revisionSha256 = "f".repeat(64);
  delete duplicate.resources.placementPairs;
  conflict.routes.push(duplicate);
  assert.throws(() => projectTransportRouteResourceUnion(conflict,[
    {routeId:"route-a",activeCells:[[0,0]]},
    {routeId:"route-conflict",activeCells:[[0,0]]},
  ]), /conflicting cross-route placement resource pair/);
});

test("route unions count a shared paint triangle once for each active reader", () => {
  const source = world();
  source.authored_layout.objects = [
    base("route-a", {position:[100,2,100]}),
    base("route-b", {position:[120,2,100]}),
  ];
  const specs = ["route-a","route-b"].map(id => ({
    id, label:id, kind:"barrier", requiredRoles:[], match:object => object.id === id,
  }));
  const triangle = [1,0,1, 3,0,1, 2,0,3];
  const receipt = transportDependencyReceipt(source, () => ({white:triangle,yellow:[]}), specs);
  const union = projectTransportRouteResourceUnion(receipt,[
    {routeId:"route-a",activeCells:[[0,0]]},
    {routeId:"route-b",activeCells:[[0,0]]},
  ]);
  const paint = union.visualDefinitions.find(row => row.kind === "generated-road-paint");
  assert.deepEqual(paint.routeIds,["route-a","route-b"]);
  assert.equal(paint.sectorReferences,1);
  assert.equal(paint.triangleReferences,1,
    "one shared immutable batch contributes one triangle reference to the reader");
  assert.deepEqual(paint.readerTriangleReferences,[{cell:[0,0],triangles:1}]);
  assert.equal(union.measured.generatedPaintTriangleReferences,1);
});

test("sector readers retain one shared definition until its final active cell leaves", () => {
  const source = world();
  source.authored_layout.objects = [
    base("test-surface-a", {position:[100,2,100]}),
    base("test-surface-b", {position:[700,2,100]}),
  ];
  const route = transportDependencyReceipt(source,noPaint,[{...spec,requiredRoles:[]}]).routes[0];
  const sharedVisual = route.resources.visualDefinitions.find(resource =>
    resource.placementIds.includes("test-surface-a"));
  assert.deepEqual(sharedVisual.placementIds,["test-surface-a","test-surface-b"]);
  assert.equal(sharedVisual.sectorOwnership.readerCellCount,2);
  assert.deepEqual(sharedVisual.sectorOwnership.readerCells,[
    {cell:[0,0],instanceIds:["test-surface-a"]},
    {cell:[1,0],instanceIds:["test-surface-b"]},
  ]);

  const both = projectTransportResourceReferences(route.resources,[[0,0],[1,0]]);
  const visualBoth = both.visualDefinitions.find(resource =>
    resource.revisionSha256 === sharedVisual.revisionSha256);
  assert.equal(visualBoth.sectorReferences,2);
  assert.deepEqual(visualBoth.instanceIds,["test-surface-a","test-surface-b"]);

  const afterFirstRelease = projectTransportResourceReferences(route.resources,[[1,0]]);
  const visualRetained = afterFirstRelease.visualDefinitions.find(resource =>
    resource.revisionSha256 === sharedVisual.revisionSha256);
  assert.equal(visualRetained.sectorReferences,1,
    "the second reader retains the shared immutable definition");
  assert.deepEqual(visualRetained.instanceIds,["test-surface-b"]);

  const afterFinalRelease = projectTransportResourceReferences(route.resources,[]);
  assert.equal(afterFinalRelease.measured.activeVisualDefinitions,0);
  assert.equal(afterFinalRelease.measured.activeColliderDefinitions,0);
  assert.equal(afterFinalRelease.measured.visualSectorReferences,0);
  assert.throws(() => projectTransportResourceReferences(route.resources,[[0,0],[0,0]]),
    /duplicate active transport cell/);
  assert.throws(() => projectTransportResourceReferences(route.resources,[[0,.5]]),
    /invalid active transport cell/);
});

test("transport handoffs prepare additions before release and retain shared definitions", () => {
  const source = world();
  source.authored_layout.objects = [
    base("test-surface-west", {position:[100,2,100]}),
    base("test-surface-east", {position:[700,2,100]}),
  ];
  const route = transportDependencyReceipt(source,noPaint,[{...spec,requiredRoles:[]}]).routes[0];
  const plan = planTransportResourceTransition(route.resources,[[0,0]],[[1,0]]);
  assert.deepEqual(plan.sequence,
    ["prepare-additions","commit-next-readers","release-retired"]);
  assert.deepEqual(plan.handoffCells,[[0,0],[1,0]]);
  assert.deepEqual(plan.measured.visualDefinitions,{add:0,retain:1,release:0},
    "one immutable definition serves both placement readers");
  assert.deepEqual(plan.measured.colliderDefinitions,{add:0,retain:1,release:0});
  assert.deepEqual(plan.measured.placementPairs,{add:1,retain:0,release:1});
  assert.deepEqual(plan.placementPairs.add[0].nextInstanceIds, ["test-surface-east"]);
  assert.deepEqual(plan.placementPairs.add[0].currentInstanceIds, []);
  assert.deepEqual(plan.placementPairs.release[0].currentInstanceIds, ["test-surface-west"]);
  assert.deepEqual(plan.placementPairs.release[0].nextInstanceIds, []);
  assert.equal(plan.measured.current.activeVisualDefinitions,1);
  assert.equal(plan.measured.handoff.activeVisualDefinitions,1);
  assert.equal(plan.measured.next.activeVisualDefinitions,1);
  assert.deepEqual(plan.visualDefinitions.retain[0].currentInstanceIds,["test-surface-west"]);
  assert.deepEqual(plan.visualDefinitions.retain[0].nextInstanceIds,["test-surface-east"]);
  assert.deepEqual(plan.prepareFailure.sequence,
    ["retain-current-readers","discard-prepared-additions"]);
  assert.deepEqual(plan.prepareFailure.activeCells,[[0,0]]);
  assert.deepEqual(plan.prepareFailure.visualDefinitions.measured,
    {retainCurrent:1,discardPrepared:0,releaseCurrent:0});
  assert.deepEqual(plan.prepareFailure.colliderDefinitions.measured,
    {retainCurrent:1,discardPrepared:0,releaseCurrent:0});
  assert.deepEqual(plan.prepareFailure.placementPairs.measured,
    {retainCurrent:1,discardPrepared:1,releaseCurrent:0});
  assert.deepEqual(plan.prepareFailure.visualDefinitions.retainCurrent[0].instanceIds,
    ["test-surface-west"]);
  assert.deepEqual(plan.prepareFailure.placementPairs.retainCurrent[0].instanceIds,
    ["test-surface-west"]);
  assert.deepEqual(plan.prepareFailure.placementPairs.discardPrepared[0].instanceIds,
    ["test-surface-east"]);
});

test("transport handoffs keep distinct visual and collider revisions paired", () => {
  const source = world();
  source.authored_layout.objects = [
    base("test-surface-west", {position:[100,2,100]}),
    base("test-surface-east", {position:[700,2,100],size:[12,2,8]}),
  ];
  const route = transportDependencyReceipt(source,noPaint,[{...spec,requiredRoles:[]}]).routes[0];
  const plan = planTransportResourceTransition(route.resources,[[0,0]],[[1,0]]);
  assert.deepEqual(plan.measured.visualDefinitions,{add:1,retain:0,release:1});
  assert.deepEqual(plan.measured.colliderDefinitions,{add:1,retain:0,release:1});
  assert.equal(plan.measured.handoff.activeVisualDefinitions,2,
    "the temporary union budgets both revisions before the old reader leaves");
  assert.equal(plan.measured.handoff.activeColliderDefinitions,2);
  assert.notEqual(plan.placementPairs.add[0].id, plan.placementPairs.release[0].id);
  assert.throws(() => planTransportResourceTransition(route.resources,[[0,0],[0,0]],[[1,0]]),
    /duplicate active transport cell/);
});

test("failed transport prepare retains current pairs and discards only additions", () => {
  const source = world();
  source.authored_layout.objects = [
    base("test-surface-west", {position:[100,2,100]}),
    base("test-surface-east", {position:[700,2,100],size:[12,2,8]}),
  ];
  const route = transportDependencyReceipt(source,noPaint,[{...spec,requiredRoles:[]}]).routes[0];
  const plan = planTransportResourceTransition(route.resources,[[0,0]],[[1,0]]);
  assert.deepEqual(plan.prepareFailure.visualDefinitions.measured,
    {retainCurrent:1,discardPrepared:1,releaseCurrent:0});
  assert.deepEqual(plan.prepareFailure.colliderDefinitions.measured,
    {retainCurrent:1,discardPrepared:1,releaseCurrent:0});
  assert.equal(plan.prepareFailure.visualDefinitions.retainCurrent[0].id,
    plan.visualDefinitions.release[0].id);
  assert.equal(plan.prepareFailure.visualDefinitions.discardPrepared[0].id,
    plan.visualDefinitions.add[0].id);
  assert.equal(plan.prepareFailure.placementPairs.measured.releaseCurrent,0);
});

test("successful transport commit activates additions before releasing retired pairs", () => {
  const source = world();
  source.authored_layout.objects = [
    base("test-surface-west", {position:[100,2,100]}),
    base("test-surface-east", {position:[700,2,100],size:[12,2,8]}),
  ];
  const route = transportDependencyReceipt(source,noPaint,[{...spec,requiredRoles:[]}]).routes[0];
  const plan = planTransportResourceTransition(route.resources,[[0,0]],[[1,0]]);
  const success = plan.commitSuccess;
  assert.deepEqual(success.sequence,["commit-next-readers","release-retired"]);
  assert.deepEqual(success.activeCells,[[1,0]]);
  assert.deepEqual(success.visualDefinitions.measured,
    {activatePrepared:1,retainShared:0,releaseRetired:1,resultingActive:1,releaseBeforeCommit:0});
  assert.deepEqual(success.colliderDefinitions.measured,
    {activatePrepared:1,retainShared:0,releaseRetired:1,resultingActive:1,releaseBeforeCommit:0});
  assert.deepEqual(success.placementPairs.measured,
    {activatePrepared:1,retainShared:0,releaseRetired:1,resultingActive:1,releaseBeforeCommit:0});
  assert.equal(success.visualDefinitions.activatePrepared[0].id,
    plan.visualDefinitions.add[0].id);
  assert.equal(success.visualDefinitions.releaseRetired[0].id,
    plan.visualDefinitions.release[0].id);
  assert.equal(success.placementPairs.activatePrepared[0].id,
    plan.placementPairs.add[0].id);
  assert.equal(success.placementPairs.releaseRetired[0].id,
    plan.placementPairs.release[0].id);
  assert.deepEqual(success.placementPairs.activatePrepared[0].instanceIds,
    ["test-surface-east"]);
  assert.deepEqual(success.placementPairs.releaseRetired[0].instanceIds,
    ["test-surface-west"]);
  assert.equal(success.visualDefinitions.measured.resultingActive,
    plan.measured.next.activeVisualDefinitions);
  assert.equal(success.colliderDefinitions.measured.resultingActive,
    plan.measured.next.activeColliderDefinitions);
  assert.equal(success.placementPairs.measured.resultingActive,
    plan.measured.next.activePlacementPairs);
});

test("multiple placements in one sector retain one definition reference and distinct instances", () => {
  const source = world();
  source.authored_layout.objects = [
    base("test-surface-a", {position:[100,2,100]}),
    base("test-surface-b", {position:[200,2,200]}),
  ];
  const route = transportDependencyReceipt(source,noPaint,[{...spec,requiredRoles:[]}]).routes[0];
  const projection = projectTransportResourceReferences(route.resources,[[0,0]]);
  assert.equal(projection.measured.activeVisualDefinitions,1);
  assert.equal(projection.measured.visualSectorReferences,1,
    "one active sector retains one shared immutable definition");
  assert.deepEqual(projection.visualDefinitions[0].instanceIds,
    ["test-surface-a","test-surface-b"], "placements retain separate authored identity");
  assert.equal(projection.measured.activeColliderDefinitions,1);
  assert.equal(projection.measured.colliderSectorReferences,1);
  assert.deepEqual(projection.colliderDefinitions[0].instanceIds,
    ["test-surface-a","test-surface-b"]);
  assert.equal(projection.measured.activeColliderSourceInstances,2);
  assert.equal(projection.measured.activePlacementVisualSourceInstances,2);
  assert.equal(projection.measured.authoredVisualTerrainTriangleInstances,4);
  assert.equal(projection.measured.authoredSolidPartBoxInstances,0);
  assert.equal(projection.measured.authoredTerrainTriangleInstances,4);
  assert.equal(projection.measured.activePlacementPairs,2);
  assert.equal(projection.measured.placementPairSectorReferences,2);
  assert.deepEqual(projection.placementPairs.map(pair => [pair.placementId,pair.sectorReferences]),[
    ["test-surface-a",1],["test-surface-b",1],
  ]);
});

test("one boundary placement contributes both sector readers without duplicating its instance", () => {
  const source = world();
  source.authored_layout.objects = [base("test-surface")];
  const route = transportDependencyReceipt(source,noPaint,[{...spec,requiredRoles:[]}]).routes[0];
  const visual = route.resources.visualDefinitions[0];
  assert.equal(visual.instances,1);
  assert.equal(visual.sectorOwnership.readerCellCount,4);
  assert.deepEqual(visual.sectorOwnership.instances,[{
    instanceId:"test-surface", kind:"authored-placement",
    coverage:{cellSizeM:512,minCell:[0,-1],maxCell:[1,0]},
  }]);
  const projection = projectTransportResourceReferences(route.resources,[[0,-1],[1,-1],[0,0],[1,0]]);
  assert.equal(projection.visualDefinitions[0].sectorReferences,4);
  assert.deepEqual(projection.visualDefinitions[0].instanceIds,["test-surface"]);
  assert.equal(projection.colliderDefinitions[0].sectorReferences,4);
  assert.deepEqual(projection.colliderDefinitions[0].instanceIds,["test-surface"]);
  assert.equal(projection.measured.activeColliderSourceInstances,1,
    "four reader references retain one authored collision source instance");
  assert.equal(projection.measured.activePlacementVisualSourceInstances,1,
    "four reader references retain one authored visual source instance");
  assert.equal(projection.measured.authoredSolidPartBoxInstances,0);
  assert.equal(projection.measured.authoredTerrainTriangleInstances,2);
  assert.equal(projection.measured.activePlacementPairs,1);
  assert.equal(projection.measured.placementPairSectorReferences,4);
  const singleReader = projectTransportResourceReferences(route.resources, [[0,0]]);
  assert.equal(singleReader.placementPairs[0].pairRevisionSha256, projection.placementPairs[0].pairRevisionSha256);
  assert.equal(singleReader.placementPairs[0].sectorReferences,1);
  assert.equal(singleReader.measured.activeColliderSourceInstances,1);
  assert.equal(singleReader.measured.authoredTerrainTriangleInstances,2);
  assert.equal(projectTransportResourceReferences(route.resources, []).measured.activePlacementPairs,0);
});

test("legacy collider ownership remains readable without fabricating source complexity", () => {
  const resources = transportDependencyReceipt(world(),noPaint,[spec]).routes[0].resources;
  for (const definition of resources.colliderDefinitions) delete definition.authoredCollisionPerInstance;
  const projection = projectTransportResourceReferences(resources,[[0,0]]);
  assert.equal(projection.measured.activeColliderSourceInstances,3);
  assert.equal(projection.measured.authoredSolidPartBoxInstances,null);
  assert.equal(projection.measured.authoredTerrainTriangleInstances,null);
});

test("visual source workload retains pass-through parts without treating them as collision", () => {
  const source = world();
  source.authored_layout.objects = [base("test-mixed", {terrain:undefined, parts:[
    {shape:"box",position:[0,.5,0],size:[1,1,1]},
    {shape:"box",position:[0,1.5,0],size:[1,1,1],solid:false},
  ]})];
  const route = transportDependencyReceipt(source,noPaint,[{...spec,requiredRoles:[]}]).routes[0];
  const projection = projectTransportResourceReferences(route.resources,[[0,0]]);
  assert.deepEqual(projection.visualDefinitions[0].authoredVisualPerInstance,
    {partBoxes:2,passThroughPartBoxes:1,terrainTriangles:0});
  assert.deepEqual(projection.colliderDefinitions[0].authoredCollisionPerInstance,
    {solidPartBoxes:1,terrainTriangles:0});
  assert.equal(projection.measured.activePlacementVisualSourceInstances,1);
  assert.equal(projection.measured.authoredVisualPartBoxInstances,2);
  assert.equal(projection.measured.authoredPassThroughPartBoxInstances,1);
  assert.equal(projection.measured.authoredVisualTerrainTriangleInstances,0);
  assert.equal(projection.measured.activeColliderSourceInstances,1);
  assert.equal(projection.measured.authoredSolidPartBoxInstances,1);
});

test("pass-through box counts honor placement collision even for shared visual definitions", () => {
  const source = world();
  const panel = base("test-panel", {terrain:undefined, parts:[
    {shape:"box",position:[0,.5,0],size:[1,1,1]},
    {shape:"box",position:[0,1.5,0],size:[1,1,1],solid:false},
  ]});
  source.authored_layout.objects = [panel,{...panel,id:"test-visual-panel",solid:false}];
  const receipt = transportDependencyReceipt(source,noPaint,[{...spec,requiredRoles:[]}]);
  const activeCells = [[0,-1],[1,-1]];
  const route = receipt.routes[0];
  for (const projection of [projectTransportResourceReferences(route.resources,activeCells),
    projectTransportRouteResourceUnion(receipt,[{routeId:route.id,activeCells}])]) {
    assert.equal(projection.measured.activeVisualDefinitions,1);
    assert.equal(projection.measured.authoredVisualPartBoxInstances,4);
    assert.equal(projection.measured.authoredSolidPartBoxInstances,1);
    assert.equal(projection.measured.authoredPassThroughPartBoxInstances,3);
  }
});

test("legacy visual ownership remains readable without fabricating source complexity", () => {
  const resources = transportDependencyReceipt(world(),noPaint,[spec]).routes[0].resources;
  for (const definition of resources.visualDefinitions) delete definition.authoredVisualPerInstance;
  const projection = projectTransportResourceReferences(resources,[[0,0]]);
  assert.equal(projection.measured.activePlacementVisualSourceInstances,4);
  assert.equal(projection.measured.authoredVisualPartBoxInstances,null);
  assert.equal(projection.measured.authoredPassThroughPartBoxInstances,null);
  assert.equal(projection.measured.authoredVisualTerrainTriangleInstances,null);
  const invalid = transportDependencyReceipt(world(),noPaint,[spec]).routes[0].resources;
  const measured = invalid.visualDefinitions.find(definition =>
    definition.kind === "placement-definition");
  measured.authoredVisualPerInstance.passThroughPartBoxes =
    measured.authoredVisualPerInstance.partBoxes + 1;
  assert.throws(() => projectTransportResourceReferences(invalid,[[0,0]]),
    /invalid authored visual source workload/);
});

test("invalid identity and overlapping receipts fail closed while missing roles remain actionable", () => {
  const duplicate = world();
  duplicate.authored_layout.objects.push(structuredClone(duplicate.authored_layout.objects[0]));
  assert.throws(()=>transportDependencyReceipt(duplicate,noPaint,[spec]),/duplicate or invalid/);
  const incomplete = transportDependencyReceipt(world(),noPaint,[{...spec,requiredRoles:["portal"]}]);
  assert.equal(incomplete.complete,false);
  assert.deepEqual(incomplete.unresolvedDependencies,[{routeId:"test-route",role:"portal"}]);
  assert.throws(()=>transportDependencyReceipt(world(),noPaint,[spec,{...spec,id:"overlap"}]),/more than one receipt/);
});


test("generated stripes count as visual dependencies and leave the collision revision stable", () => {
  const source = world();
  source.authored_layout.objects = source.authored_layout.objects.filter(o => o.piece !== "road-markings");
  const baseline = transportDependencyReceipt(source, noPaint, [spec]).routes[0];
  const painted = transportDependencyReceipt(source, () => ({white:[0,0,0, 1,0,0, 1,0,1], yellow:[]}), [spec]).routes[0];
  assert.deepEqual(baseline.missingRoles, ["markings"]);
  assert.deepEqual(painted.missingRoles, []);
  assert.deepEqual(painted.paint.explicitPlacementIds, []);
  assert.equal(painted.paint.generated.white.triangles, 1);
  assert.equal(painted.resources.visualDefinitions.filter(resource =>
    resource.kind === "generated-road-paint").length,1);
  const paintResource = painted.resources.visualDefinitions.find(resource =>
    resource.kind === "generated-road-paint");
  assert.deepEqual(paintResource.sectorOwnership.readerCells,[
    {cell:[0,0],instanceIds:["generated-paint:white"],triangleReferences:1},
  ]);
  const paintProjection = projectTransportResourceReferences(painted.resources,[[0,0]]);
  const baselineProjection = projectTransportResourceReferences(baseline.resources,[[0,0]]);
  const projectedPaint = paintProjection.visualDefinitions.find(resource =>
    resource.revisionSha256 === paintResource.revisionSha256);
  assert.equal(projectedPaint.sectorReferences,1);
  assert.equal(projectedPaint.triangleReferences,1);
  assert.equal(paintProjection.measured.generatedPaintTriangleReferences,1);
  assert.equal(paintProjection.measured.activePlacementVisualSourceInstances,
    baselineProjection.measured.activePlacementVisualSourceInstances,
    "generated paint stays separate from authored placement source workload");
  assert.equal(paintProjection.measured.authoredVisualTerrainTriangleInstances,
    baselineProjection.measured.authoredVisualTerrainTriangleInstances);
  assert.equal(painted.resources.measured.visualInstances,baseline.resources.measured.visualInstances+1);
  assert.equal(painted.resources.measured.generatedPaintInstances,1);
  assert.notEqual(painted.visualRevisionSha256, baseline.visualRevisionSha256);
  assert.equal(painted.colliderRevisionSha256, baseline.colliderRevisionSha256);
  assert.throws(() => transportDependencyReceipt(source, () => ({white:[1],yellow:[]}), [spec]), /triangles/);
});

test("the card uses bounded static markup and includes parts outside the nominal cell", () => {
  const source = world();
  const pier = source.authored_layout.objects.at(-1);
  pier.color = '"><script>';
  pier.parts[0].position = [66, .5, 0];
  const route = transportDependencyReceipt(source, noPaint, [spec]).routes[0];
  assert.equal(route.coverage.maxCell[0], 2);
  assert.match(route.discoveryCard.thumbnailSvg, /^<svg /);
  assert.doesNotMatch(route.discoveryCard.thumbnailSvg, /script|href|image/i);
});

test("static cards resolve exactly one trusted detail definition on demand", () => {
  const source = world(), original = structuredClone(source);
  const receipt = transportDependencyReceipt(source, noPaint, [spec]);
  const card = receipt.routes[0].discoveryCard;
  assert.equal(JSON.stringify(card).includes("definition"), false,
    "discovery stays on the bounded static card contract");
  const detail = transportDependencyDetail(source, receipt, spec.id);
  assert.equal(detail.routeId, spec.id);
  assert.equal(detail.placementId, card.detailTargetId);
  assert.equal(detail.role, "surface");
  assert.equal(detail.source, "committed-metadata-only");
  assert.equal(detail.visual.sharedInstances, 1,
    "the selected surface stays distinct from the vertical parapet definition");
  assert.equal(detail.collider.sharedInstances, 1);
  assert.equal(detail.visual.sectorOwnership.readerCellCount,4);
  assert.equal(detail.collider.sectorOwnership.readerCellCount,4);
  assert.match(detail.resourcePairSha256,/^[0-9a-f]{64}$/);
  const pair = receipt.routes[0].resources.placementPairs.find(entry =>
    entry.placementId === detail.placementId);
  assert.equal(detail.resourcePairSha256,pair.pairRevisionSha256);
  assert.equal(JSON.stringify(detail).includes(".glb"), false);
  assert.deepEqual(source, original);

  const markings = transportDependencyDetail(source, receipt, spec.id, "test-mark");
  assert.equal(markings.role, "markings");
  assert.equal(markings.collider, null,
    "visual-only paint cannot fabricate a native collider definition");
  const markingPair = receipt.routes[0].resources.placementPairs.find(entry =>
    entry.placementId === markings.placementId);
  assert.equal(markingPair.colliderRevisionSha256,null);
  assert.equal(markings.resourcePairSha256,markingPair.pairRevisionSha256);
  assert.throws(() => transportDependencyDetail(source, receipt, spec.id, "foreign-placement"),
    /outside transport route/);
  assert.throws(() => transportDependencyDetail(source, receipt, "unknown-route"),
    /unknown transport route/);
});

test("the transport discovery index stays static and binds one on-demand detail pair", () => {
  const source = world(), original = structuredClone(source);
  const receipt = transportDependencyReceipt(source, noPaint, [spec]);
  const index = transportDependencyDiscoveryIndex(receipt);
  assert.equal(index.schema, "avensky-transport-discovery-index-v1");
  assert.equal(index.source, "committed-metadata-only");
  assert.equal(index.cards.length, 1);
  assert.equal(index.measured.cards, 1);
  assert.equal(index.measured.uniqueVisualDefinitions, 4);
  assert.equal(index.measured.routeVisualDefinitionReferences, 4);
  assert.equal(index.measured.uniqueColliderDefinitions, 3);
  assert.equal(index.measured.routeColliderDefinitionReferences, 3);
  const card = index.cards[0];
  assert.equal(card.routeId, spec.id);
  assert.equal(card.routeRevisionPairSha256, receipt.routes[0].revisionPairSha256);
  assert.match(card.cardRevisionSha256, /^[0-9a-f]{64}$/);
  assert.match(index.indexRevisionSha256, /^[0-9a-f]{64}$/);
  assert.equal(card.readiness.complete, true);
  assert.deepEqual(card.readiness.missingRoles, []);
  assert.deepEqual(card.resourceSummary, {
    uniqueVisualDefinitions:4, visualInstances:4,
    uniqueColliderDefinitions:3, colliderInstances:3, placementPairInstances:4,
  });
  const pair = receipt.routes[0].resources.placementPairs.find(entry =>
    entry.placementId === card.detailRequest.placementId);
  assert.equal(card.detailRequest.resourcePairSha256, pair.pairRevisionSha256);
  const serialized = JSON.stringify(index);
  assert.equal(serialized.includes('"visualDefinitions":'), false,
    "discovery index must not include detailed resource definitions");
  assert.equal(serialized.includes('"colliderDefinitions":'), false,
    "discovery index must not include detailed collider definitions");
  assert.equal(serialized.includes("sectorOwnership"), false,
    "discovery index must not include reader ownership payloads");
  assert.equal(serialized.includes(".glb"), false);
  assert.deepEqual(source, original);
});

test("the transport discovery index rejects stale or unsafe route cards", () => {
  const receipt = transportDependencyReceipt(world(), noPaint, [spec]);
  assert.throws(() => transportDependencyDiscoveryIndex(receipt, [spec.id, spec.id]),
    /duplicate transport discovery route/);
  assert.throws(() => transportDependencyDiscoveryIndex(receipt, ["missing-route"]),
    /unknown transport route/);

  const target = structuredClone(receipt);
  target.routes[0].discoveryCard.detailTargetId = "foreign-placement";
  assert.throws(() => transportDependencyDiscoveryIndex(target), /detail target outside route/);

  const unsafe = structuredClone(receipt);
  unsafe.routes[0].discoveryCard.thumbnailSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 56"><image href="private.glb"/></svg>';
  assert.throws(() => transportDependencyDiscoveryIndex(unsafe), /unsafe transport card thumbnail/);

  const stale = structuredClone(receipt);
  stale.routes[0].revisionPairSha256 = "0".repeat(64);
  assert.throws(() => transportDependencyDiscoveryIndex(stale), /route revision pair mismatch/);
});

test("static discovery handoff retains the only selected detail when its pair is unchanged", () => {
  const source = world();
  const current = transportDependencyDiscoveryIndex(transportDependencyReceipt(source,noPaint,[spec]));
  const candidateSource = structuredClone(source);
  candidateSource.authored_layout.objects.find(object => object.id === "test-pier").color = "#112233";
  const next = transportDependencyDiscoveryIndex(
    transportDependencyReceipt(candidateSource,noPaint,[spec]));
  const plan = planTransportDiscoveryTransition(current,next,spec.id);
  assert.deepEqual(plan.sequence,
    ["prepare-static-cards","commit-index","release-retired-cards"]);
  assert.deepEqual(plan.measured,
    {currentCards:1,nextCards:1,add:0,update:1,reuse:0,remove:0,selectedDetailRequests:1});
  assert.equal(plan.routes[0].state,"update");
  assert.equal(plan.detail.disposition,"retain",
    "a changed pier card does not replace the selected surface pair");
  assert.deepEqual(plan.detail.current,plan.detail.next);
  assert.equal(JSON.stringify(plan).includes("visualDefinitions"),false);
  assert.equal(JSON.stringify(plan).includes("sectorOwnership"),false);
});

test("discovery handoff reloads a changed selected pair and releases a removed selection", () => {
  const source = world();
  const current = transportDependencyDiscoveryIndex(transportDependencyReceipt(source,noPaint,[spec]));
  const changed = structuredClone(source);
  changed.authored_layout.objects.find(object => object.id === "test-surface").size[0] += 1;
  const next = transportDependencyDiscoveryIndex(transportDependencyReceipt(changed,noPaint,[spec]));
  const reload = planTransportDiscoveryTransition(current,next,spec.id);
  assert.equal(reload.detail.disposition,"reload-after-commit");
  assert.notEqual(reload.detail.current.resourcePairSha256,reload.detail.next.resourcePairSha256);
  const empty = transportDependencyDiscoveryIndex(transportDependencyReceipt(source,noPaint,[spec]),[]);
  const release = planTransportDiscoveryTransition(current,empty,spec.id);
  assert.equal(release.routes[0].state,"remove");
  assert.equal(release.detail.disposition,"release-after-commit");
  assert.equal(release.detail.next,null);
});

test("discovery handoff rejects stale index and card revisions", () => {
  const index = transportDependencyDiscoveryIndex(transportDependencyReceipt(world(),noPaint,[spec]));
  const staleIndex = structuredClone(index);
  staleIndex.indexRevisionSha256 = "0".repeat(64);
  assert.throws(() => planTransportDiscoveryTransition(index,staleIndex),
    /next discovery index revision mismatch/);
  const staleCard = structuredClone(index);
  staleCard.cards[0].cardRevisionSha256 = "0".repeat(64);
  assert.throws(() => planTransportDiscoveryTransition(index,staleCard),
    /next discovery card revision mismatch/);
  assert.throws(() => planTransportDiscoveryTransition(index,index,"unknown-route"),
    /selected detail route/);
});

test("legacy receipts project identical pairs and detail rejects a damaged pair digest", () => {
  const source = world();
  const receipt = transportDependencyReceipt(source, noPaint, [spec]);
  const resources = receipt.routes[0].resources;
  const cells = [[0,0], [1,0]];
  const projection = projectTransportResourceReferences(resources, cells);
  const detail = transportDependencyDetail(source, receipt, spec.id, "test-parapet");
  const legacy = structuredClone(receipt);
  delete legacy.routes[0].resources.placementPairs;
  assert.deepEqual(projectTransportResourceReferences(legacy.routes[0].resources, cells), projection);
  const handoff = planTransportResourceTransition(resources, cells, [[1,0]]);
  assert.deepEqual(planTransportResourceTransition(legacy.routes[0].resources, cells, [[1,0]]), handoff);
  assert.deepEqual(transportDependencyDetail(source, legacy, spec.id, "test-parapet"), detail);
  resources.placementPairs.find(pair => pair.placementId === "test-parapet").pairRevisionSha256 = "0".repeat(64);
  assert.throws(() => planTransportResourceTransition(resources, cells, [[1,0]]),
    /placement pairs disagree with resource definitions/);
  assert.throws(() => transportDependencyDetail(source, receipt, spec.id, "test-parapet"),
    /resource pair digest mismatch/);
  assert.throws(() => projectTransportResourceReferences(resources, cells),
    /placement pairs disagree with resource definitions/);
});

test("resource pairing rejects duplicate, orphaned and inconsistent placement claims", () => {
  const route = transportDependencyReceipt(world(), noPaint, [spec]).routes[0];
  const cells = [[0,0], [1,0]];

  const duplicate = structuredClone(route.resources);
  duplicate.colliderDefinitions.push(structuredClone(duplicate.colliderDefinitions[0]));
  assert.throws(() => projectTransportResourceReferences(duplicate, cells),
    /duplicate collider placement resource claim/);

  const orphan = structuredClone(route.resources);
  const claimed = orphan.colliderDefinitions[0].placementIds[0];
  orphan.visualDefinitions = orphan.visualDefinitions.filter(definition =>
    !definition.placementIds.includes(claimed));
  assert.throws(() => projectTransportResourceReferences(orphan, cells),
    /collider placement has no visual resource/);

  const inconsistent = structuredClone(route.resources);
  inconsistent.colliderDefinitions[0].placementIds.pop();
  assert.throws(() => projectTransportResourceReferences(inconsistent, cells),
    /instance count disagrees with placement identities/);
});

test("selected boundary support covers its crossed cells independently of a distant pier", () => {
  const source = world();
  source.authored_layout.objects.at(-1).position = [2048, 0, -1024];
  const receipt = transportDependencyReceipt(source, noPaint, [spec]);
  const selected = transportDependencyDetail(source, receipt, spec.id, "test-surface");
  assert.deepEqual(selected.coverage, {cellSizeM:512, minCell:[0,-1], maxCell:[1,0]});
  assert.deepEqual(receipt.routes[0].coverage, {cellSizeM:512, minCell:[0,-3], maxCell:[4,0]});
});

test("a route absent at an older revision has no fabricated card or dependency pair", () => {
  const empty = world();
  empty.authored_layout.objects = [];
  const report = transportDependencyReceipt(empty, noPaint, [spec]);
  assert.equal(report.complete, false);
  assert.deepEqual(report.missingAssemblies, ["test-route"]);
  assert.deepEqual(report.routes, []);
});

test("each barrier requires enabled collision even beside a supported parapet", () => {
  const source = world();
  const box = {shape:"box",position:[0,.5,0],size:[1,1,1]};
  const barrier = base("test-barrier-box",{terrain:undefined,parts:[box]});
  source.authored_layout.objects.push(barrier);
  const audit = () => transportDependencyReceipt(source,noPaint,[spec]);
  const control = audit();
  assert.equal(control.complete,true);
  assert.deepEqual(control.routes[0].unsupportedBarrierIds,[]);
  for (const [solid,parts] of [[false,[box]], [true,[]], [true,[{...box,solid:false}]]]) {
    Object.assign(barrier,{solid,parts});
    const candidate = audit();
    assert.equal(candidate.complete,false);
    assert.deepEqual(candidate.unresolvedDependencies,[
      {routeId:spec.id,role:"barrier-collision",placementId:barrier.id},
    ]);
    const change = compareTransportDependencyReceipts(control,candidate);
    assert.equal(change.compatible,false);
    assert.ok(change.routes[0].changed.includes("unsupportedBarrierIds"));
  }
});

test("each terrain barrier row keeps a positive vertical collision profile", () => {
  const source = world();
  const barrier = source.authored_layout.objects.find(object => object.id === "test-parapet");
  const control = transportDependencyReceipt(source,noPaint,[spec]);
  assert.equal(control.complete,true);
  assert.deepEqual(control.routes[0].unsupportedBarrierProfiles,[]);
  assert.deepEqual(control.routes[0].barrierProfiles,[{
    placementId:barrier.id, collisionEnabled:true, verticalCollision:true,
    kind:"terrain-strip", rows:2, collisionTriangles:2, minHeightM:2, maxSegmentM:8,
  }]);

  barrier.terrain.points[1][1] = 0;
  const collapsed = transportDependencyReceipt(source,noPaint,[spec]);
  assert.equal(collapsed.complete,false);
  assert.deepEqual(collapsed.routes[0].unsupportedBarrierIds,[],
    "enabled metadata alone cannot prove a barrier blocks side contact");
  assert.deepEqual(collapsed.routes[0].unsupportedBarrierProfiles,[barrier.id]);
  assert.deepEqual(collapsed.unresolvedDependencies,[{
    routeId:spec.id, role:"barrier-vertical-profile", placementId:barrier.id,
  }, {routeId:spec.id, role:"barrier-terrain", placementId:barrier.id, reason:"Collapsed terrain triangle"}]);
  const change = compareTransportDependencyReceipts(control,collapsed);
  assert.equal(change.compatible,false);
  assert.ok(change.routes[0].changed.includes("unsupportedBarrierProfiles"));
});

test("positive-height parapet rows cannot mask a collapsed terrain face", () => {
  const source = world();
  const barrier = source.authored_layout.objects.find(o => o.id === "test-parapet");
  const control = transportDependencyReceipt(source, noPaint, [spec]);
  // Duplicate one endpoint across rows. Both rows retain their height;
  // the shared grid diagonal now emits one zero-area collision triangle.
  barrier.terrain.points[2] = [...barrier.terrain.points[0]];
  const broken = transportDependencyReceipt(source, noPaint, [spec]);
  assert.equal(broken.routes[0].barrierProfiles[0].minHeightM, 2);
  assert.equal(broken.complete, false);
  assert.deepEqual(broken.routes[0].invalidBarrierTerrain, [{
    placementId:barrier.id, reason:"Collapsed terrain triangle",
  }]);
  assert.ok(compareTransportDependencyReceipts(control, broken).routes[0].changed.includes("invalidBarrierTerrain"));
});

test("each deck support requires enabled collision even beside a supported pier", () => {
  const source = world();
  const box = {shape:"box",position:[0,.5,0],size:[1,1,1]};
  const support = base("test-bent-2",{terrain:undefined,parts:[box]});
  source.authored_layout.objects.push(support);
  const audit = () => transportDependencyReceipt(source,noPaint,[spec]);
  const control = audit();
  assert.equal(control.complete,true);
  assert.deepEqual(control.routes[0].unsupportedSupportIds,[]);
  for (const [solid,parts] of [[false,[box]], [true,[]], [true,[{...box,solid:false}]]]) {
    Object.assign(support,{solid,parts});
    const candidate = audit();
    assert.equal(candidate.complete,false);
    assert.deepEqual(candidate.unresolvedDependencies,[
      {routeId:spec.id,role:"support-collision",placementId:support.id},
    ]);
    const change = compareTransportDependencyReceipts(control,candidate);
    assert.equal(change.compatible,false);
    assert.ok(change.routes[0].changed.includes("unsupportedSupportIds"));
  }
});

test("each tunnel portal and lining requires its own enabled collision definition", () => {
  const source = world();
  const portal = base("test-face-0",{piece:"tunnel-lining"});
  const lining = base("test-lining",{piece:"tunnel-lining"});
  source.authored_layout.objects.push(portal,lining);
  const audit = () => transportDependencyReceipt(source,noPaint,[spec]);
  const control = audit();
  assert.equal(control.complete,true);
  assert.deepEqual(control.routes[0].unsupportedPortalIds,[]);
  assert.deepEqual(control.routes[0].unsupportedLiningIds,[]);
  for (const [item,role,field] of [
    [portal,"portal","unsupportedPortalIds"], [lining,"lining","unsupportedLiningIds"],
  ]) {
    const terrain = item.terrain;
    item.terrain = undefined;
    item.parts = [];
    const candidate = audit();
    assert.equal(candidate.complete,false);
    assert.deepEqual(candidate.unresolvedDependencies,[
      {routeId:spec.id,role:role+"-collision",placementId:item.id},
    ]);
    const change = compareTransportDependencyReceipts(control,candidate);
    assert.equal(change.compatible,false);
    assert.ok(change.routes[0].changed.includes(field));
    item.terrain = terrain;
  }
});

test("each bridge deck and its landing require their own enabled collision", () => {
  const source = world();
  const objects = source.authored_layout.objects;
  const deck = objects[0];
  const apron = base("coronado-village-apron");
  objects.push(base("test-second-deck"), apron);
  const audit = () => transportDependencyReceipt(source, noPaint, [
    {...spec, match:() => true, requiredRoles:[...spec.requiredRoles, "landing"]},
  ]);
  const control = audit();
  assert.equal(control.complete, true);
  for (const [item, kind] of [[deck, "surface"], [apron, "landing"]]) {
    item.solid = false;
    const candidate = audit();
    assert.equal(candidate.complete, false);
    assert.deepEqual(candidate.unresolvedDependencies, [
      {routeId:spec.id, role:kind + "-collision", placementId:item.id},
    ]);
    assert.equal(candidate.routes[0].visualRevisionSha256, control.routes[0].visualRevisionSha256);
    assert.equal(compareTransportDependencyReceipts(control, candidate).compatible, false);
    item.solid = true;
  }
  apron.terrain = undefined;
  apron.parts = [{shape:"box", solid:false, size:[1,1,1], position:[0,0,0]}];
  const emptyLanding = audit();
  assert.equal(emptyLanding.complete, false);
  assert.equal(transportDependencyDetail(source, emptyLanding, spec.id, apron.id).collider, null);
});

test("the comparator ignores unrelated map revisions when every transport dependency stays stable", () => {
  const receipt = transportDependencyReceipt(world(), noPaint, [spec]);
  const control = {...receipt,revision:"1".repeat(40),mapSha256:"a".repeat(64)};
  const candidate = {...structuredClone(receipt),revision:"2".repeat(40),mapSha256:"b".repeat(64)};
  const comparison = compareTransportDependencyReceipts(control,candidate);
  assert.equal(comparison.compatible,true);
  assert.equal(comparison.wholeMapRevisionChanged,true);
  assert.equal(comparison.transportReceiptChanged,false);
  assert.deepEqual(comparison.changedRouteIds,[]);
  assert.deepEqual(comparison.routes.map(route => [route.id,route.status]),[["test-route","stable"]]);
});

test("the comparator identifies visual and collider changes without collapsing their evidence", () => {
  const original = transportDependencyReceipt(world(), noPaint, [spec]);
  const visualWorld = world();
  visualWorld.authored_layout.objects[1].color = "#ffffff";
  const visual = compareTransportDependencyReceipts(original,
    transportDependencyReceipt(visualWorld,noPaint,[spec]));
  assert.equal(visual.compatible,false);
  assert.ok(visual.routes[0].changed.includes("visual"));
  assert.ok(visual.routes[0].changed.includes("discoveryCard"));
  assert.ok(!visual.routes[0].changed.includes("collider"));

  const collisionWorld = world();
  collisionWorld.authored_layout.objects[2].solid = false;
  const collision = compareTransportDependencyReceipts(original,
    transportDependencyReceipt(collisionWorld,noPaint,[spec]));
  assert.ok(collision.routes[0].changed.includes("collider"));
  assert.ok(collision.routes[0].changed.includes("pair"));
  assert.ok(!collision.routes[0].changed.includes("visual"));
});

test("receiver overlay binds support IDs and revisions without editing the source", () => {
  const source = world();
  const before = structuredClone(source);
  const support = source.authored_layout.objects[0];
  const replacement = {...support, color:"#ff0000"};
  const release = {mapId:source.map_id, releaseId:"receiver", sourceRevision:"a".repeat(40),
    collisionSha256:"b".repeat(64), navigationSha256:"c".repeat(64),
    supports:[{id:support.id, recordSha256:hash(support)}]};
  const fit = {releaseId:"receiver", candidateId:"receiver-fit", revision:release.sourceRevision,
    collisionSha256:release.collisionSha256, navigationSha256:release.navigationSha256,
    replacements:[replacement], candidateSha256:hash([replacement]),
    navigationReplacements:[], navigationCandidateSha256:hash([])};
  const compare = patch => compareReceiverAssets(source, noPaint, release, {...fit,...patch});
  const report = compare({});
  assert.deepEqual(source,before);
  assert.equal(report.comparison.wholeMapRevisionChanged,true);
  assert.deepEqual(report.comparison.changedRouteIds,["receiver"]);
  assert.notEqual(report.control.visualRevisionSha256,report.candidate.visualRevisionSha256);
  assert.equal(report.control.colliderRevisionSha256,report.candidate.colliderRevisionSha256);
  assert.throws(() => compare({candidateSha256:hash([])}), /replacement digest/);
  assert.throws(() => compare({navigationReplacements:[{}]}), /navigation replacement digest/);
  for (const [rows,message] of [[[replacement,replacement],/unique replacements/],
    [[{...replacement,id:"other"}],/outside release/]]) {
    assert.throws(() => compare({replacements:rows,candidateSha256:hash(rows)}),message);
  }
  release.supports[0].recordSha256 = hash(null);
  assert.throws(() => compare({}),/support record digest/);
});

test("profiled lanes share the fitted support resources and retain the road owner's gate", () => {
  const source = world(), support = source.authored_layout.objects[0];
  const candidate = transportDependencyReceipt(source, noPaint, [spec]).routes[0];
  const lane = {road:support.id}, sourceLane = {laneIndex:7,lane};
  const fit = {releaseId:"fixture", revision:"a".repeat(40), collisionSha256:"b".repeat(64),
    navigationSha256:"c".repeat(64), replacements:[support], navigationReplacements:[sourceLane]};
  const receipt = {candidate,candidateSha256:hash([support])};
  const overlay = {replaceLanes:[sourceLane],appendLanes:[lane,lane],appendJunctions:[]};
  const read = (patch={}, view=overlay) => profiledLaneAssets(receipt,fit,{
    revision:fit.revision, releaseId:fit.releaseId, collisionSha256:fit.collisionSha256,
    navigationSha256:fit.navigationSha256, collisionReplacementsSha256:receipt.candidateSha256,
    navigationOverlaySha256:hash(view), overlay:view, status:"blocked-successor-height-review", ...patch,
  });
  const result = read();
  assert.equal(result.roadOwnerStatus,"blocked-successor-height-review");
  assert.deepEqual(result.supports,[{road:support.id, sourceLanes:[7], appendedSegments:2,
    visualSha256:candidate.resources.visualDefinitions.find(r=>r.placementIds.includes(support.id)).revisionSha256,
    colliderSha256:candidate.resources.colliderDefinitions.find(r=>r.placementIds.includes(support.id)).revisionSha256}]);
  assert.throws(()=>read({collisionReplacementsSha256:hash(null)}), /profile collision overlay/);
  assert.throws(()=>read({navigationOverlaySha256:hash(null)}), /profile navigation overlay/);
  assert.throws(()=>read({}, {...overlay,replaceLanes:[]}), /missing fitted source lanes/);
  assert.throws(()=>read({}, {...overlay,replaceLanes:[sourceLane,sourceLane]}), /membership/);
  assert.throws(()=>read({}, {...overlay,appendLanes:[{road:"foreign"}]}), /missing fitted lane support/);
  support.solid=false;
  assert.throws(()=>read(), /missing fitted lane support/);
});

test("a large paint batch spanning disconnected road sectors retains only its two readers", () => {
  const white = [];
  for (let i = 0; i < 65536; i++) {
    const x = (i % 256) + (i % 2 ? 2048 : -512), z = Math.floor(i / 256);
    white.push(x,0,z, x+.5,0,z, x,0,z+.5);
  }
  const route = transportDependencyReceipt(world(), () => ({white, yellow:[]}), [spec]).routes[0];
  const paint = route.resources.visualDefinitions.find(row => row.kind === "generated-road-paint");
  assert.equal(route.paint.generated.white.triangles, 65536);
  assert.equal(paint.instances, 1);
  assert.deepEqual(paint.sectorOwnership.instances[0].coverage,
    {cellSizeM:512, minCell:[-1,0], maxCell:[4,0]});
  assert.deepEqual(paint.sectorOwnership.readerCells, [
    {cell:[-1,0],instanceIds:["generated-paint:white"],triangleReferences:32768},
    {cell:[4,0],instanceIds:["generated-paint:white"],triangleReferences:32768},
  ]);
  const one = projectTransportResourceReferences(route.resources,[[-1,0]]);
  assert.equal(one.measured.generatedPaintTriangleReferences,32768);
  assert.deepEqual(one.visualDefinitions.find(row => row.kind === "generated-road-paint")
    .readerTriangleReferences,[{cell:[-1,0],triangles:32768}]);
});

test("generated paint keeps its own readers through a boundary handoff", () => {
  const paint = () => ({white:[511,0,1, 513,0,1, 513,0,2], yellow:[]});
  const {resources} = transportDependencyReceipt(world(), paint, [spec]).routes[0];
  const marking = resources.visualDefinitions.find(row => row.kind === "generated-road-paint");
  const retained = cells => projectTransportResourceReferences(resources, cells)
    .visualDefinitions.find(row => row.revisionSha256 === marking.revisionSha256);
  for (const cells of [[[0,0],[1,0]], [[1,0]], []]) {
    const reference = retained(cells);
    assert.deepEqual(reference.readerCells, cells);
    assert.deepEqual(reference.instanceIds, cells.length ? ["generated-paint:white"] : []);
    assert.equal(reference.triangleReferences,cells.length);
  }
  for (const [patch, error] of [
    [{instances:2}, /one generated paint batch/],
    [{placementIds:["test-surface"]}, /cannot claim a placement/],
    [{kind:"unrecognized"}, /unsupported visual resource kind/],
  ]) {
    const invalid = structuredClone(resources);
    Object.assign(invalid.visualDefinitions.find(row => row.kind === marking.kind), patch);
    assert.throws(() => projectTransportResourceReferences(invalid, [[1,0]]), error);
  }
  marking.sectorOwnership.readerCells.pop();
  marking.sectorOwnership.readerCellCount--;
  assert.throws(() => retained([[1,0]]), /sector ownership disagrees/);
});

test("selected bridge detail rejects stale sector ownership after a placement moves", () => {
  const source = world();
  const receipt = transportDependencyReceipt(source, noPaint, [spec]);
  const target = source.authored_layout.objects.find(object => object.id === "test-surface");
  const before = transportDependencyDetail(source, receipt, spec.id, target.id);
  target.position[0] += 1024;
  for (const legacy of [false, true]) {
    const stale = structuredClone(receipt);
    if (legacy) delete stale.routes[0].resources.placementPairs;
    assert.throws(() => transportDependencyDetail(source, stale, spec.id, target.id),
      /selected placement coverage disagrees/);
  }
  const refreshed = transportDependencyReceipt(source, noPaint, [spec]);
  const after = transportDependencyDetail(source, refreshed, spec.id, target.id);
  assert.equal(after.resourcePairSha256, before.resourcePairSha256);
  assert.notDeepEqual(after.coverage, before.coverage);
  const pair = refreshed.routes[0].resources.placementPairs.find(row => row.placementId === target.id);
  pair.coverage = before.coverage;
  assert.throws(() => transportDependencyDetail(source, refreshed, spec.id, target.id),
    /selected placement coverage disagrees/);
});

test("distant paint islands keep only two sector owners", () => {
  const triangle = offset => [offset+1,0,offset+1, offset+3,0,offset+1, offset+2,0,offset+3];
  const paint = () => ({white:[...triangle(-128*512), ...triangle(128*512)], yellow:[]});
  const {resources} = transportDependencyReceipt(world(), paint, [spec]).routes[0];
  const marking = resources.visualDefinitions.find(row => row.kind === "generated-road-paint");
  const projection = projectTransportResourceReferences(resources, [[0,0],[128,128]]);
  const active = projection.visualDefinitions.find(row => row.revisionSha256 === marking.revisionSha256);
  assert.deepEqual(active.readerCells, [[128,128]]);
  assert.equal(marking.sectorOwnership.readerCellCount, 2);
  marking.sectorOwnership.instances[0].triangleCells[0] = [-129,-128];
  assert.throws(() => projectTransportResourceReferences(resources, []), /outside its coverage envelope/);
});

test("disjoint road markings do not retain empty sectors between triangles", () => {
  const seam = [-1,0,10, 1,0,10, 1,0,11];
  const distant = [1025,0,10, 1026,0,10, 1026,0,11];
  const paint = () => ({white:[...distant,...seam,...seam], yellow:[]});
  const {resources} = transportDependencyReceipt(world(), paint, [spec]).routes[0];
  const marking = resources.visualDefinitions.find(row => row.kind === "generated-road-paint");
  const reference = cells => projectTransportResourceReferences(resources, cells)
    .visualDefinitions.find(row => row.revisionSha256 === marking.revisionSha256);

  assert.deepEqual(marking.sectorOwnership.readerCells.map(reader => reader.cell),
    [[-1,0],[0,0],[2,0]]);
  assert.equal(reference([[1,0]]).sectorReferences, 0);
  assert.deepEqual(reference([[-1,0],[0,0],[1,0],[2,0]]).readerCells,
    [[-1,0],[0,0],[2,0]]);
  assert.ok(planTransportResourceTransition(resources, [[0,0]], [[1,0]])
    .visualDefinitions.release.some(row => row.id === marking.revisionSha256));

  marking.sectorOwnership.instances[0].triangleCells.push([1,0]);
  assert.throws(() => reference([[1,0]]), /one count per triangle cell/);

  // Stored v1 receipts used the batch envelope. Keep them readable while all
  // newly generated v2 receipts carry exact triangle cells.
  delete marking.sectorOwnership.instances[0].triangleCells;
  delete marking.sectorOwnership.instances[0].triangleCellCounts;
  delete marking.sectorOwnership.instances[0].triangleCount;
  marking.sectorOwnership.schema = "avensky-resource-sector-ownership-v1";
  for (const reader of marking.sectorOwnership.readerCells) delete reader.triangleReferences;
  marking.sectorOwnership.readerCells.splice(2,0,
    {cell:[1,0],instanceIds:["generated-paint:white"]});
  marking.sectorOwnership.readerCellCount++;
  assert.equal(reference([[1,0]]).sectorReferences, 1);
});

test("Exit 8 branches keep their own pavement and supports in scoped resource receipts", () => {
  const source = world();
  source.authored_layout.objects = [];
  const objects = source.authored_layout.objects;
  for (const n of [3,4,30]) {
    objects.push(base(`south-bay-ramp-i805-sr54-${n}-0-44`),
      base(`south-bay-pier-ramp-i805-sr54-${n}-75`, {piece:"bridge-support"}));
  }
  objects.push(base("south-bay-seam-i805-south-2-ramp-i805-sr54-4"),
    base("south-bay-ramp-i805-sr54-4-0-44-preview"));
  const east = transportRouteSpec("i805-south-sr54-east");
  const west = transportRouteSpec("i805-south-sr54-west");
  const paint = () => ({white:[0,0,0, 1,0,0, 0,0,1], yellow:[]});
  const both = transportDependencyReceipt(source, paint, [east,west]);
  assert.equal(both.complete,true);
  for (const [index,route] of both.routes.entries()) {
    assert.deepEqual(route.placementIds, [objects[index*2+1].id, objects[index*2].id]);
    assert.equal(route.resources.measured.colliderPairedPlacementInstances,2);
  }
  assert.deepEqual(transportDependencyReceipt(source,noPaint).routes, []);
  assert.deepEqual(transportDependencyReceipt(source,noPaint,[west]).routes[0].missingRoles,["markings"]);
  objects[3].solid = false;
  const broken = transportDependencyReceipt(source,paint,[west]);
  assert.equal(broken.complete,false);
  assert.deepEqual(broken.routes[0].unsupportedSupportIds,[objects[3].id]);
  assert.equal(transportDependencyReceipt(source,paint,[east]).complete,true);
});

test("northbound Exit 8 detail follows the selected branch and its own revision pair", () => {
  const source = world();
  const ids = {east:"south-bay-ramp-i805-sr54-1-0-39", west:"south-bay-ramp-i805-sr54-2-0-31"};
  const eastPier = "south-bay-pier-ramp-i805-sr54-1-295", westPier = "south-bay-pier-ramp-i805-sr54-2-75";
  source.authored_layout.objects = [base(ids.east), base(ids.west), base(eastPier), base(westPier),
    base("south-bay-ramp-i805-sr54-10-0-39"), base("south-bay-ramp-i805-sr54-3-0-33")];
  const specs = ["east","west"].map(direction => transportRouteSpec("i805-north-sr54-" + direction));
  const receipt = transportDependencyReceipt(source, noPaint, specs);
  for (const [direction, pier, spec] of [["east", eastPier, specs[0]], ["west", westPier, specs[1]]]) {
    const route = receipt.routes.find(row => row.id === spec.id);
    assert.deepEqual(route.placementIds, [pier, ids[direction]]);
    const detail = transportDependencyDetail(source, receipt, spec.id, pier);
    assert.equal(detail.routeRevisionPairSha256, route.revisionPairSha256);
    assert.equal(detail.mapId, "binational_practice");
    assert.equal(detail.resourcePairSha256, route.resources.placementPairs.find(row => row.placementId === pier).pairRevisionSha256);
  }
  assert.throws(() => transportDependencyDetail(source, receipt, specs[0].id, westPier), /outside transport route/);
});

test("the public Silver Strand tunnel candidate excludes the private course namespace", () => {
  const source = world();
  const solidBox = [{shape:"box",position:[0,.5,0],size:[1,1,1],solid:true}];
  const road = base("south-bay-tube-road-1", {piece:"excavated-road", terrain:undefined,parts:solidBox});
  const roof = base("south-bay-tube-roof-1", {piece:"excavated-tunnel-roof", terrain:undefined,parts:solidBox});
  const walls = base("south-bay-tube-walls-1", {piece:"excavated-retaining-wall", terrain:undefined,
    parts:[
      {shape:"box",position:[0,.5,-.48],size:[1,1,.04],solid:true},
      {shape:"box",position:[0,.5,.48],size:[1,1,.04],solid:true},
    ]});
  source.authored_layout.objects = [road, roof, walls,
    base("south-bay-glass-run-road-0", {piece:"excavated-road", terrain:undefined}),
    base("south-bay-tube-road-preview", {piece:"excavated-road", terrain:undefined})];
  const route = transportRouteSpec("silver-strand-national-city-tunnel");
  const receipt = transportDependencyReceipt(source, noPaint, [route]);
  assert.equal(receipt.complete,true);
  assert.deepEqual(receipt.routes[0].placementIds,
    [road.id, roof.id, walls.id]);
  assert.deepEqual(receipt.routes[0].roles,["lining","surface"]);
  assert.equal(receipt.routes[0].resources.measured.colliderPairedPlacementInstances,3);
  assert.equal(receipt.routes[0].discoveryCard.detailTargetId,road.id);

  roof.solid = false;
  const broken = transportDependencyReceipt(source, noPaint, [route]);
  assert.equal(broken.complete,false);
  assert.deepEqual(broken.routes[0].unsupportedLiningIds,[roof.id]);
  assert.deepEqual(broken.unresolvedDependencies,[
    {routeId:route.id,role:"lining-collision",placementId:roof.id},
  ]);

  roof.solid = true;
  for (const [index, side] of ["negative-z", "positive-z"].entries()) {
    walls.parts[index].solid = false;
    const partial = transportDependencyReceipt(source, noPaint, [route]);
    assert.equal(partial.complete, false, "one remaining wall cannot satisfy the paired assembly");
    assert.deepEqual(partial.unresolvedDependencies, [
      {routeId:route.id,role:"wall-side-collision",placementId:walls.id,side},
    ]);
    assert.equal(partial.routes[0].resources.measured.colliderPairedPlacementInstances,3);
    walls.parts[index].solid = true;
  }
  walls.parts[1].position = [...walls.parts[0].position];
  assert.deepEqual(transportDependencyReceipt(source, noPaint, [route]).unresolvedDependencies, [
    {routeId:route.id,role:"wall-side-collision",placementId:walls.id,side:"positive-z"},
  ]);
  source.authored_layout.objects = [road, roof];
  const orphan = transportDependencyReceipt(source, noPaint, [route]);
  assert.equal(orphan.complete, false);
  assert.deepEqual(orphan.unresolvedDependencies, [
    {routeId:route.id,role:"lining-partner",placementId:walls.id},
  ]);
  assert.ok(compareTransportDependencyReceipts(receipt, orphan).routes[0].changed.includes("missingLiningPartners"));
});

test("a same-cell pier elevation change invalidates the old detail receipt", () => {
  const source = world();
  const receipt = transportDependencyReceipt(source, noPaint, [spec]);
  const pier = source.authored_layout.objects.find(object => object.id === "test-pier");
  const initial = transportDependencyDetail(source, receipt, spec.id, pier.id);
  const legacy = structuredClone(receipt);
  delete legacy.routes[0].placementRevisions;
  assert.deepEqual(transportDependencyDetail(source, legacy, spec.id, pier.id), initial);
  pier.position[1] += 0.5;
  for (const stale of [receipt, legacy]) {
    assert.throws(() => transportDependencyDetail(source, stale, spec.id, pier.id), /placement revision/);
  }
  const refreshed = transportDependencyReceipt(source, noPaint, [spec]);
  const detail = transportDependencyDetail(source, refreshed, spec.id, pier.id);
  assert.deepEqual(detail.coverage, initial.coverage);
  assert.equal(detail.resourcePairSha256, initial.resourcePairSha256);
  assert.notEqual(detail.routeRevisionPairSha256, initial.routeRevisionPairSha256);
  assert.equal(detail.bounds.min[1] - initial.bounds.min[1], 0.5);
});

test("enclosed tunnel spans require their own floor collision beneath each lining anchor in plan", () => {
  const source = world();
  const spec = transportRouteSpec("silver-strand-national-city-tunnel");
  const slab = {shape:"box", position:[0,.5,0], size:[1,1,1], solid:true};
  const panel = (id, piece, parts) => base("south-bay-tube-" + id, {
    piece, terrain:undefined, parts, yaw:90, size:[20,1,4],
  });
  const floor = panel("road-1", "excavated-road", [structuredClone(slab)]);
  const roof = panel("roof-1", "excavated-tunnel-roof", [slab]);
  const walls = panel("walls-1", "excavated-retaining-wall", [-.48,.48].map(z =>
    ({...slab, position:[0,.5,z], size:[1,1,.04]})));
  const approach = panel("road-0", "excavated-road", [slab]);
  const inspect = () => transportDependencyReceipt(source, noPaint, [spec]);
  source.authored_layout.objects = [approach, roof, walls];
  const absent = inspect();
  assert.equal(absent.complete, false);
  assert.deepEqual(absent.unresolvedDependencies, [
    {routeId:spec.id, role:"lining-floor", placementId:floor.id},
  ]);
  source.authored_layout.objects.push(floor);
  floor.piece = "excavated-tunnel-roof";
  assert.deepEqual(inspect().unresolvedDependencies, absent.unresolvedDependencies);
  floor.piece = "excavated-road";
  roof.position[2] += 8; // Inside the rotated floor's long axis.
  const complete = inspect();
  assert.equal(complete.complete, true);
  walls.position[0] += 3; // Outside its 2 m half-width despite the matching ID.
  assert.deepEqual(inspect().unresolvedDependencies, [
    {routeId:spec.id, role:"lining-floor-footprint", placementId:walls.id, floorId:floor.id},
  ]);
  walls.position[0] -= 3;
  floor.parts[0].position[0] = 2; // Matching placement envelope, detached collision box.
  const displaced = inspect();
  assert.deepEqual(displaced.routes[0].unsupportedLiningAnchors.map(row => row.placementId),
    [roof.id, walls.id]);
  assert.ok(compareTransportDependencyReceipts(complete, displaced).routes[0].changed
    .includes("unsupportedLiningAnchors"));
});

test("retaining the selected bridge resource refreshes its moved placement metadata", () => {
  const source = world();
  const receipt = transportDependencyReceipt(source, noPaint, [spec]);
  const index = transportDependencyDiscoveryIndex(receipt);
  const before = transportDependencyDetail(source, receipt, spec.id);
  const surface = source.authored_layout.objects.find(object => object.id === before.placementId);
  surface.position[0] += 512;
  const movedReceipt = transportDependencyReceipt(source, noPaint, [spec]);
  const movedIndex = transportDependencyDiscoveryIndex(movedReceipt);
  const after = transportDependencyDetail(source, movedReceipt, spec.id);
  assert.equal(after.resourcePairSha256, before.resourcePairSha256);
  assert.notDeepEqual(after.coverage, before.coverage);
  assert.notDeepEqual(after.visual.sectorOwnership, before.visual.sectorOwnership);
  const transition = planTransportDiscoveryTransition(index, movedIndex, spec.id);
  assert.equal(transition.detail.disposition, "retain");
  assert.equal(transition.detail.refreshMetadataFromCard, movedIndex.cards[0].cardRevisionSha256);
  assert.equal(planTransportDiscoveryTransition(movedIndex, movedIndex, spec.id).detail.refreshMetadataFromCard, null);
});

test("a replacement bridge placement can reuse the selected resource without inheriting its transform", () => {
  const source = world();
  source.authored_layout.objects.push(base("test-surface-next", {position:[1030,2,0]}));
  const index = doc => transportDependencyDiscoveryIndex(transportDependencyReceipt(doc, noPaint, [spec]));
  const before = index(source);
  const replacement = structuredClone(source);
  replacement.authored_layout.objects = replacement.authored_layout.objects.filter(o => o.id !== "test-surface");
  const after = index(replacement);
  const {detail} = planTransportDiscoveryTransition(before, after, spec.id);
  assert.equal(detail.current.placementId, "test-surface");
  assert.equal(detail.next.placementId, "test-surface-next");
  assert.equal(detail.current.resourcePairSha256, detail.next.resourcePairSha256);
  assert.equal(detail.disposition, "retain");
  assert.equal(detail.refreshMetadataFromCard, after.cards[0].cardRevisionSha256);
  const selected = transportDependencyDetail(replacement,
    transportDependencyReceipt(replacement, noPaint, [spec]), spec.id);
  assert.equal(selected.placementId, detail.next.placementId);
  assert.deepEqual(selected.coverage.minCell, [2,-1]);
  assert.equal(selected.visual.sharedInstances, 1);

  replacement.authored_layout.objects.find(o => o.id === detail.next.placementId).solid = false;
  const collisionChanged = planTransportDiscoveryTransition(before, index(replacement), spec.id);
  assert.equal(collisionChanged.detail.disposition, "reload-after-commit");
});
