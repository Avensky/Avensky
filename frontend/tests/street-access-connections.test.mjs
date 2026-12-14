import assert from "node:assert/strict";
import test from "node:test";
import { emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { placeSceneKit } from "../src/worldBuilder/generation/sceneKits.ts";
import { streetAccessConnections, streetAccessKits } from "../src/worldBuilder/generation/streetAccess.ts";
import { roadProfile } from "../src/worldBuilder/roads/roadProfiles.ts";

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
const closePoint = (actual, expected) => actual.forEach((value, axis) => close(value, expected[axis]));
const heading = value => ((value + 180) % 360 + 360) % 360 - 180;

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
