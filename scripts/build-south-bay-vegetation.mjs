import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isSouthBayLandOwner } from "../frontend/src/worldBuilder/generation/southBayCorridors.ts";
import { bindSouthBayGreen, southBayGreenOwners, southBayGreenSource } from "../frontend/src/worldBuilder/generation/southBayGreen.ts";

const output = new URL("../frontend/src/worldBuilder/generation/southBayGreenPlacements.json", import.meta.url);

/** Run after the native layout has been parsed and rounded. No private model
 * payload participates in this build: only reviewed root/frame metadata. */
export function writeSouthBayVegetation(map, check = false) {
  const bytes = typeof map === "string" ? map : JSON.stringify(map) + "\n";
  const document = typeof map === "string" ? JSON.parse(map) : map;
  const objects = document.authored_layout?.objects;
  if (document.map_id !== "binational_practice" || !objects) throw Error("Expected the installed binational_practice native map");
  const allowed = new Set(objects.filter(isSouthBayLandOwner).map(item => item.id));
  const binding = bindSouthBayGreen(objects, allowed);
  binding.nativeMapSha256 = createHash("sha256").update(bytes).digest("hex");
  const resident = southBayGreenOwners(objects, { bindings: binding });
  const retained = resident.flatMap(owner => owner.sourceTreeIndices);
  const eastH=new Set(southBayGreenSource.canopyRuns?.find(run=>run.id==="east-h")?.treeIndices??[]);
  Object.assign(binding.counts, {
    activeTrees: retained.length,
    activeShrubs: resident.reduce((n, owner) => n + owner.shrubs.length, 0),
    activeCanopyTrees: retained.filter(index => southBayGreenSource.trees[index][7]).length,
    residentOwners: resident.length,
    eastHPairedTrees: retained.filter(index=>eastH.has(index)).length,
  });
  const text = JSON.stringify(binding) + "\n";
  if (check) {
    if (readFileSync(output, "utf8") !== text) throw Error("Rebuild South Bay native vegetation bindings");
  } else writeFileSync(output, text);
  return { nativeMapSha256: binding.nativeMapSha256, ...binding.counts, bytes: Buffer.byteLength(text) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const input = process.argv.find(arg => arg.startsWith("--map="))?.slice(6) ??
    new URL("../avenlab-server/src/assets/blocks/binational_practice_colliders.json", import.meta.url);
  console.log(writeSouthBayVegetation(readFileSync(input, "utf8"), process.argv.includes("--check")));
}
