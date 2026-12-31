import assert from "node:assert/strict";
import test from "node:test";
import { auditAuthored, savedLayouts, spineJoints } from "./authored_tunnels.mjs";

const maps = savedLayouts();
const source = maps.find(m => m.map_id === "summit_crossing");
const find = (map, id) => map.authored_layout.objects.find(o => o.id === id);

test("saved tunnel revisions and transformed deck edges agree across the three spine layouts", () => {
  const report = auditAuthored(maps);
  assert.deepEqual(report.issues, []);
  assert.deepEqual([...new Set(report.placements.map(p => p.map))],
    ["alpine_circuit", "regional_drive", "summit_crossing"]);
  assert.equal(report.placements.length, 13);
  assert.equal(report.placements.reduce((total, p) => total + p.paths, 0), 14);
  assert.equal(report.placements.reduce((total, p) => total + p.triangles, 0), 1046);
  assert.ok(report.placements.every(p => p.floor > 0));
  assert.equal(report.joints.length, 13);
  assert.ok(report.joints.every(j => j.gapM <= report.toleranceM));
  assert.deepEqual(report.exceptions.map(p => [p.map, p.id, p.changed]),
    [["american_three_cities", "taxi-fleet-fixture-4", false]]);
});

test("synthetic height, rotation and width changes expose both ends of the bore", () => {
  for (const change of [o => o.position[1] += .05, o => o.yaw += 180, o => o.size[0] *= .9]) {
    const map = structuredClone(source);
    change(find(map, "bore"));
    const failed = spineJoints(map).filter(j => j.error);
    assert.deepEqual(failed.map(j => [j.from, j.to]), [["descent","bore"], ["bore","evacuation"]]);
    assert.ok(failed.every(j => j.gapM > .049));
  }
});

test("an explicit joint remains required when its counterpart disappears or loses its floor", () => {
  const missing = structuredClone(source);
  missing.authored_layout.objects = missing.authored_layout.objects.filter(o => o.id !== "ascent");
  assert.equal(spineJoints(missing).filter(j => j.error === "Missing ascent").length, 2);
  const hidden = structuredClone(source);
  find(hidden, "evacuation").model.visible.floor = false;
  const report = auditAuthored([hidden]);
  assert.equal(report.joints.filter(j => j.error).length, 2);
  assert.ok(report.issues.some(i => i.id === "evacuation" && i.missingFloor));
});

test("invalid saved identities and masks cannot borrow catalog coverage or hide another fault", () => {
  const map = structuredClone(source);
  find(map, "descent").model.source_sha256 = "0".repeat(64);
  find(map, "bore").model.collision = null;
  find(map, "ascent").piece = "unknown";
  find(map, "evacuation").model.collision.walls = false;
  const { placements, issues } = auditAuthored([map]);
  assert.deepEqual(placements.map(p => p.id).sort(), ["city-crossing","evacuation"]);
  assert.match(issues.find(i => i.id === "descent").error, /revision/);
  assert.match(issues.find(i => i.id === "bore").error, /masks/);
  assert.match(issues.find(i => i.id === "ascent").error, /Mismatched/);
  assert.deepEqual(issues.find(i => i.id === "evacuation").lostRoles, ["walls"]);
});
