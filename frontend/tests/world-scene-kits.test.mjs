import test from "node:test";
import assert from "node:assert/strict";
import { addPiece, emptyLayout, parseLayoutText, layoutJSON, pieceById, updatePiece,
  MAX_LAYOUT_OBJECTS } from "../src/worldBuilder/document/layoutDocument.ts";
import { placeSceneKit, reusableSceneGroups, sceneKits, sceneTemplate } from "../src/worldBuilder/generation/sceneKits.ts";
import { createScope, deleteScope, selectionBounds } from "../src/worldBuilder/document/layoutScopes.ts";

const blank = () => emptyLayout("scene_test");
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.000001, `${actual} != ${expected}`);

test("all curated scenes reference installed catalog pieces and retain their authored metadata", () => {
  assert.equal(new Set(sceneKits.map(k => k.id)).size, sceneKits.length);
  for (const kit of sceneKits) {
    const { layout, groupId } = placeSceneKit(blank(), kit.id, null, [0, 2, 0]);
    assert.equal(layout.objects.length, kit.members.length);
    assert.deepEqual(layout.groups[0].objectIds, layout.objects.map(o => o.id));
    assert.equal(layout.groups[0].id, groupId);
    assert.deepEqual(parseLayoutText(layoutJSON(layout)), layout);
    for (const [i, item] of layout.objects.entries()) {
      const { piece, x, z, yaw } = kit.members[i];
      const normal = addPiece(blank(), piece, [x, 2, z], yaw).objects[0];
      assert.deepEqual({ ...item, id: normal.id, name: normal.name }, normal);
    }
  }
});

test("copying an edited sample retains object offsets, prefab data, dimensions and individual edits", () => {
  let doc = addPiece(blank(), "prefab-tricities-industrial-prop-dumpster", [12, 3, 22], 15);
  doc = addPiece(doc, "harbor-lamp", [14, 4, 29], 90);
  doc = updatePiece(doc, doc.objects[0].id, { size: [3, 2, 4], color: "#5781a2", locked: true });
  doc = createScope(doc, { name: "Courtyard", kind: "district", parentId: null });
  doc = createScope(doc, { name: "Rear lot", kind: "block", parentId: doc.groups[0].id });
  doc = createScope(doc, { name: "Sample", kind: "building", parentId: doc.groups[1].id, objectIds: doc.objects.map(o => o.id) });
  const source = doc.groups[2], template = "group:" + source.id;
  const before = structuredClone(doc);
  const { min, max } = selectionBounds(doc, source.objectIds);
  const [cx, cz] = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2];
  const { layout, groupId } = placeSceneKit(doc, template, source.id, [0, 20, 0], 90);
  const copy = layout.groups.find(g => g.id === groupId);
  assert.equal(copy.parentId, source.parentId);
  assert.equal(copy.kind, "building");
  for (let i = 0; i < doc.objects.length; i++) {
    const original = before.objects[i], obj = layout.objects.find(o => o.id === copy.objectIds[i]);
    near(obj.position[0], original.position[2] - cz);
    near(obj.position[2], cx - original.position[0]);
    near(obj.position[1], 20 + original.position[1] - min[1]);
    assert.deepEqual(obj.model, original.model);
    assert.deepEqual(obj.size, original.size);
    assert.deepEqual(obj.color, original.color);
    assert.deepEqual(obj.destruction, original.destruction);
    assert.equal(obj.locked, false);
  }
  assert.deepEqual(doc, before);
  assert.deepEqual(reusableSceneGroups(layout).map(g => g.id), [source.id, groupId]);
  const reapplied = parseLayoutText(layoutJSON(layout));
  const { layout: decorated, groupId: buildingId } = placeSceneKit(reapplied, "roof-plant", groupId, [1, 6, 3]);
  assert.equal(buildingId, groupId);
  assert.equal(decorated.groups.length, layout.groups.length);
  assert.equal(decorated.groups.at(-1).objectIds.length, copy.objectIds.length + 6);
});

test("stamping a source while viewing it preserves its template and dissolving a group leaves unique IDs", () => {
  const first = placeSceneKit(blank(), "container-dock", null, [0, 0, 0]);
  const stamp = placeSceneKit(first.layout, "group:" + first.groupId, first.groupId, [19, 0, 21]);
  assert.equal(stamp.layout.groups.at(-1).parentId, null);
  assert.ok(reusableSceneGroups(stamp.layout).some(g => g.id === first.groupId));
  const dissolved = deleteScope(stamp.layout, first.groupId);
  const second = placeSceneKit(dissolved, "container-dock", null, [0, 0, -20], 45);
  const ids = second.layout.objects.map(o => o.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.notEqual(second.groupId, first.groupId);
  assert.ok(!second.layout.objects.find(o => o.piece === "stage-container-ship"));
  const loadedPrefab = second.layout.objects.find(o => o.piece.endsWith("-forklift"));
  assert.equal(loadedPrefab.model.asset, pieceById(loadedPrefab.piece).model.asset);
});

test("invalid or over-capacity placements leave the input document intact", () => {
  const doc = blank();
  assert.throws(() => placeSceneKit(doc, "fountain-park", null, [NaN, 0, 0]), /finite/);
  assert.throws(() => placeSceneKit(doc, "fountain-park", "missing", [0, 0, 0]), /existing/);
  assert.throws(() => sceneTemplate(doc, "unknown"), /Choose/);
  const template = addPiece(doc, "crate", [0, 0, 0]).objects[0];
  doc.objects = Array.from({ length: MAX_LAYOUT_OBJECTS - 1 }, (_, i) => ({ ...template, id: "item-" + i }));
  assert.throws(() => placeSceneKit(doc, "container-dock", null, [0, 0, 0]), /limit/i);
  assert.equal(doc.objects.length, MAX_LAYOUT_OBJECTS - 1);
  assert.equal(doc.groups, undefined);
});
