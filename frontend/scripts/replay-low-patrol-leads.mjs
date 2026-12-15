// Offline reconstruction of candidate hitches from short_low_patrol_lead.
// A rejected line must never appear in a live patrol packet.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildRecoveryFleet } from "../src/world/recoveryFleet.ts";
import { patrolContact, patrolReentry } from "./patrol-cable-contact.mjs";

const pending = new Set(["target","helper"]);
const {root,update,dispose} = buildRecoveryFleet();
const trucks = root.getObjectByName("Tow trucks"), lines = root.getObjectByName("Recovery cables");
let unsafe = 0;
try {
  for (const line of readFileSync(0,"utf8").split("\n")) {
    if (!line.startsWith("TOW_LOW_TRACE ")) continue;
    const trace = JSON.parse(line.slice("TOW_LOW_TRACE ".length));
    const {caller,pose,hailed} = trace;
    assert.ok(pending.delete(caller), "unexpected caller");
    assert.equal(typeof hailed,"boolean");
    for (const pulling of [false,true]) {
      for (const target of [trace.safe_target,trace.rejected_target]) {
        update([{id:0,pose,next:pose,target,pulling,stopped:true,since:0}],[],4.5,4.5,false);
        assert.equal(lines.count,12);
        assert.ok(patrolContact(trucks,0,lines)>.003);
        const entry=patrolReentry(trucks,0,lines);
        if (!pulling && target===trace.rejected_target) {
          assert.equal(entry?.span,3);
          console.log(caller, {hailed,slackEntry:entry});
          if (hailed) unsafe++;
        } else assert.equal(entry,null);
      }
    }
  }
  assert.equal(pending.size,0,"missing low leads, check AVENSKY_TOW_TRACE and --nocapture");
  assert.equal(unsafe,0,"patrol accepted a lead through its body");
} finally {
  dispose();
}
