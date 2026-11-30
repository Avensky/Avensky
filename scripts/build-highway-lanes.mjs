// Derive the driving line from both asphalt edges and sample deck height on
// the same triangles Rapier installs. Only the compact samples ship to the editor.
import fs from "node:fs";
const read = path => JSON.parse(fs.readFileSync(new URL(path, import.meta.url)));
const outlines = read("../frontend/src/worldBuilder/mapKit/outlines.json");
const kits = read("../frontend/src/worldBuilder/mapKit/generated/catalog.json");
const meshes = read("../avenlab-server/src/assets/roads/map-kit-colliders.json").assets;
const lines = {};
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function nearest(ring, p) {
  return ring.reduce((k, q, i) => gap(q, p) < gap(ring[k], p) ? i : k, 0);
}

function sides(ring, socket) {
  const [x, , z] = socket.position, [dx, dz] = socket.forwardXZ;
  return [-1, 1].map(s => nearest(ring, [x + s * dz * socket.widthM / 2, z - s * dx * socket.widthM / 2]));
}

function border(ring, from, to, other) {
  for (const sign of [1, -1]) {
    const edge = [ring[from]];
    for (let i = from; i !== to;) {
      i = (i + sign + ring.length) % ring.length;
      if (i === other || i === from)
        break;
      edge.push(ring[i]);
      if (i === to)
        return edge;
    }
  }
  throw Error("Asphalt edges do not connect their sockets");
}

function sample(edge, t) {
  const lengths = edge.slice(1).map((p, i) => gap(edge[i], p));
  let left = t * lengths.reduce((a, b) => a + b, 0);
  for (const [i, len] of lengths.entries()) {
    if (left <= len && len > 0)
      return edge[i].map((v, k) => v + (edge[i + 1][k] - v) * left / len);
    left -= len;
  }
  return edge.at(-1);
}

function height(mesh, x, z, estimate) {
  let best = Infinity, result;
  for (const [i, j, k] of mesh.indices) {
    const a = mesh.vertices[i], b = mesh.vertices[j], c = mesh.vertices[k];
    const ux = b[0] - a[0], uz = b[2] - a[2], vx = c[0] - a[0], vz = c[2] - a[2], det = ux * vz - uz * vx;
    if (Math.abs(det) < 1e-7)
      continue;
    const u = ((x - a[0]) * vz - (z - a[2]) * vx) / det, v = (ux * (z - a[2]) - uz * (x - a[0])) / det;
    if (u < -.001 || v < -.001 || u + v > 1.001)
      continue;
    const y = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]);
    if (Math.abs(y - estimate) < best) {
      result = y;
      best = Math.abs(y - estimate);
    }
  }
  if (result === undefined)
    throw Error("Missing highway deck at " + [x, z]);
  return result;
}
for (const asset of kits.pieces.filter(x => /bend|rise/.test(x.id))) {
  const id = "kit-" + asset.id, ring = outlines[id], [a, b] = asset.sockets;
  if (!ring || !b)
    continue;
  const entry = sides(ring, a), exit = sides(ring, b);
  const edges = entry.map((i, k) => border(ring, i, exit[k], entry[1 - k]));
  const length = Math.max(...edges.map(e => e.slice(1).reduce((sum, p, i) => sum + gap(e[i], p), 0)));
  const mesh = meshes.find(m => m.id === id).colliders[0], steps = Math.ceil(length / 4);
  lines[id] = Array.from({ length: steps + 1 }, (_, i) => {
    if (i === 0)
      return a.position;
    if (i === steps)
      return b.position;
    const t = i / steps, one = sample(edges[0], t), two = sample(edges[1], t);
    const x = (one[0] + two[0]) / 2, z = (one[1] + two[1]) / 2;
    return [x, height(mesh, x, z, a.position[1] + t * (b.position[1] - a.position[1])), z].map(n => +n.toFixed(4));
  });
}
const file = new URL("../frontend/src/navigation/lanes/highwayCenterlines.json", import.meta.url);
const content = JSON.stringify(lines) + "\n";
if (process.argv.includes("--check")) {
  if (fs.readFileSync(file, "utf8").trimEnd() !== content.trimEnd())
    throw Error("Rebuild highway lane samples");
}
else
  fs.writeFileSync(file, content);
