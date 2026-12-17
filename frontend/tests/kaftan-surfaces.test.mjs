import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, Uint16BufferAttribute } from "three";
import { createServer } from "vite";

let vite, outerKaftanTrimIndices, fitKaftanOuterTrim;
before(async () => {
  vite = await createServer({ configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  ({ outerKaftanTrimIndices, fitKaftanOuterTrim } = await vite.ssrLoadModule("/src/game/characters/kaftanSurfaces.ts"));
});
after(async () => { await vite?.close(); });

function layers(bands, inward = true) {
  const positions = [], normals = [], uv = [], joints = [], weights = [], index = [], outer = [], inner = [];
  const steps = 12;
  function band(low, high, inside) {
    const start = positions.length / 3, radius = inside ? .1492 : .15, list = inside ? inner : outer;
    for (let row = 0; row < 2; row++) for (let k = 0; k <= steps; k++) {
      const a = k * 2 * Math.PI / steps, sign = inside ? -1 : 1;
      positions.push(radius * Math.sin(a), row ? high : low, radius * Math.cos(a));
      normals.push(sign * Math.sin(a), 0, sign * Math.cos(a));
      uv.push(k / steps, row); joints.push(2, 0, 0, 0); weights.push(1, 0, 0, 0);
    }
    for (let k = 0; k < steps; k++) {
      const a = start + k, b = a + 1, c = a + steps + 1, d = c + 1;
      const faces = inside ? [a, c, b, b, c, d] : [a, b, c, b, d, c];
      index.push(...faces); list.push(...faces);
    }
  }
  for (const [low, high] of bands) band(low, high, false);
  if (inward) for (const [low, high] of bands) band(low, high, true);
  const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3))
    .setAttribute("normal", new Float32BufferAttribute(normals, 3)).setAttribute("uv", new Float32BufferAttribute(uv, 2))
    .setAttribute("skinIndex", new Uint16BufferAttribute(joints, 4)).setAttribute("skinWeight", new Float32BufferAttribute(weights, 4)).setIndex(index);
  geometry.computeTangents();
  return { geometry, outer, inner };
}

test("inward-band cleanup retains entire outward components, including their locally reversed normals and UV seams", () => {
  const fabric = layers([[.5, 1.45]], false).geometry;
  const { geometry: trim, outer } = layers([[.54, .59], [1.38, 1.42]]);
  // A local folded vertex is not a removable surface: classify its complete band.
  trim.attributes.normal.setXYZ(5, 0, 0, -1);
  const original = trim.index.array.slice(), fabricIndex = fabric.index.array.slice();
  try {
    assert.deepEqual(outerKaftanTrimIndices(trim, fabric), outer);
    assert.deepEqual(trim.index.array, original, "cached trim indices are never reordered or filtered");
    assert.deepEqual(fabric.index.array, fabricIndex, "BVH construction owns a private index");
    const inwardOnly = trim.clone().setIndex([...trim.index.array].slice(outer.length));
    const outwardOnly = trim.clone().setIndex(outer);
    try {
      assert.equal(outerKaftanTrimIndices(inwardOnly, fabric), undefined, "an entirely inward reference does not authorize deleting the garment");
      assert.equal(outerKaftanTrimIndices(outwardOnly, fabric), undefined, "an already exterior-only band needs no replacement");
      outwardOnly.deleteAttribute("normal");
      assert.equal(outerKaftanTrimIndices(outwardOnly, fabric), undefined, "missing source orientation leaves geometry untouched");
    } finally { inwardOnly.dispose(); outwardOnly.dispose(); }
  } finally { fabric.dispose(); trim.dispose(); }
});

test("only Kaftan 01, 03 and 04 body trim receive owned, source-safe exterior clones before contour fitting", () => {
  const fabric = layers([[.5, 1.45]], false).geometry;
  const { geometry: trim, outer } = layers([[.54, .59], [1.38, 1.42]]);
  const original = Object.fromEntries(Object.entries(trim.attributes).map(([name, value]) => [name, value.array.slice()]));
  const material = new MeshStandardMaterial(), meshes = [], sources = new Map();
  for (const style of ["01", "02", "03", "04", "05"]) {
    sources.set(`CLOTH_KAFTAN_${style}_BODY_FABRIC`, fabric);
    for (const part of ["BODY_TRIM", "SLEEVE_TRIM", "BODY_FABRIC", "BODY_BELT", "BODY_LACES", "BODY_FACING"]) {
      const mesh = new Mesh(part === "BODY_FABRIC" ? fabric : trim, material);
      mesh.name = `CLOTH_KAFTAN_${style}_${part}`;
      meshes.push(mesh); sources.set(mesh.name, mesh.geometry);
    }
  }
  let sourceDisposals = 0;
  for (const source of [fabric, trim, material]) source.addEventListener("dispose", () => sourceDisposals++);
  const owned = [];
  try {
    owned.push(...fitKaftanOuterTrim(meshes, sources));
    assert.equal(owned.length, 3);
    assert.equal(new Set(owned).size, 3, "each actor part has a distinct mutable geometry");
    for (const mesh of meshes) {
      if (/^CLOTH_KAFTAN_(01|03|04)_BODY_TRIM$/.test(mesh.name)) {
        assert.notEqual(mesh.geometry, trim);
        assert.deepEqual([...mesh.geometry.index.array], outer);
        for (const name of ["position", "uv", "skinIndex", "skinWeight"]) {
          assert.deepEqual(mesh.geometry.attributes[name].array, original[name], `${mesh.name} ${name} retains the authored pattern and binding`);
          assert.notEqual(mesh.geometry.attributes[name], trim.attributes[name]);
        }
        for (const name of ["normal", "tangent"]) assert.ok([...mesh.geometry.attributes[name].array].every(Number.isFinite));
      } else assert.equal(mesh.geometry, sources.get(mesh.name), `${mesh.name} is outside the proven source cleanup`);
      assert.equal(mesh.material, material, "dyes and material ownership are independent of surface cleanup");
    }
    assert.deepEqual(fitKaftanOuterTrim(meshes, sources), [], "reapplying cleanup does not allocate another clone");
    for (const [name, value] of Object.entries(original)) assert.deepEqual(trim.attributes[name].array, value);
    for (const geometry of owned) geometry.dispose();
    owned.length = 0;
    assert.equal(sourceDisposals, 0, "releasing owned geometry cannot release shared source assets");
  } finally {
    for (const geometry of owned) geometry.dispose();
    fabric.dispose(); trim.dispose(); material.dispose();
  }
});
