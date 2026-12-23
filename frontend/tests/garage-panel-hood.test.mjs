import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { mountWorkshopPaint, panelSurface } from "../src/vehicles/cosmetics/panelFinish.ts";
import { panelFit } from "../src/vehicles/cosmetics/fleetPanelFits.ts";
import { hoodModels, hoodShells, hoodVents, whiteRally } from "../src/vehicles/cosmetics/hoodOptions.ts";
import { normalizeHeroAppearance, heroAppearanceForSave } from "../src/vehicles/cosmetics/heroLoadouts.ts";

for (const id of hoodModels) {
  test(id+" swaps both hood components independently on the full model", async t=>{
    const raw=await readFile(new URL("../public"+vehicleModelUrl(id), import.meta.url));
    if (raw.toString("ascii",0,4)!=="glTF" && process.env.REQUIRE_GARAGE_GLB!=="1") return t.skip("Hydrate "+id);
    const {scene}=await loadVehicleGeometry(raw);
    const car=prepareVehicleVisual(scene,id);
    let hood;
    car.root.traverse(m=>{if (m.isMesh && ["hood","both"].includes(panelSurface(m,id))) hood=m;});
    assert.ok(hood);
    const original=hood.geometry;
    original.computeBoundingBox();
    const mask=panelFit(id).surfaces.find(s=>s.mesh===hood.name && s.hood).hood;
    const belongs=i=>mask===true || mask.some(([lo,hi])=>i>=lo && i<=hi);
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
        insert.updateMatrix();
        for (const row of insert.children) {
          assert.ok(original.boundingBox.clone().expandByScalar(.08).containsPoint(row.position.clone().applyMatrix4(insert.matrix)));
          assert.ok(row.rotation.toArray().slice(0,3).every(Number.isFinite));
        }
      }
      assert.equal(insert?.children.length ?? 0, {factory:0,louvers:12,extractors:6}[vents],id+" "+hoodShell+" "+vents);
      assert.equal(hood.geometry===original,hoodShell==="factory");
      if (hoodShell!=="factory") {
        const pos=hood.geometry.attributes.position, base=original.attributes.position;
        let lift=0;
        for (let i=0;i<pos.count;i++) {
          const dy=id==="supra" ? base.getZ(i)-pos.getZ(i) : pos.getY(i)-base.getY(i);
          if (!belongs(i)) {
            assert.equal(dy,0);
            for (const axis of ["getX","getY","getZ"]) {
              assert.equal(hood.geometry.attributes.normal[axis](i),original.attributes.normal[axis](i));
            }
          }
          lift=Math.max(lift,dy);
        }
        assert.ok(lift>.005 && lift<.066,id+" "+hoodShell+" lift "+lift);
      }
    }
    workshop.dispose();
    assert.equal(hood.geometry,original);
    assert.equal(hood.getObjectByName("Hood inserts"),undefined);
  });
}
