import assert from "node:assert/strict";
import test from "node:test";
import { Bone, BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, MeshStandardMaterial,
  Skeleton, SkinnedMesh, Uint16BufferAttribute } from "three";
import { createServer } from "vite";

function fixture() {
  const root = new Group(), source = new Group(), resources = new Set();
  const own = resource => { resources.add(resource); return resource; };
  const bones = [["pelvis", 0, .95, 0], ["spine_04", 0, 1.3, 0],
    ["upperarm_l", .15, 1.37, 0], ["lowerarm_l", .27, 1.17, 0], ["hand_l", .38, .98, .04],
    ["upperarm_r", -.15, 1.37, 0], ["lowerarm_r", -.27, 1.17, 0], ["hand_r", -.38, .98, .04]]
    .map(([name, x, y, z]) => { const bone = new Bone(); bone.name = name; bone.position.set(x, y, z); root.add(bone); return bone; });
  root.updateMatrixWorld(true);
  const rig = own(new Skeleton(bones));
  function profile(rows) {
    const positions = [], uvs = [], faces = [], steps = 32;
    for (const [row, [y, radius, depth]] of rows.entries()) for (let k = 0; k <= steps; k++) {
      const angle = k * 2 * Math.PI / steps;
      positions.push(radius * Math.sin(angle), y, depth * Math.cos(angle));
      uvs.push(k / steps, row / (rows.length - 1));
      if (row && k < steps) {
        const a = (row - 1) * (steps + 1) + k, b = a + steps + 1;
        faces.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3))
      .setAttribute("uv", new Float32BufferAttribute(uvs, 2)).setIndex(faces);
    geometry.computeVertexNormals(); geometry.computeTangents(); return geometry;
  }
  function mesh(name, geometry, joint = 0, channel = "fabric") {
    own(geometry);
    const count = geometry.attributes.position.count;
    geometry.setAttribute("skinIndex", new Uint16BufferAttribute(Array.from({ length: count }, () => [joint, 0, 0, 0]).flat(), 4));
    geometry.setAttribute("skinWeight", new Float32BufferAttribute(Array.from({ length: count }, () => [1, 0, 0, 0]).flat(), 4));
    const material = own(new MeshStandardMaterial({ name, color: "#dacdb2" }));
    material.userData.tintChannel = channel;
    const part = new SkinnedMesh(geometry, material); part.name = name; part.bind(rig); return part;
  }
  const body = mesh("BODY_WARDROBE", profile([[.60, .13, .08], [.85, .16, .10], [.95, .16, .105],
    [1.04, .135, .085], [1.15, .13, .08], [1.30, .16, .10], [1.43, .13, .07]]));
  root.add(body);
  root.add(mesh("CLOTH_TOP_CORSET", new BoxGeometry(.30, .28, .20).translate(0, 1.23, 0), 1));
  root.add(mesh("CLOTH_BOTTOM_SKIRT", new BoxGeometry(.38, .40, .24).translate(0, .83, 0)));
  root.add(mesh("CLOTH_ARMS_SLEEVES", new BoxGeometry(.12, .30, .14).translate(.30, 1.17, 0), 3));
  const fabric = mesh("CLOTH_KAFTAN_04_BODY_FABRIC", profile([[.63, .205, .13], [.85, .205, .13], [.95, .22, .14],
    [1.04, .18, .115], [1.15, .17, .115], [1.30, .19, .13], [1.43, .145, .08]]));
  source.add(fabric, mesh("CLOTH_KAFTAN_04_BODY_BELT", profile([[1.035, .184, .119], [1.06, .18, .116]]), 0, "trim"));
  // A wide low sleeve must not be used as the skirt's radius.
  source.add(mesh("CLOTH_KAFTAN_04_SLEEVE_FABRIC", new BoxGeometry(.24, .38, .16, 4, 5, 2).translate(.38, 1.12, 0), 3));
  source.add(mesh("CLOTH_KAFTAN_04_SLEEVE_TRIM", new BoxGeometry(.24, .025, .16, 4, 1, 2).translate(.38, .94, 0), 3, "trim"));
  return { root, source, body, fabric, resources, dispose() { for (const resource of resources) resource.dispose(); } };
}

test("kaftan preparation shares the body fit, preserves dyes, and restores removable sleeves without changing the cached export", async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true },
    define: { __STAGING_ASSET_RELEASE__: 'null',
      __DRESSING_ROOM_IMPORTED_IDS__: '[]', __DRESSING_ROOM_MOBILE_IDS__: '[]', __DRESSING_ROOM_REVISION_IDS__: '[]',
      __WARDROBE_SET_IDS__: '[]', __STANDALONE_CORSET_LODS__: '{}', __BUNDLED_WARDROBE_LODS__: '{}' },
    server: { middlewareMode: true, hmr: false, ws: false }, logLevel: "error" });
  const f = fixture();
  let fit;
  try {
    const { prepareWardrobeGarments } = await vite.ssrLoadModule("/src/game/characters/wardrobeGarmentFit.ts");
    const { getWardrobeGarment } = await vite.ssrLoadModule("/src/game/characters/wardrobeGarments.ts");
    const { DEFAULT_CHARACTER, characterLook } = await vite.ssrLoadModule("/src/game/characters/characterCatalog.ts");
    const item = getWardrobeGarment("medieval-kaftan-04"), originals = new Map();
    let sourceDisposals = 0;
    f.source.traverse(part => {
      if (!part.isSkinnedMesh) return;
      part.geometry.addEventListener("dispose", () => sourceDisposals++);
      originals.set(part.name, { geometry: part.geometry, index: part.geometry.index.array.slice(),
        attributes: Object.fromEntries(Object.entries(part.geometry.attributes).map(([name, attr]) => [name, attr.array.slice()])) });
    });
    const build = removed => prepareWardrobeGarments(f.root, [{ item, scene: f.source }], f.body, undefined, removed);
    const apply = color => fit.apply(characterLook({ ...DEFAULT_CHARACTER, garments: { dress: item.id },
      appearance: { ...characterLook(DEFAULT_CHARACTER).appearance, color, accent: "#ae8956" } }));
    const garment = () => f.root.getObjectByName("wardrobe-medieval-kaftan-04");
    const snapshots = () => new Map(garment().children.map(part => [part.name, part.geometry.attributes.position.array.slice()]));
    const checkRelease = () => {
      const geometries = [...new Set(garment().children.map(part => part.geometry))];
      const released = new Map(geometries.map(geometry => [geometry, 0]));
      for (const geometry of geometries) geometry.addEventListener("dispose", () => released.set(geometry, released.get(geometry) + 1));
      fit.dispose(); fit = undefined;
      for (const [geometry, count] of released) {
        const shared = [...originals.values()].some(part => part.geometry === geometry);
        assert.equal(count, shared ? 0 : 1, "each owned final geometry is released once and shared sources are retained");
      }
      assert.equal(sourceDisposals, 0);
      assert.equal(f.root.getObjectByName("bell_cuff_l"), undefined);
      assert.equal(f.root.getObjectByName("bell_cuff_r"), undefined);
    };
    fit = build([]); apply("#355b9c");
    assert(fit);
    assert.equal(f.root.userData.skirtHandRoom, 0, "the bell sleeve does not force the hands away from the hips");
    assert.equal(garment().children.filter(part => /_SLEEVE_/.test(part.name)).length, 2);
    const first = snapshots(), geometries = garment().children.map(part => part.geometry);
    assert.notDeepEqual(first.get(f.fabric.name), originals.get(f.fabric.name).attributes.position, "the actual preparation path applies the body contour");
    apply("#a64771");
    assert.deepEqual(garment().children.map(part => part.geometry), geometries, "dye changes reuse the prepared fit");
    assert.equal(garment().getObjectByName(f.fabric.name).material.color.getHexString(), "a64771");
    checkRelease();
    fit = build(["sleeves"]); apply("#355b9c");
    assert.equal(garment().children.filter(part => /_SLEEVE_/.test(part.name)).length, 0);
    assert.equal(f.root.getObjectByName("bell_cuff_l"), undefined);
    assert.deepEqual(snapshots().get(f.fabric.name), first.get(f.fabric.name), "removing sleeves preserves the fitted dress body");
    checkRelease();
    fit = build([]); apply("#355b9c");
    assert.deepEqual(snapshots(), first, "restoring sleeves reconstructs the same fit without accumulating deformation");
    checkRelease();
    for (const { geometry, index, attributes } of originals.values()) {
      assert.deepEqual(geometry.index.array, index);
      for (const [name, values] of Object.entries(attributes)) assert.deepEqual(geometry.attributes[name].array, values);
    }
  } finally { fit?.dispose(); f.dispose(); await vite.close(); }
});
