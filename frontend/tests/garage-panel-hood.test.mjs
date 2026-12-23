import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { mountWorkshopPaint, panelSurface } from "../src/vehicles/cosmetics/panelFinish.ts";
import { hoodShells, hoodVents, whiteRally } from "../src/vehicles/cosmetics/hoodOptions.ts";
import { normalizeHeroAppearance, heroAppearanceForSave } from "../src/vehicles/cosmetics/heroLoadouts.ts";

for (const id of ["camaro","brz"]) {
  test(id+" swaps both hood components independently on the full model", async t=>{
    const raw=await readFile(new URL("../public"+vehicleModelUrl(id), import.meta.url));
    if (raw.toString("ascii",0,4)!=="glTF" && process.env.REQUIRE_GARAGE_GLB!=="1") return t.skip("Hydrate "+id);
    const {scene}=await loadVehicleGeometry(raw);
    const car=prepareVehicleVisual(scene,id);
    let hood;
    car.root.traverse(m=>{if (m.isMesh && panelSurface(m,id)==="hood") hood=m;});
    assert.ok(hood);
    const original=hood.geometry;
    original.computeBoundingBox();
    console.log(id,"hood bounds",original.boundingBox.min.toArray(),original.boundingBox.max.toArray());
    const parent=hood.parent;
    const workshop=mountWorkshopPaint(car.root,id);
    for (const hoodShell of Object.keys(hoodShells)) for (const vents of Object.keys(hoodVents)) {
      const style=normalizeHeroAppearance({...whiteRally,hoodShell,hoodVents:vents},id);
      const saved=heroAppearanceForSave(style,id);
      assert.deepEqual(normalizeHeroAppearance(saved,id),style);
      assert.equal(saved.hoodAccent,"#c51226");
      assert.equal(saved.trunkArt,"rally");
      await workshop.update(style);
      assert.equal(hood.parent,parent);
      const insert=hood.getObjectByName("Hood inserts");
      if (insert) {
        const p=insert.children[0].position;
        console.log(id,hoodShell,vents,"first insert",p.toArray());
        for (const row of insert.children) {
          assert.ok(original.boundingBox.clone().expandByScalar(.08).containsPoint(row.position));
          assert.ok(row.rotation.toArray().slice(0,3).every(Number.isFinite));
        }
      }
      assert.equal(insert?.children.length ?? 0, {factory:0,louvers:12,extractors:6}[vents],id+" "+hoodShell+" "+vents);
      assert.equal(hood.geometry===original,hoodShell==="factory");
      if (hoodShell!=="factory") {
        const y=hood.geometry.attributes.position, base=original.attributes.position;
        assert.ok(Array.from({length:y.count},(_,i)=>y.getY(i)-base.getY(i)).some(h=>h>.005));
      }
    }
    workshop.dispose();
    assert.equal(hood.geometry,original);
    assert.equal(hood.getObjectByName("Hood inserts"),undefined);
  });
}
