import assert from "node:assert/strict";
import test, { before, after } from "node:test";
import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial, SkinnedMesh, Uint8BufferAttribute, Vector3 } from "three";
import { createServer } from "vite";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

let vite, fitArmorContour;
before(async () => {
  vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: "error" });
  ({ fitArmorContour } = await vite.ssrLoadModule("/src/game/characters/armorFit.ts"));
});
after(async () => { await vite?.close(); });

const centerZ = .018, columns = 64;
const heights = [.88, .94, .985, 1.03, 1.09, 1.15, 1.21, 1.27, 1.33, 1.39, 1.45, 1.48];
function tube(radius) {
  const positions = [], uv = [], index = [], joints = [], weights = [];
  for (const [row, y] of heights.entries()) for (let column = 0; column <= columns; column++) {
    // Identical end positions with different UVs model a real authored seam.
    const angle = column % columns * Math.PI * 2 / columns, r = radius(y, angle);
    positions.push(r * Math.sin(angle), y, centerZ + r * Math.cos(angle));
    uv.push(column / columns, row / (heights.length - 1));
    joints.push(1, 2, 0, 0); weights.push(.7, .3, 0, 0);
    if (row && column < columns) {
      const a = (row - 1) * (columns + 1) + column, b = row * (columns + 1) + column;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3))
    .setAttribute("uv", new Float32BufferAttribute(uv, 2)).setAttribute("skinIndex", new Uint8BufferAttribute(joints, 4))
    .setAttribute("skinWeight", new Float32BufferAttribute(weights, 4)).setIndex(index);
  geometry.computeVertexNormals(); geometry.computeTangents();
  return geometry;
}
function part(name, geometry, material) {
  const mesh = new SkinnedMesh(geometry, material); mesh.name = name; return mesh;
}
const radiusAt = (position, i) => Math.hypot(position.getX(i), position.getZ(i) - centerZ);
const near = (a, b, message, tolerance = 2e-6) => assert.ok(Math.abs(a - b) < tolerance, `${message}: ${a} vs ${b}`);

test("the armor contour carries layered relief and UV seams inward while preserving the seated shoulders", () => {
  const material = new MeshStandardMaterial(), body = tube(() => .125);
  const shell = part("CLOTH_ARMOR_02_FABRIC", tube(() => .175), material);
  const facing = part("CLOTH_ARMOR_02_TRIM", tube(() => .178), material);
  const fasteners = part("CLOTH_ARMOR_02_HARDWARE", tube(() => .183), material);
  const unrelated = part("CLOTH_ARMOR_01_HARDWARE", tube(() => .20), material);
  const meshes = [shell, facing, fasteners, unrelated], sources = meshes.map(mesh => mesh.geometry);
  const snapshots = sources.map(geometry => ({ index: geometry.index.array.slice(),
    attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([key, attr]) => [key, attr.array.slice()])) }));
  const bodyIndex = body.index.array.slice();
  let sourceDisposals = 0;
  for (const source of sources) source.addEventListener("dispose", () => sourceDisposals++);
  const owned = fitArmorContour(meshes, body, "armor-02");
  assert.equal(owned.length, 3);
  assert.equal(unrelated.geometry, sources[3], "a different style does not join the fit");
  const p = shell.geometry.attributes.position, a = facing.geometry.attributes.position, b = fasteners.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = sources[0].attributes.position.getY(i);
    near(p.getY(i), y, "the original vertical span and hem heights remain");
    near(radiusAt(a, i) - radiusAt(p, i), .003, "facing thickness survives the fit");
    near(radiusAt(b, i) - radiusAt(p, i), .008, "raised hardware stays above its foundation");
    if (y >= .985 && y <= 1.27) {
      assert.ok(radiusAt(p, i) < .151, "the oversized torso loses at least 24 mm of excess radius");
      assert.ok(radiusAt(p, i) > .130, "the structured shell retains positive skin ease");
    }
    if (y >= 1.43 || y <= .88) {
      near(p.getX(i), sources[0].attributes.position.getX(i), "shoulder and outside-region x stays fixed");
      near(p.getZ(i), sources[0].attributes.position.getZ(i), "shoulder and outside-region z stays fixed");
    }
  }
  for (let row = 0; row < heights.length; row++) {
    const first = row * (columns + 1), last = first + columns;
    assert.deepEqual(new Vector3().fromBufferAttribute(p, first), new Vector3().fromBufferAttribute(p, last), "UV twins remain coincident");
    assert.notEqual(shell.geometry.attributes.uv.getX(first), shell.geometry.attributes.uv.getX(last), "UV islands remain separate");
  }
  for (const geometry of owned) {
    const source = sources[meshes.findIndex(mesh => mesh.geometry === geometry)];
    assert.deepEqual(geometry.index.array, source.index.array, "topology remains unchanged");
    for (const name of ["uv", "skinIndex", "skinWeight"]) assert.deepEqual(geometry.attributes[name].array, source.attributes[name].array);
    const normal = geometry.attributes.normal, tangent = geometry.attributes.tangent;
    for (let i = 0; i < p.count; i++) {
      const n = new Vector3().fromBufferAttribute(normal, i), t = new Vector3().fromBufferAttribute(tangent, i);
      near(n.length(), 1, "transformed normals stay finite and normalized", 2e-5);
      near(t.length(), 1, "transformed tangents stay finite and normalized", 2e-5);
      near(n.dot(t), 0, "normal and tangent stay orthogonal", 2e-5);
      assert.equal(tangent.getW(i), source.attributes.tangent.getW(i), "tangent handedness survives");
    }
    assert.ok(Number.isFinite(geometry.boundingSphere.radius));
  }
  assert.deepEqual(fitArmorContour(meshes, body, "armor-02"), [], "a prepared actor is not fitted twice");
  sources.forEach((source, i) => {
    assert.deepEqual(source.index.array, snapshots[i].index);
    for (const [name, values] of Object.entries(snapshots[i].attributes)) assert.deepEqual(source.attributes[name].array, values);
    assert.equal(source.userData.armorContourFit, undefined, "fitting metadata never marks cached exports");
  });
  assert.deepEqual(body.index.array, bodyIndex, "BVH construction never reorders the donor");
  for (const geometry of owned) geometry.dispose();
  assert.equal(sourceDisposals, 0, "actor-owned fits never dispose cached source geometry");
  for (const source of sources) source.dispose();
  body.dispose(); material.dispose();
});

test("near-body bust surfaces retain room while the oversized rear torso moves inward", () => {
  const material = new MeshStandardMaterial(), body = tube(() => .13);
  const source = tube((y, angle) => .136 + .048 * (1 - Math.cos(angle)) / 2);
  const mesh = part("CLOTH_ARMOR_05_FABRIC", source, material);
  const owned = fitArmorContour([mesh], body, "armor-05"), p = mesh.geometry.attributes.position;
  let rearTightened = 0;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < .985 || y > 1.33) continue;
    assert.ok(radiusAt(p, i) >= .134, "tight source areas are not pulled through the body");
    if (source.attributes.position.getZ(i) < -.10 && radiusAt(p, i) < radiusAt(source.attributes.position, i) - .020) rearTightened++;
  }
  assert.ok(rearTightened > 30, "the loose back is fitted independently of the close front");
  for (const geometry of owned) geometry.dispose();
  source.dispose(); body.dispose(); material.dispose();
});

test("a narrow inward lacing lip between grid rays retains body clearance with its neighboring panel", () => {
  const body = tube(() => .125), panel = tube(() => .175), material = new MeshStandardMaterial();
  const angle = .371, points = [[.145, 1.1267, angle], [.146, 1.1282, angle + .009], [.146, 1.1252, angle + .009]];
  const lip = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points.flatMap(([r, y, theta]) =>
    [r * Math.sin(theta), y, centerZ + r * Math.cos(theta)]), 3)).setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2))
    .setAttribute("skinIndex", new Uint8BufferAttribute([1, 2, 0, 0, 1, 2, 0, 0, 1, 2, 0, 0], 4))
    .setAttribute("skinWeight", new Float32BufferAttribute([.7, .3, 0, 0, .7, .3, 0, 0, .7, .3, 0, 0], 4)).setIndex([0, 1, 2]);
  lip.computeVertexNormals(); lip.computeTangents();
  const source = mergeGeometries([panel, lip]), first = panel.attributes.position.count;
  const mesh = part("CLOTH_ARMOR_03_FABRIC", source, material), owned = fitArmorContour([mesh], body, "armor-03");
  const p = mesh.geometry.attributes.position;
  for (let i = first; i < p.count; i++) {
    // The 64-sided body's facets sit up to 0.151 mm inside its vertex radius.
    assert.ok(radiusAt(p, i) >= .1288, "a thin original tip cannot be pulled through the wearer by its broad neighboring shell");
    assert.ok(radiusAt(p, i) < radiusAt(source.attributes.position, i) - .002, "the tip still follows the fitted waist");
  }
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10 - i; j++) {
    const point = new Vector3().fromBufferAttribute(p, first).multiplyScalar(i / 10)
      .addScaledVector(new Vector3().fromBufferAttribute(p, first + 1), j / 10)
      .addScaledVector(new Vector3().fromBufferAttribute(p, first + 2), 1 - (i + j) / 10);
    assert.ok(Math.hypot(point.x, point.z - centerZ) >= .1287, "the small triangle interior keeps its clearance too");
  }
  for (const geometry of owned) geometry.dispose();
  source.dispose(); panel.dispose(); lip.dispose(); body.dispose(); material.dispose();
});

test("unsupported armor and missing surface data leave cached meshes untouched", () => {
  const material = new MeshStandardMaterial(), body = tube(() => .125), source = tube(() => .175);
  const mesh = part("CLOTH_ARMOR_01_FABRIC", source, material), empty = new BufferGeometry();
  for (const id of ["armor-00", "armor-06", "armor-01-extra", "top-01", "medieval-kaftan-01"])
    assert.deepEqual(fitArmorContour([mesh], body, id), []);
  assert.deepEqual(fitArmorContour([mesh], empty, "armor-01"), []);
  assert.deepEqual(fitArmorContour([], body, "armor-01"), []);
  assert.equal(mesh.geometry, source);
  empty.dispose(); source.dispose(); body.dispose(); material.dispose();
});
