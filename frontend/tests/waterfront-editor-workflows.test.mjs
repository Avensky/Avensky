import assert from "node:assert/strict";
import test from "node:test";
import { waterfrontNames } from "../src/worldBuilder/generation/waterfrontDistrict.ts";
import {
  waterfrontWorkflows, workflowForWaterfrontStyle, stylesForWaterfrontWorkflow,
} from "../src/worldBuilder/generation/waterfrontWorkflows.ts";

test("every installed waterfront layout has a purpose-based entry, without changing recipe IDs", () => {
  const installed = Object.keys(waterfrontNames).sort();
  const reachable = [...new Set(waterfrontWorkflows.flatMap(group => group.styles))].sort();
  assert.deepEqual(reachable, installed);
  assert.equal(new Set(waterfrontWorkflows.map(group => group.id)).size, waterfrontWorkflows.length);
  for (const group of waterfrontWorkflows) {
    assert.ok(group.label && group.detail);
    assert.ok(group.styles.length);
    assert.deepEqual(stylesForWaterfrontWorkflow(group.id), group.styles);
    for (const style of group.styles)
      assert.ok(Object.hasOwn(waterfrontNames, style), "unknown saved waterfront style: " + style);
  }
});

test("guest arrivals, public ramps and commercial piers are selectable without changing saved layouts", () => {
  assert.equal(workflowForWaterfrontStyle("yacht-club-landing"), "arrivals");
  assert.deepEqual([...stylesForWaterfrontWorkflow("arrivals")], ["yacht-club-landing"]);
  assert.ok(stylesForWaterfrontWorkflow("public").includes("marina-cove"));
  assert.ok(stylesForWaterfrontWorkflow("marinas").includes("marina-cove"));
  assert.equal(workflowForWaterfrontStyle("cargo-terminal"), "working");
  assert.equal(workflowForWaterfrontStyle("dune-beach"), "public");
  assert.equal(workflowForWaterfrontStyle("yacht-basin"), "marinas");
});
