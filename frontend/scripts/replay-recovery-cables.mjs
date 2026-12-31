// Read the recovery_packets server test log on stdin with AVENSKY_TOW_TRACE=1.
// Add --approach to require the routed forward-caller replay.
// Add --low-route to require the opposite-lane recovery after a denied short hail.
// Add --recall to check cancellation in transit and a fresh call to the same unit.
// Add --stop-recall to cancel a stopped patrol before hookup, then call again.
// Add --handoff to check the stopped patrol serving a different caller.
// Add --handoff-detach for transport loss after the first pull packet.
// Add --viewer to require the concurrent Sierra disconnect/radius replay too.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Matrix4, Vector3 } from "three";
import { buildRecoveryFleet } from "../src/world/recoveryFleet.ts";
import { groundAt, receiveGround } from "../src/world/softGround.ts";
import { patrolContact, patrolReentry } from "./patrol-cable-contact.mjs";

const requireApproach = process.argv.includes("--approach");
const requireLowRoute = process.argv.includes("--low-route");
const requireRecall = process.argv.includes("--recall");
const stoppedCases = new Map([
  ["TOW_STOP_RECALL", {flag:"--stop-recall", label:"Stopped recall", end:[39.5,40]}],
  ["TOW_HANDOFF", {flag:"--handoff", label:"Caller handoff", end:[39.5,40]}],
  ["TOW_HANDOFF_DETACH", {flag:"--handoff-detach", label:"Detached caller", end:[38,38.5]}],
]);
const requireViewer = process.argv.includes("--viewer");
const pending = new Set(["Patrol", "Sierra"]);
if (requireLowRoute) pending.add("Low route");
if (requireRecall) pending.add("Recall");
for (const {flag,label} of stoppedCases.values()) if (process.argv.includes(flag)) pending.add(label);
if (requireViewer) pending.add("Observer");
if (requireApproach) pending.add("Approach");
for (const line of readFileSync(0, "utf8").split("\n")) {
  const observer = line.startsWith("TOW_VIEWER_TRACE ");
  const approach = line.startsWith("TOW_APPROACH_TRACE ");
  const stoppedRecall = stoppedCases.get(line.slice(0,line.indexOf(" ")));
  const recall = Boolean(stoppedRecall) || line.startsWith("TOW_RECALL ");
  if (recall && !(stoppedRecall ? process.argv.includes(stoppedRecall.flag) : requireRecall)) continue;
  const lowRoute = line.startsWith("TOW_LOW_ROUTE ");
  if (lowRoute && !requireLowRoute) continue;
  if (!recall && !lowRoute && !observer && !approach && !line.startsWith("TOW_TRACE ")) continue;
  if (approach && !requireApproach) continue;
  if (observer && !requireViewer) continue;
  const trace = JSON.parse(line.slice(line.indexOf(" ") + 1));
  if (approach) assert.equal(trace.hailed, false, "unsafe immediate patrol hail");
  else if (!observer && !lowRoute && !recall) assert.equal(typeof trace.patrol, "boolean");
  const patrol = recall || lowRoute || approach || (!observer && trace.patrol);
  const frames = observer ? trace : trace.frames;
  const label = stoppedRecall ? stoppedRecall.label : recall ? "Recall" : lowRoute ? "Low route" : approach ? "Approach" : observer ? "Observer" : patrol ? "Patrol" : "Sierra";
  assert.ok(pending.delete(label), "unexpected recovery trace");
  assert.deepEqual(frames.map(f => f.time),
    stoppedRecall ? [19.5, 20.5, 21, 21.5, 22.5, 33, 33.5, 37, 37.5, ...stoppedRecall.end] :
    recall ? [10, 10.5, 19.5, 22.5, 26, 26.5, 27.5, 28] :
    lowRoute ? [19.5, 23, 23.5, 24] :
    approach ? [12, 15.5, 16.5, 17] :
    observer ? [0, 4.5, 5, 5.5, 6.5, 7] : [0, 3.5, 4.5, 5]);
  const { update, root, dispose } = buildRecoveryFleet();
  const lines = root.getObjectByName("Recovery cables");
  const counts = [], contacts = [];
  let maxError = 0;
  function checkEnd(index, y, expected) {
    const matrix = new Matrix4();
    lines.getMatrixAt(index, matrix);
    const actual = new Vector3(0, y, 0).applyMatrix4(matrix);
    // Each cylinder overlaps by 5 mm, extending 2.5 mm past the endpoint.
    maxError = Math.max(maxError, actual.distanceTo(expected));
    assert.ok(maxError < .003, `cable endpoint error ${maxError} m`);
  }
  try {
    for (const packet of frames) {
      receiveGround(packet, packet.world_id);
      const state = groundAt(packet.world_id, packet.time);
      assert.equal(state, packet);
      update(state.patrols, state.cables, state.time, state.time, false);
      counts.push(lines.count);
      assert.equal(lines.visible, lines.count > 0);
      if (observer) {
        assert.equal(state.patrols.length, 0);
        assert.equal(root.visible, state.cables.length > 0);
        assert.equal(lines.count, 12 * state.cables.length);
      }
      if (!lines.count) continue;
      if (patrol) {
        const index = state.patrols.findIndex(p => p.target);
        const unit = state.patrols[index];
        if (lowRoute || recall) assert.equal(unit.id, 3);
        if (approach) assert.equal(unit.id, 0);
        const contact = patrolContact(root.getObjectByName("Tow trucks"), index, lines);
        assert.ok(contact !== null && contact > .003, "first cable span misses the patrol body");
        assert.equal(patrolReentry(root.getObjectByName("Tow trucks"),index,lines),null);
        contacts.push({time:state.time, pulling:unit.pulling, contact});
        const [x, z, yaw] = unit.pose;
        checkEnd(0, -.5, new Vector3(x - 3.48 * Math.sin(yaw), 2.52, z - 3.48 * Math.cos(yaw)));
        checkEnd(11, .5, new Vector3(...unit.target));
      } else {
        for (const [index, cable] of state.cables.entries()) {
          checkEnd(index * 12, -.5, new Vector3(...cable.from));
          checkEnd(index * 12 + 11, .5, new Vector3(...cable.to));
        }
      }
    }
    // The patrol crew walks to the winch first. A player cable appears immediately.
    assert.deepEqual(counts, stoppedRecall ? [0, 0, 0, 0, 0, 0, 0, 12, 12, 0, 0] :
      recall ? [0, 0, 0, 0, 12, 12, 0, 0] :
      observer ? [24, 24, 12, 0, 12, 0] : [patrol ? 0 : 12, 12, 12, 0]);
    if (patrol) {
      assert.deepEqual(contacts.map(c => c.pulling), [false,true]);
      console.log("Patrol shell crossings from first span start (m)", contacts);
    }
    console.log(label, { counts, maxError });
  } finally {
    receiveGround(undefined, null);
    dispose();
  }
}
assert.equal(pending.size, 0, "missing recovery traces, check AVENSKY_TOW_TRACE and --nocapture");
