import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Bone, DoubleSide, Float32BufferAttribute, Group, MeshStandardMaterial, Ray, Skeleton, SkinnedMesh, Uint8BufferAttribute, Uint16BufferAttribute, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { createServer } from "vite";
import { kaftanFrontJoinFixture, kaftanFrontPanelFixture } from "./fixtures/kaftan-front-panels.mjs";

let vite, fitKaftanFrontPanels;
before(async () => {
  vite = await createServer({ configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  ({ fitKaftanFrontPanels } = await vite.ssrLoadModule("/src/game/characters/kaftanFrontPanels.ts"));
});
after(async () => { await vite?.close(); });

function fixture(style, decimated, outerJoins = false) {
  const source = outerJoins ? kaftanFrontJoinFixture() : kaftanFrontPanelFixture(style, { decimated }), root = new Group();
  const bones = [[0, .95, 0], [-.09, .90, 0], [.09, .90, 0]].map(position => {
    const bone = new Bone(); bone.position.fromArray(position); root.add(bone); return bone;
  });
  root.updateMatrixWorld(true);
  const skeleton = new Skeleton(bones), material = new MeshStandardMaterial();
  const meshes = Object.fromEntries(["fabric", "trim"].map(part => {
    const mesh = new SkinnedMesh(source[part], material);
    mesh.name = `CLOTH_KAFTAN_${style}_BODY_${part.toUpperCase()}`;
    mesh.bind(skeleton); root.add(mesh); return [part, mesh];
  }));
  const pose = stride => {
    bones[1].rotation.set(stride * .38, 0, stride * .025);
    bones[2].rotation.set(-stride * .38, 0, -stride * .025);
    root.updateMatrixWorld(true); skeleton.update();
  };
  pose(0);
  return { source, meshes, material, pose, dispose() {
    for (const geometry of new Set([source.fabric, source.trim, meshes.fabric.geometry])) geometry.dispose();
    skeleton.dispose(); material.dispose();
  } };
}

function surfaces(meshes) {
  return Object.values(meshes).map(mesh => {
    const geometry = mesh.geometry.clone(), values = [], point = new Vector3();
    for (let i = 0; i < geometry.attributes.position.count; i++) values.push(...mesh.getVertexPosition(i, point).toArray());
    geometry.setAttribute("position", new Float32BufferAttribute(values, 3));
    return { geometry, tree: new MeshBVH(geometry, { indirect: true }) };
  });
}

function hitAt(trees, point, angle = 0) {
  const direction = new Vector3(Math.sin(angle), 0, Math.cos(angle));
  const ray = new Ray(point.clone().addScaledVector(direction, .4), direction.negate());
  return trees.some(({ tree }) => {
    const hit = tree.raycastFirst(ray, DoubleSide);
    // This fixture contains only the front flaps and backing. A bent panel
    // may intersect away from the ideal ruled midpoint during a stride.
    return !!hit;
  });
}

function lips(f) {
  return Object.fromEntries(Object.entries(f.source.lips).map(([side, list]) => [side,
    list.map(({ part, vertex }) => f.meshes[part].getVertexPosition(vertex, new Vector3())).sort((a, b) => b.y - a.y)]));
}

function atHeight(points, y) {
  for (let i = 1; i < points.length; i++) if (points[i - 1].y >= y && points[i].y <= y) {
    const t = (points[i - 1].y - y) / (points[i - 1].y - points[i].y);
    return points[i - 1].clone().lerp(points[i], t);
  }
  throw new Error(`height ${y} outside seam`);
}

for (const style of ["03", "05"]) for (const decimated of [false, true]) {
  test(`${style} backs unequal seam tips through front, angled and opposing-leg views${decimated ? " with sparse borders" : ""}`, () => {
    const f = fixture(style, decimated), id = `medieval-kaftan-${style}`;
    try {
      const original = f.source.fabric, snapshots = new Map([original, f.source.trim].map(geometry => [geometry, {
        index: geometry.index.array.slice(), attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([name, value]) => [name, value.array.slice()]))
      }]));
      const initial = surfaces(f.meshes);
      for (const y of [.82, .90]) assert.equal(hitAt(initial, new Vector3(0, y, .12)), false, "the authored fixture has an actual front opening");
      for (const { geometry } of initial) geometry.dispose();
      const owned = fitKaftanFrontPanels(Object.values(f.meshes), id);
      assert.equal(owned.length, 1);
      const geometry = owned[0], marker = geometry.userData.kaftanFrontBacking;
      assert.equal(f.meshes.fabric.geometry, geometry);
      assert.equal(f.meshes.fabric.material, f.material, "the backing shares the fabric material and dye");
      assert.equal(f.meshes.trim.geometry, f.source.trim, "decorative flaps are retained");
      assert.equal(original.userData.kaftanFrontBacking, undefined, "cached fabric is never marked as prepared");
      assert.equal(f.source.trim.userData.kaftanFrontBacking, undefined, "cached trim metadata stays unchanged");
      assert.equal(marker.sourceVertices, original.attributes.position.count);
      assert.equal(marker.sourceIndices, original.index.count);
      assert.deepEqual(geometry.index.array.slice(0, original.index.count), original.index.array);
      for (const [name, attribute] of Object.entries(original.attributes)) {
        assert.deepEqual(geometry.attributes[name].array.slice(0, attribute.array.length), attribute.array, `${name} keeps the original prefix`);
        assert.ok([...geometry.attributes[name].array].every(Number.isFinite));
      }
      const p = geometry.attributes.position, normal = geometry.attributes.normal, tangent = geometry.attributes.tangent;
      for (let i = marker.sourceVertices; i < p.count; i++) {
        assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal, i).length() - 1) < 1e-5);
        assert.ok(Math.abs(new Vector3().fromBufferAttribute(tangent, i).length() - 1) < 1e-5);
        assert.ok(Math.abs(Math.abs(tangent.getW(i)) - 1) < 1e-5);
        const weights = geometry.attributes.skinWeight;
        assert.ok(Math.abs(weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i) - 1) < 1e-6);
      }
      for (const stride of [0, -1, 1]) {
        f.pose(stride);
        const trees = surfaces(f.meshes), edge = lips(f);
        for (const side of ["left", "right"]) {
          const endpoint = edge[side].at(-1), appended = new Vector3();
          let gap = Infinity;
          for (let i = marker.sourceVertices; i < p.count; i++) gap = Math.min(gap, f.meshes.fabric.getVertexPosition(i, appended).distanceTo(endpoint));
          assert.ok(gap < 1e-7, "the sewn backing hem meets the original hem in every pose");
        }
        const top = Math.min(edge.left[0].y, edge.right[0].y);
        const bottom = Math.max(edge.left.at(-1).y, edge.right.at(-1).y);
        const samples = [];
        for (let row = 0; row <= 32; row++) {
          const y = bottom + .0003 + (top - bottom - .0006) * row / 32;
          const left = atHeight(edge.left, y), right = atHeight(edge.right, y);
          for (const across of [.2, .5, .8]) samples.push(left.clone().lerp(right, across));
        }
        // Unequal source heights need coverage above/below the common-height
        // interval, along the slanted original start and hem closing edges.
        for (const across of [.2, .5, .8]) {
          samples.push(edge.left[0].clone().lerp(edge.right[0], across).add(new Vector3(0, -.0002, 0)));
          samples.push(edge.left.at(-1).clone().lerp(edge.right.at(-1), across).add(new Vector3(0, .0002, 0)));
        }
        for (const point of samples) for (const angle of [-25, 0, 25]) {
          if (!hitAt(trees, point, angle * Math.PI / 180)) {
            const direction = new Vector3(Math.sin(angle * Math.PI / 180), 0, Math.cos(angle * Math.PI / 180));
            const ray = new Ray(point.clone().addScaledVector(direction, .4), direction.negate());
            const hits = trees.map(({ tree }) => tree.raycastFirst(ray, DoubleSide)?.distance);
            assert.fail(`front seam remains closed at stride ${stride}, angle ${angle}: ${JSON.stringify({ point: point.toArray(), hits })}`);
          }
        }
        for (const { geometry } of trees) geometry.dispose();
      }
      assert.deepEqual(fitKaftanFrontPanels(Object.values(f.meshes), id), [], "repeat preparation does not append another layer");
      for (const [geometry, snapshot] of snapshots) {
        assert.deepEqual(geometry.index.array, snapshot.index);
        for (const [name, values] of Object.entries(snapshot.attributes)) assert.deepEqual(geometry.attributes[name].array, values);
      }
    } finally { f.dispose(); }
  });
}

test("front backing remains scoped to the two authored patterns", () => {
  const f = fixture("03", false);
  try {
    for (const id of ["medieval-kaftan-01", "medieval-kaftan-02", "medieval-kaftan-04", "other-dress"]) {
      assert.deepEqual(fitKaftanFrontPanels(Object.values(f.meshes), id), []);
    }
    assert.deepEqual(fitKaftanFrontPanels([f.meshes.fabric], "medieval-kaftan-03"), []);
    assert.equal(f.meshes.fabric.geometry, f.source.fabric);
  } finally { f.dispose(); }
});

test("backing accepts byte-sized trim joints after sleeve fitting widens the fabric joints", () => {
  const f = fixture("03", false);
  try {
    const joints = f.source.trim.attributes.skinIndex;
    f.source.trim.setAttribute("skinIndex", new Uint8BufferAttribute(joints.array, 4));
    const owned = fitKaftanFrontPanels(Object.values(f.meshes), "medieval-kaftan-03");
    assert.equal(owned.length, 1, "lossless joint-index widening does not skip the actual imported seam");
    assert.ok(owned[0].attributes.skinIndex.array instanceof Uint16Array);
    assert.ok(f.source.trim.attributes.skinIndex.array instanceof Uint8Array);
    for (const stride of [-1, 1]) {
      f.pose(stride);
      const trees = surfaces(f.meshes);
      assert.ok(hitAt(trees, new Vector3(0, .85, .12)), "the inherited joint indices remain valid in motion");
      for (const { geometry } of trees) geometry.dispose();
    }
  } finally { f.dispose(); }
});

test("03 backs only the pointed pleat's two outer joins and keeps their separate cloth motion", () => {
  const f = fixture("03", false, true), original = f.source.fabric.attributes.position.array.slice();
  const trim = f.source.trim.attributes.position.array.slice();
  try {
    const initial = surfaces(f.meshes);
    for (const side of [-1, 1]) assert.equal(hitAt(initial, new Vector3(side * .0185, .950, .125)), false,
      "the separate diagonal borders leave an actual opening");
    for (const { geometry } of initial) geometry.dispose();
    const owned = fitKaftanFrontPanels(Object.values(f.meshes), "medieval-kaftan-03");
    assert.equal(owned.length, 1);
    const geometry = owned[0], marker = geometry.userData.kaftanFrontBacking;
    assert.equal(marker.seams, 3, "the center and both outer joins receive narrow backing strips");
    assert.deepEqual(geometry.attributes.position.array.slice(0, original.length), original, "the pointed exterior pleat is not flattened");
    assert.deepEqual(f.source.trim.attributes.position.array, trim);
    for (const stride of [0, -1, 1]) {
      f.pose(stride);
      const trees = surfaces(f.meshes);
      for (const join of Object.values(f.source.joins)) {
        const edges = [join.fabric, join.trim].map(list => list.map(({ part, vertex }) =>
          f.meshes[part].getVertexPosition(vertex, new Vector3())).sort((a, b) => b.y - a.y));
        const hi = Math.min(edges[0][0].y, edges[1][0].y), lo = Math.max(edges[0].at(-1).y, edges[1].at(-1).y);
        for (let row = 0; row <= 32; row++) {
          const y = lo + .0005 + (hi - lo - .001) * row / 32, a = atHeight(edges[0], y), b = atHeight(edges[1], y);
          for (const across of [.2, .5, .8]) for (const degrees of [-25, 0, 25])
            assert.ok(hitAt(trees, a.clone().lerp(b, across), degrees * Math.PI / 180), "the joined diagonal and vertical edges remain covered in motion");
        }
      }
      for (const { geometry } of trees) geometry.dispose();
    }
    for (const attribute of Object.values(geometry.attributes)) assert.ok([...attribute.array].every(Number.isFinite));
    const tangent = geometry.attributes.tangent, normal = geometry.attributes.normal;
    for (let i = marker.sourceVertices; i < geometry.attributes.position.count; i++) {
      const t = new Vector3().fromBufferAttribute(tangent, i), n = new Vector3().fromBufferAttribute(normal, i);
      assert.ok(Math.abs(t.length() - 1) < 1e-5 && Math.abs(t.dot(n)) < 1e-5, "the fabric UV extension retains a valid shading basis");
    }
  } finally { f.dispose(); }
});

test("outer joins skip unsupported shading attributes without corrupting the raw center backing", () => {
  for (const mode of ["missing-tangent", "normalized-uv"]) {
    const f = fixture("03", false, true);
    try {
      for (const geometry of [f.source.fabric, f.source.trim]) {
        if (mode === "missing-tangent") geometry.deleteAttribute("tangent");
        else geometry.setAttribute("uv", new Uint16BufferAttribute(Array.from(geometry.attributes.uv.array, v => Math.round(v * 65535)), 2, true));
      }
      const owned = fitKaftanFrontPanels(Object.values(f.meshes), "medieval-kaftan-03");
      assert.equal(owned.length, 1);
      assert.equal(owned[0].userData.kaftanFrontBacking.seams, 1, "only the supported raw-copy center seam is prepared");
      if (mode === "normalized-uv") {
        assert.equal(owned[0].attributes.uv.normalized, true);
        assert.deepEqual(owned[0].attributes.uv.array.slice(0, f.source.fabric.attributes.uv.array.length), f.source.fabric.attributes.uv.array);
      }
    } finally { f.dispose(); }
  }
});
