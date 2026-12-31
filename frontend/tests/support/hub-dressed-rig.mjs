import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import catalog from "../../scripts/staging-rook-character.json" with { type: "json" };
import { loadWardrobeGeometry } from "../../scripts/load-wardrobe-geometry.mjs";

// CI has public skeleton fixtures. A private run can require the sealed Dorian
// export explicitly. A different or damaged file must never count as Dorian.
export async function dressedRig(t, rig) {
  const file = new URL("../../public" + rig.url, import.meta.url);
  const required = rig.name === "Dorian" && process.env.AVENSKY_REQUIRE_DORIAN === "1";
  let bytes;
  try { bytes = await readFile(file); }
  catch (error) {
    if (error.code !== "ENOENT" || rig.name !== "Dorian" || required) throw error;
    t.skip("Dorian private GLB is not installed");
    return;
  }
  if (!required && bytes.subarray(0, 40).toString().startsWith("version https://git-lfs.github.com")) {
    t.skip(rig.name + " needs materialized GLB bytes");
    return;
  }
  if (rig.name === "Dorian") {
    assert.equal(createHash("sha256").update(bytes).digest("hex"), catalog[rig.url].sha256);
  }
  return loadWardrobeGeometry(bytes);
}
