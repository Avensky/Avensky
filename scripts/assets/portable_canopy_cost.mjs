import { createHash } from "node:crypto";
import { geographicTreeCanopy } from "../../frontend/src/worldBuilder/scene/geographicTreeCanopy.ts";
import { treeSources } from "../../frontend/src/worldBuilder/scene/geographicTreeLod.ts";

export function canopyBytes(geometry) {
  return Object.values(geometry.attributes)
    .reduce((n, attr) => n + attr.array.byteLength, geometry.index.array.byteLength);
}

export function canopyDigest(geometry) {
  const hash = createHash("sha256");
  for (const [name, attr] of Object.entries({index:geometry.index, ...geometry.attributes})) {
    hash.update(JSON.stringify([name, attr.itemSize, attr.normalized, attr.array.constructor.name, attr.count]));
    hash.update(attr.array);
  }
  return hash.digest("hex");
}

export function portableStandCost(id, level, count, fingerprint = false) {
  if (!Number.isSafeInteger(count) || count <= 0 || !["close","middle","coarse"].includes(level))
    throw Error("Invalid portable stand");
  const geometry = geographicTreeCanopy(id, level);
  try {
    const {position, uv, leafFlex} = geometry.attributes;
    if (!geometry.index || geometry.index.count % 3 || !position?.count ||
        uv?.count !== position.count || leafFlex?.count !== position.count)
      throw Error("Incomplete portable canopy: " + id);
    const allocated = 2 ** Math.ceil(Math.log2(count));
    const stand = {id, instances:count, capacity:allocated,
      geometryBytes:canopyBytes(geometry), triangles:geometry.index.count / 3 * count};
    if (fingerprint) stand.digest = canopyDigest(geometry);
    return stand;
  } finally {
    geometry.dispose();
  }
}

// One GeographicTrees group, all placements distant, no installed private
// replacement. PortableStand creates one indexed TreeTile per species, not
// one per spatial tile. Count typed arrays, not driver allocations or FPS.
export function portableCanopyCost(stands, files) {
  const sources = new Map();
  const unserved = [];
  let instances = 0, capacity = 0, geometryBytes = 0, triangles = 0;
  for (const [definition, items] of stands) {
    const count = items.length;
    if (!count) continue;
    const [url] = treeSources(definition, candidate => files.has(candidate)).coarse;
    const stand = portableStandCost(definition.id, "coarse", count);
    instances += count;
    capacity += stand.capacity;
    geometryBytes += stand.geometryBytes;
    triangles += stand.triangles;
    if (!url) {
      unserved.push(stand);
      continue;
    }
    // A URL failure need not affect another URL with identical content.
    // Group by digest here to simulate a missing or corrupt payload.
    const {sha256, size} = files.get(url);
    if (!/^[a-f0-9]{64}$/.test(sha256) || !Number.isSafeInteger(size) || size < 1)
      throw Error("Invalid coarse payload: " + definition.id);
    const source = sources.get(sha256) ?? {bytes:size, instances:0, stands:[]};
    if (source.bytes !== size) throw Error("Conflicting coarse payload sizes");
    source.instances += count;
    source.stands.push(stand);
    sources.set(sha256, source);
  }
  const payloads = [...sources.values()].sort((a,b) => b.instances - a.instances);
  return {instances, capacity, matrixBytes:capacity * 16 * Float32Array.BYTES_PER_ELEMENT,
    geometryBytes, triangles, payloads, unserved};
}
