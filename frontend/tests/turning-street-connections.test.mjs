import assert from "node:assert/strict";
import test from "node:test";
import { emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { placeSceneKit } from "../src/worldBuilder/generation/sceneKits.ts";
import { selectedRoadAccess } from "../src/worldBuilder/generation/selectedRoadAccess.ts";
import { selectedTurningStreetAccess, turningStreetConnections } from "../src/worldBuilder/generation/turningStreets.ts";
import { roadProfile } from "../src/worldBuilder/roads/roadProfiles.ts";

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
const closePoint = (actual, expected) => actual.forEach((value, axis) => close(value, expected[axis]));

for (const [kind, count] of [["cul-de-sac", 1], ["roundabout", 3]]) {
  test(`saved ${kind} exposes ${count} stable public road socket${count === 1 ? "" : "s"} after reopen`, () => {
    const center = [85, 5, -20], yaw = 79;
    const placed = placeSceneKit(emptyLayout("street-end-sockets"), kind, null, center, yaw);
    const reopened = parseLayoutText(layoutJSON(placed.layout));
    const before = layoutJSON(reopened);
    const group = reopened.groups.find(entry => entry.id === placed.groupId);
    const members = reopened.objects.filter(item => group.objectIds.includes(item.id));
    const connections = turningStreetConnections(members);
    assert.equal(connections.length, count);
    assert.equal(layoutJSON(reopened), before, "socket discovery cannot edit the saved project");
    assert.deepEqual(connections, turningStreetConnections(
      parseLayoutText(layoutJSON(reopened)).objects.filter(item => group.objectIds.includes(item.id)),
    ));
    const reordered = members.toReversed().map(item => ({ ...item, name: "Renamed " + item.id }));
    assert.deepEqual(turningStreetConnections(reordered), connections,
      "socket order and identity cannot depend on saved object order or labels");
    for (const connection of connections) {
      assert.equal(connection.id, connection.objectId + ":road");
      assert.equal(connection.kind, "street");
      const selection = selectedTurningStreetAccess(reopened, connection.objectId);
      assert.equal(selection.groupId, group.id);
      assert.equal(selection.junction, kind);
      assert.deepEqual(selection.memberIds, group.objectIds);
      assert.deepEqual(selection.approaches, connections);
      assert.deepEqual(selectedRoadAccess(reopened, connection.objectId), selection);
    }

    if (kind === "cul-de-sac") {
      const angle = yaw * Math.PI / 180;
      closePoint(connections[0].position, [center[0] - 20*Math.cos(angle), center[1], center[2] + 20*Math.sin(angle)]);
      close(connections[0].yaw, yaw - 90);
      close(connections[0].width, roadProfile("section-street-2").width);
    }
  });
}

test("incomplete and mixed turning-street groups expose no selected socket", () => {
  const bulb = placeSceneKit(emptyLayout("incomplete-dead-end"), "cul-de-sac", null, [0, 0, 0]);
  const circle = placeSceneKit(emptyLayout("mixed-turning-street"), "roundabout", null, [80, 0, 0]);
  const group = bulb.layout.groups.find(entry => entry.id === bulb.groupId);
  const arm = bulb.layout.objects.find(item => group.objectIds.includes(item.id) && item.terrain?.traffic === "street-approach");
  const edited = parseLayoutText(layoutJSON({ ...bulb.layout,
    objects: bulb.layout.objects.filter(item => item.id !== arm.id),
    groups: bulb.layout.groups.map(entry => ({ ...entry, objectIds: entry.objectIds.filter(id => id !== arm.id) })),
  }));
  assert.equal(selectedTurningStreetAccess(edited, arm.id), undefined);
  assert.throws(() => turningStreetConnections([
    ...bulb.layout.objects,
    circle.layout.objects.find(item => item.terrain?.traffic === "street-approach"),
  ]), /complete saved turning-street group/i);
  assert.equal(selectedTurningStreetAccess(bulb.layout,
    bulb.layout.objects.find(item => item.name === "Residential turning bulb").id), undefined,
  "the collision ring is not the public street socket");
});
