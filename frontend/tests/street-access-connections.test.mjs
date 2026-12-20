import assert from "node:assert/strict";
import test from "node:test";
import { emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { placeSceneKit } from "../src/worldBuilder/generation/sceneKits.ts";
import { selectedStreetAccess, streetAccessConnections, streetAccessKits } from "../src/worldBuilder/generation/streetAccess.ts";
import { selectedRoadAccess } from "../src/worldBuilder/generation/selectedRoadAccess.ts";
import { profilePoint, roadProfile } from "../src/worldBuilder/roads/roadProfiles.ts";
import { createScope } from "../src/worldBuilder/document/layoutScopes.ts";

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
const closePoint = (actual, expected) => actual.forEach((value, axis) => close(value, expected[axis]));
const heading = value => ((value + 180) % 360 + 360) % 360 - 180;

test("two street placements sharing a building scope retain independent driveway selections", () => {
  let doc = emptyLayout("shared-frontage");
  let parentId = null;
  for (const kind of ["district", "block", "building"]) {
    doc = createScope(doc, { id: kind, name: kind, kind, parentId });
    parentId = kind;
  }
  const first = placeSceneKit(doc, "street-access-2", parentId, [0, 4, 0]);
  const second = placeSceneKit(first.layout, "street-access-2", parentId, [100, 4, 0], 90);
  const reopened = parseLayoutText(layoutJSON(second.layout));
  const bytes = layoutJSON(reopened);
  const firstIds = new Set(first.layout.objects.map(o => o.id));
  for (const inFirst of [true, false]) {
    const members = reopened.objects.filter(o => firstIds.has(o.id) === inFirst);
    const street = members.find(o => o.piece === "section-street-2");
    const selection = selectedStreetAccess(reopened, street.id);
    assert.equal(selection?.groupId, parentId);
    assert.deepEqual(selection.memberIds, members.map(o => o.id));
    assert.deepEqual(selection.connections, streetAccessConnections(members));
    assert.deepEqual(selection.driveway, streetAccessConnections(members).find(c => c.kind === "driveway"));
    const rear = members.find(o => o.name === "Service alley");
    const edited = parseLayoutText(layoutJSON({
      ...reopened,
      objects: reopened.objects.filter(o => o !== rear),
      groups: reopened.groups.map(g => ({ ...g, objectIds: g.objectIds.filter(id => id !== rear.id) })),
    }));
    assert.equal(selectedStreetAccess(edited, street.id), undefined);
    const neighbor = edited.objects.find(o => o.piece === street.piece && o.id !== street.id);
    assert.equal(selectedStreetAccess(edited, neighbor.id)?.driveway.id, neighbor.id + ":driveway");
  }
  assert.equal(layoutJSON(reopened), bytes);
});

for (const { id, lanes } of streetAccessKits) test(id + " exposes stable road, driveway and alley connections after reopen", () => {
  const origin = [125, 8, -37], yaw = 37;
  const placed = placeSceneKit(emptyLayout("access-connections"), id, null, origin, yaw);
  const saved = parseLayoutText(layoutJSON(placed.layout));
  const before = layoutJSON(saved);
  const group = saved.groups.find(entry => entry.id === placed.groupId);
  const members = saved.objects.filter(item => group.objectIds.includes(item.id));
  const connections = streetAccessConnections(members);
  assert.equal(layoutJSON(saved), before, "reading connections must not edit the saved project");
  assert.deepEqual(connections, streetAccessConnections(
    parseLayoutText(layoutJSON(saved)).objects.filter(item => group.objectIds.includes(item.id)),
  ));

  assert.deepEqual(connections.map(connection => connection.kind),
    ["street", "street", "driveway", "service-alley", "service-alley"]);
  const street = members.find(item => item.piece === "section-street-" + lanes);
  const rear = members.find(item => item.name === "Service alley");
  assert.deepEqual(connections.map(connection => connection.id), [
    street.id + ":road:start", street.id + ":road:end", street.id + ":driveway",
    rear.id + ":alley:start", rear.id + ":alley:end",
  ]);

  const profile = roadProfile(street.piece), a = yaw * Math.PI / 180;
  const world = (x, z) => [origin[0] + Math.cos(a)*x + Math.sin(a)*z, origin[1],
    origin[2] - Math.sin(a)*x + Math.cos(a)*z];
  closePoint(connections[0].position, world(0, -street.size[2]/2));
  closePoint(connections[1].position, world(0, street.size[2]/2));
  closePoint(connections[2].position, world(profile.width/2, 0));
  close(connections[0].width, profile.width);
  close(connections[1].width, profile.width);
  close(connections[2].width, 6.4);
  close(connections[3].width, 6.4);
  close(connections[4].width, 6.4);
  assert.deepEqual(connections.map(connection => connection.yaw),
    [heading(yaw + 180), heading(yaw), heading(yaw + 90), heading(yaw + 180), heading(yaw)]);

  const alleyMidpoint = connections[3].position.map((value, axis) =>
    (value + connections[4].position[axis]) / 2);
  closePoint(alleyMidpoint, rear.position.map((value, axis) =>
    axis === 1 ? value + rear.size[1] : value));
});

test("connection discovery rejects incomplete and mixed access groups without allocating geometry", () => {
  const first = placeSceneKit(emptyLayout("incomplete-access"), "street-access-2", null, [0, 0, 0]);
  const second = placeSceneKit(emptyLayout("mixed-access"), "street-access-4", null, [80, 0, 0]);
  const group = first.layout.groups.find(entry => entry.id === first.groupId);
  const members = first.layout.objects.filter(item => group.objectIds.includes(item.id));
  const before = structuredClone(members);
  assert.throws(() => streetAccessConnections(members.filter(item => item.name !== "Service alley")),
    /complete saved street-access group/i);
  assert.throws(() => streetAccessConnections([...members, second.layout.objects.find(item => item.piece === "section-street-4")]),
    /complete saved street-access group/i);
  const foreignAlley = second.layout.objects.find(item => item.name === "Service alley");
  assert.throws(() => streetAccessConnections([
    members.find(item => item.piece === "section-street-2"), foreignAlley,
  ]), /complete saved street-access group/i);
  assert.deepEqual(members, before);
});

test("a reopened rotated street selection resolves its saved driveway group without editing", () => {
  const placed = placeSceneKit(emptyLayout("selected-access"), "street-access-2", null,
    [49.812, 4, 509.468], 37);
  const reopened = parseLayoutText(layoutJSON(placed.layout));
  const group = reopened.groups.find(entry => entry.id === placed.groupId);
  const street = reopened.objects.find(item => group.objectIds.includes(item.id) &&
    item.piece === "section-street-2");
  const before = layoutJSON(reopened);

  const selection = selectedStreetAccess(reopened, street.id);
  assert.equal(selection.groupId, group.id);
  assert.deepEqual(selection.memberIds, group.objectIds);
  assert.deepEqual(selection.connections, streetAccessConnections(
    reopened.objects.filter(item => group.objectIds.includes(item.id)),
  ));
  assert.equal(selection.driveway.id, street.id + ":driveway");
  assert.deepEqual(selection.selectedConnection, selection.driveway);
  assert.equal(selection.driveway.kind, "driveway");
  close(selection.driveway.width, 6.4);
  close(selection.driveway.yaw, 127);
  assert.deepEqual(selectedStreetAccess({ ...reopened, objects: reopened.objects.toReversed() }, street.id), selection,
    "saved object order cannot change the complete access handoff");
  assert.equal(layoutJSON(reopened), before, "selection discovery cannot edit the reopened project");

  const alley = reopened.objects.find(item => group.objectIds.includes(item.id) &&
    item.name === "Service alley");
  assert.equal(selectedStreetAccess(reopened, alley.id)?.selectedConnection.id, alley.id + ":alley:start",
    "the saved alley focuses its own stable public connection");
  assert.equal(selectedStreetAccess(reopened, "missing-object"), undefined);
});

for (const { id, lanes } of streetAccessKits) test(id + " resolves its saved parking entrance and service alley selection", () => {
  const placed = placeSceneKit(emptyLayout("selected-access-members"), id, null, [100, 4, 200], 37);
  const reopened = parseLayoutText(layoutJSON(placed.layout));
  const group = reopened.groups.find(entry => entry.id === placed.groupId);
  const members = reopened.objects.filter(item => group.objectIds.includes(item.id));
  const street = members.find(item => item.piece === "section-street-" + lanes);
  const aisle = members.find(item => item.id === placed.groupId + "-6");
  const alley = members.find(item => item.id === placed.groupId + "-15");
  const bay = members.find(item => item.piece === "parking-bay");
  const before = layoutJSON(reopened);

  const entrance = selectedRoadAccess(reopened, aisle.id);
  assert.equal(entrance.groupId, group.id);
  assert.deepEqual(entrance.memberIds, group.objectIds);
  assert.equal(entrance.selectedConnection.id, street.id + ":driveway");
  assert.deepEqual(entrance.selectedConnection, entrance.driveway);

  const service = selectedRoadAccess(reopened, alley.id);
  assert.equal(service.groupId, group.id);
  assert.deepEqual(service.memberIds, group.objectIds);
  assert.equal(service.selectedConnection.id, alley.id + ":alley:start");
  assert.equal(service.selectedConnection.kind, "service-alley");
  assert.deepEqual(service.connections, entrance.connections);
  assert.equal(selectedRoadAccess(reopened, bay.id), undefined,
    "a parking bay is a destination, not a road connection");
  assert.equal(layoutJSON(reopened), before, "saved member selection cannot edit the project");
});

test("resized saved street reports its actual road sockets and driveway edge", () => {
  const placed = placeSceneKit(emptyLayout("scaled-frontage"), "street-access-2", null, [100,4,200], 90);
  const street = placed.layout.objects.find(item => item.piece === "section-street-2");
  const profile = roadProfile(street.piece);
  street.size = [profile.piece.size[0] * 1.5, profile.piece.size[1] * 2, profile.piece.size[2] * .75];
  const doc = parseLayoutText(layoutJSON(placed.layout));
  const group = doc.groups.find(item => item.id === placed.groupId);
  const [start, end, driveway] = streetAccessConnections(doc.objects.filter(item => group.objectIds.includes(item.id)));
  const [x, baseY, z] = street.position;
  const y = baseY + profile.pavement * 2;
  closePoint(start.position, [x - street.size[2]/2, y, z]);
  closePoint(end.position, [x + street.size[2]/2, y, z]);
  close(start.width, profile.width * 1.5);
  close(end.width, start.width);
  closePoint(driveway.position, [x, y, z - start.width/2]);
  assert.deepEqual(selectedStreetAccess(doc, street.id).driveway, driveway);
  assert.equal(driveway.id, street.id + ":driveway");
});

for (const kit of streetAccessKits) test(kit.id + " keeps its driveway when saved labels change", () => {
  const placed = placeSceneKit(emptyLayout("renamed-access"), kit.id, null, [100, 4, 200], 37);
  const {layout, groupId} = placed;
  const street = layout.objects.find(o => o.piece.startsWith("section-street-"));
  const rear = layout.objects.find(o => o.name === "Service alley");
  const parking = layout.objects.find(o => o.name.includes("parking aisle"));
  const before = streetAccessConnections(layout.objects);
  rear.name = "Deliveries";
  assert.deepEqual(streetAccessConnections(parseLayoutText(layoutJSON(layout)).objects), before);
  parking.name = "Service alley";
  const saved = parseLayoutText(layoutJSON(layout));
  const bytes = layoutJSON(saved);
  assert.deepEqual(streetAccessConnections(saved.objects), before);
  const selected = selectedStreetAccess(saved, street.id);
  assert.equal(selected.groupId, groupId);
  assert.deepEqual(selected.connections, before);
  assert.deepEqual(selected.driveway, before.find(connection => connection.kind === "driveway"));
  assert.equal(layoutJSON(saved), bytes);
  assert.throws(() => streetAccessConnections(saved.objects.filter(o => o.id !== rear.id)),
    /complete saved street-access group/i);
});

test("a renamed saved street still joins the Coastal fork at its oblique approach", () => {
  const doc = emptyLayout("renamed-junction");
  const center = [145, 8, -63], yaw = 37;
  const circle = placeSceneKit(doc, "circle-y", null, center, yaw);
  const arm = circle.layout.objects.find(item => item.name === "Roundabout approach" && item.yaw === 142);
  const profile = roadProfile(arm.piece);
  const site = profilePoint(arm, profile, [0, profile.pavement, profile.piece.size[2]]);
  const access = placeSceneKit(doc, "street-access-2", null, site, arm.yaw);
  for (const item of access.layout.objects) item.name = "Local frontage";
  const reopened = parseLayoutText(layoutJSON(access.layout));
  const before = layoutJSON(reopened);
  const joined = placeSceneKit(reopened, "circle-y", null, [145.2, 8.2, -63], yaw + 1, 2);
  closePoint(joined.origin, center);
  const raised = structuredClone(reopened);
  for (const item of raised.objects.filter(item => item.piece === "terrain-grid")) item.position[1] += .4;
  assert.throws(() => placeSceneKit(raised, "circle-y", null, [145.2, 8.2, -63], yaw + 1, 2),
    /Sidewalk overlaps Local frontage/);
  assert.equal(layoutJSON(reopened), before);
});

for (const mode of ["object", "all parts"]) test(`reopened pass-through street (${mode}) keeps only the independent alley sockets`, () => {
  const {layout, groupId} = placeSceneKit(emptyLayout("street-support"), "street-access-4", null, [12, 4, 20], 37);
  const street = layout.objects.find(item => item.id === groupId + "-1");
  const original = streetAccessConnections(layout.objects);
  const parts = structuredClone(street.parts);
  if (mode === "object") street.solid = false;
  else for (const part of street.parts) part.solid = false;
  const reopened = parseLayoutText(layoutJSON(layout));
  const alley = original.filter(connection => connection.kind === "service-alley");
  assert.deepEqual(streetAccessConnections(reopened.objects), alley);
  assert.equal(selectedRoadAccess(reopened, street.id), undefined);
  assert.equal(selectedRoadAccess(reopened, groupId + "-6"), undefined);
  assert.deepEqual(selectedRoadAccess(reopened, groupId + "-15")?.connections, alley);
  const restoredStreet = reopened.objects.find(item => item.id === street.id);
  restoredStreet.solid = true;
  restoredStreet.parts = parts;
  assert.deepEqual(streetAccessConnections(parseLayoutText(layoutJSON(reopened)).objects), original);
});

test("a solid arterial median cannot supply handoffs for disabled pavement", () => {
  const {layout, groupId} = placeSceneKit(emptyLayout("arterial-support"), "street-access-4", null, [12, 4, 20], 37);
  const street = layout.objects.find(item => item.id === groupId + "-1");
  const original = streetAccessConnections(layout.objects);
  const slab = street.parts.find(part => part.size[0] === 1 && part.size[2] === 1);
  slab.solid = false;
  assert.ok(street.parts.some(part => part.solid && part.size[0] < 1 && part.size[2] === 1),
    "the narrow, full-length median still has collision");
  const reopened = parseLayoutText(layoutJSON(layout));
  const alley = original.filter(connection => connection.kind === "service-alley");
  assert.deepEqual(streetAccessConnections(reopened.objects), alley);
  assert.equal(selectedRoadAccess(reopened, street.id), undefined);
  assert.equal(selectedRoadAccess(reopened, groupId + "-6"), undefined);
  assert.deepEqual(selectedRoadAccess(reopened, groupId + "-15")?.connections, alley);

  slab.solid = true;
  for (const part of street.parts) if (part !== slab) part.solid = false;
  assert.deepEqual(streetAccessConnections(parseLayoutText(layoutJSON(layout)).objects), original);
});

test("street sockets require the pavement top at their saved elevation", () => {
  const {layout, groupId} = placeSceneKit(emptyLayout("arterial-height"), "street-access-4", null, [12, 4, 20], 37);
  const street = layout.objects.find(item => item.id === groupId + "-1");
  street.size[1] *= 1.5;
  const savedConnections = () => streetAccessConnections(parseLayoutText(layoutJSON(layout)).objects);
  const original = savedConnections();
  assert.equal(original.length, 5);
  const slab = street.parts.find(part => part.size[0] === 1 && part.size[2] === 1);
  const height = slab.position[1];
  for (const offsetMeters of [-1, 1]) {
    slab.position[1] = height + offsetMeters / street.size[1];
    assert.deepEqual(savedConnections(), original.filter(socket => socket.kind === "service-alley"));
  }
  slab.position[1] = height;
  assert.deepEqual(savedConnections(), original);
});

test("a removed parking aisle withdraws only its saved driveway handoff", () => {
  const placed = placeSceneKit(emptyLayout("aisle-removal"), "street-access-2", null, [12, 4, 20], 37);
  const street = placed.layout.objects.find(item => item.piece === "section-street-2");
  const aisle = placed.layout.objects.find(item => item.name.endsWith("parking aisle"));
  const connections = streetAccessConnections(placed.layout.objects);
  const edited = structuredClone(placed.layout);
  edited.objects = edited.objects.filter(item => item.id !== aisle.id);
  for (const group of edited.groups) group.objectIds = group.objectIds.filter(id => id !== aisle.id);
  const reopened = parseLayoutText(layoutJSON(edited));
  const bytes = layoutJSON(reopened);
  assert.deepEqual(streetAccessConnections(reopened.objects), connections.filter(c => c.kind !== "driveway"));
  assert.equal(selectedStreetAccess(reopened, street.id), undefined);
  const rear = reopened.objects.find(item => item.name === "Service alley");
  const alley = selectedRoadAccess(reopened, rear.id);
  assert.equal(alley?.selectedConnection.id, rear.id + ":alley:start");
  assert.deepEqual(alley.connections, connections.filter(c => c.kind !== "driveway"));
  assert.equal(layoutJSON(reopened), bytes);
  assert.equal(selectedStreetAccess(placed.layout, street.id).driveway.id, street.id + ":driveway");
});

for (const collision of ["object", "parts"]) test(`a pass-through parking aisle (${collision}) withdraws the driveway until support is restored`, () => {
  const { layout } = placeSceneKit(emptyLayout("aisle-collision"), "street-access-2", null, [12, 4, 20], 37);
  const street = layout.objects.find(item => item.piece === "section-street-2");
  const aisleId = layout.objects.find(item => item.name.endsWith("parking aisle")).id;
  const original = streetAccessConnections(layout.objects);
  const setSupport = (doc, solid) => {
    const aisle = doc.objects.find(item => item.id === aisleId);
    if (collision === "object") aisle.solid = solid;
    else for (const part of aisle.parts) part.solid = solid;
  };
  setSupport(layout, false);
  const reopened = parseLayoutText(layoutJSON(layout));
  assert.deepEqual(streetAccessConnections(reopened.objects), original.filter(c => c.kind !== "driveway"));
  assert.equal(selectedStreetAccess(reopened, street.id), undefined);
  const rear = reopened.objects.find(item => item.name === "Service alley");
  const alley = selectedRoadAccess(reopened, rear.id);
  assert.equal(alley?.selectedConnection.id, rear.id + ":alley:start");
  assert.equal(alley.driveway, undefined);
  assert.deepEqual(alley.connections, original.filter(c => c.kind !== "driveway"));
  setSupport(reopened, true);
  const restored = parseLayoutText(layoutJSON(reopened));
  assert.deepEqual(selectedStreetAccess(restored, street.id)?.connections, original);
});

for (const collision of ["object", "parts"]) test(`a pass-through rear alley (${collision}) withdraws only its own endpoints`, () => {
  const { layout, groupId } = placeSceneKit(emptyLayout("rear-alley-support"), "street-access-2", null, [12,4,20], 37);
  const alleyId = groupId + "-15", streetId = groupId + "-1";
  const original = streetAccessConnections(layout.objects);
  const setSupport = (doc, solid) => {
    const rear = doc.objects.find(item => item.id === alleyId);
    if (collision === "object") rear.solid = solid;
    else for (const part of rear.parts) part.solid = solid;
  };
  setSupport(layout, false);
  const reopened = parseLayoutText(layoutJSON(layout));
  const supported = original.filter(connection => connection.kind !== "service-alley");
  assert.deepEqual(streetAccessConnections(reopened.objects), supported);
  assert.deepEqual(selectedStreetAccess(reopened, streetId)?.connections, supported);
  assert.equal(selectedStreetAccess(reopened, alleyId), undefined);
  setSupport(reopened, true);
  const restored = parseLayoutText(layoutJSON(reopened));
  assert.deepEqual(selectedStreetAccess(restored, alleyId)?.connections, original);
});
