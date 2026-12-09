import {readFileSync} from "node:fs";
import {searchWorldProps} from "../frontend/src/worldBuilder/props/worldPropCatalog.ts";
import {modelAsset} from "../frontend/src/worldBuilder/models/modelCatalog.ts";
import {pieceById} from "../frontend/src/worldBuilder/document/layoutDocument.ts";

const registered = new Map();
for (const name of ["world-models", "tricity-models", "marina-fleet", "roster-models", "air-water-models"]) {
  const data = JSON.parse(readFileSync("frontend/scripts/staging-" + name + ".json", "utf8"));
  for (const entry of data) registered.set(entry.url, entry);
}
const byDigest = new Map();
for (const prop of searchWorldProps("")) {
  const piece = pieceById(prop.id);
  const lod = piece.model && modelAsset(piece.model.asset).lods[0];
  const [path, node] = prop.artId.slice(5).split("#");
  const entry = registered.get(lod?.url ?? path);
  if (!entry) continue;
  const {sha256, size} = entry;
  if (!/^[a-f0-9]{64}$/.test(sha256) || !Number.isSafeInteger(size) || size < 1 || size > 536870912) {
    throw Error("Invalid staging asset metadata");
  }
  if (lod && lod.sha256 !== sha256) throw Error("Mismatched catalog digest");
  if (!byDigest.has(sha256)) byDigest.set(sha256, {sha256, size, items: []});
  byDigest.get(sha256).items.push({id: prop.id, node: node && node !== "scene" ? Number(node) : null});
}
const files = [...byDigest.values()].sort((a,b) => a.sha256.localeCompare(b.sha256, "en"));
const batches = [];
while (files.length) batches.push(files.splice(0, 12));
const index = process.argv[2];
if (index === undefined) console.log(JSON.stringify(batches.map((_, i) => i)));
else {
  const batch = batches[Number(index)];
  const Resource = batch.map(file => "arn:aws:s3:::caring-vegan/staging/objects/" + file.sha256);
  console.log(JSON.stringify({Version: "2012-10-17", Statement: [{Effect: "Allow", Action: "s3:GetObject", Resource}]}));
  process.stderr.write(JSON.stringify(batch));
}
