import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshStandardMaterial,
  Skeleton, SkinnedMesh, Uint8BufferAttribute, Vector3 } from "three";
import { createServer } from "vite";

let vite, prepareWardrobeGarments, getWardrobeGarment, wardrobeGarmentModelUrl, characterLook, DEFAULT_CHARACTER, fitArmorContour;
before(async () => {
  const installedArmor = JSON.stringify(["armor-01", "armor-02", "armor-03", "armor-04", "armor-05"]);
  vite = await createServer({ configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] },
    define: { __STAGING_ASSET_RELEASE__: "null", __DRESSING_ROOM_IMPORTED_IDS__: installedArmor,
      __DRESSING_ROOM_MOBILE_IDS__: installedArmor, __DRESSING_ROOM_REVISION_IDS__: "[]",
      __WARDROBE_SET_IDS__: "[]", __STANDALONE_CORSET_LODS__: "{}", __BUNDLED_WARDROBE_LODS__: "{}" },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  ({ prepareWardrobeGarments } = await vite.ssrLoadModule("/src/game/characters/wardrobeGarmentFit.ts"));
  ({ getWardrobeGarment, wardrobeGarmentModelUrl } = await vite.ssrLoadModule("/src/game/characters/wardrobeGarments.ts"));
  ({ characterLook, DEFAULT_CHARACTER } = await vite.ssrLoadModule("/src/game/characters/characterCatalog.ts"));
  ({ fitArmorContour } = await vite.ssrLoadModule("/src/game/characters/armorFit.ts"));
});
after(async () => { await vite?.close(); });

// Synthetic, source-safe shells exercise the complete garment preparation path.
// The separate surfaces share a profile but retain their own raised relief.
function profile(rows, relief = 0) {
  const positions = [], uvs = [], faces = [], joints = [], weights = [], steps = 32;
  for (const [row, [y, width, depth]] of rows.entries()) for (let k = 0; k <= steps; k++) {
    const angle = k * 2 * Math.PI / steps;
    positions.push((width + relief) * Math.sin(angle), y, (depth + relief) * Math.cos(angle));
    uvs.push(k / steps, row / (rows.length - 1));
    const torso = Math.min(1, Math.max(0, (y - 1) / .30));
    joints.push(0, 1, 0, 0); weights.push(1 - torso, torso, 0, 0);
    if (row && k < steps) {
      const a = (row - 1) * (steps + 1) + k, b = a + steps + 1;
      faces.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3))
    .setAttribute("uv", new Float32BufferAttribute(uvs, 2))
    .setAttribute("skinIndex", new Uint8BufferAttribute(joints, 4))
    .setAttribute("skinWeight", new Float32BufferAttribute(weights, 4)).setIndex(faces);
  geometry.computeVertexNormals(); geometry.computeTangents();
  return geometry;
}

function fixture(style = "02") {
  const resources = new Set(), own = resource => { resources.add(resource); return resource; };
  function rig(root) {
    const pelvis = new Bone(), spine = new Bone(), arm = new Bone();
    pelvis.name = "pelvis"; pelvis.position.y = .95;
    spine.name = "spine_04"; spine.position.y = .30;
    arm.name = "upperarm_l"; arm.position.set(.16, .12, 0);
    root.add(pelvis); pelvis.add(spine); spine.add(arm); root.updateMatrixWorld(true);
    return own(new Skeleton([pelvis, spine, arm]));
  }
  function mesh(name, geometry, skeleton, channel = "fabric") {
    const material = own(new MeshStandardMaterial({ name, color: channel === "fabric" ? "#725442" : "#a28c68" }));
    material.userData.tintChannel = channel;
    const part = new SkinnedMesh(geometry, material); part.name = name; part.bind(skeleton); return part;
  }
  const bodyGeometry = own(profile([[.70, .13, .08], [.92, .16, .10], [1.00, .145, .09],
    [1.10, .13, .08], [1.20, .14, .09], [1.30, .16, .10], [1.40, .145, .085], [1.48, .08, .07]]));
  const rows = [[.96, .205, .14], [1.03, .20, .135], [1.10, .19, .13],
    [1.17, .195, .135], [1.24, .205, .14], [1.31, .205, .14], [1.38, .18, .11], [1.46, .10, .08]];
  const source = new Group(), sourceRig = rig(source), prefix = `CLOTH_ARMOR_${style}_`;
  const fabric = mesh(prefix + "FABRIC", own(profile(rows)), sourceRig);
  const hardware = mesh(prefix + "HARDWARE", own(profile(rows, .005)), sourceRig, "hardware");
  source.add(fabric, hardware);
  if (style === "02") source.add(mesh(prefix + "TRIM", own(profile(rows, .002)), sourceRig, "trim"));
  return { source, fabric, bodyGeometry,
    actor() {
      const root = new Group(), skeleton = rig(root);
      const body = mesh("BODY_WARDROBE", bodyGeometry, skeleton);
      root.add(body); return { root, body, skeleton };
    },
    dispose() { for (const resource of resources) resource.dispose(); }
  };
}

function snapshot(geometry) {
  return { index: geometry.index?.array.slice(), userData: structuredClone(geometry.userData),
    attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([name, value]) => [name, value.array.slice()])) };
}

function watchSources(f) {
  const geometries = new Set([f.bodyGeometry]);
  f.source.traverse(part => { if (part.isSkinnedMesh) geometries.add(part.geometry); });
  const saved = new Map([...geometries].map(geometry => [geometry, { ...snapshot(geometry), disposals: 0 }]));
  for (const geometry of geometries) geometry.addEventListener("dispose", () => saved.get(geometry).disposals++);
  return () => {
    for (const [geometry, original] of saved) {
      assert.equal(original.disposals, 0, "prepared-actor disposal retains the cached source geometry");
      assert.deepEqual(snapshot(geometry), { index: original.index, userData: original.userData, attributes: original.attributes },
        "fitting and coverage leave source/body indices, attributes and metadata unchanged");
    }
  };
}

function look(item, color, accent = "#bda266") {
  return characterLook({ ...DEFAULT_CHARACTER, garments: { top: item.id },
    appearance: { ...characterLook(DEFAULT_CHARACTER).appearance,
      item_colors: { [`${item.id}:armor`]: { color, accent } } } });
}

const parts = group => group.children.filter(part => part.isSkinnedMesh);
const ownedSnapshot = group => new Map(parts(group).map(part => [part.name, snapshot(part.geometry)]));
const waistRadius = geometry => {
  const p = geometry.attributes.position, values = [];
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 1.03 && p.getY(i) < 1.21) values.push(Math.hypot(p.getX(i), p.getZ(i)));
  return values.reduce((a, b) => a + b, 0) / values.length;
};

test("all five armor choices fit through preparation, retain dyes, and re-equip without accumulating deformation", () => {
  for (const style of ["01", "02", "03", "04", "05"]) {
    const f = fixture(style), actor = f.actor(), item = getWardrobeGarment(`armor-${style}`), unchanged = watchSources(f);
    let fit, first;
    try {
      for (let pass = 0; pass < 2; pass++) {
        fit = prepareWardrobeGarments(actor.root, [{ item, scene: f.source }], actor.body);
        assert(fit);
        const group = actor.root.getObjectByName(`wardrobe-${item.id}`), fabric = group.getObjectByName(f.fabric.name);
        assert.ok(waistRadius(fabric.geometry) < waistRadius(f.fabric.geometry) - .005,
          `${item.id} reduces the oversized waist through the actual top/armor catalog route`);
        const current = ownedSnapshot(group);
        if (first) assert.deepEqual(current, first, "re-equipping rebuilds the same fit from the immutable export");
        else first = current;
        for (const part of parts(group)) {
          const original = f.source.getObjectByName(part.name);
          assert.notEqual(part.geometry, original.geometry, "every adjusted armor layer has actor-owned geometry");
          assert.deepEqual(part.geometry.index.array, original.geometry.index.array, "the indexed surface and seams are retained");
          for (const name of ["uv", "skinIndex", "skinWeight"])
            assert.deepEqual(part.geometry.attributes[name].array, original.geometry.attributes[name].array, `${name} is preserved`);
        }
        fit.apply(look(item, "#355b9c"));
        assert.equal(fabric.material.color.getHexString(), "355b9c");
        fit.apply(look(item, "#a64771", "#826ab3"));
        assert.equal(fabric.material.color.getHexString(), "a64771");
        assert.equal(group.getObjectByName(`CLOTH_ARMOR_${style}_HARDWARE`).material.color.getHexString(), "826ab3");
        assert.deepEqual(ownedSnapshot(group), current, "dye changes reuse prepared geometry without fitting again");
        const release = new Map(parts(group).map(part => [part.geometry, 0]));
        for (const geometry of release.keys()) geometry.addEventListener("dispose", () => release.set(geometry, release.get(geometry) + 1));
        fit.dispose(); fit = undefined;
        assert.equal(actor.root.getObjectByName(`wardrobe-${item.id}`), undefined, "removing the prepared garment releases its scene group");
        assert.ok([...release.values()].every(count => count === 1), "each owned armor geometry is released exactly once");
        unchanged();
      }
    } finally { fit?.dispose(); f.dispose(); }
  }
});

test("actors sharing one armor export keep independent geometry, dyes, poses and resource lifetimes", () => {
  const f = fixture(), a = f.actor(), b = f.actor(), item = getWardrobeGarment("armor-02"), unchanged = watchSources(f);
  let first, second;
  try {
    first = prepareWardrobeGarments(a.root, [{ item, scene: f.source }], a.body);
    second = prepareWardrobeGarments(b.root, [{ item, scene: f.source }], b.body);
    first.apply(look(item, "#355b9c")); second.apply(look(item, "#a64771"));
    const ga = a.root.getObjectByName("wardrobe-armor-02"), gb = b.root.getObjectByName("wardrobe-armor-02");
    const pa = ga.getObjectByName(f.fabric.name), pb = gb.getObjectByName(f.fabric.name), other = ownedSnapshot(gb);
    assert.notEqual(pa.geometry, pb.geometry); assert.notEqual(pa.material, pb.material);
    assert.notEqual(pa.geometry.attributes.position.array, pb.geometry.attributes.position.array);
    assert.deepEqual(ownedSnapshot(ga), other, "identical wearers receive the same initial shape with separate ownership");
    first.apply(look(item, "#498274"));
    assert.equal(pa.material.color.getHexString(), "498274"); assert.equal(pb.material.color.getHexString(), "a64771");
    const vertex = 5 * 33, before = pb.getVertexPosition(vertex, new Vector3()).clone();
    a.skeleton.bones[1].rotation.z = .30; a.root.updateMatrixWorld(true); a.skeleton.update();
    assert.ok(pa.getVertexPosition(vertex, new Vector3()).distanceTo(before) > .005, "one actor's torso pose moves its own armor");
    assert.ok(pb.getVertexPosition(vertex, new Vector3()).distanceTo(before) < 1e-7, "the other actor's pose remains independent");
    assert.deepEqual(ownedSnapshot(gb), other, "skinning does not mutate the other prepared geometry");
    let otherDisposals = 0;
    for (const part of parts(gb)) part.geometry.addEventListener("dispose", () => otherDisposals++);
    first.dispose(); first = undefined;
    assert.equal(otherDisposals, 0, "disposing one actor leaves the other's owned armor alive");
    second.apply(look(item, "#a64771"));
    assert.deepEqual(ownedSnapshot(gb), other);
    const count = parts(gb).length;
    second.dispose(); second = undefined;
    assert.equal(otherDisposals, count);
    unchanged();
  } finally { first?.dispose(); second?.dispose(); f.dispose(); }
});

test("production armor preparation keeps lower-torso arm-weight outliers seated when the arm rises", () => {
  const f = fixture(), actor = f.actor(), item = getWardrobeGarment("armor-02");
  const names = ["CLOTH_ARMOR_02_FABRIC", "CLOTH_ARMOR_02_HARDWARE"], vertex = 2 * 33 + 8;
  // This waist point should follow the torso. Reproduce the imported stray
  // arm anchor in both the leather and its attached fastening.
  for (const name of names) {
    const geometry = f.source.getObjectByName(name).geometry;
    geometry.attributes.skinIndex.setXYZW(vertex, 2, 0, 1, 0);
    geometry.attributes.skinWeight.setXYZW(vertex, .7, .2, .1, 0);
  }
  const unchanged = watchSources(f), arm = actor.skeleton.bones[2];
  const pose = angle => { arm.rotation.z = angle; actor.root.updateMatrixWorld(true); actor.skeleton.update(); };
  let fit, first;
  const controls = [];
  try {
    for (let pass = 0; pass < 2; pass++) {
      pose(0);
      fit = prepareWardrobeGarments(actor.root, [{ item, scene: f.source }], actor.body);
      fit.apply(look(item, "#725442"));
      actor.root.updateMatrixWorld(true); actor.skeleton.update();
      const group = actor.root.getObjectByName("wardrobe-armor-02"), prepared = ownedSnapshot(group);
      if (first) assert.deepEqual(prepared, first, "re-equipping restores the same repaired weights and contour");
      else first = prepared;
      const checks = names.map(name => {
        const part = group.getObjectByName(name), source = f.source.getObjectByName(name);
        const rest = part.getVertexPosition(vertex, new Vector3()).clone();
        // The same fitted positions with the original weights are a physical
        // control: contour fitting alone cannot make this motion check pass.
        const geometry = part.geometry.clone();
        geometry.setAttribute("skinIndex", source.geometry.attributes.skinIndex.clone());
        geometry.setAttribute("skinWeight", source.geometry.attributes.skinWeight.clone());
        controls.push(geometry);
        const control = new SkinnedMesh(geometry, part.material); control.bind(actor.skeleton, part.bindMatrix);
        return { part, control, rest };
      });
      pose(1.7);
      for (const { part, control, rest } of checks) {
        assert.ok(control.getVertexPosition(vertex, new Vector3()).distanceTo(rest) > .10,
          "the unrepaired waist anchor is visibly pulled by the raised arm");
        assert.ok(part.getVertexPosition(vertex, new Vector3()).distanceTo(rest) < 1e-6,
          "the production skin-repair hook keeps the waist leather and fastening seated on the torso");
      }
      assert.deepEqual(ownedSnapshot(group), prepared, "posing does not rewrite the fitted geometry");
      const released = new Map(parts(group).map(part => [part.geometry, 0]));
      for (const geometry of released.keys()) geometry.addEventListener("dispose", () => released.set(geometry, released.get(geometry) + 1));
      fit.dispose(); fit = undefined;
      assert.ok([...released.values()].every(count => count === 1), "repaired geometry is disposed exactly once");
      unchanged();
    }
  } finally {
    fit?.dispose();
    for (const geometry of controls) geometry.dispose();
    f.dispose();
  }
});

test("armor fitting fails closed for unrelated IDs and missing donor data", () => {
  const f = fixture(), original = new Map(parts(f.source).map(part => [part, part.geometry])), unchanged = watchSources(f);
  const empty = new BufferGeometry(), unindexed = f.bodyGeometry.clone(); unindexed.setIndex(null);
  try {
    for (const [body, id] of [[f.bodyGeometry, "top-02"], [f.bodyGeometry, "armor-06"], [empty, "armor-02"], [unindexed, "armor-02"]]) {
      assert.deepEqual(fitArmorContour(parts(f.source), body, id), []);
      for (const [part, geometry] of original) assert.equal(part.geometry, geometry);
      unchanged();
    }
  } finally { empty.dispose(); unindexed.dispose(); f.dispose(); }
});

test("01 uses its intact source for mobile and portraits while the other armor keeps its smaller exports", () => {
  const first = getWardrobeGarment("armor-01");
  assert.equal(first.url, "/models/characters/female/wardrobe/armor/armor-01.garage.glb");
  assert.equal(first.mobileUrl, first.url, "the damaged 01 mobile export is excluded from active model selection");
  for (const kind of ["garage", "portrait"])
    assert.equal(wardrobeGarmentModelUrl(first, kind), first.url, `${kind} selects the intact registered source`);
  for (const style of ["02", "03", "04", "05"]) {
    const item = getWardrobeGarment(`armor-${style}`);
    assert.equal(wardrobeGarmentModelUrl(item, "garage"), item.url);
    assert.equal(wardrobeGarmentModelUrl(item, "portrait"), `/models/characters/female/wardrobe/armor/armor-${style}.mobile.glb`);
    assert.notEqual(item.mobileUrl, item.url, "the fallback remains confined to the damaged export");
  }
});
