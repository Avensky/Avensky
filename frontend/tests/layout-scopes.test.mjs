import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  addPiece, duplicatePiece, emptyLayout, layoutJSON, parseLayout, parseLayoutText, removePiece, updatePiece,
} from "../src/worldBuilder/document/layoutDocument.ts";
import { mapExport, parseMapDocument } from "../src/worldBuilder/document/mapDocument.ts";
import {
  MAX_LAYOUT_GROUPS, addScopeMembers, createScope, deleteScope, removeScopeMembers, renameScope,
  scopeBounds, scopeChildKind, scopeChildren, scopeObjects, scopeParent, scopePath, selectionBounds,
} from "../src/worldBuilder/document/layoutScopes.ts";

function flat() {
  let doc = addPiece(emptyLayout("road_jump_lab"), "wall", [10, 2, 20], 90);
  doc = addPiece(doc, "garage", [40, 0, 20]);
  return addPiece(doc, "crate", [-20, 0, 0]);
}
function grouped() {
  let doc = createScope(flat(), { id: "harbor", kind: "district", name: "Harbor", parentId: null });
  doc = createScope(doc, { id: "quay", kind: "block", name: "Quay block", parentId: "harbor", objectIds: ["wall-1"] });
  return createScope(doc, { id: "workshop", kind: "building", name: "Workshop", parentId: "quay", objectIds: ["garage-1"] });
}
const ids = objects => objects.map(object => object.id);

test("legacy flat layouts stay flat; saved containment survives layout and portable map roundtrips", () => {
  const legacy = flat();
  assert.deepEqual(parseLayoutText(layoutJSON(legacy)), legacy);
  assert.equal(Object.hasOwn(parseLayout(legacy), "groups"), false);
  assert.deepEqual(scopeChildren(legacy, null), []);
  assert.deepEqual(scopeObjects(legacy, null), legacy.objects);
  const doc = grouped();
  assert.deepEqual(parseLayoutText(layoutJSON(doc)), doc);
  const source = JSON.parse(readFileSync(new URL("../public/world-builder/road_jump_lab_colliders.json", import.meta.url)));
  const exported = JSON.parse(mapExport({ ...parseMapDocument(source), authored_layout: doc }));
  assert.deepEqual(exported.authored_layout.groups, doc.groups);
  assert.deepEqual(parseMapDocument(exported).authored_layout.groups, doc.groups);
});

test("navigation follows saved direct ownership and descendants without relabeling unassigned pieces", () => {
  const doc = grouped(), before = layoutJSON(doc);
  assert.deepEqual(ids(scopeChildren(doc, null)), ["harbor"]);
  assert.deepEqual(ids(scopeChildren(doc, "harbor")), ["quay"]);
  assert.deepEqual(ids(scopeChildren(doc, "quay")), ["workshop"]);
  assert.deepEqual(scopeChildren(doc, "workshop"), []);
  assert.deepEqual(ids(scopePath(doc, "workshop")), ["harbor", "quay", "workshop"]);
  assert.equal(scopeParent(doc, "workshop"), "quay");
  assert.equal(scopeParent(doc, "harbor"), null);
  assert.deepEqual([null, "harbor", "quay", "workshop"].map(id => scopeChildKind(doc, id)), ["district", "block", "building", null]);
  assert.deepEqual(ids(scopeObjects(doc, null)), ["crate-1"]);
  assert.deepEqual(ids(scopeObjects(doc, "harbor")), []);
  assert.deepEqual(ids(scopeObjects(doc, "quay")), ["wall-1"]);
  assert.deepEqual(ids(scopeObjects(doc, "harbor", { recursive: true })), ["wall-1", "garage-1"]);
  assert.deepEqual(scopeObjects(doc, null, { recursive: true }), doc.objects);
  assert.throws(() => scopeChildren(doc, "deleted-group"), /existing/);
  assert.equal(layoutJSON(doc), before);
});

test("rename, deliberate membership transfer, duplicate and piece removal retain stable scope identities", () => {
  const original = grouped(), before = layoutJSON(original);
  const named = renameScope(original, "quay", "West quay");
  assert.deepEqual(named.groups[1], { ...original.groups[1], name: "West quay" });
  const moved = addScopeMembers(named, "workshop", ["wall-1", "crate-1", "wall-1"]);
  assert.deepEqual(scopeObjects(moved, "quay"), []);
  assert.deepEqual(ids(scopeObjects(moved, "workshop")), ["wall-1", "garage-1", "crate-1"]);
  assert.deepEqual(moved.objects, original.objects, "ownership never moves geometry");
  const returned = removeScopeMembers(moved, "workshop", ["crate-1"]);
  assert.deepEqual(ids(scopeObjects(returned, null)), ["crate-1"]);
  const copy = duplicatePiece(returned, "wall-1", 2);
  assert.ok(ids(scopeObjects(copy, "workshop")).includes("wall-copy-1"));
  const removed = removePiece(copy, "wall-1");
  assert.doesNotThrow(() => parseLayout(removed));
  assert.ok(!removed.groups.some(group => group.objectIds.includes("wall-1")));
  assert.ok(removed.groups.find(group => group.id === "workshop").objectIds.includes("wall-copy-1"));
  assert.deepEqual(ids(scopeObjects(addScopeMembers(returned, null, ["garage-1"]), null)), ["garage-1", "crate-1"]);
  assert.throws(() => addScopeMembers(original, "workshop", ["missing-piece"]), /missing object/);
  assert.throws(() => createScope(original, { kind: "building", parentId: null, name: "Orphan" }), /hierarchy/);
  assert.throws(() => renameScope(original, "quay", " "), /name/);
  assert.equal(layoutJSON(original), before);
});

test("scope deletion preserves objects by default and destructive subtree deletion is explicit and atomic", () => {
  const doc = grouped(), before = layoutJSON(doc);
  const dissolved = deleteScope(doc, "quay");
  assert.deepEqual(ids(dissolved.groups), ["harbor"]);
  assert.deepEqual(dissolved.objects, doc.objects);
  assert.deepEqual(scopeObjects(dissolved, null), doc.objects);
  const deleted = deleteScope(doc, "quay", { deleteObjects: true });
  assert.deepEqual(ids(deleted.objects), ["crate-1"]);
  assert.deepEqual(ids(deleted.groups), ["harbor"]);
  assert.doesNotThrow(() => parseLayout(deleted));
  const locked = updatePiece(doc, "garage-1", { locked: true });
  assert.throws(() => deleteScope(locked, "harbor", { deleteObjects: true }), /Unlock/);
  assert.equal(deleteScope(locked, "harbor").objects.length, 3, "removing organization alone may retain locked contents");
  assert.equal(layoutJSON(doc), before);
  assert.equal(locked.objects.length, 3);
});

test("empty authored plots have selectable bounds; fitted bounds include rotated members and child plots", () => {
  const doc = grouped(), box = selectionBounds(doc, ["wall-1"]);
  assert.ok(Math.abs(box.min[0] - 9.8) < 1e-8);
  assert.deepEqual([box.min[1], box.min[2], box.max[1], box.max[2]], [2, 14, 8, 26]);
  assert.equal(selectionBounds(doc, []), null);
  const bounds = { min: [100, 0, -10], max: [120, 0, 10] };
  const planned = createScope(doc, { id: "empty-plot", name: "Empty plot", kind: "block", parentId: "harbor", bounds });
  assert.deepEqual(scopeBounds(planned, "empty-plot"), bounds);
  const fit = scopeBounds(planned, "harbor");
  assert.equal(fit.max[0], 120);
  assert.equal(fit.min[2], -10);
  assert.ok(fit.max[1] >= 8 && fit.min[0] <= 9.8);
  assert.ok(scopeBounds(planned, null).min[0] < 0, "world fit includes unassigned pieces");
  assert.equal(scopeBounds(emptyLayout("test"), null), null);
});

test("malformed hierarchy imports are rejected without silently repairing membership", () => {
  const cases = [
    doc => doc.groups.push({ ...doc.groups[0] }),
    doc => doc.groups[1].parentId = "missing-parent",
    doc => delete doc.groups[0].parentId,
    doc => doc.groups[0].parentId = "workshop",
    doc => doc.groups[1].parentId = "quay",
    doc => doc.groups[2].parentId = "harbor",
    doc => doc.groups[0].objectIds.push("garage-1"),
    doc => doc.groups[1].objectIds.push("wall-1"),
    doc => doc.groups[1].objectIds.push("missing-piece"),
    doc => doc.groups[0].kind = "floor",
    doc => doc.groups[0].name = "",
    doc => doc.groups[0].bounds = { min: [0, 0, 0], max: [1, Infinity, 1] },
    doc => doc.groups[0].bounds = { min: [2, 0, 0], max: [1, 1, 1] },
    doc => doc.groups[0].bounds = { min: [0, 0, 0], max: [0, 1, 1] },
    doc => doc.groups = Array.from({ length: MAX_LAYOUT_GROUPS + 1 }, (_, i) => ({ id: `district-${i}`, name: "District", kind: "district", parentId: null, objectIds: [] })),
  ];
  for (const change of cases) {
    const broken = grouped(); change(broken);
    assert.throws(() => parseLayout(broken), /group|Geographic|hierarchy/);
  }
});
