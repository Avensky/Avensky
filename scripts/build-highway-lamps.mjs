// node scripts/build-highway-lamps.mjs [directory with <id>-lod0.glb files] [--check]
// Without a directory, use the original Git LFS road files. Only measurements
// in the highway inlet frame ship to the server and editor.
import fs from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(new URL("../frontend/package.json", import.meta.url));
const { GLTFLoader } = await import(pathToFileURL(require.resolve("three/examples/jsm/loaders/GLTFLoader.js")));
const loader = new GLTFLoader();
const directory = process.argv.slice(2).find(arg => arg !== "--check");
const models = new URL("../avenlab-server/src/assets/models/", import.meta.url);
const roads = JSON.parse(fs.readFileSync(new URL("highway-rails.json", models)));
const output = new URL("highway-lamps.json", models);

function center(points) {
  return [0, 1, 2].map(i => {
    const values = points.map(p => p[i]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  });
}

async function measure(id) {
  const name = id.slice(4);
  const file = directory ? join(directory, name + "-lod0.glb")
    : new URL("../frontend/public/models/roads/highway/" + name + "/lod0.glb", import.meta.url);
  const bytes = fs.readFileSync(file);
  if (bytes.toString("ascii", 0, 4) !== "glTF") throw Error("Fetch Git LFS geometry for " + name);
  const { scene } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "");
  scene.updateMatrixWorld(true);
  const lenses = [], poles = [];
  scene.traverse(node => {
    if (!node.isMesh || !["steel", "lamp"].includes(node.material.name)) return;
    const { attributes: { position }, index } = node.geometry;
    const vertices = Array.from({ length: position.count }, (_, i) =>
      node.position.clone().fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld).toArray());
    // Each lens is under 0.7 m across. Adjacent lights are several metres apart.
    // Tall steel triangles isolate the mast feet from neighboring rail posts.
    for (let i = 0; i < index.count; i += 3) {
      const triangle = [0, 1, 2].map(j => vertices[index.getX(i + j)]);
      if (node.material.name === "lamp") {
        for (const point of triangle) {
          const group = lenses.find(([p]) => Math.hypot(p[0] - point[0], p[2] - point[2]) < 1);
          if (group) group.push(point);
          else lenses.push([point]);
        }
      } else {
        const heights = triangle.map(p => p[1]);
        if (Math.max(...heights) - Math.min(...heights) > 3) poles.push(...triangle);
      }
    }
  });
  const rows = lenses.map(points => {
    const lens = center(points);
    const distance = p => Math.hypot(p[0] - lens[0], p[2] - lens[2]);
    const foot = poles.filter(p => distance(p) < 3.6 && Math.abs(lens[1] - p[1] - 9.6) < .1);
    if (!foot.length || [0, 2].some(axis => {
      const extent = foot.map(p => p[axis]);
      const width = Math.max(...extent) - Math.min(...extent);
      return width < .22 || width > .25;
    })) throw Error("Missing or ambiguous mast foot in " + name);
    const base = center(foot);
    if (distance(base) < 3.2 || distance(base) > 3.28) throw Error("Unexpected lamp arm in " + name);
    return [...base, ...lens].map(value => +value.toFixed(4));
  });
  if (rows.length !== (name.includes("_wide_") ? 6 : 3)) throw Error("Unexpected lamp count in " + name);
  return rows.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
}

const lines = [];
for (const id of Object.keys(roads).sort()) lines.push(JSON.stringify(id) + ":" + JSON.stringify(await measure(id)));
const content = "{\n" + lines.join(",\n") + "\n}\n";
if (process.argv.includes("--check")) {
  if (fs.readFileSync(output, "utf8") !== content) throw Error("Rebuild highway lamp measurements");
} else fs.writeFileSync(output, content);
