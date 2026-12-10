// Replay only the disposable parking test's checkpoint and terrain IDs.
// No client position, save database or running server is required here.
import assert from "node:assert/strict";
import {mkdtempDisposableSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {buildUnifiedSectorPackage,openSectorReader} from "./prepare-unified-world-sectors.mjs";
import source from "../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};

const prefix="SECTOR_RESUME ";
const lines=readFileSync(0,"utf8").split("\n").filter(line=>line.startsWith(prefix));
assert.equal(lines.length,1,"expected one AVENSKY_SECTOR_RESUME_TRACE parking restart");
const {checkpoint,bay,worldId,fallback,mapId,sourceSha256,order}=JSON.parse(lines[0].slice(prefix.length));
const objects=source.authored_layout.objects;
const marker=objects.find(o=>o.id===bay && o.piece==="parking-bay");
assert.ok(marker,"reservation must refer to an installed parking bay");
assert.equal(checkpoint.kind,"parking");
assert.equal(mapId,source.map_id);
assert.ok(Number.isSafeInteger(fallback) && fallback>0 && fallback!==worldId);

const temp=mkdtempDisposableSync(join(tmpdir(),"avensky-sector-restart-"));
try {
  const manifest=buildUnifiedSectorPackage({out:temp.path});
  assert.equal(sourceSha256,manifest.source_map_sha256,"server and export source digests differ");
  const binding={worldId,mapId,sourceSha256};
  const reader=openSectorReader(temp.path);
  assert.throws(()=>reader.resume(checkpoint,{...binding,worldId:fallback}),/checkpoint/);
  assert.equal(reader.snapshot(),null);
  const window=reader.resume(checkpoint,binding);
  const [x,,z]=marker.position;
  const cell=n=>Math.floor(n/manifest.cell_m);
  assert.equal(window.cell,"s_"+cell(x)+"_"+cell(z));
  assert.deepEqual(window.objects.find(o=>o.id===bay),marker);
  assert.ok(Math.hypot(checkpoint.position[0]-x,checkpoint.position[2]-z)<.1);

  // The server streams a nine-cell radius of land. The offline reader loads
  // complete owner files for one cell, including non-terrain objects.
  // Compare footprints in authored order rather than equating the two sets.
  const land=objects.filter(o=>o.piece==="terrain-grid" && o.id.startsWith("binational-land-") && o.terrain);
  const around=radius=>land.filter(o=>[0,2].every(axis=>{
    const center=cell(marker.position[axis]);
    const half=o.size[axis]/2;
    return cell(o.position[axis]-half)<=center+radius && cell(o.position[axis]+half)>=center-radius;
  })).map(o=>o.id);
  const local=around(0), localIds=new Set(local);
  assert.ok(local.length>0);
  assert.deepEqual(window.objects.filter(o=>localIds.has(o.id)).map(o=>o.id),local);
  assert.deepEqual(order,around(9),"server return window does not match the reserved bay");
  console.log({cell:window.cell,bay,owners:window.owners.length,localLand:local.length,returnedLand:order.length});
} finally {
  temp.remove();
}
