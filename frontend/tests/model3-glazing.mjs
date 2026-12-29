import test from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial } from "three";
import { orderFleetMaterials } from "../src/assets/model3MaterialOrder.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

function piece(name, material, vertices, indices) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices * 3), 3));
  geometry.setIndex(Array(indices).fill(0));
  return Object.assign(new Mesh(geometry, material), { name });
}

for (const base of [true, false]) {
  const id = base ? "review-model-3-standard-source" : "review-model-3-realistic-graphics";
  test(id + " keeps owner tint off both seat rows and mirror faces", () => {
    const root = new Group();
    const glass = new MeshStandardMaterial({ name: base ? "AL_MATERIAL_00027" : "glass.1" });
    const panel = piece(base ? "AL_UNCLASSIFIED_00101" : "Object_239", glass,
      base ? 1298 : 2248, base ? 7776 : 13464);
    const frame = panel.geometry;
    frame.attributes.position.setY(0, base ? -130 : -2);
    frame.attributes.position.setY(1, base ? -110 : -1.8);
    // Put the backlight first. Triangles straddling the cut stay on the roof.
    for (let i = 1368 * 3; i < frame.index.count; i += 3) frame.index.setX(i, 1);
    const original = frame.index.array.slice();
    const mirror = new MeshStandardMaterial({ name: "mirror_inside.0" });
    const face = piece(base ? "AL_UNCLASSIFIED_00129" : "Object_305", mirror, 224, 1200);
    const decoy = piece("trim", mirror, 224, 1200);
    const front = piece("AL_UNCLASSIFIED_00102", glass, 950, 5688);
    if (!base) for (const mesh of [panel, face]) {
      const count = mesh.geometry.attributes.position.count;
      mesh.geometry.setAttribute("normal", new BufferAttribute(new Float32Array(count * 3), 3));
    }
    root.add(panel, face, decoy);
    if (base) root.add(front);
    const restoreOther = prepareTrialSurfaces("review-miata-mx5-mx5", root);
    assert.equal(panel.geometry, frame);
    assert.equal(face.material, mirror);
    restoreOther();

    const restore = prepareTrialSurfaces(id, root);
    const [roof, window] = panel.material;
    assert.notEqual(panel.geometry, frame);
    assert.deepEqual(frame.index.array, original);
    assert.deepEqual(panel.geometry.groups.map(g => g.count), [frame.index.count - 4104, 4104]);
    assert.equal(panel.geometry.index.getX(0), 1);
    assert.ok(window.userData.cabinWindow && window.transparent && !window.depthWrite);
    assert.ok(face.material.metalness >= .9 && face.material.roughness < .08);
    assert.equal(decoy.material, mirror);
    window.opacity = .08;
    const undo = applyTrialPaint(root, id, { color: "#ff0000", finish: "Gloss" });
    for (const m of [roof, face.material, ...(base ? [front.material] : [])]) {
      assert.equal(m.opacity, 1);
      assert.ok(m.depthWrite && !m.transparent && !m.userData.cabinWindow);
      assert.equal(m.side, DoubleSide);
      assert.equal(m.flatShading, base);
    }
    assert.equal(panel.material[0], roof);
    assert.ok(roof.userData.opaqueRoof && (!base || front.material.userData.opaqueRoof));
    undo();
    let disposed = 0;
    for (const m of [panel.geometry, roof, face.material])
      m.addEventListener("dispose", () => disposed++);
    restore();
    assert.equal(disposed, 3);
    assert.equal(face.material, mirror);
    assert.equal(panel.material, glass);
    assert.equal(front.material, glass);
    assert.equal(panel.geometry, frame);
    assert.deepEqual(frame.index.array, original);

    frame.attributes.position.setY(1, base ? -140 : -2.5);
    const release = prepareTrialSurfaces(id, root);
    assert.equal(panel.geometry, frame);
    assert.ok(panel.material.userData.cabinWindow);
    release();
  });
}

test("the standard Model 3 starts all texture dependencies once and preserves material order", async () => {
  for (const path of ["staging-evaluation/vehicles/normalized/", "staging-driving/"]) {
    const ready = [], built = [];
    const json = { meshes: Array(183), accessors: Array(532), bufferViews: Array(576),
      materials: Array(37), images: Array(23), textures: Array(23) };
    json.images[0] = { bufferView: 553 };
    json.materials[5] = { name: "AL_MATERIAL_00005" };
    json.materials[26] = { name: "mirror_inside.0" };
    json.materials[27] = { name: "AL_MATERIAL_00027" };
    const load = async index => built.push(index);
    const parser = {
      json, options: { path: "/__staging-assets/v1/models/" + path }, loadMaterial: load,
      getDependency(kind, i) {
        assert.equal(kind, "texture");
        assert.equal(i, ready.length);
        return new Promise(resolve => ready.push(resolve));
      },
    };
    orderFleetMaterials(parser, "v2");
    assert.equal(parser.loadMaterial, load);
    json.meshes.length = 182;
    orderFleetMaterials(parser, "v1");
    assert.equal(parser.loadMaterial, load);
    json.meshes.length = 183;
    orderFleetMaterials(parser, "v1");
    const done = Promise.all([7, 0, 3].map(i => parser.loadMaterial(i)));
    assert.equal(ready.length, 23);
    while (ready.length > 1) ready.pop()();
    await Promise.resolve();
    assert.deepEqual(built, []);
    ready.pop()();
    await done;
    assert.deepEqual(built, [7, 0, 3]);
  }
});

test("Tacoma orders the nine bound textures without loading its spare slot", async () => {
  const reads = [];
  const json = { meshes: Array(152), accessors: Array(846), bufferViews: Array(669),
    materials: Array(24), images: Array(10), textures: Array(10) };
  json.images[0] = { bufferView: 659 };
  json.materials[4] = { name: "Clear polycarbonate lamp cover" };
  json.materials[21] = { name: "Tire_Truck" };
  const parser = { json, options: { path: "/__staging-assets/v1/models/staging-driving/" },
    loadMaterial: async i => i, getDependency: async (_, i) => reads.push(i) };
  orderFleetMaterials(parser, "v1");
  assert.deepEqual(await Promise.all([parser.loadMaterial(4), parser.loadMaterial(2)]), [4, 2]);
  assert.deepEqual(reads, [1,2,3,4,5,6,7,8,9]);
});

test("Miata owner tint is confined to the window behind the pop-up covers", () => {
  const glass = new MeshStandardMaterial({ name: "RLA_miata_glass", transparent: true });
  const pair = piece("combined", glass, 8650, 49788);
  const tail = piece("tail", glass, 204, 1092);
  const source = pair.geometry;
  source.attributes.position.setY(0, -.14);
  source.attributes.position.setY(1, 1.1);
  source.index.array.fill(1, 23808, 25980);
  const group = new Group();
  group.add(pair, tail);
  const release = prepareTrialSurfaces("review-miata-mx5-mx5", group);
  assert.deepEqual(pair.geometry.groups.map(g => g.count), [47616, 2172]);
  const [covers, window] = pair.material;
  assert.ok(window.userData.cabinWindow);
  window.opacity = .8;
  for (const m of [covers, tail.material]) {
    assert.ok(m.transparent && !m.depthWrite && !m.userData.cabinWindow && m.opacity <= .14);
  }
  release();
  assert.equal(pair.material, glass);
  assert.equal(tail.material, glass);
  assert.equal(pair.geometry, source);
  source.index.setX(44, 1);
  const reset = prepareTrialSurfaces("review-miata-mx5-mx5", group);
  assert.equal(pair.geometry, source);
  assert.ok(pair.material.userData.cabinWindow);
  reset();
});
