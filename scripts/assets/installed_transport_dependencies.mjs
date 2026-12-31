// Source-only inventory for installed bridge, tunnel and barrier assemblies.
// Reads committed layout JSON through git; never loads model or texture bytes.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

import { validateTerrain } from "../../frontend/src/worldBuilder/document/terrainGrid.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const mapPath = "avenlab-server/src/assets/blocks/binational_practice_colliders.json";
const sha256 = value => createHash("sha256").update(value).digest("hex");
const digest = value => sha256(JSON.stringify(value));

export const installedTransportRoutes = [
  { id:"coronado-bridge-landing", label:"Coronado Bridge deck and village landing", kind:"bridge",
    match:o => o.id.startsWith("bay-bridge-") || o.id === "coronado-village-apron",
    requiredRoles:["surface","markings","barrier","landing"] },
  { id:"matadero-bridge", label:"Viaducto Matadero", kind:"bridge",
    match:o => /^bi-matadero-bridge(?:-|$)/.test(o.id),
    requiredRoles:["surface","markings","barrier","support"] },
  { id:"el-soler-tunnel", label:"Túnel El Soler", kind:"tunnel",
    match:o => /^bi-soler-/.test(o.id),
    requiredRoles:["surface","markings","lining","portal","terrain"] },
  { id:"internacional-deck", label:"Internacional elevated deck", kind:"bridge",
    match:o => /^bi-internacional-(?:approach|deck)(?:-|$)/.test(o.id),
    requiredRoles:["surface","markings","barrier","support"] },
];

// The shared draft numbers the northbound connectors 1/2 and the southbound pair 3/4.
// Select only their pavement panels and piers. Mainline, seams and adjacent ramps
// have separate owners. Older four-assembly receipts keep their original scope.
const exit8Routes = [
  {number:1, approach:"north", direction:"east"},
  {number:2, approach:"north", direction:"west"},
  {number:3, approach:"south", direction:"east"},
  {number:4, approach:"south", direction:"west"},
].map(({number, approach, direction}) => {
  const panels = new RegExp(`^south-bay-ramp-i805-sr54-${number}-[0-9]+-[0-9]+$`);
  const piers = new RegExp(`^south-bay-pier-ramp-i805-sr54-${number}-[0-9]+$`);
  return {id:`i805-${approach}-sr54-${direction}`, label:`I-805 ${approach} to SR-54 ${direction}`,
    kind:"ramp", requiredRoles:["surface","support","markings"], match:o => panels.test(o.id) || piers.test(o.id)};
});

// This public tunnel is present on the current shared road candidate, not the
// installed-world baseline. Keep it opt-in so a metadata receipt cannot be
// mistaken for staging activation. The neighbouring Glasswater course uses a
// separate namespace and is deliberately outside this route.
const roadCandidateRoutes = [
  { id:"silver-strand-national-city-tunnel", label:"Silver Strand – National City public tunnel",
    kind:"tunnel", requiredRoles:["surface","lining"],
    match:o => /^south-bay-tube-(?:road|roof|walls)-[0-9]+$/.test(o.id) },
];

export function transportRouteSpec(routeId) {
  const spec = [...installedTransportRoutes, ...exit8Routes, ...roadCandidateRoutes]
    .find(route => route.id === routeId);
  assert.ok(spec, "unknown transport route: " + routeId);
  return spec;
}

function role(o) {
  if (o.id === "coronado-village-apron") return "landing";
  if (o.piece === "road-markings") return "markings";
  if (o.piece === "excavated-road") return "surface";
  if (["excavated-tunnel-roof","excavated-retaining-wall"].includes(o.piece)) return "lining";
  if (/parapet|barrier|guardrail|rail/.test(o.id)) return "barrier";
  if (/portal|face/.test(o.id) && o.piece === "tunnel-lining") return "portal";
  if (o.piece === "tunnel-lining") return "lining";
  if (o.piece === "viaduct-pier" || /(?:bent|pier)/.test(o.id)) return "support";
  if (/hill|terrain/.test(o.id) && o.piece === "terrain-grid") return "terrain";
  return o.terrain?.traffic ? "surface" : "unclassified";
}

function bounds(o) {
  assert.ok(Array.isArray(o.position) && Array.isArray(o.size) && o.position.length === 3 && o.size.length === 3);
  assert.ok([...o.position,...o.size,o.yaw].every(Number.isFinite));
  assert.ok(o.size.every(n => n > 0), "transport placement has a non-positive size: " + o.id);
  const a = o.yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  assert.ok(!o.road && !o.model, "catalog-backed placement requires catalog bounds: " + o.id);
  const corners = [];
  function include([u, h, v]) {
    const x = u * o.size[0], z = v * o.size[2];
    const point = [o.position[0] + c*x + s*z, o.position[1] + h*o.size[1], o.position[2] - s*x + c*z];
    assert.ok(point.every(Number.isFinite), "invalid placement coordinates: " + o.id);
    corners.push(point);
  }
  // Include the nominal envelope, terrain vertices and authored box extents.
  for (const x of [-.5,.5]) for (const z of [-.5,.5]) {
    include([x, 0, z]);
    include([x, 1, z]);
  }
  for (const point of o.terrain?.points ?? []) include(point);
  for (const part of o.parts ?? []) {
    assert.equal(part.shape, "box", "review bounds for part shape: " + part.shape);
    for (const u of [-.5,.5]) for (const h of [-.5,.5]) for (const v of [-.5,.5]) {
      include([part.position[0] + u*part.size[0],
        part.position[1] + h*part.size[1] + u*(part.rise ?? 0), part.position[2] + v*part.size[2]]);
    }
  }
  return {
    min: [0,1,2].map(axis => Math.min(...corners.map(point => point[axis]))),
    max: [0,1,2].map(axis => Math.max(...corners.map(point => point[axis]))),
  };
}

function sectorCoverage(extent) {
  const cellSizeM = 512;
  const cell = point => [Math.floor(point[0] / cellSizeM), Math.floor(point[2] / cellSizeM)];
  return {cellSizeM, minCell:cell(extent.min), maxCell:cell(extent.max)};
}

function coverageCells(coverage) {
  assert.equal(coverage.cellSizeM, 512, "unsupported transport sector size");
  const cells = [];
  for (let x = coverage.minCell[0]; x <= coverage.maxCell[0]; x++) {
    for (let z = coverage.minCell[1]; z <= coverage.maxCell[1]; z++) cells.push([x,z]);
  }
  return cells;
}

const compareCell = (a,b) => a[0] - b[0] || a[1] - b[1];
const cellKey = cell => cell.join(",");

function instanceReaderCells(instance) {
  if (instance.triangleCells === undefined) return coverageCells(instance.coverage);
  assert.ok(Array.isArray(instance.triangleCells) && instance.triangleCells.length,
    "generated paint owner needs triangle cells");
  assert.ok(Number.isSafeInteger(instance.triangleCount) && instance.triangleCount > 0,
    "generated paint owner needs a triangle count");
  assert.ok(Array.isArray(instance.triangleCellCounts) &&
    instance.triangleCellCounts.length === instance.triangleCells.length,
  "generated paint owner needs one count per triangle cell");
  const {cellSizeM, minCell, maxCell} = instance.coverage;
  assert.equal(cellSizeM, 512, "unsupported transport sector size");
  for (const corner of [minCell, maxCell]) {
    assert.ok(Array.isArray(corner) && corner.length === 2 && corner.every(Number.isSafeInteger),
      "invalid generated paint coverage envelope");
  }
  const cells = new Map();
  for (const cell of instance.triangleCells) {
    assert.ok(Array.isArray(cell) && cell.length === 2 && cell.every(Number.isSafeInteger),
      "invalid generated paint cell");
    const key = cellKey(cell);
    assert.ok(cell.every((value, axis) => value >= minCell[axis] && value <= maxCell[axis]),
      "generated paint cell outside its coverage envelope: " + key);
    assert.ok(!cells.has(key), "duplicate generated paint cell: " + key);
    cells.set(key,[...cell]);
  }
  const counts = new Map();
  for (const row of instance.triangleCellCounts) {
    assert.ok(row && Array.isArray(row.cell) && row.cell.length === 2 &&
      row.cell.every(Number.isSafeInteger) && Number.isSafeInteger(row.triangles) &&
      row.triangles > 0 && row.triangles <= instance.triangleCount,
    "invalid generated paint triangle cell count");
    const key = cellKey(row.cell);
    assert.ok(cells.has(key), "generated paint count outside its triangle cells: " + key);
    assert.ok(!counts.has(key), "duplicate generated paint triangle count: " + key);
    counts.set(key,row.triangles);
  }
  assert.equal(counts.size,cells.size,"generated paint triangle cells and counts disagree");
  assert.ok([...counts.values()].reduce((sum,count)=>sum+count,0) >= instance.triangleCount,
    "generated paint triangle references cannot cover the batch");
  return [...cells.values()].sort(compareCell);
}

function ownershipFromInstances(instances) {
  const exact = instances.some(instance => instance.triangleCells !== undefined);
  assert.ok(instances.every(instance => (instance.triangleCells !== undefined) === exact),
    "cannot mix exact and conservative resource ownership");
  const readers = new Map();
  for (const instance of instances) {
    const {instanceId} = instance;
    const readerCells = instanceReaderCells(instance);
    const triangleCounts = exact ? new Map(instance.triangleCellCounts.map(row => [cellKey(row.cell),row.triangles])) : null;
    for (const cell of readerCells) {
      const key = cellKey(cell);
      const reader = readers.get(key) ?? {cell, instanceIds:[], ...(exact && {triangleReferences:0})};
      reader.instanceIds.push(instanceId);
      if (exact) reader.triangleReferences += triangleCounts.get(key);
      readers.set(key,reader);
    }
  }
  const readerCells = [...readers.values()].sort((a,b)=>compareCell(a.cell,b.cell)).map(reader => ({
    cell:reader.cell, instanceIds:reader.instanceIds.sort(),
    ...(exact && {triangleReferences:reader.triangleReferences}),
  }));
  return {schema:exact ? "avensky-resource-sector-ownership-v2" : "avensky-resource-sector-ownership-v1", cellSizeM:512,
    readerCellCount:readerCells.length, readerCells,
    instances:[...instances].sort((a,b)=>a.instanceId.localeCompare(b.instanceId))};
}

function sectorOwnership(objects) {
  return ownershipFromInstances(objects.map(object => ({
    instanceId:object.id, kind:"authored-placement", coverage:sectorCoverage(bounds(object)),
  })));
}

function triangleTouchesCell(points, cell) {
  const x0 = cell[0] * 512, x1 = x0 + 512;
  const z0 = cell[1] * 512, z1 = z0 + 512;
  const rectangle = [[x0,z0],[x1,z0],[x1,z1],[x0,z1]];
  const plan = points.map(point => [point[0],point[2]]);
  const axes = [[1,0],[0,1]];
  for (let i = 0; i < 3; i++) {
    const a = plan[i], b = plan[(i+1)%3];
    const axis = [-(b[1]-a[1]),b[0]-a[0]];
    if (axis[0] || axis[1]) axes.push(axis);
  }
  for (const axis of axes) {
    const project = point => point[0]*axis[0] + point[1]*axis[1];
    const triangle = plan.map(project), box = rectangle.map(project);
    if (Math.max(...triangle) < Math.min(...box) - 1e-9 ||
        Math.max(...box) < Math.min(...triangle) - 1e-9) return false;
  }
  return true;
}

function generatedPaintOwnership(color, coordinates) {
  assert.ok(coordinates.length >= 9 && coordinates.length % 9 === 0);
  const cells = new Map();
  const extent = {min:[Infinity,Infinity,Infinity], max:[-Infinity,-Infinity,-Infinity]};
  for (let i = 0; i < coordinates.length; i += 9) {
    const triangle = [coordinates.slice(i,i+3), coordinates.slice(i+3,i+6), coordinates.slice(i+6,i+9)];
    const triangleExtent = {min:[0,1,2].map(axis=>Math.min(...triangle.map(point=>point[axis]))),
      max:[0,1,2].map(axis=>Math.max(...triangle.map(point=>point[axis])))};
    for (let axis = 0; axis < 3; axis++) {
      extent.min[axis] = Math.min(extent.min[axis], triangleExtent.min[axis]);
      extent.max[axis] = Math.max(extent.max[axis], triangleExtent.max[axis]);
    }
    for (const cell of coverageCells(sectorCoverage(triangleExtent))) {
      if (!triangleTouchesCell(triangle,cell)) continue;
      const key = cellKey(cell), row = cells.get(key) ?? {cell,triangles:0};
      row.triangles++;
      cells.set(key,row);
    }
  }
  const triangleCellCounts = [...cells.values()].sort((a,b)=>compareCell(a.cell,b.cell));
  return ownershipFromInstances([{instanceId:"generated-paint:" + color,
    kind:"generated-road-paint", coverage:sectorCoverage(extent),
    triangleCount:coordinates.length / 9,
    triangleCells:triangleCellCounts.map(row=>row.cell), triangleCellCounts}]);
}

function mergeBounds(rows) {
  return {
    min:[0,1,2].map(i=>Math.min(...rows.map(r=>r.min[i]))),
    max:[0,1,2].map(i=>Math.max(...rows.map(r=>r.max[i]))),
  };
}

function terrainTriangles(o) {
  const t = o.terrain;
  if (!t) return 0;
  assert.ok(Number.isInteger(t.columns) && t.columns >= 2 && t.points.length >= 2*t.columns && t.points.length % t.columns === 0,
    "invalid terrain grid: " + o.id);
  return Math.max(0, (t.points.length / t.columns - 1) * (t.columns - 1) * 2);
}

function visualDefinition(o) {
  return { id:o.id, name:o.name, piece:o.piece, position:o.position, size:o.size, yaw:o.yaw,
    color:o.color, terrain:o.terrain, parts:o.parts, road:o.road, model:o.model };
}

function placementRevision(object) {
  return digest(["avensky-transport-placement-v1", object.id, object.name,
    object.position, object.yaw, object.size]);
}

function routeVisualRevision(id, placements, generatedPaint) {
  return digest(["avensky-installed-transport-visual-v1", id, placements.map(visualDefinition), generatedPaint]);
}

function collisionDefinition(o) {
  return { id:o.id, piece:o.piece, position:o.position, size:o.size, yaw:o.yaw, solid:true,
    terrain:o.terrain, road:o.road,
    parts:(o.parts ?? []).filter(part => part.solid !== false).map(({color:_,...part})=>part),
    model:o.model ? {asset:o.model.asset,source_sha256:o.model.source_sha256,
      visible:o.model.visible,collision:o.model.collision} : undefined };
}

// Resource definitions deliberately omit placement identity and world transform. This keeps
// immutable geometry/material/collision definitions distinct from their authored instances.
function visualResourceDefinition(o) {
  return { piece:o.piece, size:o.size, color:o.color, terrain:o.terrain, parts:o.parts,
    road:o.road, model:o.model };
}

function colliderResourceDefinition(o) {
  return { piece:o.piece, size:o.size, terrain:o.terrain, road:o.road,
    parts:(o.parts ?? []).filter(part => part.solid !== false).map(({color:_,...part})=>part),
    model:o.model ? {asset:o.model.asset,source_sha256:o.model.source_sha256,
      collision:o.model.collision} : undefined };
}

function authoredCollisionPerInstance(o) {
  return {
    solidPartBoxes:(o.parts ?? []).filter(part => part.solid !== false).length,
    terrainTriangles:terrainTriangles(o),
  };
}

function authoredVisualPerInstance(o) {
  const parts = o.parts ?? [];
  return {
    partBoxes:parts.length,
    passThroughPartBoxes:parts.filter(part => part.solid === false).length,
    terrainTriangles:terrainTriangles(o),
  };
}

function sourceWorkloadMetadata(definition) {
  return {
    ...(definition.authoredVisualPerInstance !== undefined &&
      {authoredVisualPerInstance:definition.authoredVisualPerInstance}),
    ...(definition.authoredCollisionPerInstance !== undefined &&
      {authoredCollisionPerInstance:definition.authoredCollisionPerInstance}),
  };
}

function groupedResources(objects, definition, namespace, sourceWorkload) {
  const groups = new Map();
  const field = sourceWorkload?.field, measure = sourceWorkload?.measure;
  for (const object of objects) {
    const revisionSha256 = digest([namespace, definition(object)]);
    const current = groups.get(revisionSha256) ?? { revisionSha256, kind:"placement-definition",
      placementIds:[], roles:new Set(), objects:[],
      ...(measure && {[field]:measure(object)}) };
    if (measure) assert.deepEqual(measure(object),current[field],
      `shared ${sourceWorkload.label} definition disagrees on authored source workload`);
    current.placementIds.push(object.id);
    current.roles.add(role(object));
    current.objects.push(object);
    groups.set(revisionSha256,current);
  }
  return [...groups.values()].sort((a,b)=>a.revisionSha256.localeCompare(b.revisionSha256)).map(group => ({
    revisionSha256:group.revisionSha256, kind:group.kind,
    instances:group.placementIds.length, placementIds:group.placementIds.sort(), roles:[...group.roles].sort(),
    ...sourceWorkloadMetadata(group),
    sectorOwnership:sectorOwnership(group.objects),
  }));
}

function activeVisualSourceMeasures(definitions, placementPairs) {
  const active = definitions.filter(definition =>
    definition.kind === "placement-definition" && definition.sectorReferences > 0);
  const activePlacementVisualSourceInstances = active.reduce((sum,definition) =>
    sum + definition.instanceIds.length,0);
  const complete = active.every(definition => definition.authoredVisualPerInstance !== undefined);
  if (!complete) return {activePlacementVisualSourceInstances,
    authoredVisualPartBoxInstances:null, authoredPassThroughPartBoxInstances:null,
    authoredVisualTerrainTriangleInstances:null};
  for (const definition of active) {
    const measure = definition.authoredVisualPerInstance;
    assert.ok(measure && Number.isSafeInteger(measure.partBoxes) && measure.partBoxes >= 0 &&
      Number.isSafeInteger(measure.passThroughPartBoxes) && measure.passThroughPartBoxes >= 0 &&
      measure.passThroughPartBoxes <= measure.partBoxes &&
      Number.isSafeInteger(measure.terrainTriangles) && measure.terrainTriangles >= 0,
    "invalid authored visual source workload");
  }
  const visualOnly = new Set(placementPairs.filter(pair =>
    pair.sectorReferences > 0 && pair.colliderRevisionSha256 === null).map(pair => pair.placementId));
  let passThroughBoxes = 0;
  for (const {instanceIds, authoredVisualPerInstance:measure} of active) {
    for (const id of instanceIds) {
      passThroughBoxes += visualOnly.has(id) ? measure.partBoxes : measure.passThroughPartBoxes;
    }
  }
  return {activePlacementVisualSourceInstances,
    authoredVisualPartBoxInstances:active.reduce((sum,definition) =>
      sum + definition.authoredVisualPerInstance.partBoxes * definition.instanceIds.length,0),
    authoredPassThroughPartBoxInstances:passThroughBoxes,
    authoredVisualTerrainTriangleInstances:active.reduce((sum,definition) =>
      sum + definition.authoredVisualPerInstance.terrainTriangles * definition.instanceIds.length,0)};
}

function activeCollisionSourceMeasures(definitions) {
  const active = definitions.filter(definition => definition.sectorReferences > 0);
  const activeColliderSourceInstances = active.reduce((sum,definition) => sum + definition.instanceIds.length,0);
  const complete = active.every(definition => definition.authoredCollisionPerInstance !== undefined);
  if (!complete) return {activeColliderSourceInstances,
    authoredSolidPartBoxInstances:null, authoredTerrainTriangleInstances:null};
  for (const definition of active) {
    const measure = definition.authoredCollisionPerInstance;
    assert.ok(measure && Number.isSafeInteger(measure.solidPartBoxes) && measure.solidPartBoxes >= 0 &&
      Number.isSafeInteger(measure.terrainTriangles) && measure.terrainTriangles >= 0,
    "invalid authored collider source workload");
  }
  return {activeColliderSourceInstances,
    authoredSolidPartBoxInstances:active.reduce((sum,definition) =>
      sum + definition.authoredCollisionPerInstance.solidPartBoxes * definition.instanceIds.length,0),
    authoredTerrainTriangleInstances:active.reduce((sum,definition) =>
      sum + definition.authoredCollisionPerInstance.terrainTriangles * definition.instanceIds.length,0)};
}

function pairDigest(visualRevision, colliderRevision) {
  return digest(["avensky-installed-transport-resource-pair-v1", visualRevision, colliderRevision]);
}

function indexedPlacementResources(definitions, label) {
  const indexed = new Map();
  for (const definition of definitions) {
    const {sectorOwnership} = definition;
    assert.deepEqual(sectorOwnership, ownershipFromInstances(sectorOwnership.instances),
      `${label} sector ownership disagrees with placement coverage`);
    if (label === "visual" && definition.kind === "generated-road-paint") {
      assert.equal(definition.instances, 1, "expected one generated paint batch");
      assert.equal(sectorOwnership.instances.length, 1, "expected one generated paint owner");
      assert.equal(sectorOwnership.instances[0].kind, definition.kind, "invalid generated paint owner");
      assert.deepEqual(definition.placementIds, [], "generated paint cannot claim a placement");
      assert.equal(sectorOwnership.instances[0].triangleCells !== undefined,
        sectorOwnership.schema === "avensky-resource-sector-ownership-v2",
        "generated paint ownership schema disagrees with triangle cells");
      continue;
    }
    assert.equal(definition.kind, "placement-definition", `unsupported ${label} resource kind`);
    assert.equal(sectorOwnership.schema, "avensky-resource-sector-ownership-v1",
      `${label} placement ownership must retain conservative bounds`);
    assert.equal(definition.instances, definition.placementIds.length,
      `${label} resource instance count disagrees with placement identities`);
    const ownership = new Map(definition.sectorOwnership.instances.map(instance =>
      [instance.instanceId, instance.coverage]));
    assert.deepEqual([...ownership.keys()].sort(), [...definition.placementIds].sort(),
      `${label} placement identities disagree with sector ownership`);
    for (const placementId of definition.placementIds) {
      assert.ok(!indexed.has(placementId), `duplicate ${label} placement resource claim: ${placementId}`);
      indexed.set(placementId, {revisionSha256:definition.revisionSha256,
        coverage:ownership.get(placementId)});
    }
  }
  const revisions = new Set(definitions.map(definition => definition.revisionSha256));
  assert.equal(revisions.size, definitions.length, `duplicate ${label} definition revision`);
  return indexed;
}

function placementResourcePairs(visualDefinitions, colliderDefinitions) {
  const visuals = indexedPlacementResources(visualDefinitions, "visual");
  const colliders = indexedPlacementResources(colliderDefinitions, "collider");
  for (const placementId of colliders.keys()) {
    assert.ok(visuals.has(placementId), `collider placement has no visual resource: ${placementId}`);
  }
  return [...visuals].sort(([a],[b]) => a.localeCompare(b)).map(([placementId, visual]) => {
    const collider = colliders.get(placementId);
    if (collider) assert.deepEqual(collider.coverage, visual.coverage,
      `visual and collider sector coverage disagree: ${placementId}`);
    const colliderRevisionSha256 = collider?.revisionSha256 ?? null;
    return {placementId, coverage:visual.coverage, visualRevisionSha256:visual.revisionSha256,
      colliderRevisionSha256, pairRevisionSha256:pairDigest(visual.revisionSha256, colliderRevisionSha256)};
  });
}

function resourceMeasures(visualDefinitions, colliderDefinitions, placementPairs) {
  const paint = visualDefinitions.filter(resource=>resource.kind === "generated-road-paint");
  const placements = visualDefinitions.filter(resource=>resource.kind === "placement-definition");
  return { uniqueVisualDefinitions:visualDefinitions.length,
    visualInstances:visualDefinitions.reduce((n,resource)=>n+resource.instances,0),
    uniquePlacementVisualDefinitions:placements.length,
    placementVisualInstances:placements.reduce((n,resource)=>n+resource.instances,0),
    uniqueGeneratedPaintDefinitions:paint.length,
    generatedPaintInstances:paint.reduce((n,resource)=>n+resource.instances,0),
    uniqueColliderDefinitions:colliderDefinitions.length,
    colliderInstances:colliderDefinitions.reduce((n,resource)=>n+resource.instances,0),
    placementPairInstances:placementPairs.length,
    colliderPairedPlacementInstances:placementPairs.filter(pair=>pair.colliderRevisionSha256).length,
    visualOnlyPlacementInstances:placementPairs.filter(pair=>!pair.colliderRevisionSha256).length };
}

function hasEnabledCollision(o) {
  return o.solid === true && Boolean(o.terrain || o.parts?.some(part => part.solid !== false));
}

// A barrier can have enabled collision metadata yet still collapse to a flat
// strip that a vehicle can pass through. Record the authored vertical profile
// independently of native contact evidence. Terrain rows are joined by the
// normal grid triangles, so every row needs positive vertical extent.
function barrierCollisionProfile(o) {
  const collisionEnabled = hasEnabledCollision(o);
  const result = {placementId:o.id, collisionEnabled, verticalCollision:false};
  if (!collisionEnabled) return {...result, kind:"disabled", rows:0,
    collisionTriangles:0, minHeightM:0, maxSegmentM:null};
  const parts = (o.parts ?? []).filter(part => part.solid !== false);
  if (parts.length) {
    const heights = parts.map(part => part.size[1] * o.size[1]);
    return {...result, kind:"solid-parts", rows:parts.length,
      collisionTriangles:0, minHeightM:Number(Math.min(...heights).toFixed(3)), maxSegmentM:null,
      verticalCollision:heights.some(height => height > 1e-6)};
  }
  const terrain = o.terrain;
  if (!terrain || !Number.isInteger(terrain.columns) || terrain.columns < 2 ||
      terrain.points.length < terrain.columns * 2 || terrain.points.length % terrain.columns) {
    return {...result, kind:"invalid-terrain", rows:0,
      collisionTriangles:0, minHeightM:0, maxSegmentM:null};
  }
  const rows = [];
  for (let i = 0; i < terrain.points.length; i += terrain.columns) {
    const row = terrain.points.slice(i, i + terrain.columns);
    const ys = row.map(point => point[1] * o.size[1]);
    rows.push({height:Math.max(...ys) - Math.min(...ys), centre:[0,2].map(axis =>
      row.reduce((sum, point) => sum + point[axis] * o.size[axis], 0) / row.length)});
  }
  const gaps = rows.slice(1).map((row, index) =>
    Math.hypot(row.centre[0] - rows[index].centre[0], row.centre[1] - rows[index].centre[1]));
  const minHeightM = Math.min(...rows.map(row => row.height));
  return {...result, kind:"terrain-strip", rows:rows.length,
    collisionTriangles:terrainTriangles(o), minHeightM:Number(minHeightM.toFixed(3)),
    maxSegmentM:Number(Math.max(...gaps).toFixed(3)),
    verticalCollision:minHeightM > 1e-6};
}

// The public tube generator builds floors from oriented boxes. Check their
// horizontal footprints independently of pitch, height and native clearance.
function floorCoversAnchor(floor, position) {
  const yaw = floor.yaw * Math.PI / 180;
  const dx = position[0] - floor.position[0], dz = position[2] - floor.position[2];
  const x = (Math.cos(yaw)*dx - Math.sin(yaw)*dz) / floor.size[0];
  const z = (Math.sin(yaw)*dx + Math.cos(yaw)*dz) / floor.size[2];
  return floor.solid === true && floor.parts?.some(part =>
    part.shape === "box" && part.solid !== false && part.size.every(n => n > 0) &&
    Math.abs(x - part.position[0]) <= part.size[0]/2 &&
    Math.abs(z - part.position[2]) <= part.size[2]/2);
}

// A plan thumbnail of placement envelopes. No filenames, labels or arbitrary SVG attributes are embedded.
function footprintThumbnail(objects, footprints, extent) {
  const width = extent.max[0] - extent.min[0], depth = extent.max[2] - extent.min[2];
  const scale = Math.min(92 / width, 52 / depth);
  const fixed = n => n.toFixed(2);
  const boxes = footprints.map(({min, max}, i) => {
    const color = /^#[0-9a-f]{6}$/i.test(objects[i].color) ? objects[i].color : "#747b7d";
    const x = (96 - width*scale)/2 + (min[0] - extent.min[0])*scale;
    const y = (56 - depth*scale)/2 + (min[2] - extent.min[2])*scale;
    return `<rect x="${fixed(x)}" y="${fixed(y)}" width="${fixed((max[0]-min[0])*scale)}" height="${fixed((max[2]-min[2])*scale)}" fill="${color}"/>`;
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 56">' + boxes.join("") + "</svg>";
}

function routeReceipt(members, spec, cityRoadPaint) {
  const selected = [...members].sort((a,b)=>a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  // The real batching function consumes document order. Keep sorting confined to identity reporting.
  const paint = cityRoadPaint(members);
  const generated = {};
  for (const color of ["white", "yellow"]) {
    const coordinates = paint[color];
    assert.ok(Array.isArray(coordinates) && coordinates.length % 9 === 0 && coordinates.every(Number.isFinite),
      "invalid generated paint triangles: " + color);
    generated[color] = { triangles: coordinates.length / 9, coordinatesSha256: digest(coordinates) };
  }
  const roleSet = new Set(selected.map(role));
  if (generated.white.triangles || generated.yellow.triangles) roleSet.add("markings");
  const roles = [...roleSet].sort();
  const missingRoles = spec.requiredRoles.filter(required => !roles.includes(required));
  // Each safety barrier needs its own enabled shape even when adjacent barriers are solid.
  const unsupportedBarrierIds = selected.filter(o => role(o) === "barrier" &&
    !hasEnabledCollision(o)).map(o => o.id);
  const barriers = selected.filter(o => role(o) === "barrier");
  const barrierProfiles = barriers.map(barrierCollisionProfile);
  const invalidBarrierTerrain = [];
  for (const barrier of barriers) {
    if (!barrier.solid || !barrier.terrain) continue;
    try {
      validateTerrain(barrier.terrain);
    } catch (error) {
      invalidBarrierTerrain.push({placementId:barrier.id, reason:error.message});
    }
  }
  const unsupportedBarrierProfiles = barrierProfiles.filter(profile =>
    profile.collisionEnabled && !profile.verticalCollision).map(profile => profile.placementId);
  // A single valid pier cannot prove that the remaining deck supports have collision.
  const unsupportedSupportIds = selected.filter(o => role(o) === "support" &&
    !hasEnabledCollision(o)).map(o => o.id);
  const unsupportedPortalIds = selected.filter(o => role(o) === "portal" &&
    !hasEnabledCollision(o)).map(o => o.id);
  const unsupportedLiningIds = selected.filter(o => role(o) === "lining" &&
    !hasEnabledCollision(o)).map(o => o.id);
  const missingWallSides = [];
  const missingLiningPartners = [];
  const missingLiningFloors = new Set();
  const unsupportedLiningAnchors = [];
  if (spec.id === "silver-strand-national-city-tunnel") {
    const byId = new Map(selected.map(o => [o.id, o]));
    for (const {id, position} of selected) {
      const segment = /^south-bay-tube-(roof|walls)-([0-9]+)$/.exec(id);
      if (!segment) continue;
      const partner = segment[1] === "roof" ? "walls" : "roof";
      const expectedId = `south-bay-tube-${partner}-${segment[2]}`;
      if (!byId.has(expectedId)) missingLiningPartners.push(expectedId);
      const floorId = `south-bay-tube-road-${segment[2]}`;
      const floor = byId.get(floorId);
      if (floor?.piece !== "excavated-road") missingLiningFloors.add(floorId);
      else if (!floorCoversAnchor(floor, position)) unsupportedLiningAnchors.push({placementId:id, floorId});
    }
    for (const wall of selected.filter(o => /^south-bay-tube-walls-[0-9]+$/.test(o.id))) {
      for (const [side, sign] of [["negative-z", -1], ["positive-z", 1]]) {
        // The tube is longitudinal in local X, including on rotated segments.
        // Require a solid box wholly on each side of the local centreline.
        const present = wall.solid === true && wall.parts?.some(part =>
          part.shape === "box" && part.solid !== false && part.size.every(n => n > 0) &&
          sign * part.position[2] > part.size[2] / 2);
        if (!present) missingWallSides.push({placementId:wall.id, side});
      }
    }
  }
  const unsupportedPavement = selected.filter(o =>
    ["surface", "landing"].includes(role(o)) && !hasEnabledCollision(o)
  ).map(o => ({role:role(o) + "-collision", placementId:o.id}));
  const footprints = selected.map(bounds);
  const extent = mergeBounds(footprints);
  const visualRevisionSha256 = routeVisualRevision(spec.id, selected, generated);
  const collisionPlacements = selected.filter(hasEnabledCollision);
  const colliderRevisionSha256 = digest(["avensky-installed-transport-collision-v1",spec.id,collisionPlacements.map(collisionDefinition)]);
  const revisionPairSha256 = digest(["avensky-installed-transport-pair-v1",spec.id,visualRevisionSha256,colliderRevisionSha256]);
  const solid = selected.filter(o=>o.solid !== false);
  const solidPartBoxes = solid.reduce((n,o)=>n+(o.parts ?? []).filter(p=>p.solid !== false).length,0);
  const authoredTerrainTriangles = solid.reduce((n,o)=>n+terrainTriangles(o),0);
  const colors = [...new Set(selected.map(o=>o.color).filter(Boolean))].slice(0,4);
  const visualDefinitions = groupedResources(selected,visualResourceDefinition,
    "avensky-installed-transport-visual-resource-v1", {field:"authoredVisualPerInstance",
      measure:authoredVisualPerInstance, label:"visual"});
  for (const color of ["white","yellow"]) {
    if (!generated[color].triangles) continue;
    visualDefinitions.push({ revisionSha256:digest(["avensky-installed-transport-paint-resource-v1",color,generated[color]]),
      kind:"generated-road-paint", instances:1, placementIds:[], roles:["markings"],
      sectorOwnership:generatedPaintOwnership(color,paint[color]) });
  }
  visualDefinitions.sort((a,b)=>a.revisionSha256.localeCompare(b.revisionSha256));
  const colliderDefinitions = groupedResources(collisionPlacements,colliderResourceDefinition,
    "avensky-installed-transport-collider-resource-v1", {field:"authoredCollisionPerInstance",
      measure:authoredCollisionPerInstance, label:"collider"});
  const placementPairs = placementResourcePairs(visualDefinitions,colliderDefinitions);
  return {
    id:spec.id, label:spec.label, kind:spec.kind,
    placementRevisions:Object.fromEntries(selected.map(object => [object.id, placementRevision(object)])),
    placementIds:selected.map(o=>o.id), roles, requiredRoles:spec.requiredRoles, missingRoles,
    unsupportedBarrierIds, unsupportedBarrierProfiles, barrierProfiles, invalidBarrierTerrain,
    unsupportedSupportIds, unsupportedPortalIds, unsupportedLiningIds, unsupportedPavement,
    ...(spec.id === "silver-strand-national-city-tunnel" && {missingWallSides, missingLiningPartners,
      missingLiningFloors:[...missingLiningFloors].sort(), unsupportedLiningAnchors}),
    visualRevisionSha256, colliderRevisionSha256, revisionPairSha256,
    paint: { explicitPlacementIds: selected.filter(o => o.piece === "road-markings").map(o => o.id), generated },
    resources:{ schema:"avensky-installed-transport-resources-v1", visualDefinitions, colliderDefinitions,
      placementPairs, measured:resourceMeasures(visualDefinitions,colliderDefinitions,placementPairs) },
    authored:{ placements:selected.length, solidPlacements:solid.length,
      visualOnlyPlacements:selected.length-solid.length, solidPartBoxes, terrainTriangles:authoredTerrainTriangles },
    bounds:extent,
    coverage:sectorCoverage(extent),
    discoveryCard:{ schema:"avensky-static-asset-card-v1", source:"committed-metadata-only",
      label:spec.label, kind:spec.kind, colors,
      dimensionsM:extent.max.map((v,i)=>Number((v-extent.min[i]).toFixed(3))),
      thumbnailSvg: footprintThumbnail(selected, footprints, extent),
      roles, detailTargetId:selected.find(o=>role(o)==="surface")?.id ?? selected[0].id },
  };
}

export function transportDependencyReceipt(world, cityRoadPaint, specs = installedTransportRoutes) {
  assert.equal(world?.map_id,"binational_practice");
  assert.equal(world?.authored_layout?.map_id,"binational_practice");
  const objects = world.authored_layout.objects;
  assert.ok(Array.isArray(objects));
  const ids = new Set();
  for (const o of objects) {
    assert.ok(typeof o.id === "string" && o.id && !ids.has(o.id), "duplicate or invalid placement identity");
    ids.add(o.id);
  }
  const claims = new Set();
  const missingAssemblies = [];
  const routes = [];
  for (const spec of specs) {
    const members = objects.filter(spec.match);
    if (!members.length) {
      missingAssemblies.push(spec.id);
      continue;
    }
    const receipt = routeReceipt(members,spec,cityRoadPaint);
    for (const id of receipt.placementIds) {
      assert.ok(!claims.has(id), "transport placement belongs to more than one receipt: " + id);
      claims.add(id);
    }
    routes.push(receipt);
  }
  const unresolvedDependencies = routes.flatMap(route => [
    ...route.missingRoles.map(role => ({routeId:route.id,role})),
    ...route.unsupportedBarrierIds.map(placementId => ({routeId:route.id,role:"barrier-collision",placementId})),
    ...route.unsupportedBarrierProfiles.map(placementId =>
      ({routeId:route.id,role:"barrier-vertical-profile",placementId})),
    ...route.invalidBarrierTerrain.map(entry => ({routeId:route.id, role:"barrier-terrain", ...entry})),
    ...route.unsupportedSupportIds.map(placementId => ({routeId:route.id,role:"support-collision",placementId})),
    ...route.unsupportedPortalIds.map(placementId => ({routeId:route.id,role:"portal-collision",placementId})),
    ...route.unsupportedLiningIds.map(placementId => ({routeId:route.id,role:"lining-collision",placementId})),
    ...(route.missingWallSides ?? []).map(entry => ({routeId:route.id,role:"wall-side-collision",...entry})),
    ...(route.missingLiningPartners ?? []).map(placementId => ({routeId:route.id,role:"lining-partner",placementId})),
    ...(route.missingLiningFloors ?? []).map(placementId => ({routeId:route.id,role:"lining-floor",placementId})),
    ...(route.unsupportedLiningAnchors ?? []).map(entry => ({routeId:route.id,role:"lining-floor-footprint",...entry})),
    ...route.unsupportedPavement.map(entry => ({routeId:route.id, ...entry})),
  ]);
  const visualDefinitions = new Map(), colliderDefinitions = new Map();
  for (const route of routes) {
    for (const resource of route.resources.visualDefinitions) visualDefinitions.set(resource.revisionSha256,resource);
    for (const resource of route.resources.colliderDefinitions) colliderDefinitions.set(resource.revisionSha256,resource);
  }
  const visualInstances = routes.reduce((n,route)=>n+route.resources.measured.visualInstances,0);
  const placementVisualInstances = routes.reduce((n,route)=>n+route.resources.measured.placementVisualInstances,0);
  const generatedPaintInstances = routes.reduce((n,route)=>n+route.resources.measured.generatedPaintInstances,0);
  const colliderInstances = routes.reduce((n,route)=>n+route.resources.measured.colliderInstances,0);
  const placementPairInstances = routes.reduce((n,route)=>n+route.resources.measured.placementPairInstances,0);
  const colliderPairedPlacementInstances = routes.reduce((n,route)=>
    n+route.resources.measured.colliderPairedPlacementInstances,0);
  const visualOnlyPlacementInstances = routes.reduce((n,route)=>
    n+route.resources.measured.visualOnlyPlacementInstances,0);
  return { schema:"avensky-installed-transport-dependencies-v1", mapId:world.map_id, routes,
    complete:missingAssemblies.length === 0 && unresolvedDependencies.length === 0, missingAssemblies, unresolvedDependencies,
    measured:{ authoredPlacements:routes.reduce((n,r)=>n+r.authored.placements,0),
      solidPlacements:routes.reduce((n,r)=>n+r.authored.solidPlacements,0),
      solidPartBoxes:routes.reduce((n,r)=>n+r.authored.solidPartBoxes,0),
      terrainTriangles:routes.reduce((n,r)=>n+r.authored.terrainTriangles,0),
      uniqueVisualDefinitions:visualDefinitions.size, visualInstances,
      uniquePlacementVisualDefinitions:[...visualDefinitions.values()].filter(resource=>
        resource.kind === "placement-definition").length, placementVisualInstances,
      uniqueGeneratedPaintDefinitions:[...visualDefinitions.values()].filter(resource=>
        resource.kind === "generated-road-paint").length, generatedPaintInstances,
      uniqueColliderDefinitions:colliderDefinitions.size, colliderInstances,
      placementPairInstances, colliderPairedPlacementInstances, visualOnlyPlacementInstances },
    nativeRuntime:{ bodies:null, colliders:null, collisionTriangles:null, memoryBytes:null, tickMs:null },
    limitations:[
      "Authored terrain triangles and boxes are source accounting, not native Rapier body or collider counts.",
      "Unique definitions are metadata digests of immutable source definitions; instances are authored placements or generated paint batches, not GPU draw calls.",
      "Static discovery cards contain metadata only; they do not load or render detailed model bytes.",
      "No browser, native driving, multiplayer, visual-quality or physical-device evidence is produced.",
    ] };
}

/** Build the bounded transport list consumed by editor discovery surfaces.
 * Cards contain only static source metadata. Detailed geometry and ownership
 * records remain behind transportDependencyDetail's explicit selection path. */
export function transportDependencyDiscoveryIndex(receipt, routeIds = receipt?.routes?.map(route => route.id)) {
  assert.equal(receipt?.schema, "avensky-installed-transport-dependencies-v1");
  assert.ok(Array.isArray(routeIds), "transport discovery routes must be an array");
  const routes = new Map(receipt.routes.map(route => [route.id, route]));
  assert.equal(routes.size, receipt.routes.length, "duplicate transport route identity");
  const selected = new Set();
  const cards = routeIds.map(routeId => {
    assert.ok(typeof routeId === "string" && routeId, "invalid transport discovery route");
    assert.ok(!selected.has(routeId), "duplicate transport discovery route: " + routeId);
    selected.add(routeId);
    const route = routes.get(routeId);
    assert.ok(route, "unknown transport route: " + routeId);
    const card = route.discoveryCard;
    assert.equal(card?.schema, "avensky-static-asset-card-v1");
    assert.equal(card.source, "committed-metadata-only");
    assert.equal(card.label, route.label, "transport card label disagrees with route");
    assert.equal(card.kind, route.kind, "transport card kind disagrees with route");
    assert.ok(Array.isArray(card.dimensionsM) && card.dimensionsM.length === 3 &&
      card.dimensionsM.every(value => Number.isFinite(value) && value >= 0),
    "invalid transport card dimensions");
    assert.ok(typeof card.thumbnailSvg === "string" &&
      /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 96 56">/.test(card.thumbnailSvg) &&
      !/(?:script|image|foreignObject|href|style|on[a-z]+=)/i.test(card.thumbnailSvg),
    "unsafe transport card thumbnail");
    assert.ok(route.placementIds.includes(card.detailTargetId),
      "transport card detail target outside route: " + card.detailTargetId);
    assert.equal(route.revisionPairSha256,
      digest(["avensky-installed-transport-pair-v1", route.id,
        route.visualRevisionSha256, route.colliderRevisionSha256]),
    "transport route revision pair mismatch");
    const pairs = validatedPlacementPairs(route.resources);
    const detailPair = pairs.find(pair => pair.placementId === card.detailTargetId);
    assert.ok(detailPair, "transport card detail target lacks a resource pair");
    const unresolved = receipt.unresolvedDependencies.filter(row => row.routeId === routeId);
    const resourceSummary = {
      uniqueVisualDefinitions:route.resources.measured.uniqueVisualDefinitions,
      visualInstances:route.resources.measured.visualInstances,
      uniqueColliderDefinitions:route.resources.measured.uniqueColliderDefinitions,
      colliderInstances:route.resources.measured.colliderInstances,
      placementPairInstances:route.resources.measured.placementPairInstances,
    };
    const entry = {routeId, label:card.label, kind:card.kind,
      routeRevisionPairSha256:route.revisionPairSha256,
      thumbnail:{svg:card.thumbnailSvg, colors:card.colors, dimensionsM:card.dimensionsM},
      roles:card.roles, resourceSummary,
      readiness:{complete:unresolved.length === 0, unresolvedDependencyCount:unresolved.length,
        missingRoles:route.missingRoles},
      detailRequest:{routeId, placementId:card.detailTargetId,
        resourcePairSha256:detailPair.pairRevisionSha256}};
    return {...entry, cardRevisionSha256:digest(["avensky-transport-discovery-card-v1", entry])};
  });
  const selectedRoutes = routeIds.map(routeId => routes.get(routeId));
  const routeVisualDefinitionReferences = cards.reduce((total,card) =>
    total + card.resourceSummary.uniqueVisualDefinitions, 0);
  const routeColliderDefinitionReferences = cards.reduce((total,card) =>
    total + card.resourceSummary.uniqueColliderDefinitions, 0);
  const measured = {cards:cards.length,
    uniqueVisualDefinitions:new Set(selectedRoutes.flatMap(route =>
      route.resources.visualDefinitions.map(resource => resource.revisionSha256))).size,
    routeVisualDefinitionReferences,
    visualInstances:cards.reduce((total,card) => total + card.resourceSummary.visualInstances, 0),
    uniqueColliderDefinitions:new Set(selectedRoutes.flatMap(route =>
      route.resources.colliderDefinitions.map(resource => resource.revisionSha256))).size,
    routeColliderDefinitionReferences,
    colliderInstances:cards.reduce((total,card) => total + card.resourceSummary.colliderInstances, 0)};
  return {schema:"avensky-transport-discovery-index-v1", source:"committed-metadata-only",
    mapId:receipt.mapId, cards, measured,
    indexRevisionSha256:digest(["avensky-transport-discovery-index-v1", receipt.mapId, cards, measured]),
    limitations:[
      "Cards contain static committed metadata only; no model, texture or material bytes were loaded.",
      "Resource counts describe authored metadata definitions and instances, not renderer or native allocations.",
      "Rendered quality, collision contact, memory, draw calls, frame time and gameplay remain separate evidence.",
    ]};
}

function validatedDiscoveryCards(index, label) {
  assert.equal(index?.schema, "avensky-transport-discovery-index-v1");
  assert.equal(index.source, "committed-metadata-only");
  assert.ok(typeof index.mapId === "string" && index.mapId, "invalid " + label + " discovery map");
  assert.ok(Array.isArray(index.cards), "invalid " + label + " discovery cards");
  const cards = new Map();
  for (const card of index.cards) {
    assert.ok(typeof card.routeId === "string" && card.routeId && !cards.has(card.routeId),
      "duplicate or invalid " + label + " discovery route");
    const {cardRevisionSha256, ...entry} = card;
    assert.equal(cardRevisionSha256,
      digest(["avensky-transport-discovery-card-v1", entry]),
    label + " discovery card revision mismatch: " + card.routeId);
    assert.match(card.routeRevisionPairSha256, /^[0-9a-f]{64}$/);
    assert.equal(card.detailRequest?.routeId, card.routeId);
    assert.ok(typeof card.detailRequest?.placementId === "string" && card.detailRequest.placementId);
    assert.match(card.detailRequest?.resourcePairSha256 ?? "", /^[0-9a-f]{64}$/);
    cards.set(card.routeId, card);
  }
  assert.equal(index.indexRevisionSha256,
    digest(["avensky-transport-discovery-index-v1", index.mapId, index.cards, index.measured]),
  label + " discovery index revision mismatch");
  return cards;
}

/** Plan a bounded static-card handoff without fetching detailed model bytes.
 * One selected detail request may survive unchanged or be explicitly reloaded
 * after the replacement index commits. */
export function planTransportDiscoveryTransition(current, next, selectedRouteId) {
  const before = validatedDiscoveryCards(current, "current");
  const after = validatedDiscoveryCards(next, "next");
  assert.equal(next.mapId, current.mapId, "transport discovery map changed");
  const routeIds = [...new Set([...before.keys(), ...after.keys()])].sort();
  const routes = routeIds.map(routeId => {
    const currentCard = before.get(routeId), nextCard = after.get(routeId);
    const state = !currentCard ? "add" : !nextCard ? "remove" :
      currentCard.cardRevisionSha256 === nextCard.cardRevisionSha256 ? "reuse" : "update";
    return {routeId, state,
      currentCardRevisionSha256:currentCard?.cardRevisionSha256 ?? null,
      nextCardRevisionSha256:nextCard?.cardRevisionSha256 ?? null};
  });
  let detail = {disposition:"none", current:null, next:null, refreshMetadataFromCard:null};
  if (selectedRouteId !== undefined && selectedRouteId !== null) {
    assert.ok(typeof selectedRouteId === "string" && before.has(selectedRouteId),
      "selected detail route is not in the current discovery index");
    const currentCard = before.get(selectedRouteId);
    const nextCard = after.get(selectedRouteId);
    const currentRequest = currentCard.detailRequest;
    const nextRequest = nextCard?.detailRequest ?? null;
    const disposition = !nextRequest ? "release-after-commit" :
      currentRequest.resourcePairSha256 === nextRequest.resourcePairSha256 ? "retain" : "reload-after-commit";
    // Retain the immutable pair. Resolve the replacement card for its placement and reader ownership.
    const refreshMetadataFromCard = disposition === "retain" &&
      currentCard.cardRevisionSha256 !== nextCard.cardRevisionSha256 ? nextCard.cardRevisionSha256 : null;
    detail = {disposition, current:currentRequest, next:nextRequest, refreshMetadataFromCard};
  }
  const count = state => routes.filter(route => route.state === state).length;
  return {schema:"avensky-transport-discovery-transition-v1", source:"committed-metadata-only",
    mapId:current.mapId,
    currentIndexRevisionSha256:current.indexRevisionSha256,
    nextIndexRevisionSha256:next.indexRevisionSha256,
    sequence:["prepare-static-cards","commit-index","release-retired-cards"],
    routes, detail,
    measured:{currentCards:current.cards.length,nextCards:next.cards.length,
      add:count("add"),update:count("update"),reuse:count("reuse"),remove:count("remove"),
      selectedDetailRequests:detail.disposition === "none" ? 0 : 1},
    limitations:[
      "The handoff covers bounded committed metadata and SVG cards only; it does not load a detailed model.",
      "A detail reload is a request contract, not observed renderer, texture, native collider or memory lifetime.",
    ]};
}

// Project which immutable definitions would be retained by a set of active
// 512 m readers. This is an offline ownership calculation only: it neither
// allocates nor releases renderer, model or native collider resources.
export function projectTransportResourceReferences(resources, activeCells) {
  return projectReaders(resources, activeCells, validatedPlacementPairs(resources));
}

/** Combine active readers from separate route assemblies into one world-level
 * resource view. A sector reader owns an immutable definition once even when
 * two route receipts reference it, while distinct placement instances retain
 * their own IDs and visual/collider pair state. */
export function projectTransportRouteResourceUnion(receipt, selections) {
  assert.equal(receipt?.schema, "avensky-installed-transport-dependencies-v1");
  assert.ok(Array.isArray(selections), "transport route selections must be an array");
  const routes = new Map(receipt.routes.map(route => [route.id, route]));
  assert.equal(routes.size, receipt.routes.length, "duplicate transport route identity");
  const selected = new Set();
  const projections = selections.map(selection => {
    assert.ok(selection && typeof selection === "object" && !Array.isArray(selection) &&
      typeof selection.routeId === "string" && Array.isArray(selection.activeCells),
    "invalid transport route selection");
    assert.ok(!selected.has(selection.routeId), "duplicate transport route selection: " + selection.routeId);
    selected.add(selection.routeId);
    const route = routes.get(selection.routeId);
    assert.ok(route, "unknown transport route: " + selection.routeId);
    return {routeId:route.id, revisionPairSha256:route.revisionPairSha256,
      projection:projectTransportResourceReferences(route.resources, selection.activeCells)};
  });

  const mergeDefinitions = field => {
    const merged = new Map();
    for (const {routeId, projection} of projections) {
      for (const row of projection[field].filter(candidate => candidate.sectorReferences > 0)) {
        const current = merged.get(row.revisionSha256) ?? {revisionSha256:row.revisionSha256,
          kind:row.kind, routeIds:new Set(), readerCells:new Map(), instanceIds:new Set(),
          triangleReferences:new Map(),
          ...sourceWorkloadMetadata(row)};
        assert.equal(current.kind, row.kind, `conflicting ${field} resource kind`);
        for (const workload of ["authoredVisualPerInstance", "authoredCollisionPerInstance"]) {
          assert.equal(row[workload] !== undefined,current[workload] !== undefined,
            `conflicting ${field} authored source workload availability`);
          if (row[workload] !== undefined) assert.deepEqual(row[workload],current[workload],
            `conflicting ${field} authored source workload`);
        }
        current.routeIds.add(routeId);
        for (const cell of row.readerCells) current.readerCells.set(cellKey(cell), cell);
        for (const entry of row.readerTriangleReferences ?? []) {
          const key = cellKey(entry.cell), previous = current.triangleReferences.get(key);
          if (previous !== undefined) assert.equal(previous,entry.triangles,
            `conflicting ${field} triangle references`);
          current.triangleReferences.set(key,entry.triangles);
        }
        for (const id of row.instanceIds) current.instanceIds.add(id);
        merged.set(row.revisionSha256, current);
      }
    }
    return [...merged.values()].sort((a,b) => a.revisionSha256.localeCompare(b.revisionSha256)).map(row => {
      const readerCells = [...row.readerCells.values()].sort(compareCell);
      const readerTriangleReferences = [...row.triangleReferences].map(([key,triangles]) =>
        ({cell:key.split(",").map(Number),triangles})).sort((a,b)=>compareCell(a.cell,b.cell));
      return {revisionSha256:row.revisionSha256, kind:row.kind,
        routeIds:[...row.routeIds].sort(), sectorReferences:readerCells.length,
        readerCells, instanceIds:[...row.instanceIds].sort(),
        ...sourceWorkloadMetadata(row),
        ...(readerTriangleReferences.length && {readerTriangleReferences,
          triangleReferences:readerTriangleReferences.reduce((sum,entry)=>sum+entry.triangles,0)})};
    });
  };
  const pairRows = new Map();
  for (const {routeId, projection} of projections) {
    for (const row of projection.placementPairs.filter(candidate => candidate.sectorReferences > 0)) {
      const current = pairRows.get(row.placementId) ?? {placementId:row.placementId,
        visualRevisionSha256:row.visualRevisionSha256,
        colliderRevisionSha256:row.colliderRevisionSha256,
        pairRevisionSha256:row.pairRevisionSha256,
        routeIds:new Set(), readerCells:new Map()};
      assert.equal(current.pairRevisionSha256, row.pairRevisionSha256,
        "conflicting cross-route placement resource pair: " + row.placementId);
      assert.equal(current.visualRevisionSha256, row.visualRevisionSha256,
        "conflicting cross-route placement visual: " + row.placementId);
      assert.equal(current.colliderRevisionSha256, row.colliderRevisionSha256,
        "conflicting cross-route placement collider: " + row.placementId);
      current.routeIds.add(routeId);
      for (const cell of row.readerCells) current.readerCells.set(cellKey(cell), cell);
      pairRows.set(row.placementId, current);
    }
  }
  const placementPairs = [...pairRows.values()].sort((a,b) => a.placementId.localeCompare(b.placementId)).map(row => {
    const readerCells = [...row.readerCells.values()].sort(compareCell);
    return {placementId:row.placementId, visualRevisionSha256:row.visualRevisionSha256,
      colliderRevisionSha256:row.colliderRevisionSha256, pairRevisionSha256:row.pairRevisionSha256,
      routeIds:[...row.routeIds].sort(), sectorReferences:readerCells.length, readerCells};
  });
  const visualDefinitions = mergeDefinitions("visualDefinitions");
  const colliderDefinitions = mergeDefinitions("colliderDefinitions");
  const activeCells = [...new Map(projections.flatMap(({projection}) => projection.activeCells)
    .map(cell => [cellKey(cell), cell])).values()].sort(compareCell);
  const references = rows => rows.reduce((total,row) => total + row.sectorReferences, 0);
  const visualSource = activeVisualSourceMeasures(visualDefinitions, placementPairs);
  const collisionSource = activeCollisionSourceMeasures(colliderDefinitions);
  return {schema:"avensky-transport-route-resource-union-v1", cellSizeM:512,
    activeCells,
    routes:projections.map(({routeId,revisionPairSha256,projection}) =>
      ({routeId, revisionPairSha256, activeCells:projection.activeCells})),
    visualDefinitions, colliderDefinitions, placementPairs,
    measured:{activeVisualDefinitions:visualDefinitions.length,
      visualSectorReferences:references(visualDefinitions),
      generatedPaintTriangleReferences:visualDefinitions.reduce((sum,row)=>sum+(row.triangleReferences ?? 0),0),
      ...visualSource,
      activeColliderDefinitions:colliderDefinitions.length,
      colliderSectorReferences:references(colliderDefinitions),
      ...collisionSource,
      activePlacementPairs:placementPairs.length,
      placementPairSectorReferences:references(placementPairs)},
    limitations:[
      "Cross-route sector references are an offline union of committed bounds, not observed runtime residency.",
      "No model, texture, renderer, physics world or native collider resource was allocated or released.",
    ]};
}

function validatedPlacementPairs(resources) {
  assert.equal(resources?.schema, "avensky-installed-transport-resources-v1");
  const pairs = placementResourcePairs(resources.visualDefinitions, resources.colliderDefinitions);
  if (resources.placementPairs !== undefined) {
    assert.deepEqual(resources.placementPairs, pairs, "placement pairs disagree with resource definitions");
  }
  return pairs;
}

function projectReaders(resources, activeCells, pairs) {
  assert.ok(Array.isArray(activeCells), "active transport cells must be an array");
  const active = new Map();
  for (const cell of activeCells) {
    assert.ok(Array.isArray(cell) && cell.length === 2 && cell.every(Number.isSafeInteger),
      "invalid active transport cell");
    const key = cellKey(cell);
    assert.ok(!active.has(key), "duplicate active transport cell: " + key);
    active.set(key,[...cell]);
  }
  const cells = [...active.values()].sort(compareCell);
  const project = definitions => definitions.map(definition => {
    assert.ok(["avensky-resource-sector-ownership-v1","avensky-resource-sector-ownership-v2"]
      .includes(definition.sectorOwnership?.schema), "unsupported transport resource ownership schema");
    const readers = definition.sectorOwnership.readerCells.filter(reader => active.has(cellKey(reader.cell)));
    const instanceIds = [...new Set(readers.flatMap(reader => reader.instanceIds))].sort();
    const exact = definition.sectorOwnership.schema === "avensky-resource-sector-ownership-v2";
    if (exact) assert.ok(readers.every(reader => Number.isSafeInteger(reader.triangleReferences) &&
      reader.triangleReferences > 0), "missing generated paint triangle references");
    const readerTriangleReferences = exact ? readers.map(reader =>
      ({cell:reader.cell,triangles:reader.triangleReferences})) : [];
    return {revisionSha256:definition.revisionSha256, kind:definition.kind,
      sectorReferences:readers.length, readerCells:readers.map(reader=>reader.cell), instanceIds,
      ...sourceWorkloadMetadata(definition),
      ...(exact && {readerTriangleReferences,
        triangleReferences:readerTriangleReferences.reduce((sum,row)=>sum+row.triangles,0)})};
  }).sort((a,b)=>a.revisionSha256.localeCompare(b.revisionSha256));
  const visualDefinitions = project(resources.visualDefinitions);
  const colliderDefinitions = project(resources.colliderDefinitions);
  const placementPairs = pairs.map(({coverage, ...pair}) => {
    const readerCells = coverageCells(coverage).filter(cell => active.has(cellKey(cell)));
    return {...pair, sectorReferences:readerCells.length, readerCells};
  });
  const retained = definitions => definitions.filter(definition=>definition.sectorReferences > 0);
  const visualSource = activeVisualSourceMeasures(visualDefinitions, placementPairs);
  const collisionSource = activeCollisionSourceMeasures(colliderDefinitions);
  return {schema:"avensky-transport-resource-reference-projection-v1", cellSizeM:512,
    activeCells:cells, visualDefinitions, colliderDefinitions, placementPairs,
    measured:{activeVisualDefinitions:retained(visualDefinitions).length,
      visualSectorReferences:visualDefinitions.reduce((n,definition)=>n+definition.sectorReferences,0),
      generatedPaintTriangleReferences:visualDefinitions.reduce((n,definition)=>
        n+(definition.triangleReferences ?? 0),0),
      ...visualSource,
      activeColliderDefinitions:retained(colliderDefinitions).length,
      colliderSectorReferences:colliderDefinitions.reduce((n,definition)=>n+definition.sectorReferences,0),
      ...collisionSource,
      activePlacementPairs:retained(placementPairs).length,
      placementPairSectorReferences:placementPairs.reduce((n,pair)=>n+pair.sectorReferences,0)},
    limitations:[
      "Sector references are an offline projection from committed placement bounds, not observed runtime residency.",
      "No model, texture, renderer, physics world or native collider resource was allocated or released.",
    ]};
}

function transitionRows(currentRows, nextRows, identity) {
  const current = new Map(currentRows.map(row => [identity(row), row]));
  const next = new Map(nextRows.map(row => [identity(row), row]));
  assert.equal(current.size, currentRows.length, "duplicate current transport resource identity");
  assert.equal(next.size, nextRows.length, "duplicate next transport resource identity");
  const rows = [...new Set([...current.keys(), ...next.keys()])].sort().map(id => {
    const before = current.get(id), after = next.get(id);
    const currentSectorReferences = before?.sectorReferences ?? 0;
    const nextSectorReferences = after?.sectorReferences ?? 0;
    const state = currentSectorReferences === 0 ? "add"
      : nextSectorReferences === 0 ? "release" : "retain";
    return {id, state, currentSectorReferences, nextSectorReferences,
      currentInstanceIds:before?.instanceIds ?? [], nextInstanceIds:after?.instanceIds ?? []};
  }).filter(row => row.currentSectorReferences > 0 || row.nextSectorReferences > 0);
  return {
    add:rows.filter(row => row.state === "add"),
    retain:rows.filter(row => row.state === "retain"),
    release:rows.filter(row => row.state === "release"),
  };
}

function prepareFailureRows(rows) {
  const retainCurrent = [...rows.retain, ...rows.release].map(row => ({
    id:row.id, sectorReferences:row.currentSectorReferences,
    instanceIds:row.currentInstanceIds,
  })).sort((a,b)=>a.id.localeCompare(b.id));
  const discardPrepared = rows.add.map(row => ({
    id:row.id, sectorReferences:row.nextSectorReferences,
    instanceIds:row.nextInstanceIds,
  })).sort((a,b)=>a.id.localeCompare(b.id));
  return {retainCurrent, discardPrepared};
}

function commitSuccessRows(rows) {
  const activatePrepared = rows.add.map(row => ({
    id:row.id, sectorReferences:row.nextSectorReferences,
    instanceIds:row.nextInstanceIds,
  })).sort((a,b)=>a.id.localeCompare(b.id));
  const retainShared = rows.retain.map(row => ({
    id:row.id, sectorReferences:row.nextSectorReferences,
    instanceIds:row.nextInstanceIds,
  })).sort((a,b)=>a.id.localeCompare(b.id));
  const releaseRetired = rows.release.map(row => ({
    id:row.id, sectorReferences:row.currentSectorReferences,
    instanceIds:row.currentInstanceIds,
  })).sort((a,b)=>a.id.localeCompare(b.id));
  return {activatePrepared, retainShared, releaseRetired};
}

// Describe a create-before-remove handoff for immutable transport definitions.
// This remains a source-only plan: the consumer owns allocation, commit and
// disposal, and must not release the current projection before additions are
// ready. Shared revisions stay retained even when their placement instances
// change between the two reader sets.
export function planTransportResourceTransition(resources, currentCells, nextCells) {
  // All three projections inspect the same synchronous snapshot. Validate again on every call.
  const pairs = validatedPlacementPairs(resources);
  const current = projectReaders(resources,currentCells,pairs);
  const next = projectReaders(resources,nextCells,pairs);
  const handoffCells = [...new Map([...current.activeCells,...next.activeCells]
    .map(cell => [cellKey(cell),cell])).values()].sort(compareCell);
  const handoff = projectReaders(resources,handoffCells,pairs);
  const active = rows => rows.filter(row => row.sectorReferences > 0);
  const visualDefinitions = transitionRows(active(current.visualDefinitions),
    active(next.visualDefinitions), row => row.revisionSha256);
  const colliderDefinitions = transitionRows(active(current.colliderDefinitions),
    active(next.colliderDefinitions), row => row.revisionSha256);
  const activePairs = projection => active(projection.placementPairs).map(pair =>
    ({...pair, instanceIds:[pair.placementId]}));
  const placementPairs = transitionRows(activePairs(current), activePairs(next),
    row => row.placementId + ":" + row.pairRevisionSha256);
  const counts = rows => ({add:rows.add.length, retain:rows.retain.length,
    release:rows.release.length});
  const failureRows = rows => {
    const failure = prepareFailureRows(rows);
    return {...failure, measured:{retainCurrent:failure.retainCurrent.length,
      discardPrepared:failure.discardPrepared.length, releaseCurrent:0}};
  };
  const successRows = rows => {
    const success = commitSuccessRows(rows);
    return {...success, measured:{activatePrepared:success.activatePrepared.length,
      retainShared:success.retainShared.length,
      releaseRetired:success.releaseRetired.length,
      resultingActive:success.activatePrepared.length + success.retainShared.length,
      releaseBeforeCommit:0}};
  };
  const commitSuccess = {sequence:["commit-next-readers","release-retired"],
    activeCells:next.activeCells,
    visualDefinitions:successRows(visualDefinitions),
    colliderDefinitions:successRows(colliderDefinitions),
    placementPairs:successRows(placementPairs),
    limitation:"This describes source ownership after a successful commit; it does not observe runtime activation or disposal."};
  assert.equal(commitSuccess.visualDefinitions.measured.resultingActive,
    next.measured.activeVisualDefinitions, "committed visual definitions disagree with next readers");
  assert.equal(commitSuccess.colliderDefinitions.measured.resultingActive,
    next.measured.activeColliderDefinitions, "committed collider definitions disagree with next readers");
  assert.equal(commitSuccess.placementPairs.measured.resultingActive,
    next.measured.activePlacementPairs, "committed placement pairs disagree with next readers");
  return {schema:"avensky-transport-resource-transition-v1", cellSizeM:512,
    currentCells:current.activeCells, nextCells:next.activeCells, handoffCells,
    sequence:["prepare-additions","commit-next-readers","release-retired"],
    visualDefinitions, colliderDefinitions, placementPairs,
    prepareFailure:{sequence:["retain-current-readers","discard-prepared-additions"],
      activeCells:current.activeCells,
      visualDefinitions:failureRows(visualDefinitions),
      colliderDefinitions:failureRows(colliderDefinitions),
      placementPairs:failureRows(placementPairs),
      limitation:"This describes source ownership after a failed prepare; it does not observe runtime rollback or disposal."},
    commitSuccess,
    measured:{current:current.measured, handoff:handoff.measured, next:next.measured,
      visualDefinitions:counts(visualDefinitions),
      colliderDefinitions:counts(colliderDefinitions), placementPairs:counts(placementPairs)},
    limitations:[
      "This is an offline create-before-remove plan from committed bounds, not an observed runtime transition.",
      "No model, texture, renderer, physics world or native collider resource was allocated or released.",
    ]};
}

// Resolve one trusted committed placement after a lightweight discovery-card
// selection. This returns source metadata only; model/texture bytes and runtime
// renderer or collider allocation remain outside the audit process.
export function transportDependencyDetail(world, receipt, routeId, placementId) {
  assert.equal(receipt.schema, "avensky-installed-transport-dependencies-v1");
  assert.equal(receipt.mapId, world.map_id);
  const route = receipt.routes.find(entry => entry.id === routeId);
  assert.ok(route, "unknown transport route: " + routeId);
  const target = placementId ?? route.discoveryCard.detailTargetId;
  assert.ok(route.placementIds.includes(target), "detail target outside transport route: " + target);
  const object = world.authored_layout.objects.find(entry => entry.id === target);
  assert.ok(object, "missing transport detail target: " + target);
  const visualSha256 = digest(["avensky-installed-transport-visual-resource-v1",
    visualResourceDefinition(object)]);
  const visual = route.resources.visualDefinitions.filter(entry => entry.placementIds.includes(target));
  assert.equal(visual.length, 1, "expected one visual definition for detail target");
  assert.equal(visual[0].revisionSha256, visualSha256);
  const collider = route.resources.colliderDefinitions.filter(entry => entry.placementIds.includes(target));
  assert.ok(collider.length <= 1, "expected at most one collider definition for detail target");
  const colliderSha256 = hasEnabledCollision(object)
    ? digest(["avensky-installed-transport-collider-resource-v1",
      colliderResourceDefinition(object)]) : null;
  assert.equal(collider.length, colliderSha256 ? 1 : 0);
  if (colliderSha256) assert.equal(collider[0].revisionSha256, colliderSha256);
  const extent = bounds(object);
  const coverage = sectorCoverage(extent);
  // Immutable revisions survive translation. Bind the selected instance to
  // its actual cells before returning the shared definitions' reader lists.
  const checkCoverage = recorded => assert.deepEqual(recorded, coverage,
    "selected placement coverage disagrees with current bounds: " + target);
  checkCoverage(indexedPlacementResources(visual, "visual").get(target).coverage);
  if (colliderSha256) checkCoverage(indexedPlacementResources(collider, "collider").get(target).coverage);
  const resourcePairSha256 = pairDigest(visualSha256, colliderSha256);
  if (route.resources.placementPairs !== undefined) {
    const pairs = route.resources.placementPairs.filter(entry => entry.placementId === target);
    assert.equal(pairs.length, 1, "expected one visual/collider pair for detail target");
    checkCoverage(pairs[0].coverage);
    assert.equal(pairs[0].visualRevisionSha256, visualSha256);
    assert.equal(pairs[0].colliderRevisionSha256, colliderSha256);
    assert.equal(pairs[0].pairRevisionSha256, resourcePairSha256, "resource pair digest mismatch");
  }
  const placementRevisionSha256 = placementRevision(object);
  if (route.placementRevisions !== undefined) {
    assert.equal(route.placementRevisions[target], placementRevisionSha256,
      "selected placement revision disagrees with the receipt: " + target);
  } else {
    // Older receipts bound the transform only in the route-wide visual digest.
    const byId = new Map(world.authored_layout.objects.map(entry => [entry.id, entry]));
    const placements = route.placementIds.map(id => {
      const member = byId.get(id);
      assert.ok(member, "missing placement from legacy route: " + id);
      return member;
    });
    assert.equal(routeVisualRevision(route.id, placements, route.paint.generated), route.visualRevisionSha256,
      "legacy route placement revision disagrees with the receipt");
  }
  return { schema:"avensky-transport-dependency-detail-v1", source:"committed-metadata-only",
    mapId:receipt.mapId, routeRevisionPairSha256:route.revisionPairSha256,
    routeId:route.id, routeLabel:route.label, placementId:target, role:role(object),
    bounds:extent, coverage, placementRevisionSha256, resourcePairSha256,
    visual:{revisionSha256:visualSha256, sharedInstances:visual[0].instances,
      sectorOwnership:visual[0].sectorOwnership, definition:visualResourceDefinition(object)},
    collider:colliderSha256 ? {revisionSha256:colliderSha256,
      sharedInstances:collider[0].instances, sectorOwnership:collider[0].sectorOwnership,
      definition:colliderResourceDefinition(object)} : null,
    limitations:[
      "Detail contains committed source metadata only; no model or texture bytes were loaded.",
      "It does not prove rendered quality, native collision, draw calls, memory, frame time or gameplay.",
    ] };
}

/** Compare exact resource receipts without treating unrelated whole-map edits as asset changes. */
export function compareTransportDependencyReceipts(control, candidate) {
  assert.equal(control?.schema, "avensky-installed-transport-dependencies-v1");
  assert.equal(candidate?.schema, control.schema);
  assert.equal(candidate.mapId, control.mapId);
  const controls = new Map(control.routes.map(route => [route.id, route]));
  const candidates = new Map(candidate.routes.map(route => [route.id, route]));
  assert.equal(controls.size, control.routes.length, "duplicate control route identity");
  assert.equal(candidates.size, candidate.routes.length, "duplicate candidate route identity");
  const routeIds = [...new Set([...controls.keys(), ...candidates.keys()])].sort();
  const routes = routeIds.map(id => {
    const before = controls.get(id), after = candidates.get(id);
    if (!before || !after) return { id, status:before ? "removed" : "added", changed:["assembly"] };
    const fields = {
      placements:before.placementIds,
      unsupportedBarrierIds:before.unsupportedBarrierIds ?? [],
      unsupportedBarrierProfiles:before.unsupportedBarrierProfiles ?? [],
      invalidBarrierTerrain:before.invalidBarrierTerrain ?? [],
      unsupportedSupportIds:before.unsupportedSupportIds ?? [],
      unsupportedPortalIds:before.unsupportedPortalIds ?? [],
      unsupportedLiningIds:before.unsupportedLiningIds ?? [],
      missingWallSides:before.missingWallSides ?? [],
      missingLiningPartners:before.missingLiningPartners ?? [],
      missingLiningFloors:before.missingLiningFloors ?? [],
      unsupportedLiningAnchors:before.unsupportedLiningAnchors ?? [],
      unsupportedPavement:before.unsupportedPavement ?? [],
      roles:[before.roles,before.requiredRoles,before.missingRoles],
      visual:before.visualRevisionSha256,
      collider:before.colliderRevisionSha256,
      pair:before.revisionPairSha256,
      paint:before.paint,
      resources:before.resources,
      bounds:before.bounds,
      coverage:before.coverage,
      discoveryCard:before.discoveryCard,
    };
    const next = {
      placements:after.placementIds,
      unsupportedBarrierIds:after.unsupportedBarrierIds ?? [],
      unsupportedBarrierProfiles:after.unsupportedBarrierProfiles ?? [],
      invalidBarrierTerrain:after.invalidBarrierTerrain ?? [],
      unsupportedSupportIds:after.unsupportedSupportIds ?? [],
      unsupportedPortalIds:after.unsupportedPortalIds ?? [],
      unsupportedLiningIds:after.unsupportedLiningIds ?? [],
      missingWallSides:after.missingWallSides ?? [],
      missingLiningPartners:after.missingLiningPartners ?? [],
      missingLiningFloors:after.missingLiningFloors ?? [],
      unsupportedLiningAnchors:after.unsupportedLiningAnchors ?? [],
      unsupportedPavement:after.unsupportedPavement ?? [],
      roles:[after.roles,after.requiredRoles,after.missingRoles],
      visual:after.visualRevisionSha256,
      collider:after.colliderRevisionSha256,
      pair:after.revisionPairSha256,
      paint:after.paint,
      resources:after.resources,
      bounds:after.bounds,
      coverage:after.coverage,
      discoveryCard:after.discoveryCard,
    };
    const changed = Object.keys(fields).filter(field => digest(fields[field]) !== digest(next[field]));
    return { id, status:changed.length ? "changed" : "stable", changed,
      controlPairSha256:before.revisionPairSha256, candidatePairSha256:after.revisionPairSha256 };
  });
  const changedRouteIds = routes.filter(route => route.status !== "stable").map(route => route.id);
  const controlReceiptSha256 = control.receiptSha256 ?? digest({
    schema:control.schema,mapId:control.mapId,routes:control.routes,complete:control.complete,
    missingAssemblies:control.missingAssemblies,unresolvedDependencies:control.unresolvedDependencies,
  });
  const candidateReceiptSha256 = candidate.receiptSha256 ?? digest({
    schema:candidate.schema,mapId:candidate.mapId,routes:candidate.routes,complete:candidate.complete,
    missingAssemblies:candidate.missingAssemblies,unresolvedDependencies:candidate.unresolvedDependencies,
  });
  return { schema:"avensky-installed-transport-comparison-v1", mapId:control.mapId,
    control:{revision:control.revision ?? null,mapSha256:control.mapSha256 ?? null,receiptSha256:controlReceiptSha256,
      complete:control.complete},
    candidate:{revision:candidate.revision ?? null,mapSha256:candidate.mapSha256 ?? null,
      receiptSha256:candidateReceiptSha256,complete:candidate.complete},
    compatible:control.complete && candidate.complete && changedRouteIds.length === 0,
    wholeMapRevisionChanged:control.mapSha256 !== candidate.mapSha256,
    transportReceiptChanged:controlReceiptSha256 !== candidateReceiptSha256,
    changedRouteIds, routes,
    limitations:[
      "Compatibility covers committed transport metadata, generated paint and static discovery cards only.",
      "It does not prove native collision, rendered appearance, driving, multiplayer or device performance.",
    ] };
}

// Materialize only the trusted first-party generator source at the same commit as the map.
// Each invocation gets a separate module URL, including its transitive TS and JSON imports.
async function withInstalledTransportSource(revision, inspect) {
  assert.match(revision, /^[0-9a-f]{40}$/);
  const git = (...args) => execFileSync("git", args, { cwd: root, maxBuffer: 64 * 1024 * 1024 });
  assert.equal(git("cat-file", "-t", revision).toString().trim(), "commit");
  const source = git("show", revision + ":" + mapPath);
  const builder = "frontend/src/worldBuilder";
  const generatorPath = builder + "/scene/cityRoadPaint.ts";
  const scratch = mkdtempSync(join(tmpdir(), "avensky-road-paint-"));
  try {
    const archive = git("archive", revision, "--", builder);
    execFileSync("tar", ["-xf", "-", "-C", scratch], {input: archive});
    const {cityRoadPaint} = await import(pathToFileURL(join(scratch, generatorPath)).href);
    return inspect({world:JSON.parse(source), cityRoadPaint, generatorPath, mapSha256:sha256(source)});
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function installedTransportDependencyReceipt(revision, routeId) {
  return withInstalledTransportSource(revision, ({world, cityRoadPaint, generatorPath, mapSha256}) => {
    const receipt = transportDependencyReceipt(world, cityRoadPaint,
      routeId === undefined ? installedTransportRoutes : [transportRouteSpec(routeId)]);
    return { evidence:"offline committed transport assembly metadata and isolated paint generation",
      revision, generatorPath, mapPath, mapSha256, receiptSha256:digest(receipt), ...receipt };
  });
}

export function installedTransportDependencyDetail(revision, routeId, placementId) {
  return withInstalledTransportSource(revision, ({world, cityRoadPaint, mapSha256}) => {
    const receipt = transportDependencyReceipt(world, cityRoadPaint, [transportRouteSpec(routeId)]);
    return {revision, mapPath, mapSha256, ...transportDependencyDetail(world, receipt, routeId, placementId)};
  });
}

export function installedTransportDependencyDiscoveryIndex(revision, routeIds) {
  return withInstalledTransportSource(revision, ({world, cityRoadPaint, mapSha256}) => {
    const specs = routeIds === undefined ? installedTransportRoutes : routeIds.map(transportRouteSpec);
    const receipt = transportDependencyReceipt(world, cityRoadPaint, specs);
    return {evidence:"offline source-bound static transport discovery metadata",
      revision, mapPath, mapSha256,
      index:transportDependencyDiscoveryIndex(receipt, routeIds)};
  });
}

export async function installedTransportDiscoveryTransition(controlRevision, candidateRevision,
    selectedRouteId) {
  const [control,candidate] = await Promise.all([
    installedTransportDependencyDiscoveryIndex(controlRevision),
    installedTransportDependencyDiscoveryIndex(candidateRevision),
  ]);
  return {evidence:"offline source-bound static transport discovery handoff",
    controlRevision,candidateRevision,
    controlMapSha256:control.mapSha256,candidateMapSha256:candidate.mapSha256,
    transition:planTransportDiscoveryTransition(control.index,candidate.index,selectedRouteId)};
}

export function installedTransportResourceReferences(revision, routeId, activeCells) {
  return withInstalledTransportSource(revision, ({world, cityRoadPaint, mapSha256}) => {
    const receipt = transportDependencyReceipt(world, cityRoadPaint, [transportRouteSpec(routeId)]);
    const route = receipt.routes.find(entry => entry.id === routeId);
    assert.ok(route, "unknown transport route: " + routeId);
    return { evidence:"offline source-bound transport resource reference projection",
      revision, mapPath, mapSha256, routeId, revisionPairSha256:route.revisionPairSha256,
      projection:projectTransportResourceReferences(route.resources,activeCells) };
  });
}

export function installedTransportRouteResourceUnion(revision, selections) {
  return withInstalledTransportSource(revision, ({world, cityRoadPaint, mapSha256}) => {
    const receipt = transportDependencyReceipt(world, cityRoadPaint);
    return {evidence:"offline source-bound multi-route resource union",
      revision, mapPath, mapSha256,
      union:projectTransportRouteResourceUnion(receipt,selections)};
  });
}

export function installedTransportResourceTransition(revision, routeId, currentCells, nextCells) {
  return withInstalledTransportSource(revision, ({world, cityRoadPaint, mapSha256}) => {
    const receipt = transportDependencyReceipt(world,cityRoadPaint, [transportRouteSpec(routeId)]);
    const route = receipt.routes.find(row => row.id === routeId);
    assert.ok(route, "unknown transport route: " + routeId);
    return {evidence:"offline source-bound transport create-before-remove plan",
      revision, mapPath, mapSha256, routeId, revisionPairSha256:route.revisionPairSha256,
      transition:planTransportResourceTransition(route.resources,currentCells,nextCells)};
  });
}

// Apply only the road owner’s named support replacements to a disposable view.
export function compareReceiverAssets(world, cityRoadPaint, release, fit) {
  assert.equal(release.mapId, world.map_id);
  assert.equal(release.releaseId, fit.releaseId);
  assert.equal(release.sourceRevision, fit.revision);
  assert.equal(release.navigationSha256, fit.navigationSha256);
  assert.equal(release.collisionSha256, fit.collisionSha256);
  assert.equal(digest(fit.replacements), fit.candidateSha256, "collision replacement digest");
  assert.equal(digest(fit.navigationReplacements), fit.navigationCandidateSha256, "navigation replacement digest");
  const supportIds = new Set(release.supports.map(s => s.id));
  assert.ok(supportIds.size && supportIds.size === release.supports.length, "expected unique support IDs");
  const objects = world.authored_layout.objects;
  const members = objects.filter(o => supportIds.has(o.id));
  const records = new Map(release.supports.map(s => [s.id, s.recordSha256]));
  assert.equal(members.length, supportIds.size, "missing support");
  for (const member of members) assert.equal(digest(member), records.get(member.id), "support record digest");
  const replacements = new Map(fit.replacements.map(o => [o.id, o]));
  assert.ok(replacements.size && replacements.size === fit.replacements.length, "expected unique replacements");
  for (const id of replacements.keys()) assert.ok(supportIds.has(id), "replacement outside release");
  const specs = [...installedTransportRoutes, {id:release.releaseId, label:"I-5 / SR-905 receiving mouth",
    kind:"ramp", match:o => supportIds.has(o.id), requiredRoles:["surface","markings"]}];
  const before = transportDependencyReceipt(world, cityRoadPaint, specs);
  const candidateWorld = {...world, authored_layout:{...world.authored_layout,
    objects:objects.map(o => replacements.get(o.id) ?? o)}};
  const after = transportDependencyReceipt(candidateWorld, cityRoadPaint, specs);
  // Compare both effective documents with the same serialization. The original
  // committed blob digest is reported separately as collisionSha256.
  const comparison = compareTransportDependencyReceipts(
    {...before, revision:fit.revision, mapSha256:digest(world)},
    {...after, mapSha256:digest(candidateWorld)});

  return {worldRevision:fit.revision, candidateId:fit.candidateId, collisionSha256:fit.collisionSha256,
    navigationSha256:fit.navigationSha256, candidateSha256:fit.candidateSha256,
    navigationCandidateSha256:fit.navigationCandidateSha256, comparison,
    control:before.routes.find(r => r.id === release.releaseId), candidate:after.routes.find(r => r.id === release.releaseId)};
}

// Pair a navigation-only revision with the actual immutable definitions beneath
// its segments. Navigation handoff/clearance acceptance belongs to Road Integration.
export function profiledLaneAssets(receipt, fit, profile) {
  for (const field of ["releaseId", "revision", "collisionSha256", "navigationSha256"])
    assert.equal(profile[field], fit[field], "profile " + field);
  assert.equal(profile.collisionReplacementsSha256, receipt.candidateSha256, "profile collision overlay");
  assert.equal(digest(profile.overlay), profile.navigationOverlaySha256, "profile navigation overlay");
  const supports = new Map(fit.replacements.map(o => [o.id, o]));
  const expected = new Map(fit.navigationReplacements.filter(({lane}) => supports.has(lane.road))
    .map(({laneIndex,lane}) => [laneIndex,lane.road]));
  assert.ok(expected.size, "expected fitted lanes");
  const rows = new Map();
  function account(road) {
    if (!rows.has(road)) {
      assert.ok(supports.has(road) && hasEnabledCollision(supports.get(road)), "missing fitted lane support: " + road);
      const resource = definitions => {
        const matches = definitions.filter(d => d.placementIds.includes(road));
        assert.equal(matches.length, 1, "expected one immutable definition for " + road);
        return matches[0].revisionSha256;
      };
      const {visualDefinitions, colliderDefinitions} = receipt.candidate.resources;
      rows.set(road, {road, visualSha256:resource(visualDefinitions), colliderSha256:resource(colliderDefinitions),
        sourceLanes:[], appendedSegments:0});
    }
    return rows.get(road);
  }
  for (const {laneIndex,lane} of profile.overlay.replaceLanes) {
    assert.equal(expected.get(laneIndex), lane.road, "fitted source lane membership");
    expected.delete(laneIndex);
    account(lane.road).sourceLanes.push(laneIndex);
  }
  assert.equal(expected.size, 0, "missing fitted source lanes");
  for (const lane of profile.overlay.appendLanes) account(lane.road).appendedSegments++;
  return {candidateId:profile.candidateId, navigationOverlaySha256:profile.navigationOverlaySha256,
    roadOwnerStatus:profile.status, supports:[...rows.values()]};
}

// Measure one road-owner study together with its two supporting placements in
// the fitted view. The geometry remains inactive; this binds its source bytes
// to the immutable visual/collider definitions it would depend on.
export function fittedRoadStudyAssetComparison(world, cityRoadPaint, receipt, fit, fixture) {
  assert.equal(fixture.revision, receipt.worldRevision, "road study world revision");
  assert.equal(digest(fit.replacements), receipt.candidateSha256, "fitted support digest");
  const placement = fixture.apron ?? fixture.patch;
  const placementSha256 = fixture.apronSha256 ?? fixture.patchSha256;
  assert.ok(placement && placementSha256, "missing road study placement");
  assert.equal(digest(placement), placementSha256, "road study placement digest");
  assert.equal(placement.id, fixture.fixtureId, "road study identity");
  assert.ok(hasEnabledCollision(placement) && placement.terrain?.surface === "firm",
    "missing firm road study collision");
  const ids = new Set(fixture.sourceSupports);
  assert.ok(ids.size === 2 && fixture.sourceSupports.length === 2 &&
    [...ids].every(id => receipt.candidate.placementIds.includes(id)), "expected two release supports");
  const objects = world.authored_layout.objects;
  assert.ok(!objects.some(o => o.id === placement.id), "road study ID already installed");
  const fitted = new Map(fit.replacements.map(o => [o.id, o]));
  const supports = objects.filter(o => ids.has(o.id)).map(o => fitted.get(o.id) ?? o);
  assert.ok(supports.length === ids.size && new Set(supports.map(o => o.id)).size === ids.size,
    "expected both source supports exactly once");
  const spec = {id:fixture.fixtureId, label:"Exit transition study", kind:"ramp", requiredRoles:[]};
  const before = routeReceipt(supports, spec, cityRoadPaint);
  const after = routeReceipt([...supports, placement], spec, cityRoadPaint);
  return {fixtureId:fixture.fixtureId, placementSha256, sourceSupports:fixture.sourceSupports,
    evidence:"offline disposable road study with fitted supports", before, after};
}

export function apronAssetComparison(world, cityRoadPaint, receipt, fit, fixture) {
  assert.ok(fixture.apron && fixture.apronSha256, "missing apron placement");
  assert.equal(fixture.collisionOverlaySha256, receipt.candidateSha256, "apron collision overlay");
  assert.equal(fixture.navigationOverlaySha256, receipt.profiledNavigation.navigationOverlaySha256,
    "apron navigation overlay");
  const comparison = fittedRoadStudyAssetComparison(world, cityRoadPaint, receipt, fit, fixture);
  return {...comparison, apronSha256:fixture.apronSha256,
    evidence:"offline disposable apron with fitted supports"};
}

export function exitTaperAssetComparison(world, cityRoadPaint, receipt, fit, fixture) {
  assert.ok(fixture.patch && fixture.patchSha256, "missing exit taper placement");
  assert.match(fixture.sourceShoulderSha256 ?? "", /^[0-9a-f]{64}$/, "source shoulder digest");
  assert.ok(Array.isArray(fixture.sourceAdjacency) && fixture.sourceAdjacency.length === 2 &&
    fixture.sourceAdjacency.every(Number.isInteger), "source adjacency");
  const comparison = fittedRoadStudyAssetComparison(world, cityRoadPaint, receipt, fit, fixture);
  return {...comparison, patchSha256:fixture.patchSha256,
    sourceShoulderSha256:fixture.sourceShoulderSha256,
    sourceAdjacency:[...fixture.sourceAdjacency],
    evidence:"offline disposable outer-lane taper with fitted supports"};
}

export function installedReceiverAssetComparison(revision, release, fit, profile, roadStudy) {
  return withInstalledTransportSource(revision, ({world, cityRoadPaint, mapSha256}) => {
    assert.equal(revision, release.sourceRevision);
    assert.equal(mapSha256, release.collisionSha256);
    const nav = execFileSync("git", ["show", revision + ":avenlab-server/src/assets/navigation/binational_practice.json"],
      {cwd:root, maxBuffer:64 * 1024 * 1024});
    assert.equal(sha256(nav), release.navigationSha256);
    const receipt = compareReceiverAssets(world, cityRoadPaint, release, fit);
    if (profile) receipt.profiledNavigation = profiledLaneAssets(receipt, fit, profile);
    if (roadStudy?.apron)
      receipt.transitionApron = apronAssetComparison(world, cityRoadPaint, receipt, fit, roadStudy);
    else if (roadStudy?.patch)
      receipt.exitTaper = exitTaperAssetComparison(world, cityRoadPaint, receipt, fit, roadStudy);
    else assert.equal(roadStudy, undefined, "unknown road study fixture");
    return receipt;
  });
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args[0] === "--route") {
    assert.equal(args.length, 3, "Usage: --route <40-char-commit> <route-id>");
    const report = await installedTransportDependencyReceipt(args[1], args[2]);
    console.log(JSON.stringify(report, null, 2));
    if (!report.complete) process.exitCode = 1;
  } else if (args[0] === "--detail") {
    assert.ok(args.length === 3 || args.length === 4,
      "Usage: --detail <40-char-commit> <route-id> [placement-id]");
    console.log(JSON.stringify(await installedTransportDependencyDetail(args[1], args[2], args[3]), null, 2));
  } else if (args[0] === "--discovery-index") {
    assert.ok(args.length >= 2,
      "Usage: --discovery-index <40-char-commit> [route-id ...]");
    console.log(JSON.stringify(await installedTransportDependencyDiscoveryIndex(
      args[1], args.length > 2 ? args.slice(2) : undefined), null, 2));
  } else if (args[0] === "--discovery-transition") {
    assert.ok(args.length === 3 || args.length === 4,
      "Usage: --discovery-transition <control-commit> <candidate-commit> [selected-route-id]");
    console.log(JSON.stringify(await installedTransportDiscoveryTransition(
      args[1], args[2], args[3]), null, 2));
  } else if (args[0] === "--references") {
    assert.ok(args.length >= 3,
      "Usage: --references <40-char-commit> <route-id> [<cell-x>,<cell-z> ...]");
    const activeCells = args.slice(3).map(value => {
      assert.match(value, /^-?\d+,-?\d+$/, "invalid transport cell: " + value);
      return value.split(",").map(Number);
    });
    console.log(JSON.stringify(await installedTransportResourceReferences(
      args[1], args[2], activeCells), null, 2));
  } else if (args[0] === "--route-union") {
    assert.ok(args.length >= 3,
      "Usage: --route-union <40-char-commit> <route-id>@<cell-x>,<cell-z> [...]");
    const grouped = new Map();
    for (const value of args.slice(2)) {
      const match = value.match(/^([A-Za-z0-9_-]+)@(-?\d+),(-?\d+)$/);
      assert.ok(match, "invalid transport route reader: " + value);
      const cells = grouped.get(match[1]) ?? [];
      cells.push([Number(match[2]),Number(match[3])]);
      grouped.set(match[1],cells);
    }
    const selections = [...grouped].map(([routeId,activeCells]) => ({routeId,activeCells}));
    console.log(JSON.stringify(await installedTransportRouteResourceUnion(args[1],selections), null, 2));
  } else if (args[0] === "--transition") {
    const separator = args.indexOf("--to");
    assert.ok(separator >= 3,
      "Usage: --transition <40-char-commit> <route-id> [<from-cell> ...] --to [<to-cell> ...]");
    const parseCells = values => values.map(value => {
      assert.match(value, /^-?\d+,-?\d+$/, "invalid transport cell: " + value);
      return value.split(",").map(Number);
    });
    console.log(JSON.stringify(await installedTransportResourceTransition(args[1], args[2],
      parseCells(args.slice(3,separator)), parseCells(args.slice(separator + 1))), null, 2));
  } else if (args[0] === "--receiver") {
    assert.ok(args.length >= 3 && args.length <= 5, "Usage: --receiver <road-release.json> <receiver-fit.json> [profiled-navigation.json [road-study.json]]");
    const release = JSON.parse(readFileSync(args[1], "utf8"));
    const fit = JSON.parse(readFileSync(args[2], "utf8"));
    const optionalInput = path => path ? assertObject(JSON.parse(readFileSync(path, "utf8"))) : undefined;
    function assertObject(value) {
      assert.ok(value && typeof value === "object" && !Array.isArray(value), "expected fixture object");
      return value;
    }
    const receipt = await installedReceiverAssetComparison(release.sourceRevision, release, fit,
      optionalInput(args[3]), optionalInput(args[4]));
    console.log(JSON.stringify(receipt, null, 2));
    if (!receipt.comparison.control.complete || !receipt.comparison.candidate.complete) process.exitCode = 1;
  } else {
    const comparing = args[0] === "--compare";
    if ((!comparing && args.length !== 1) || (comparing && args.length !== 3 && args.length !== 4))
      throw Error("Usage: node scripts/assets/installed_transport_dependencies.mjs <40-char-commit>\n" +
        "   or: node scripts/assets/installed_transport_dependencies.mjs --compare <control-commit> <candidate-commit> [route-id]");
    const report = comparing
      ? compareTransportDependencyReceipts(await installedTransportDependencyReceipt(args[1],args[3]),
        await installedTransportDependencyReceipt(args[2],args[3]))
      : await installedTransportDependencyReceipt(args[0]);
    console.log(JSON.stringify(report, null, 2));
    if (comparing ? !report.compatible : !report.complete) process.exitCode = 1;
  }
}
