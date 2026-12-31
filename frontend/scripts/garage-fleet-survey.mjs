import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { inspectBottleSpace } from "./garage-bottle-space.mjs";
import { loadVehicleGeometry } from "./load-vehicle-geometry.mjs";

// No model bytes, textures, private paths or upload capabilities in the receipt.
const catalog = JSON.parse(await readFile(new URL("./staging-world-models.json", import.meta.url)));
for (const {url, sha256, size} of catalog.filter(row => row.url.startsWith("/models/staging-evaluation/vehicles/") && !row.url.includes("/transit/"))) {
  if (!/^[a-f0-9]{64}$/.test(sha256)) throw Error("Invalid digest");
  const bytes = await readFile(process.argv[2] + "/" + sha256);
  if (bytes.length !== size || createHash("sha256").update(bytes).digest("hex") !== sha256) throw Error("Asset mismatch");
  const {scene} = await loadVehicleGeometry(bytes);
  const {rear,front} = inspectBottleSpace(scene, [-.36,0]);
  console.log("Mount survey", JSON.stringify({id:url.split("/").pop(),rear:rear.best,front:front.best}));
}
