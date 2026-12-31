import assert from "node:assert/strict";
import test from "node:test";
import {
  worldProjectKindLabel, worldProjectOverview, worldProjectUpdatedLabel,
} from "../src/worldBuilder/state/worldProjectOverview.ts";

const project = (id, mapId, updatedAt, extra = {}) => ({
  id, mapId, updatedAt, createdAt: 1, name: id, kind: "local-draft", ...extra,
});
const ids = entries => entries.map(entry => entry.id);

test("the main view contains only regional drafts and preserves every archived identity", () => {
  const current = project("regional", "binational_practice", 100);
  const renamed = project("old-city", "mini_san_diego", 400, { name: "San Diego–Baja" });
  const saved = project("old-saved", "harbor_gate", 300, {
    kind: "saved-world-draft", savedWorldId: 29, legacyMapId: "harbor_gate",
  });
  const unknown = project("unknown", "removed_installed_map", 200);
  const source = [current, renamed, saved, unknown].map(Object.freeze);
  const before = structuredClone(source);
  Object.freeze(source);
  const result = worldProjectOverview(source);
  assert.deepEqual(ids(result.current), ["regional"]);
  assert.deepEqual(ids(result.archived), ["old-city", "old-saved", "unknown"]);
  assert.equal(result.primary, current);
  assert.equal(result.archived[1], saved);
  assert.equal(result.archived[1].savedWorldId, 29);
  assert.deepEqual(source, before, "grouping neither sorts the input nor changes a stored summary");
  assert.equal(result.current.length + result.archived.length, source.length);
});

test("continuation favors the active regional draft without hiding more recent work", () => {
  const newest = project("newest", "binational_practice", 900);
  const active = project("active", "binational_practice", 100, {
    kind: "saved-world-draft", savedWorldId: 42,
  });
  const result = worldProjectOverview([active, newest], "active");
  assert.equal(result.primary, active);
  assert.deepEqual(ids(result.current), ["newest", "active"]);
  assert.equal(result.current[1].savedWorldId, 42);
});

test("an active archived or deleted project cannot replace regional continuation", () => {
  const source = [project("legacy", "harbor_loop", 500),
    project("regional", "binational_practice", 100)];
  assert.equal(worldProjectOverview(source, "legacy").primary.id, "regional");
  assert.equal(worldProjectOverview(source, "deleted").primary.id, "regional");
  assert.equal(worldProjectOverview(source.slice(0, 1), "legacy").primary, null);
  assert.deepEqual(worldProjectOverview([]), { current: [], archived: [], primary: null });
});

test("equal timestamps have deterministic ordering and same-world copies remain separate", () => {
  const a = project("a", "binational_practice", 100, { kind: "saved-world-draft", savedWorldId: 42 });
  const b = project("b", "binational_practice", 100, { kind: "saved-world-draft", savedWorldId: 42 });
  const c = project("c", "harbor_loop", 100), d = project("d", "harbor_loop", 100);
  for (const source of [[b, d, a, c], [c, a, d, b]]) {
    const result = worldProjectOverview(source);
    assert.deepEqual(ids(result.current), ["a", "b"]);
    assert.deepEqual(ids(result.archived), ["c", "d"]);
    assert.equal(result.primary, a);
    assert.deepEqual(result.current.map(entry => entry.savedWorldId), [42, 42]);
  }
});

test("project labels describe the saved device copy without claiming a live world", () => {
  assert.equal(worldProjectKindLabel({ kind: "local-draft" }), "Local draft");
  assert.equal(worldProjectKindLabel({ kind: "saved-world-draft" }), "Saved-world copy");
});

test("update labels use the requested local date and remain honest when time is unavailable", () => {
  const timestamp = Date.UTC(2026, 11, 12, 2, 5);
  const options = { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" };
  const expected = new Intl.DateTimeFormat("en-US", options).format(new Date(timestamp));
  const label = worldProjectUpdatedLabel(timestamp, "en-US", options.timeZone);
  assert.equal(label, "Updated " + expected);
  assert.match(label, /Dec 11, 2026/);
  assert.match(label, /6:05/);
  assert.notEqual(label, worldProjectUpdatedLabel(timestamp, "en-US", "UTC"));
  for (const invalid of [NaN, Infinity, -1, 9e15])
    assert.equal(worldProjectUpdatedLabel(invalid), "Update time unavailable");
});
