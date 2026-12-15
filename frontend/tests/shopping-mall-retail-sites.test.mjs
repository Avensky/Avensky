import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { retailSites } from "../src/worldBuilder/generation/retailSites.ts";
import { regionalPreview, reserveRetailSite, retailCenter } from "../src/worldBuilder/generation/retailPreview.ts";
import { acceptDemo, advanceTrial, createDealerRun, demoSpec, lap, newTrial, trialPose } from "../src/worldBuilder/generation/dealerTrial.ts";
import { emptyLayout, layoutShapeCount, parseLayout } from "../src/worldBuilder/document/layoutDocument.ts";

const region = "binational_practice";
const cars = new Set(retailSites.flatMap(site => site.stock));
const installed = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json", import.meta.url), "utf8")).authored_layout;

test("all five plans sample mapped ground and leave the shared world untouched", () => {
  const before = JSON.stringify(installed);
  assert.equal(retailSites.length, 5);
  assert.equal(new Set(retailSites.map(site => site.id)).size, 5);
  assert.equal(cars.size, 10);
  for (const site of retailSites) {
    const pick = site.stock[0];
    const plan = regionalPreview(installed, site, site.x, site.z, pick);
    assert.ok(plan.low > 0 && plan.center[1] > plan.high);
    const { addedPieces } = plan;
    parseLayout({ ...emptyLayout(region), objects: addedPieces }, region);
    if (pick) {
      assert.equal(site.stock.length, 4);
      const inventory = items => items.flatMap(o => o.vehicle ? [o.vehicle.asset] : []);
      assert.deepEqual(inventory(addedPieces), site.stock);
      for (const o of addedPieces.filter(o => o.vehicle)) {
        assert.equal(o.vehicle.lod, "full");
        const a=site.yaw*Math.PI/180;
        assert.ok((o.position[0]-site.x)*Math.sin(a)+(o.position[2]-site.z)*Math.cos(a) > 3, "park each display clear of the canopy");
      }
      const driving = regionalPreview(installed, site, site.x, site.z, pick, true);
      assert.deepEqual(inventory(driving.addedPieces), site.stock.slice(1));
      assert.equal(addedPieces.filter(o => o.name === "Trial gate").length, 3);
    } else {
      assert.equal(addedPieces.filter(o => o.piece.startsWith("court-shop-")).length, 22);
      assert.ok(addedPieces.some(o => o.name.includes("Bayfront Cinema")));
      assert.ok(addedPieces.some(o => o.name.includes("104 spaces")));
    }
  }
  assert.equal(JSON.stringify(installed), before);
});

test("only the editable area survives save, move and reload, with no extra shapes", () => {
  const site = retailSites[0];
  const footprint = x => regionalPreview(installed, site, x, site.z).bounds;
  const reserved = reserveRetailSite(installed, site, footprint(site.x));
  const moved = reserveRetailSite(reserved, site, footprint(site.x + 5));
  assert.equal(moved.groups.length, (installed.groups?.length ?? 0) + 1);
  assert.equal(layoutShapeCount(moved.objects), layoutShapeCount(installed.objects));
  assert.deepEqual(moved.objects, installed.objects);
  assert.ok(Math.abs(retailCenter(reserved, site).x - site.x) < .001);
  assert.ok(Math.abs(retailCenter(moved, site).x - site.x - 5) < .001);
  const group = moved.groups.at(-1);
  for (const edit of [{ name: "Other district" }, { objectIds: [installed.objects[0].id] }]) {
    const doc = { ...moved, groups: [{ ...group, ...edit }] };
    assert.throws(() => reserveRetailSite(doc, site, group.bounds), /contains work/);
  }
  const child = { id: "child", parentId: group.id, name: "Block", kind: "block", objectIds: [] };
  assert.throws(() => reserveRetailSite({ ...moved, groups: [group, child] }, site, group.bounds), /contains work/);
  assert.throws(() => reserveRetailSite(emptyLayout("other"), site, group.bounds), /Wrong region/);
  assert.throws(() => regionalPreview(emptyLayout(region), site, 0, 0), /mapped ground/);
  const convoy = retailSites[1];
  assert.throws(() => regionalPreview(installed, convoy, convoy.x, convoy.z, "supra"), /this lot/);
});

test("each model can stop in the return box and only that model can receive demo keys", () => {
  assert.ok(lap > 126 && lap < 127);
  assert.deepEqual(trialPose(0), trialPose(lap));
  for (const id of cars) {
    const spec = demoSpec(id);
    assert.ok(spec.price > 0);
    let state = newTrial(id);
    assert.throws(() => acceptDemo(state, id), /Return/);
    for (let step = 0; step < 1400 && state.status !== "passed"; step++) {
      const brake = state.distance >= lap - state.speed ** 2 / (2 * spec.brake);
      state = advanceTrial(state, .025, !brake, brake);
    }
    assert.equal(state.status, "passed", id);
    assert.equal(state.gates, 3);
    assert.equal(state.speed, 0);
    assert.ok(Math.abs(state.distance - lap) <= 5);
    assert.throws(() => acceptDemo(state, id === "brz" ? "supra" : "brz"), /Return/);
    const delivered = acceptDemo(state, id);
    assert.equal(delivered.status, "delivered");
    assert.throws(() => acceptDemo(delivered, id), /Return/);
  }
});

test("a background pause, early stop or flat-out lap cannot unlock keys", () => {
  const start = newTrial("mini");
  assert.equal(advanceTrial(start, NaN, true, false), start);
  assert.equal(advanceTrial(start, .1, true, true), start);
  const run = createDealerRun(start);
  let frames = 0;
  const release = run.onMove(() => frames++);
  run.tick(120, true, false);
  assert.ok(run.read().distance < .01);
  release();
  run.tick(.05, false, true);
  assert.equal(frames, 1);
  assert.throws(() => run.takeKeys(), /Return/);
  for (let i = 0; i < 600; i++) run.tick(.05, true, false);
  assert.equal(run.read().status, "missed");
  assert.throws(() => run.takeKeys(), /Return/);
  assert.equal(newTrial("mini").distance, 0);
});
