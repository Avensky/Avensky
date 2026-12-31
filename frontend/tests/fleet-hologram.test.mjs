import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {Box3,Vector3} from 'three';
import {stagingTestVehicles} from '../src/vehicles/stagingTestVehicles.ts';
import {fleetMiniature} from '../src/game/preview/fleetMiniature.ts';
import {needsProjection,projectShowroomModel} from '../src/game/preview/showroomProjection.ts';
import {disposeVehicleAsset} from '../src/game/preview/disposeVehicleAsset.ts';


test('every fleet entry has public art or an explicit private-art fallback and a dimensionally fitted preview',()=>{
  const folder = new URL('../public/images/fleet/',import.meta.url);
  const portraits = readdirSync(folder).map(name => name.replace(/\.webp$/, ''));
  const privateArt = new Set(['stage-silverado-ambulance']);
  assert.equal(portraits.length,48);
  assert.deepEqual([...portraits].sort(),stagingTestVehicles.filter(v=>!privateArt.has(v.id)).map(v=>v.id).sort());
  assert.ok(stagingTestVehicles.some(v=>privateArt.has(v.id)));
  for (const vehicle of stagingTestVehicles) {
    // The EMS card uses its neutral illustration until its authenticated
    // garage render is ready; do not require a private-model image in Git.
    if (!privateArt.has(vehicle.id)) {
      const data = readFileSync(new URL(vehicle.id+'.webp',folder));
      assert.equal(data.toString('ascii',8,12),'WEBP');
    }
    const model=fleetMiniature(vehicle);
    const size=new Box3().setFromObject(model).getSize(new Vector3()).toArray();
    size.forEach((n,i)=>assert.ok(n>0 && Math.abs(n-vehicle.dimensions[i])<.0001,vehicle.id));
    const parts=model.children[0].children;
    assert.equal(parts.length,1,vehicle.id);
    assert.ok(parts[0].geometry.hasAttribute("color"));
    const materials=parts.map(mesh=>mesh.material);
    const originalKey=materials[0].customProgramCacheKey();
    const release=projectShowroomModel(model);
    assert.equal(parts[0].material, materials[0]);
    assert.equal(parts[0].material.vertexColors,true);
    assert.equal(parts[0].material.transparent,false);
    assert.notEqual(parts[0].material.customProgramCacheKey(),originalKey);
    release();
    assert.equal(parts[0].material.customProgramCacheKey(),originalKey);
    parts.forEach((part,i)=>assert.equal(part.material,materials[i]));
    disposeVehicleAsset(model);
  }
  assert.ok(needsProjection([36,12,40]));
  assert.ok(needsProjection([3,10,5]));
  assert.equal(needsProjection([2,1.6,4.5]),false);
});
