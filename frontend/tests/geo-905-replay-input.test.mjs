import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import test from "node:test";
import {fileURLToPath} from "node:url";

const runner = fileURLToPath(new URL("../scripts/905-authored-west.mjs", import.meta.url));

function readInput(flags, expectedDigest) {
  const bytes = execFileSync(process.execPath, [runner, "--export-input", ...flags]);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), expectedDigest);
  return JSON.parse(bytes);
}

test("portable strike control changes only the identified rail's pose in the native input", () => {
  const clear = readInput([], "eeb22eb3e89ba05ff29d68d3e16ff6936741d0ae55e9ffe05d07baadcefa43f4");
  const strike = readInput(["--strike-control"], "3957d0577717efe570039c5530be8f86df15c40970150085977cdbdd9ce7afbe");
  const chord = input => input.map.authored_layout.objects.find(o => o.id === "bi-i5-1-0-edge-0-out");
  const original = chord(clear), moved = chord(strike);
  assert.equal(original.piece, "highway-guardrail");
  assert.notDeepEqual(moved.position, original.position);
  assert.notEqual(moved.yaw, original.yaw);
  moved.position = original.position;
  moved.yaw = original.yaw;
  assert.deepEqual(strike, clear);
});
