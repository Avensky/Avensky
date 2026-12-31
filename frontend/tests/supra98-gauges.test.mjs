import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Group, ShaderLib, SRGBColorSpace } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { shadeSupra98Gauges, watchSupra98Cluster } from "../src/vehicles/tools/supra98Gauges.ts";

// Record the print commands without a browser or GPU.
const faces = [];
const ctx = {
  save() {}, restore() {}, fillRect() {}, beginPath() {}, arc() {}, stroke() {}, moveTo() {}, lineTo() {},
  translate(x, y) { faces.push({ x, y, labels: [] }); },
  scale(s) { faces.at(-1).radius = 100 * s; },
  fillText(label) { faces.at(-1).labels.push(label); },
};
function compile() {
  const shader = { ...ShaderLib.standard, uniforms: {} };
  shader.fragmentShader = shader.fragmentShader.replace("#include <lights_physical_fragment>", "// A80_INSTRUMENTS\n$&");
  shadeSupra98Gauges(shader, {value:false});
  assert.match(shader.vertexShader, /varying vec3 a80Dial/);
  assert.match(shader.fragmentShader, /texture2D\(a80Dials, a80Dial.xy\)/);
  return shader.uniforms.a80Dials.value;
}

function recordAtlas() {
  const old = globalThis.document;
  try {
    globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
    return compile();
  } finally {
    if (old === undefined) delete globalThis.document;
    else globalThis.document = old;
  }
}

test("A80 shares one upright atlas with scale legends and no static readouts", () => {
  const atlas = recordAtlas();
  assert.equal(recordAtlas(), atlas);
  assert.equal(atlas.flipY, false);
  assert.equal(atlas.colorSpace, SRGBColorSpace);
  assert.deepEqual(faces.map(f => f.labels.at(-1)), ["MPH", "RPM ×1000", "TEMP", "OIL", "FUEL"]);
  assert.deepEqual(faces[0].labels.slice(0, -1), Array.from({ length: 10 }, (_, i) => String(i * 20)));
  assert.deepEqual(faces[1].labels.slice(0, -1), Array.from({ length: 10 }, (_, i) => String(i)));
});

test("installed A80 prints only on the five original recessed dial faces", async t => {
  const bytes = await readFile(new URL("../public/models/vehicles/land/sports-cars/supra-1998/model.glb", import.meta.url));
  if (bytes.toString("ascii", 0, 4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1") return t.skip("Install A80");
  const { scene } = await loadVehicleGeometry(bytes);
  const { attributes: { position: p, uv }, index } = scene.getObjectByName("int").geometry;
  const { width } = recordAtlas().image;
  const centers = [[-.171,.6036],[-.267,.6248],[-.361,.635],[-.3373,.5911],[-.3847,.5917]];
  const group = new Int8Array(p.count).fill(-1);
  const counts = [0, 0, 0, 0, 0];
  for (let i = 0; i < p.count; ++i) {
    const v = uv.getY(i);
    if (!(v > .13 && v < .46 && Math.abs(p.getZ(i) - p.getY(i)*.203 - .2313) < .001)) continue;
    const x = uv.getX(i)*width, y = (v - .10)*width;
    const id = faces.findIndex(f => Math.hypot(f.x-x, f.y-y) < f.radius * 1.03);
    assert.ok(id >= 0);
    const [cx, cy] = centers[id];
    // Forward is +Z. Right and down in this right-hand-drive cabin are -X and -Y.
    assert.ok(Math.abs(cx - p.getX(i) - (x - faces[id].x) / (3.7*width)) < .002);
    assert.ok(Math.abs(cy - p.getY(i) - (y - faces[id].y) / (3.77*width)) < .002);
    group[i] = id;
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = group[index.getX(i)];
    assert.equal(a, group[index.getX(i+1)]);
    assert.equal(a, group[index.getX(i+2)]);
    if (a !== -1) counts[a]++;
  }
  assert.deepEqual(counts, [288, 288, 288, 288, 288]);
});

test("an installed instrument cluster takes precedence in either order", () => {
  const root = new Group(), live = new Group(), other = new Group();
  live.name = "supra98-MPH-dial";
  root.add(live);
  const cluster = { value: false };
  const stop = watchSupra98Cluster(root, cluster);
  assert.equal(cluster.value, true);
  root.remove(live);
  root.add(other);
  assert.equal(cluster.value, false);
  root.add(live);
  assert.equal(cluster.value, true);
  stop();
  root.remove(live);
  assert.equal(cluster.value, true);
});
