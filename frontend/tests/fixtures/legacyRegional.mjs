import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

// Unmodified JSON from regionalDrive("downtown") at release ce75203 (#398).
// That release varied only the two spawn poses between its three starts.
export function legacyRegional(start = "downtown") {
  const data = readFileSync(new URL("./regional-drive-398.json.gz", import.meta.url));
  const result = JSON.parse(gunzipSync(data));
  if (start === "airfield" || start === "alpine") {
    for (const [i, spawn] of result.spawns.entries()) {
      spawn.position = start === "airfield" ? [30 + i * 12, 0, -640.16] : [-682.5 + i * 5, 0, 74];
      spawn.yaw = start === "airfield" ? -90 : 0;
    }
  }
  return result;
}
