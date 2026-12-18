import test from "node:test";
import assert from "node:assert/strict";
import { dealerPlans, repairSample, serviceBay } from "../src/worldBuilder/generation/dealerPlans.ts";
import { dealerBuilding } from "../src/worldBuilder/generation/dealerBuildings.ts";
import { regionalPreview } from "../src/worldBuilder/generation/retailPreview.ts";
import { retailSites } from "../src/worldBuilder/generation/retailSites.ts";
import { emptyLayout, parseLayout, partTransform } from "../src/worldBuilder/document/layoutDocument.ts";

const area = emptyLayout("binational_practice");
area.objects.push({
  id: "test-ground", name: "Flat paving", piece: "sidewalk", position: [0,0,0], size: [200,.2,200],
  color: "#858585", locked: false, solid: true, yaw: 0, parts: [{ shape: "box", position: [0,.5,0], size: [1,1,1] }],
});

test("all dealer designs have a clear shopfront and the catalog repair garage with a clear stop rectangle", () => {
  assert.equal(dealerPlans.length, 4);
  for (const plan of dealerPlans) {
    const objects = dealerBuilding(plan.site);
    parseLayout({ ...area, objects }, area.map_id);
    const bay = objects.find(o => o.piece === "repair-shop");
    assert.equal(bay.model.asset, "selection_garage");
    assert.deepEqual(bay.position, [serviceBay.x, 0, serviceBay.z]);
    assert.deepEqual(bay.size, [18,7,20]);
    const tools = objects.filter(o => o.model?.asset.startsWith("garage-workshop-"));
    assert.equal(tools.length, 4);
    for (const t of tools) assert.ok(t.position[0] + Math.max(t.size[0],t.size[2])/2 < serviceBay.x - .3*bay.size[0]);
    const panes = objects.filter(o => o.id.startsWith("pane-") && o.position[2] === 3 && o.position[1] < 1);
    assert.ok(panes.length >= 5);
    for (const pane of panes) {
      assert.equal(pane.piece, "breakaway-glass");
      assert.ok(pane.size[1] >= 4);
      assert.ok(Math.abs(pane.position[0] + 6) - pane.size[0]/2 >= 1.59);
    }
    const hall = objects.find(o => o.id === "hall");
    for (const p of hall.parts) {
      const { position: [x,y,z], size: [w,h,d] } = partTransform(hall,p);
      if (y-h/2 < 2.1 && z+d/2 > -3 && z-d/2 < 4)
        assert.ok(Math.abs(x+6)-w/2 >= 1.45, "keep customer entrance clear");
    }
    const shell = objects.find(o => o.id === "rear-shell");
    if (plan.rear) {
      assert.equal(shell.model.asset,plan.rear);
      assert.ok(Math.abs(shell.size[2]-plan.rearDepth) < .001);
      assert.ok(Math.abs(shell.position[2]+shell.size[2]/2-(3-plan.depth)) < .001);
    } else assert.equal(shell, undefined);
    assert.equal(objects.filter(o=>o.id.startsWith("vault-")).length,plan.site === "friars" ? 12 : 0);
    const roof = objects.find(o => o.id === "roof-exhibit");
    assert.equal(roof?.vehicle?.asset, plan.site === "miramar" ? "ae86" : undefined);
  }
  assert.throws(()=>dealerBuilding("missing"),/dealership/);
});

test("every design can move between all four lots without touching the road, trial or saved document", () => {
  const before = JSON.stringify(area);
  const dealers = retailSites.filter(s => s.stock.length);
  for (const site of dealers) for (const plan of dealerPlans) {
    for (const service of [false,true]) {
      const car = site.stock.at(-1);
      const { addedPieces, center, bounds } = regionalPreview(area,site,5,-5,car,false,{ design:plan.site, service });
      const displays = addedPieces.filter(o=>o.id.includes("-display-"));
      assert.deepEqual(displays.map(o=>o.vehicle.asset), site.stock);
      const selected = displays.find(o=>o.vehicle.asset===car);
      const a=site.yaw*Math.PI/180, dx=selected.position[0]-center[0], dz=selected.position[2]-center[2];
      assert.ok(Math.abs(dx*Math.cos(a)-dz*Math.sin(a)-(service ? 14 : -16)) < .00001);
      assert.ok(Math.abs(dx*Math.sin(a)+dz*Math.cos(a)-(service ? -8 : -1)) < .00001);
      for (const item of addedPieces) {
        assert.ok(!item.name.includes("Trial gate"));
        const angle=item.yaw*Math.PI/180;
        for (const axis of [0,2]) {
          const radius=(Math.abs(Math.cos(angle))*item.size[axis]+Math.abs(Math.sin(angle))*item.size[2-axis])/2;
          assert.ok(item.position[axis]-radius >= bounds.min[axis]-.001 && item.position[axis]+radius <= bounds.max[axis]+.001, item.id);
        }
      }
      parseLayout({ ...area, objects: addedPieces }, area.map_id);
    }
    assert.throws(()=>regionalPreview(area,site,0,0,site.stock[0],true,{design:plan.site,service:true}),/separately/);
  }
  assert.equal(JSON.stringify(area),before);
});

test("service demo mirrors repair rates without writing an account or extending past full condition", () => {
  assert.deepEqual(repairSample(-1),repairSample(0));
  assert.deepEqual(repairSample(NaN),repairSample(0));
  assert.deepEqual(repairSample(2),{health:60,condition:64,cooling:6,finished:false});
  assert.deepEqual(repairSample(60),{health:100,condition:100,cooling:24,finished:true});
});
