import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, MeshStandardMaterial, Ray, SkinnedMesh, Uint16BufferAttribute, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";

const centerZ = .018, columns = 48;
function tube(heights, radius) {
  const positions = [], uvs = [], joints = [], weights = [], indices = [];
  for (const [row, y] of heights.entries()) for (let angle = 0; angle <= columns; angle++) {
    const theta = angle * 2 * Math.PI / columns, r = radius(y, theta);
    positions.push(r * Math.sin(theta), y, centerZ + r * Math.cos(theta));
    uvs.push(angle / columns, row / (heights.length - 1));
    joints.push(row % 2, 1 - row % 2, 0, 0); weights.push(.8, .2, 0, 0);
    if (row && angle < columns) {
      const a = (row - 1) * (columns + 1) + angle, b = row * (columns + 1) + angle;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3))
    .setAttribute("uv", new Float32BufferAttribute(uvs, 2))
    .setAttribute("skinIndex", new Uint16BufferAttribute(joints, 4))
    .setAttribute("skinWeight", new Float32BufferAttribute(weights, 4)).setIndex(indices);
  geometry.computeVertexNormals(); geometry.computeTangents();
  return geometry;
}
const clothRadius = y => .178 + .024 * Math.exp(-(((y - .97) / .075) ** 2));
function fixture() {
  const heights = [.70, .80, .97, 1.01, 1.05, 1.09, 1.13, 1.17, 1.21, 1.25, 1.29, 1.33, 1.37, 1.41, 1.44, 1.50];
  const body = tube([.65, 1.5], () => .14);
  const fabric = tube(heights, (y, angle) => clothRadius(y) + .001 * Math.cos(angle * 12));
  const meshes = [];
  function add(part, geometry) {
    const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
    mesh.name = `CLOTH_KAFTAN_04_${part}`; meshes.push(mesh); return mesh;
  }
  const cloth = add("BODY_FABRIC", fabric), trim = add("BODY_TRIM", fabric.clone());
  const sleeve = add("SLEEVE_FABRIC", tube([1.15, 1.4], () => .3));
  // Two belt surfaces on the same rays test that relief preserves its thickness.
  const belt = add("BODY_BELT", tube([1.01, 1.03, 1.05, 1.07], y => clothRadius(y) - .004));
  const hardware = add("BODY_HARDWARE", tube([1.01, 1.03, 1.05, 1.07], y => clothRadius(y) - .002));
  return { body, meshes, cloth, trim, sleeve, belt, hardware };
}
const radius = (position, i) => Math.hypot(position.getX(i), position.getZ(i) - centerZ);
const near = (a, b, message, tolerance = 2e-6) => assert.ok(Math.abs(a - b) < tolerance, `${message}: ${a} ≈ ${b}`);

test("kaftan fitting keeps a shared folded surface, original seam indices and owned resources", async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, logLevel: "error" });
  try {
    const { fitKaftanContour } = await vite.ssrLoadModule("/src/game/characters/kaftanContour.ts");
    const f = fixture(), originals = new Map(f.meshes.map(mesh => [mesh, mesh.geometry]));
    const snapshots = new Map(f.meshes.map(mesh => [mesh, new Float32Array(mesh.geometry.attributes.position.array)]));
    let sourceDisposals = 0;
    for (const geometry of originals.values()) geometry.addEventListener("dispose", () => sourceDisposals++);
    const owned = fitKaftanContour(f.meshes, f.body, "medieval-kaftan-04");
    assert.equal(owned.length, 4);
    assert.equal(f.sleeve.geometry, originals.get(f.sleeve), "sleeves have their own seam fit");
    const source = originals.get(f.cloth), fitted = f.cloth.geometry;
    assert.notEqual(source, fitted);
    assert.ok(fitted.attributes.position.count > source.attributes.position.count, "long hip edges receive bend vertices");
    assert.ok(fitted.attributes.position.count <= source.attributes.position.count * 1.6 + 1, "refinement stays bounded");
    assert.deepEqual(fitted.attributes.position.array, f.trim.geometry.attributes.position.array,
      "matching cloth and trim use one field, including appended vertices");
    for (const [mesh, original] of originals) assert.deepEqual(original.attributes.position.array, snapshots.get(mesh), "source positions remain immutable");
    for (let i = 0; i < source.attributes.position.count; i++) {
      const before = source.attributes.position, after = fitted.attributes.position, y = before.getY(i);
      near(after.getY(i), y, "original vertices retain their index and height");
      for (const name of ["uv", "skinIndex", "skinWeight"]) for (let channel = 0; channel < source.attributes[name].itemSize; channel++)
        near(fitted.attributes[name].getComponent(i, channel), source.attributes[name].getComponent(i, channel), "original authored attributes retain their prefix");
      if (y <= .80 || y >= 1.44) assert.deepEqual(new Vector3().fromBufferAttribute(after, i), new Vector3().fromBufferAttribute(before, i), "hem and collar keep the authored cut");
      if (y > .95 && y < 1.29) {
        assert.ok(radius(after, i) < radius(before, i) - .009, "excess waist and hip volume follows the wearer");
        assert.ok(radius(after, i) > .144, "the cloth retains body ease");
      }
    }
    for (let i = 0; i < fitted.attributes.position.count; i++) {
      const weights = fitted.attributes.skinWeight;
      near([0, 1, 2, 3].reduce((sum, c) => sum + weights.getComponent(i, c), 0), 1, "new skin influences stay normalized");
      for (const name of ["normal", "tangent"]) {
        const value = new Vector3().fromBufferAttribute(fitted.attributes[name], i);
        near(value.length(), 1, "fitted cloth has a finite unit shading basis", 1e-5);
      }
    }
    const belt = f.belt.geometry.attributes.position, hardware = f.hardware.geometry.attributes.position;
    assert.ok(belt.count > originals.get(f.belt).attributes.position.count, "coarse belt panels receive contact vertices");
    for (let i = 0; i < originals.get(f.belt).attributes.position.count; i++) {
      near(radius(hardware, i) - radius(belt, i), .002, "belt thickness and raised hardware spacing survive contact relief");
      assert.ok(radius(belt, i) > .155, "the inward belt is lifted over the fitted fabric");
    }
    const surface = fitted.clone(), cloth = new MeshBVH(surface), ray = new Ray(), point = new Vector3(), sample = new Vector3();
    const beltIndex = f.belt.geometry.index;
    for (let face = 0; face < beltIndex.count; face += 3) for (const weights of [[.2, .3, .5], [.5, .2, .3], [.3, .5, .2]]) {
      point.set(0, 0, 0);
      for (let corner = 0; corner < 3; corner++) point.addScaledVector(sample.fromBufferAttribute(belt, beltIndex.getX(face + corner)), weights[corner]);
      const r = Math.hypot(point.x, point.z - centerZ);
      ray.origin.set(0, point.y, centerZ); ray.direction.set(point.x / r, 0, (point.z - centerZ) / r);
      const hits = cloth.raycast(ray, DoubleSide, 0, .3);
      assert.ok(hits.length && r - Math.max(...hits.map(hit => hit.distance)) > .001,
        "the middle of a belt panel clears the folded cloth as well as its corner vertices");
    }
    surface.dispose();
    assert.ok(fitted.boundingSphere.radius > 0 && Number.isFinite(fitted.boundingSphere.radius));
    for (const geometry of owned) geometry.dispose();
    assert.equal(sourceDisposals, 0, "actor disposal never releases an asset-cache geometry");
  } finally { await vite.close(); }
});

test("01's front placket clears the fabric locally while its opening and hem retain their shape", async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, logLevel: "error" });
  try {
    const { fitKaftanContour } = await vite.ssrLoadModule("/src/game/characters/kaftanContour.ts");
    const f = fixture(), count = f.cloth.geometry.attributes.position.count;
    for (const mesh of f.meshes) mesh.name = mesh.name.replace("KAFTAN_04", "KAFTAN_01");
    const owned = fitKaftanContour(f.meshes, f.body, "medieval-kaftan-01");
    const cloth = f.cloth.geometry.attributes.position, trim = f.trim.geometry.attributes.position;
    let lifted = 0;
    for (let i = 0; i < count; i++) {
      const x = cloth.getX(i), y = cloth.getY(i), z = cloth.getZ(i), relief = radius(trim, i) - radius(cloth, i);
      assert.ok(relief >= -2e-6 && relief <= .003001, "placket relief is outward and bounded to 3 mm");
      if (y > .97 && y < 1.29 && z > .12 && Math.abs(x) < .04) {
        assert.ok(relief >= .00099, "the contacting front panel remains above the cloth"); lifted++;
      }
      if (y <= .65 || y >= 1.41 || z < centerZ || Math.abs(x) > .095)
        near(relief, 0, "collar, hem, rear and side seams retain the common contour");
    }
    assert.ok(lifted > 10);
    for (const geometry of owned) geometry.dispose();
  } finally { await vite.close(); }
});

test("kaftan contour ignores other wardrobe IDs and missing bodies", async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, logLevel: "error" });
  try {
    const { fitKaftanContour } = await vite.ssrLoadModule("/src/game/characters/kaftanContour.ts");
    const f = fixture(), original = f.cloth.geometry;
    assert.deepEqual(fitKaftanContour(f.meshes, f.body, "top-05"), []);
    assert.deepEqual(fitKaftanContour(f.meshes, new BufferGeometry(), "medieval-kaftan-04"), []);
    assert.equal(f.cloth.geometry, original);
  } finally { await vite.close(); }
});
