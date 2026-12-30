import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { compileFunction } from "node:vm";
import { palmVistas } from "../src/game/qa/palmVistas.ts";
import { sectorsNear } from "../src/world/regionalSurface.ts";
import { onPalmDeck } from "../src/world/palmCrossing.ts";
import { onPalmMain } from "../src/world/palmMainSurface.ts";
import { onPalmWest } from "../src/world/palmWest.ts";
import { onPalmStreet } from "../src/world/palmWestSurface.ts";

// Run the camera's pure readiness check with the real road tests. The
// remaining TSX module requires React, WebGL and the private asset client.
const source = readFileSync(new URL("../src/game/qa/PalmDriveView.tsx", import.meta.url), "utf8");
const check = source.match(/^function staticView\([\s\S]*?^}/m)[0];
const deps = { palmVistas, sectorsNear, onPalmDeck, onPalmMain, onPalmWest, onPalmStreet };
const staticView = compileFunction(stripTypeScriptTypes(check) + "\nreturn staticView;", Object.keys(deps))(...Object.values(deps));

const near = "a".repeat(64), far = "b".repeat(64);
const roads = new Map([
  ["palm-crossing", onPalmDeck], ["palm-main", onPalmMain],
  ["palm-streets", onPalmStreet], ["palm-west", onPalmWest],
]);

test("Every fixed Palm camera waits for its own road and signed sector, including after eviction", () => {
  for (const [mode,{focus:[x,z]}] of Object.entries(palmVistas)) {
    const manifest = { sectors: {
      "1_0": [far,[x+60,z],[x+120,z+60]],
      "0_0": [near,[x-30,z-30],[x+30,z+30]],
    }};
    const loaded = new Set([far,"coastal-relief"]);
    const view = { manifest, ready: () => true };
    const ready = staticView(mode,view,loaded);
    assert.equal(ready(),false,mode);
    loaded.add(near);
    assert.equal(ready(),false,`${mode} needs the actual authored pavement`);
    for (const key of roads.keys()) loaded.add(key);
    view.ready = (u,v) => [...roads.values()].some(onRoad => onRoad(u,v));
    assert.equal(ready(),true,mode);
    loaded.delete(near);
    assert.equal(ready(),false,`${mode} lost its signed sector`);
    loaded.add(near);
    view.ready = () => false;
    assert.equal(ready(),false,`${mode} lost its surface`);
  }
});

test("Switching from the crossing to Main and Saturn cannot reuse the previous tile", () => {
  const tile = ([x,z], digest) => [digest,[x-30,z-30],[x+30,z+30]];
  const manifest = { sectors: {
    "0_0": tile(palmVistas.crest.focus,near),
    "0_1": tile(palmVistas.main.focus,far),
  }};
  const loaded = new Set([near,"palm-crossing"]);
  const view = { manifest, ready: () => true };
  assert.equal(staticView("crest",view,loaded)(),true);
  const main = staticView("main",view,loaded);
  loaded.add("palm-main");
  assert.equal(main(),false);
  loaded.add(far);
  assert.equal(main(),true);
  loaded.delete("palm-main");
  assert.equal(main(),false);
  // Sparse side streets can have no signed tiles within streaming range.
  const saturn = staticView("donax",view,loaded);
  assert.equal(saturn(),false);
  loaded.add("palm-streets");
  assert.equal(saturn(),true);
});
