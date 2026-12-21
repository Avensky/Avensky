import test from "node:test";
import assert from "node:assert/strict";
import { measuredPiece } from "../../frontend/src/worldBuilder/generation/transport.ts";
import { transportAssets } from "../../frontend/src/worldBuilder/models/modelCatalog.ts";
import { auditPassThrough, propCoverage, tunnelCoverage } from "./pass_through.mjs";

const map = (...objects) => [{ map_id: "fixture", authored_layout: { objects } }];

test("disabled tunnel trim and decorative prop fallback are distinct from placement changes", () => {
  const { catalog, placements, issues } = auditPassThrough();
  const tunnels = catalog.filter(c => "triangles" in c);
  const props = catalog.filter(c => "sourceParts" in c);
  assert.equal(tunnels.length, 19);
  assert.ok(tunnels.every(t => t.explicitlyDisabled && !t.missingFloor));
  assert.equal(props.length, 11);
  assert.ok(props.every(p => p.sourceParts === 0 && p.disabled.includes("parts-disabled")));
  assert.deepEqual(placements, [{ map: "american_three_cities", id: "taxi-fleet-fixture-4",
    piece: "stage-prop-214", changed: false, parts: 0, disabled: ["object-disabled", "parts-disabled"] }]);
  assert.deepEqual(issues, []);
});

test("active walls cannot mask a hidden or disabled pavement", () => {
  const asset = transportAssets.find(a => a.category === "tunnels" && a.paths?.length);
  const item = measuredPiece("tube", asset.id, [0, 0, 0]);
  for (const [mask, cause] of [["visible", "floor-hidden"], ["collision", "floor-disabled"]]) {
    const copy = structuredClone(item);
    copy.model[mask].floor = false;
    const { issues } = auditPassThrough(map(copy));
    assert.equal(issues.length, 1);
    assert.ok(issues[0].triangles > 0 && issues[0].missingFloor);
    assert.deepEqual(issues[0].disabled, [cause]);
  }
  assert.ok(tunnelCoverage(asset, item).floor > 0);
  assert.deepEqual(tunnelCoverage({ ...asset, colliders: [] }, item).disabled, ["no-triangles"]);
  assert.throws(() => tunnelCoverage(asset, { ...item, model: null }), /Mismatched/);
});

test("both gaining and losing placement collision require review", () => {
  const { issues } = auditPassThrough(map(
    { id: "enabled", piece: "stage-prop-214", solid: true, parts: [{}] },
    { id: "disabled", piece: "stage-prop-1", solid: false, parts: [{}] },
  ));
  assert.deepEqual(issues.map(o => [o.id, o.changed, o.parts]), [["enabled", true, 1], ["disabled", true, 0]]);
  assert.deepEqual(propCoverage({ solid: true, parts: [] }).disabled, ["no-parts"]);
  assert.deepEqual(propCoverage({ solid: true, parts: [{ solid: false }] }).disabled, ["parts-disabled"]);
});

test("roof and wall losses are reported independently of pavement", () => {
  const asset = transportAssets.find(a => a.category === "tunnels" && a.paths?.length &&
    a.colliders.some(c => c.role === "roof") && a.colliders.some(c => c.role === "walls"));
  const item = measuredPiece("tube", asset.id, [0, 0, 0]);
  assert.deepEqual(auditPassThrough(map(item)).issues, []);
  for (const role of ["roof", "walls"]) {
    const copy = structuredClone(item);
    copy.model.collision[role] = false;
    const { issues } = auditPassThrough(map(copy));
    assert.equal(issues.length, 1);
    assert.ok(issues[0].floor > 0 && !issues[0].changed);
    assert.deepEqual(issues[0].lostRoles, [role]);
  }
});
