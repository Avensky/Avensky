import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, Group, Mesh, PerspectiveCamera, Raycaster, Vector3, ShaderLib, SRGBColorSpace } from "three";
import { supra98DriverEye, supra98DriverFov } from "../src/vehicles/tools/supra98Eye.ts";
import { supra98Ground } from "../src/vehicles/tools/factoryWheelFit.ts";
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
  assert.match(shader.fragmentShader, /!a80LiveCluster \|\| a80Dial\.x > \.625/);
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
  const eye = new Vector3(...supra98DriverEye({originY: -supra98Ground}));
  const wheel = scene.getObjectByName("stiv_r34_steering_wheel");
  wheel.updateWorldMatrix(true, true);
  const ray = new Raycaster(), direction = new Vector3();
  for (let i = 0; i < p.count; ++i) if (group[i] >= 0) {
    direction.fromBufferAttribute(p, i).sub(eye);
    ray.far = direction.length();
    ray.set(eye, direction.normalize());
    assert.equal(ray.intersectObject(wheel).length, 0, `wheel covers dial ${group[i]}`);
  }
  for (const aspect of [320/812, 360/800, 390/844, 9/16, 3/4, 16/9]) {
    for (const preference of [55, 75, 110]) {
      const fov = supra98DriverFov(aspect, preference);
      const camera = new PerspectiveCamera(fov, aspect, .05, 40);
      camera.position.copy(eye);
      camera.lookAt(camera.position.clone().add(new Vector3(0, 0, 1)));
      camera.updateMatrixWorld();
      for (let i = 0; i < p.count; i++) if (group[i] >= 0) {
        const point = new Vector3().fromBufferAttribute(p, i).project(camera);
        assert.ok(Math.abs(point.x) <= .90 && Math.abs(point.y) < 1, `dial ${group[i]} at ${aspect}, ${preference}°`);
      }
      if (aspect >= 1) assert.equal(fov, preference);
    }
  }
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

test("A80 driver can see both fitted live dials through a change of model scale", () => {
  for (const modelScale of [1, 1.25]) {
    const originY = .51 * modelScale;
    const root = new Group(), dash = new Group();
    root.position.y = -originY - supra98Ground * modelScale;
    root.scale.setScalar(modelScale);
    dash.name = "int";
    root.add(dash);
    const speed = new Mesh(new BufferGeometry()), tach = new Mesh(new BufferGeometry());
    speed.name = "supra98-MPH-dial";
    tach.name = "supra98-RPM-dial";
    const originals = [speed.geometry, tach.geometry];
    const active = {value:false};
    root.add(speed);
    const stop = watchSupra98Cluster(root, active);
    root.add(tach);
    const eye = new Vector3(...supra98DriverEye({originY, modelScale}));
    const camera = new PerspectiveCamera(55, 9/16, .01, 40);
    camera.position.copy(eye);
    camera.lookAt(eye.x, eye.y, eye.z + 20);
    camera.updateMatrixWorld();
    let releases = 0;
    for (const [i, mesh] of [speed, tach].entries()) {
      const { position, uv } = mesh.geometry.attributes;
      assert.notEqual(mesh.geometry, originals[i]);
      const center = new Vector3().fromBufferAttribute(position, 0);
      assert.ok(Math.abs(center.x - [-.170977, -.266963][i]) < .0001);
      assert.ok(Math.abs(center.y - [.603603, .624746][i]) < .0001);
      for (let j = 1; j < position.count; j++) {
        const point = new Vector3().fromBufferAttribute(position, j);
        assert.ok(Math.abs(point.z - center.z - .203 * (point.y - center.y)) < .0001);
        assert.ok((point.x-center.x) * (uv.getX(j)-.5) <= 1e-7);
        const ndc = point.applyMatrix4(mesh.matrixWorld).project(camera);
        assert.ok(Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1 && Math.abs(ndc.z) < 1);
      }
      mesh.geometry.addEventListener("dispose", () => ++releases);
    }
    root.remove(speed);
    assert.equal(speed.geometry, originals[0]);
    assert.ok(active.value);
    stop();
    assert.equal(tach.geometry, originals[1]);
    assert.equal(releases, 2);
  }
});
