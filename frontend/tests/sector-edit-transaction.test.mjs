import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { extname } from "node:path";
import {
  applyReviewedSectorEdit,
  applySectorEditAcceptance,
  applySectorOwnershipTransfer,
  applySectorEdit,
  beginSectorEdit,
  prepareSectorOwnershipTransfer,
  prepareSectorEditAcceptance,
  previewSectorEdit,
  refreshSectorReview,
  saveSectorEdit,
} from "../src/worldBuilder/document/sectorEditTransaction.ts";
import { placeSceneKit } from "../src/worldBuilder/generation/sceneKits.ts";
import { selectedRoundaboutAccess } from "../src/worldBuilder/generation/roundabouts.ts";
import { selectedStreetAccess, streetAccessConnections } from "../src/worldBuilder/generation/streetAccess.ts";
import {
  makeWorldProject,
  readStoredWorldProject,
  updateWorldProjectDocument,
  updateWorldProjectSectorAcceptance,
  worldProjectStorageKey,
  writeStoredWorldProject,
} from "../src/worldBuilder/state/worldProjectStorage.ts";

const hash = letter => letter.repeat(64);
const object = (id, x, z) => ({
  id, name: id, piece: "terrain-grid", position: [x, 0, z], size: [8, .2, 8], yaw: 0,
  color: "#505457", locked: false, solid: true, parts: [],
  terrain: { columns: 2, points: [[-.5, .5, -.5], [-.5, .5, .5], [.5, .5, -.5], [.5, .5, .5]] },
});

function fixture(distant = 0) {
  const objects = [object("west-road", -32, 0), object("shared-bridge", 0, 0), object("east-road", 32, 0)];
  const far = Array.from({ length: distant }, (_, index) => object(`far-${index}`, 1_024 + index % 32, 1_024 + Math.floor(index / 32)));
  objects.push(...far);
  const layout = {
    format: "avenlab-world-layout", version: 1, map_id: "binational_practice", title: "Continuous world",
    base: "replace", repeat: false, objects,
    groups: [{ id: "regional-roads", name: "Regional roads", kind: "district", parentId: null,
      objectIds: objects.map(item => item.id) }],
  };
  const middle = Math.ceil(far.length / 2);
  const manifest = {
    format: "avensky-regional-manifest", version: 3, world_id: "sd_baja", map_id: layout.map_id,
    source_hash: hash("a"),
    sectors: [
      { id: "u4-west", bounds: [-128, -64, 0, 64], object_ids: ["west-road", "shared-bridge"], dependencies: [], source_hash: hash("b") },
      { id: "u4-east", bounds: [0, -64, 128, 64], object_ids: ["east-road"], dependencies: ["shared-bridge"], source_hash: hash("c") },
      { id: "u4-far-a", bounds: [1_000, 1_000, 1_100, 1_100], object_ids: far.slice(0, middle).map(item => item.id), dependencies: [], source_hash: hash("d") },
      { id: "u4-far-b", bounds: [1_000, 1_000, 1_100, 1_100], object_ids: far.slice(middle).map(item => item.id), dependencies: [], source_hash: hash("e") },
    ],
    shared_features: [{ object_id: "shared-bridge", owner_sector_id: "u4-west", sector_ids: ["u4-west", "u4-east"] }],
  };
  return { layout, manifest };
}

function streetBoundaryFixture(kitId = "street-access-2") {
  const empty = {
    format: "avenlab-world-layout", version: 1, map_id: "binational_practice",
    title: "Boundary street", base: "replace", repeat: false, objects: [], groups: [],
  };
  const placed = placeSceneKit(empty, kitId, null, [0, 4, 0], 0);
  const group = placed.layout.groups.find(entry => entry.id === placed.groupId);
  const street = placed.layout.objects.find(item => item.id === `${placed.groupId}-1`);
  const westIds = group.objectIds.slice(0, 5);
  const eastIds = group.objectIds.slice(5);
  const manifest = {
    format: "avensky-regional-manifest", version: 3, world_id: "sd_baja",
    map_id: placed.layout.map_id, source_hash: hash("f"),
    sectors: [
      { id: "u4-west", bounds: [-64, -64, 10, 64], object_ids: westIds,
        dependencies: [], source_hash: hash("1") },
      { id: "u4-east", bounds: [10, -64, 64, 64], object_ids: eastIds,
        dependencies: [street.id], source_hash: hash("2") },
    ],
    shared_features: [{ object_id: street.id, owner_sector_id: "u4-west",
      sector_ids: ["u4-west", "u4-east"] }],
  };
  return { layout: placed.layout, manifest, group, street };
}

function roundaboutBoundaryFixture(kitId) {
  const empty = {
    format: "avenlab-world-layout", version: 1, map_id: "binational_practice",
    title: "Boundary junction", base: "replace", repeat: false, objects: [], groups: [],
  };
  const placed = placeSceneKit(empty, kitId, null, [0, 4, 0], 37);
  const group = placed.layout.groups.find(entry => entry.id === placed.groupId);
  const approach = placed.layout.objects.find(item =>
    group.objectIds.includes(item.id) && item.piece.startsWith("section-street-"));
  const eastLocal = object(`${kitId}-east-local`, 96, 0);
  const layout = { ...placed.layout, objects: [...placed.layout.objects, eastLocal] };
  const manifest = {
    format: "avensky-regional-manifest", version: 3, world_id: "sd_baja",
    map_id: layout.map_id, source_hash: hash("6"),
    sectors: [
      { id: "u4-west", bounds: [-256, -256, 256, 256], object_ids: [...group.objectIds],
        dependencies: [], source_hash: hash("7") },
      { id: "u4-east", bounds: [64, -256, 256, 256], object_ids: [eastLocal.id],
        dependencies: [...group.objectIds], source_hash: hash("8") },
    ],
    shared_features: [{ object_id: approach.id, owner_sector_id: "u4-west",
      sector_ids: ["u4-west", "u4-east"] }],
  };
  return { layout, manifest, group, approach };
}

function projectSource(layout, manifest) {
  return {
    schema_version: 2, map_id: layout.map_id,
    coordinate_system: { units: "meters", up_axis: "y", forward_axis: "-z" },
    cell: [512, 512], surface: { road_y: 4 },
    layout: { kind: "fixed_grid", origin: [0, 0], size: [1, 1] },
    visuals: [], roads: [], buildings: [], authored_layout: layout,
    regional_manifest: manifest,
  };
}

class MemoryStorage {
  values = new Map();
  get length() { return this.values.size; }
  key(index) { return [...this.values.keys()][index] ?? null; }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

test("a bounded sector edit survives preview, save, reopen and apply without rewriting distant authored content", () => {
  const { layout, manifest } = fixture(4_000);
  const original = structuredClone(layout);
  const transaction = beginSectorEdit(layout, manifest, "u4-west");
  assert.deepEqual(transaction.owner_object_ids, ["west-road", "shared-bridge"]);
  assert.deepEqual(transaction.borrowed_object_ids, []);
  assert.deepEqual(transaction.preview_objects.map(item => item.id), ["west-road", "shared-bridge"]);
  assert.equal(transaction.connections[0].id, "regional-shared-shared-bridge");
  assert.match(transaction.connections[0].revision, /^u4-v3:u4-east@[c]{64}\+u4-west@[b]{64}$/);

  const moved = structuredClone(transaction.preview_objects[0]);
  moved.position[0] = -24;
  const preview = previewSectorEdit(transaction, [moved], manifest);
  assert.equal(transaction.preview_objects[0].position[0], -32, "preview never mutates the open transaction");
  const patch = saveSectorEdit(JSON.parse(JSON.stringify(preview)), manifest);
  assert.deepEqual(patch.object_ids, ["west-road"]);

  const reopened = JSON.parse(JSON.stringify(patch));
  const saved = applySectorEdit(layout, reopened, manifest);
  assert.equal(saved.objects.length, 4_003, "distant authored storage is independent of the active preview budget");
  assert.equal(saved.objects.find(item => item.id === "west-road").position[0], -24);
  assert.deepEqual(saved.objects.slice(1), original.objects.slice(1));
  assert.deepEqual(saved.groups, original.groups, "stable group identity and global membership survive the local save");
  assert.deepEqual(layout, original, "the source world is not rewritten during preview or apply");
});

test("borrowed boundary features stay visible but read-only and ownership cannot move silently", () => {
  const { layout, manifest } = fixture();
  const transaction = beginSectorEdit(layout, manifest, "u4-east");
  assert.deepEqual(transaction.owner_object_ids, ["east-road"]);
  assert.deepEqual(transaction.borrowed_object_ids, ["shared-bridge"]);
  assert.deepEqual(transaction.preview_objects.map(item => item.id), ["east-road", "shared-bridge"]);
  assert.throws(() => previewSectorEdit(transaction,
    [{ ...transaction.preview_objects[1], position: [12, 0, 0] }], manifest), /owner-sector/);
  assert.throws(() => previewSectorEdit(transaction,
    [{ ...transaction.preview_objects[0], position: [-1, 0, 0] }], manifest), /transfer placement ownership/);
  const changed = { ...transaction.preview_objects[0], color: "#667788" };
  const patch = saveSectorEdit(previewSectorEdit(transaction, [changed], manifest), manifest);
  assert.deepEqual(patch.object_ids, ["east-road"]);
  assert.equal(patch.connections[0].owner_sector_id, "u4-west");
});

test("stale sources and changed neighbor revisions reject an open transaction", () => {
  const { layout, manifest } = fixture();
  const transaction = beginSectorEdit(layout, manifest, "u4-east");
  assert.throws(() => saveSectorEdit(transaction, { ...manifest, source_hash: hash("e") }), /stale/);
  const changed = structuredClone(manifest);
  changed.sectors[0].source_hash = hash("f");
  assert.throws(() => saveSectorEdit(transaction, changed), /connection revision changed/);
  const missingDependency = structuredClone(manifest);
  missingDependency.sectors[1].dependencies = [];
  assert.throws(() => beginSectorEdit(layout, missingDependency, "u4-east"), /missing its shared-feature dependency/);
});

test("per-sector and active-preview guards remain independent of the authored-world register", () => {
  const { layout, manifest } = fixture(4_000);
  const local = beginSectorEdit(layout, manifest, "u4-west");
  assert.equal(local.preview_objects.length, 2, "distant authored growth does not raise the local guard");
  const oversized = fixture(4_098);
  assert.throws(() => beginSectorEdit(oversized.layout, oversized.manifest, "u4-far-a"), /active authoring object guard/);
  const duplicated = structuredClone(layout);
  duplicated.objects.push(structuredClone(duplicated.objects[0]));
  assert.throws(() => beginSectorEdit(duplicated, manifest, "u4-west"), /duplicate global placement ID/);
});

test("a saved driveway keeps its group and neighbor identity across a sector edit", () => {
  const { layout, manifest, group, street } = streetBoundaryFixture();
  const source = structuredClone(layout);
  const original = selectedStreetAccess(layout, street.id);
  assert.equal(original.driveway.id, `${street.id}:driveway`);

  const west = beginSectorEdit(layout, manifest, "u4-west");
  assert.deepEqual(west.group_ids, [group.id]);
  assert.deepEqual(west.connections, [{
    id: `regional-shared-${street.id}`,
    feature_id: street.id,
    owner_sector_id: "u4-west",
    sector_ids: ["u4-east", "u4-west"],
    revision: `u4-v3:u4-east@${hash("2")}+u4-west@${hash("1")}`,
  }]);

  const renamed = { ...west.preview_objects.find(item => item.id === street.id),
    name: "Boundary local street" };
  const preview = previewSectorEdit(west, [renamed], manifest);
  const patch = saveSectorEdit(JSON.parse(JSON.stringify(preview)), manifest);
  assert.deepEqual(patch.object_ids, [street.id]);
  assert.deepEqual(patch.group_ids, [group.id]);
  assert.deepEqual(patch.connections, west.connections);

  const reopened = applySectorEdit(layout, JSON.parse(JSON.stringify(patch)), manifest);
  assert.deepEqual(reopened.groups, source.groups, "the cross-sector placement group stays global and stable");
  assert.deepEqual(selectedStreetAccess(reopened, street.id).driveway, original.driveway);
  assert.deepEqual(layout, source, "the source draft remains unchanged until its saved patch is applied");

  const east = beginSectorEdit(reopened, manifest, "u4-east");
  assert.deepEqual(east.borrowed_object_ids, [street.id]);
  assert.deepEqual(east.group_ids, [group.id]);
  assert.deepEqual(east.connections, west.connections);
  const borrowedEntrance = streetAccessConnections(east.preview_objects)
    .find(connection => connection.kind === "driveway");
  assert.deepEqual(borrowedEntrance, original.driveway,
    "the neighboring preview resolves the same saved entrance without taking ownership");
});

test("a neighbor reads only the alley sockets after the arterial owner disables pavement", () => {
  const {layout, manifest, group, street} = streetBoundaryFixture("street-access-4");
  const west = beginSectorEdit(layout, manifest, "u4-west");
  const edited = structuredClone(street);
  edited.parts.find(part => part.size[0] === 1 && part.size[2] === 1).solid = false;
  const patch = saveSectorEdit(previewSectorEdit(west, [edited], manifest), manifest);
  const reopened = applySectorEdit(layout, JSON.parse(JSON.stringify(patch)), manifest);
  const east = beginSectorEdit(reopened, manifest, "u4-east");
  assert.deepEqual(patch.object_ids, [street.id]);
  assert.deepEqual(east.borrowed_object_ids, [street.id]);
  assert.deepEqual(east.connections, west.connections);
  assert.deepEqual(streetAccessConnections(east.preview_objects).map(connection => connection.id),
    [group.id + "-15:alley:start", group.id + "-15:alley:end"]);
  assert.equal(selectedStreetAccess(layout, street.id)?.driveway.id, street.id + ":driveway");
});

for (const aisleSolid of [true, false]) test(`saved service alley keeps its socket through a sector edit (parking collision: ${aisleSolid})`, () => {
  const { layout, manifest, group, street } = streetBoundaryFixture();
  layout.objects.find(item => item.id === `${group.id}-6`).solid = aisleSolid;
  const source = structuredClone(layout);
  const alley = layout.objects.find(item => item.id === `${group.id}-15`);
  const boundary = structuredClone(manifest);
  boundary.sectors.find(sector => sector.id === "u4-west").dependencies.push(alley.id);
  boundary.shared_features.push({ object_id: alley.id, owner_sector_id: "u4-east",
    sector_ids: ["u4-west", "u4-east"] });

  const original = selectedStreetAccess(layout, alley.id);
  assert.equal(original.selectedConnection.id, `${alley.id}:alley:start`);
  assert.equal(original.selectedConnection.kind, "service-alley");
  assert.equal(Boolean(original.driveway), aisleSolid);

  const east = beginSectorEdit(layout, boundary, "u4-east");
  assert.ok(east.owner_object_ids.includes(alley.id));
  assert.deepEqual(east.group_ids, [group.id]);
  assert.deepEqual(east.connections.map(connection => connection.feature_id).sort(),
    [alley.id, street.id].sort());
  const renamed = { ...east.preview_objects.find(item => item.id === alley.id),
    name: "Saved boundary service alley" };
  const preview = previewSectorEdit(east, [renamed], boundary);
  const patch = saveSectorEdit(JSON.parse(JSON.stringify(preview)), boundary);
  assert.deepEqual(patch.object_ids, [alley.id]);
  assert.deepEqual(patch.group_ids, [group.id]);
  assert.deepEqual(patch.connections, east.connections);

  const reopened = applySectorEdit(layout, JSON.parse(JSON.stringify(patch)), boundary);
  const restored = selectedStreetAccess(reopened, alley.id);
  assert.equal(restored.selectedConnection.id, original.selectedConnection.id);
  assert.deepEqual(restored.connections, original.connections);
  assert.deepEqual(reopened.groups, source.groups);
  assert.deepEqual(layout, source, "preview and save do not rewrite the source project");

  const west = beginSectorEdit(reopened, boundary, "u4-west");
  assert.deepEqual(west.borrowed_object_ids, [alley.id]);
  assert.ok(west.owner_object_ids.includes(street.id));
  assert.deepEqual(west.connections, east.connections);
});

for (const [kitId, approachCount] of [["circle-t", 3], ["circle-y", 3], ["circle-five", 5]]) {
  test(`a saved ${kitId} keeps every road socket across a sector edit`, () => {
    const { layout, manifest, group, approach } = roundaboutBoundaryFixture(kitId);
    const source = structuredClone(layout);
    const original = selectedRoundaboutAccess(layout, approach.id);
    assert.equal(original.approaches.length, approachCount);
    assert.equal(original.approaches.find(connection => connection.objectId === approach.id).id,
      `${approach.id}:road`);

    const west = beginSectorEdit(layout, manifest, "u4-west");
    assert.deepEqual(west.group_ids, [group.id]);
    assert.deepEqual(west.connections, [{
      id: `regional-shared-${approach.id}`,
      feature_id: approach.id,
      owner_sector_id: "u4-west",
      sector_ids: ["u4-east", "u4-west"],
      revision: `u4-v3:u4-east@${hash("8")}+u4-west@${hash("7")}`,
    }]);

    const renamed = { ...west.preview_objects.find(item => item.id === approach.id),
      name: `Saved ${kitId} approach` };
    const preview = previewSectorEdit(west, [renamed], manifest);
    const patch = saveSectorEdit(JSON.parse(JSON.stringify(preview)), manifest);
    assert.deepEqual(patch.object_ids, [approach.id]);
    assert.deepEqual(patch.group_ids, [group.id]);
    assert.deepEqual(patch.connections, west.connections);

    const reopened = applySectorEdit(layout, JSON.parse(JSON.stringify(patch)), manifest);
    assert.deepEqual(reopened.groups, source.groups);
    assert.deepEqual(selectedRoundaboutAccess(reopened, approach.id), original,
      "a label-only sector edit preserves every saved roundabout socket");
    assert.deepEqual(layout, source, "preview and apply leave the source project unchanged");

    const east = beginSectorEdit(reopened, manifest, "u4-east");
    assert.deepEqual(east.borrowed_object_ids, group.objectIds);
    assert.deepEqual(east.group_ids, [group.id]);
    assert.deepEqual(east.connections, west.connections);
    assert.deepEqual(selectedRoundaboutAccess({ objects: east.preview_objects, groups: east.groups }, approach.id),
      original, "the neighboring preview sees the same complete placement and sockets");
    assert.throws(() => previewSectorEdit(east, [renamed], manifest), /owner-sector/);

    const revisedNeighbor = structuredClone(manifest);
    revisedNeighbor.sectors[1].source_hash = hash("9");
    assert.throws(() => saveSectorEdit(preview, revisedNeighbor), /neighbor connection revision/);

    const receipt = prepareSectorEditAcceptance(manifest, patch, hash("a"), {
      "u4-west": hash("b"), "u4-east": hash("c"),
    });
    assert.deepEqual(receipt.object_ids, [approach.id]);
    assert.deepEqual(receipt.replacements, patch.replacements);
    assert.deepEqual(receipt.participants, [
      { sector_id: "u4-east", base_source_hash: hash("8"), next_source_hash: hash("c") },
      { sector_id: "u4-west", base_source_hash: hash("7"), next_source_hash: hash("b") },
    ]);
    assert.deepEqual(receipt.connections, [{
      id: `regional-shared-${approach.id}`,
      feature_id: approach.id,
      owner_sector_id: "u4-west",
      sector_ids: ["u4-east", "u4-west"],
      base_revision: `u4-v3:u4-east@${hash("8")}+u4-west@${hash("7")}`,
      next_revision: `u4-v3:u4-east@${hash("c")}+u4-west@${hash("b")}`,
    }]);

    const accepted = applySectorEditAcceptance(layout, manifest,
      JSON.parse(JSON.stringify(patch)), JSON.parse(JSON.stringify(receipt)));
    assert.equal(accepted.layout.objects.find(item => item.id === approach.id).name,
      `Saved ${kitId} approach`);
    assert.deepEqual(accepted.layout.groups, source.groups);
    assert.deepEqual(selectedRoundaboutAccess(accepted.layout, approach.id), original,
      "the accepted source revision preserves every global roundabout socket");
    assert.equal(accepted.manifest.source_hash, hash("a"));
    assert.deepEqual(accepted.manifest.sectors.map(sector =>
      [sector.id, sector.source_hash]), [["u4-west", hash("b")], ["u4-east", hash("c")]]);
    const acceptedWest = beginSectorEdit(accepted.layout, accepted.manifest, "u4-west");
    const acceptedEast = beginSectorEdit(accepted.layout, accepted.manifest, "u4-east");
    assert.deepEqual(acceptedWest.connections, acceptedEast.connections);
    assert.equal(acceptedWest.connections[0].revision, receipt.connections[0].next_revision);
    assert.deepEqual(selectedRoundaboutAccess({ objects: acceptedEast.preview_objects,
      groups: acceptedEast.groups }, approach.id), original);
    assert.deepEqual(layout, source, "acceptance leaves the source project immutable");
    assert.equal(manifest.source_hash, hash("6"),
      "acceptance leaves the source manifest immutable");

    const storage = new MemoryStorage();
    const project = makeWorldProject({ name: `${kitId} handoff`,
      source: projectSource(layout, manifest) }, { id: `handoff-${kitId}` });
    const retained = updateWorldProjectSectorAcceptance(project,
      project.document, accepted);
    writeStoredWorldProject(retained, storage);
    const savedBytes = storage.getItem(worldProjectStorageKey(project.project.id));
    const opened = readStoredWorldProject(project.project.id, storage);
    assert.deepEqual(opened.sector_edit_acceptance, receipt);
    assert.deepEqual(opened.document.regional_manifest, accepted.manifest);
    assert.deepEqual(selectedRoundaboutAccess(opened.document.authored_layout,
      approach.id), original, "the browser-project handoff retains every junction socket");
    const nextDraft = updateWorldProjectDocument(opened, opened.document,
      { ...opened.document.authored_layout, title: `${kitId} next draft` });
    assert.equal(nextDraft.sector_edit_acceptance, undefined,
      "a new local draft cannot keep claiming the prior accepted source");

    const mismatchedManifest = JSON.parse(savedBytes);
    mismatchedManifest.document.regional_manifest.sectors[1].source_hash = hash("d");
    storage.setItem(worldProjectStorageKey(project.project.id),
      JSON.stringify(mismatchedManifest));
    assert.throws(() => readStoredWorldProject(project.project.id, storage),
      /acceptance.*(?:neighbor|sector) revisions|(?:neighbor|sector) revisions/i);

    const mismatchedLayout = JSON.parse(savedBytes);
    mismatchedLayout.document.authored_layout.objects
      .find(item => item.id === approach.id).name = "Unreceipted reopened label";
    storage.setItem(worldProjectStorageKey(project.project.id),
      JSON.stringify(mismatchedLayout));
    assert.throws(() => readStoredWorldProject(project.project.id, storage),
      /acceptance.*project layout|project layout/i);

    const missingNeighbor = JSON.parse(savedBytes);
    missingNeighbor.sector_edit_acceptance.connections = [];
    missingNeighbor.sector_edit_acceptance.participants =
      missingNeighbor.sector_edit_acceptance.participants
        .filter(participant => participant.sector_id === "u4-west");
    storage.setItem(worldProjectStorageKey(project.project.id),
      JSON.stringify(missingNeighbor));
    assert.throws(() => readStoredWorldProject(project.project.id, storage),
      /incomplete neighbor receipts/i);
    storage.setItem(worldProjectStorageKey(project.project.id), savedBytes);
    assert.deepEqual(readStoredWorldProject(project.project.id, storage)
      .sector_edit_acceptance, receipt);

    assert.throws(() => applySectorEditAcceptance(accepted.layout,
      accepted.manifest, patch, receipt), /stale/);
    const partial = structuredClone(receipt);
    partial.participants.pop();
    assert.throws(() => applySectorEditAcceptance(layout, manifest, patch, partial),
      /every participating sector/);
    const changedPatch = structuredClone(patch);
    changedPatch.replacements[0].name = "Different accepted label";
    assert.throws(() => applySectorEditAcceptance(layout, manifest,
      changedPatch, receipt), /incomplete or changed/);
  });
}

test("a shared street ownership transfer requires one revision from every affected sector", () => {
  const { layout, manifest, group, street } = streetBoundaryFixture();
  const source = structuredClone(layout);
  const driveway = selectedStreetAccess(layout, street.id).driveway;
  const transfer = prepareSectorOwnershipTransfer(manifest, street.id, "u4-east", hash("e"), {
    "u4-west": hash("3"),
    "u4-east": hash("4"),
  });
  assert.deepEqual(transfer.participants.map(participant => participant.sector_id), ["u4-east", "u4-west"]);
  const revised = applySectorOwnershipTransfer(manifest,
    JSON.parse(JSON.stringify(transfer)));
  assert.equal(revised.shared_features[0].owner_sector_id, "u4-east");
  assert.ok(!revised.sectors[0].object_ids.includes(street.id));
  assert.ok(revised.sectors[0].dependencies.includes(street.id));
  assert.ok(revised.sectors[1].object_ids.includes(street.id));
  assert.ok(!revised.sectors[1].dependencies.includes(street.id));

  const west = beginSectorEdit(layout, revised, "u4-west");
  const east = beginSectorEdit(layout, revised, "u4-east");
  assert.deepEqual(west.borrowed_object_ids, [street.id]);
  assert.ok(east.owner_object_ids.includes(street.id));
  assert.deepEqual(west.connections, east.connections);
  assert.equal(east.connections[0].owner_sector_id, "u4-east");
  assert.match(east.connections[0].revision, /^u4-v3:u4-east@[4]{64}\+u4-west@[3]{64}$/);
  assert.deepEqual(east.group_ids, [group.id]);
  assert.deepEqual(selectedStreetAccess(layout, street.id).driveway, driveway);
  assert.deepEqual(layout, source, "manifest ownership does not rewrite the stable saved placement");
  assert.deepEqual(manifest, streetBoundaryFixture().manifest, "the proposal does not mutate its source manifest");
});

test("ownership transfers reject partial, stale and non-participant revisions", () => {
  const { manifest, street } = streetBoundaryFixture();
  assert.throws(() => prepareSectorOwnershipTransfer(manifest, street.id, "u4-east", hash("e"), {
    "u4-east": hash("4"),
  }), /every participating sector/);
  assert.throws(() => prepareSectorOwnershipTransfer(manifest, street.id, "u4-north", hash("e"), {
    "u4-west": hash("3"), "u4-east": hash("4"),
  }), /different participating owner/);
  const transfer = prepareSectorOwnershipTransfer(manifest, street.id, "u4-east", hash("e"), {
    "u4-west": hash("3"), "u4-east": hash("4"),
  });
  const reordered = structuredClone(transfer);
  reordered.participants.reverse();
  assert.deepEqual(applySectorOwnershipTransfer(manifest,reordered),applySectorOwnershipTransfer(manifest,transfer));
  const duplicate = structuredClone(transfer);
  duplicate.participants.push(duplicate.participants[0]);
  assert.throws(() => applySectorOwnershipTransfer(manifest,duplicate), /invalid or incomplete/i);
  const partial = structuredClone(transfer);
  partial.participants.pop();
  assert.throws(() => applySectorOwnershipTransfer(manifest, partial), /every participating sector/);
  const tampered = structuredClone(transfer);
  tampered.participants[0].base_source_hash = hash("5");
  assert.throws(() => applySectorOwnershipTransfer(manifest, tampered), /invalid or incomplete/i);
  const revised = applySectorOwnershipTransfer(manifest, transfer);
  assert.throws(() => applySectorOwnershipTransfer(revised, transfer), /stale/);
});

test("the new owner can rename a shared street whose origin is still in the old sector", () => {
  const { layout, manifest, street } = streetBoundaryFixture();
  const transfer = prepareSectorOwnershipTransfer(manifest, street.id, "u4-east", hash("e"), {
    "u4-west": hash("3"), "u4-east": hash("4"),
  });
  const revised = applySectorOwnershipTransfer(manifest, transfer);
  const east = beginSectorEdit(layout, revised, "u4-east");
  const renamed = Object.fromEntries(Object.entries({ ...street, name: "East sector access" }).reverse());
  const preview = previewSectorEdit(east, [renamed], revised);
  const patch = JSON.parse(JSON.stringify(saveSectorEdit(preview, revised)));
  assert.throws(() => applySectorEdit({ ...layout, map_id: "other" }, patch, revised), /Invalid sector edit patch/);
  const reopened = applySectorEdit(layout, patch, revised);
  assert.equal(reopened.objects.find(o => o.id === street.id).name, renamed.name);
  assert.deepEqual(selectedStreetAccess(reopened, street.id).driveway,
    selectedStreetAccess(layout, street.id).driveway);
  assert.throws(() => previewSectorEdit(beginSectorEdit(layout,revised,"u4-west"),[renamed],revised),
    /owner-sector/);
  const shifted = { ...renamed, position: [street.position[0]-1, ...street.position.slice(1)] };
  assert.throws(() => previewSectorEdit(east,[shifted],revised), /boundary/);
  assert.throws(() => applySectorEdit(layout,{...patch,replacements:[shifted]},revised), /boundary/);
  assert.deepEqual(revised.sectors[1].object_ids.slice(0,-1), manifest.sectors[1].object_ids);
});

test("a saved driveway review commits once, preserves selection through undo, and reopens the entrance", async t => {
  const records = new Map();
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
  } });
  t.after(() => {
    if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
    else delete globalThis.localStorage;
  });

  // The editor store uses bundler-style relative TypeScript imports.
  const loader = registerHooks({ resolve(specifier, context, next) {
    return next(context.parentURL?.includes("/src/worldBuilder/") && specifier.startsWith(".") &&
      !extname(specifier) ? specifier + ".ts" : specifier, context);
  } });
  let store;
  try {
    ({ useLayoutStore: store } = await import("../src/worldBuilder/state/layoutStore.ts"));
  } finally {
    loader.deregister();
  }
  const initial = store.getState();
  t.after(() => store.setState(initial, true));
  const { layout, manifest, street } = streetBoundaryFixture();
  const state = store.getState;
  await state().initialize(layout.map_id, layout);
  state().select(street.id);
  const before = state().doc;
  const west = beginSectorEdit(before, manifest, "u4-west");
  const original = west.preview_objects.find(object => object.id === street.id);
  const preview = previewSectorEdit(west, [{ ...original, name: "Reviewed entrance" }], manifest);
  const driveway = selectedStreetAccess(before, street.id).driveway;

  const changed = structuredClone(before);
  changed.objects.find(object => object.id === street.id).yaw += 1;
  assert.throws(() => applyReviewedSectorEdit(changed, preview, manifest), /changed during review/);
  const regrouped = structuredClone(before);
  regrouped.groups[0].name += " updated";
  assert.throws(() => applyReviewedSectorEdit(regrouped, preview, manifest), /changed during review/);
  const neighborChanged = structuredClone(manifest);
  neighborChanged.sectors[1].source_hash = hash("9");
  assert.throws(() => applyReviewedSectorEdit(before, preview, neighborChanged), /neighbor connection revision/);
  assert.equal(state().past.length, 0);

  const independent = structuredClone(before);
  const eastOnlyId = manifest.sectors[1].object_ids[0];
  independent.objects.find(object => object.id === eastOnlyId).name = "Separate parking edit";
  const combined = applyReviewedSectorEdit(independent, preview, manifest);
  assert.equal(combined.objects.find(object => object.id === eastOnlyId).name, "Separate parking edit");

  state().commit(applyReviewedSectorEdit(state().doc, preview, manifest));
  const after = state().doc;
  assert.equal(after.objects.find(object => object.id === street.id).name, "Reviewed entrance");
  assert.deepEqual(after.groups, before.groups);
  assert.deepEqual(state().past, [before]);
  state().undo();
  assert.deepEqual(state().doc, before);
  assert.equal(state().selected, street.id);
  state().redo();
  assert.deepEqual(state().doc, after);
  assert.equal(state().selected, street.id);
  assert.equal(await state().save(), true);
  await state().initialize("disposable-other-copy");
  await state().initialize(layout.map_id, layout);
  assert.deepEqual(state().doc, after);
  assert.deepEqual(selectedStreetAccess(state().doc, street.id).driveway, driveway);
});

test("only a traceable distant revision carries a private sector review forward", () => {
  const { layout, manifest } = fixture();
  const start = beginSectorEdit(layout, manifest, "u4-west");
  const preview = previewSectorEdit(start, [{ ...start.base_objects[0], name: "Garage approach" }], manifest);
  const saved = saveSectorEdit(preview, manifest);
  const revised = structuredClone(manifest);
  revised.source_hash = hash("f");
  revised.sectors[2].source_hash = hash("1");
  const refreshed = refreshSectorReview(layout, preview, manifest, revised);
  assert.equal(refreshed.source_hash, revised.source_hash);
  assert.deepEqual(refreshed.connections, start.connections);
  assert.equal(applyReviewedSectorEdit(layout, refreshed, revised).objects[0].name, "Garage approach");
  assert.throws(() => applySectorEdit(layout, saved, revised), /stale/);
  assert.throws(() => refreshSectorReview(layout, preview, manifest,
    { ...revised, source_hash: manifest.source_hash }), /revisions disagree/);
  assert.throws(() => refreshSectorReview(layout, preview, manifest,
    { ...manifest, source_hash: revised.source_hash }), /revisions disagree/);
  revised.sectors[1].source_hash = hash("2");
  assert.throws(() => refreshSectorReview(layout, preview, manifest, revised), /inputs changed/);
});

test("active project saves retain an accepted junction until its source changes", async t => {
  const { activateWorldProject, persistProjectLayout, persistProjectSource,
    useWorldProjectStore } = await import("../src/worldBuilder/state/worldProjectStore.ts");
  const prior = useWorldProjectStore.getState();
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: new MemoryStorage() });
  t.after(() => {
    useWorldProjectStore.setState(prior, true);
    if (previousStorage) Object.defineProperty(globalThis, "localStorage", previousStorage);
    else delete globalThis.localStorage;
  });
  const { layout, manifest, approach } = roundaboutBoundaryFixture("circle-y");
  const record = makeWorldProject({ name: "Accepted fork", source: projectSource(layout, manifest) });
  const authored = record.document.authored_layout;
  const review = beginSectorEdit(authored, manifest, "u4-west");
  const patch = saveSectorEdit(previewSectorEdit(review, [{ ...approach, name: "Accepted fork approach" }], manifest), manifest);
  const receipt = prepareSectorEditAcceptance(manifest, patch, hash("a"), { "u4-west": hash("b"), "u4-east": hash("c") });
  const accepted = applySectorEditAcceptance(authored, manifest, patch, receipt);
  const saved = await writeStoredWorldProject(updateWorldProjectSectorAcceptance(record, record.document, accepted));
  activateWorldProject(saved.project);
  const opened = await readStoredWorldProject(saved.project.id);
  assert.equal(await persistProjectLayout(opened.document.authored_layout), true);
  assert.deepEqual((await readStoredWorldProject(saved.project.id)).sector_edit_acceptance, receipt);
  assert.equal(await persistProjectSource({ ...opened.document, source_revision: "changed" }), true);
  assert.equal((await readStoredWorldProject(saved.project.id)).sector_edit_acceptance, undefined);
});
