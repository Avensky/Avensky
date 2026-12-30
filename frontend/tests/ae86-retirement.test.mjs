import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";
import catalog from "../scripts/pending-fleet.json" with { type:"json" };
import donors from "../scripts/staging-ae86-parts.json" with { type:"json" };

test("the AE86 hero replaces the three trial listings and old vehicle IDs still resolve", async () => {
  const ids = ["review-trueno-ae86-1985", "review-trueno-ae86-project-d", "review-trueno-ae86-pandem-v1"];
  const paths = Object.fromEntries([...catalog.filter(row => ids.includes(row.id)), ...donors].map(row => [row.url, true]));
  paths["/models/vehicles/land/sports-cars/ae86/model.glb"] = true;
  const server = await createServer({ appType:"custom", logLevel:"error", cacheDir:"node_modules/.vite-ae86-retirement",
    define:{ __STAGING_ASSET_RELEASE__:JSON.stringify({ id:"fixture", paths }) },
    optimizeDeps:{ noDiscovery:true, include:[] }, server:{ middlewareMode:true, hmr:false, ws:false, watch:null } });
  try {
    const load = path => server.ssrLoadModule("/src/" + path);
    const { entries, vehicleEntry, workshopBuilds, hasFleetTrial } = await load("game/heroes/workshopCatalog.ts");
    const { availableFleet, showFleetChoice } = await load("game/social/stagingFleet.ts");
    const { stagingTestVehicle } = await load("vehicles/stagingTestVehicles.ts");
    const { ae86ReviewStyle } = await load("vehicles/ae86Installed.ts");
    const { workshopResults } = await load("game/heroes/workshopGroups.ts");
    assert.deepEqual(ae86ReviewStyle(ids[0]), {body:"#551111", ae86_parts:{}});
    assert.deepEqual(ae86ReviewStyle(ids[1]), {body:"#e7e6df", ae86_parts:{hood:"mesa",fogs:"mesa"}});
    assert.deepEqual(ae86ReviewStyle(ids[2]), {body:"#cfcfcf", ae86_parts:{arches:"pandem",skirts:"pandem",wing:"pandem"}});
    assert.equal(Object.keys(ae86ReviewStyle("ae86-mixed").ae86_parts).length, 5);
    assert.equal(ae86ReviewStyle("review-gr86-zn8-pandem-v1"), undefined);
    for (const query of ["Trueno", "Trueno 1985", "Pandem V1", "Project D", "Mesa 86"]) {
      const { results } = workshopResults(entries, "all", {query, group:"",mode:"Class",access:"",anchor:0});
      assert.ok(results.some(row => row.id === "ae86"), query);
    }
    assert.equal(vehicleEntry("ae86")?.hero?.vehicle, "ae86");
    assert.deepEqual(workshopBuilds("ae86").map(row => row.id), ["ae86"]);
    for (const id of ids) {
      assert.equal(showFleetChoice(id), false, "fleet selection still exposes " + id);
      assert.equal(entries.some(row => row.id === id), false, "workshop still exposes " + id);
      assert.equal(showFleetChoice(id,id), false);
      assert.equal(hasFleetTrial(id), false);
      assert.equal(vehicleEntry(id)?.hero?.vehicle, "ae86");
      assert.equal(availableFleet().some(row => row.id === id), false);
      assert.equal(stagingTestVehicle(id).id, id, "missing legacy source " + id);
    }
  } finally {
    await server.close();
  }
});
