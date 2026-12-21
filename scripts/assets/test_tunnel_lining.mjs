import assert from "node:assert/strict";
import test from "node:test";
import { roadSocket } from "../../frontend/src/worldBuilder/generation/transport.ts";
import { auditAuthored, savedLayouts } from "./authored_tunnels.mjs";
import { auditLining } from "./tunnel_lining.mjs";

const maps = savedLayouts();
const summit = maps.find(m => m.map_id === "summit_crossing");

test("visible fallback shoulders, lanes, walls and roofs meet at all nine covered joints", () => {
  const report = auditLining(maps);
  assert.deepEqual(report.issues, []);
  assert.equal(report.joints.length, 9);
  assert.equal(report.joints.filter(j => j.to === "ascent").length, 3);
  assert.equal(report.joints.reduce((n, j) => n + j.pairs, 0), 90);
  assert.ok(report.joints.every(j => j.measuredPairs === j.pairs && j.maxDifferenceM <= report.toleranceM));
});

test("a translated and rotated spine retains the asymmetric gallery and reversed ascent", () => {
  const map = structuredClone(summit);
  const a = 37 * Math.PI / 180, s = Math.sin(a), c = Math.cos(a);
  for (const item of map.authored_layout.objects) {
    const [x,y,z] = item.position;
    item.position = [15 + x*c + z*s, y-12, 22 + z*c - x*s];
    item.yaw += 37;
  }
  const {issues, joints} = auditLining([map]);
  assert.deepEqual(issues, []);
  assert.equal(joints.length, 3);
});

// Hold the road sockets fixed, so a deck-only regression cannot see the fault.
function resizeBore(scale) {
  const map = structuredClone(summit);
  const bore = map.authored_layout.objects.find(o => o.id === "bore");
  const y = roadSocket(bore, true).point[1];
  bore.size[1] *= scale;
  bore.position[1] += y - roadSocket(bore, true).point[1];
  assert.deepEqual(auditAuthored([map]).issues, []);
  return auditLining([map]);
}

test("synthetic roof and curb steps fail both ends even with matching lane sockets", () => {
  const {issues} = resizeBore(1.1);
  for (const [from,to] of [["descent","bore"],["bore","evacuation"]]) {
    const errors = issues.filter(i => i.from === from && i.to === to);
    assert.equal(errors.length, 6);
    for (const side of [-1,1]) {
      for (const [probe, step] of [["above:" + side*3, .44], ["above:" + side*9.3, .44], ["below:" + side*9.3, .016]]) {
        const hit = errors.find(i => i.probe === probe);
        assert.ok(Math.abs(Math.abs(hit.beforeM-hit.afterM) - step) < 1e-6);
      }
    }
  }
});

test("missing upward hits remain explicit on the correct side of each seam", () => {
  const {issues, joints} = resizeBore(.4);
  assert.equal(joints.filter(j => j.maxDifferenceM === null).length, 2);
  const missing = issues.filter(i => i.probe.startsWith("above:"));
  assert.equal(missing.length, 8);
  for (const i of missing) {
    assert.equal(i.beforeM === null, i.from === "bore");
    assert.equal(i.afterM === null, i.to === "bore");
  }
});

test("a displaced lane cannot pass as an intact visual seam", () => {
  const map = structuredClone(summit);
  map.authored_layout.objects.find(o => o.id === "evacuation").position[0] += .01;
  assert.throws(() => auditLining([map]), /authored socket/);
});
