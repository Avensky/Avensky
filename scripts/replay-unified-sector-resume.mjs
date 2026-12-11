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
assert.equal(lines.length,2,"expected two AVENSKY_SECTOR_RESUME_TRACE parking restarts");
const traces=lines.map(line=>JSON.parse(line.slice(prefix.length)));
const [first,second]=traces;
assert.equal(first.worldId,second.worldId);
assert.equal(first.fallback,second.fallback);
assert.notEqual(first.bay,second.bay);
assert.equal(second.checkpoint.revision,first.checkpoint.revision+1);
const objects=source.authored_layout.objects;

function replay({checkpoint,bay,worldId,fallback,mapId,sourceSha256,order},directory,manifest) {
  const marker=objects.find(o=>o.id===bay && o.piece==="parking-bay");
  assert.ok(marker,"reservation must refer to an installed parking bay");
  assert.equal(checkpoint.kind,"parking");
  assert.equal(mapId,source.map_id);
  assert.ok(Number.isSafeInteger(fallback) && fallback>0 && fallback!==worldId);
  assert.equal(sourceSha256,manifest.source_map_sha256,"server and export source digests differ");
  const binding={worldId,mapId,sourceSha256,bayId:bay};
  const reader=openSectorReader(directory);
  assert.throws(()=>reader.resume(checkpoint,{...binding,worldId:fallback}),/checkpoint/);
  const other=bay===first.bay ? second : first;
  assert.throws(()=>reader.resume(other.checkpoint,binding),/parking/);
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
  return {cell:window.cell,bay,revision:checkpoint.revision,owners:window.owners.length,
    localLand:local.length,returnedLand:order.length};
}

const temp=mkdtempDisposableSync(join(tmpdir(),"avensky-sector-restart-"));
try {
  const manifest=buildUnifiedSectorPackage({out:temp.path});
  const results=traces.map(t=>replay(t,temp.path,manifest));
  assert.notEqual(results[0].cell,results[1].cell,"expected a cross-cell reservation change");
  console.log(results);
} finally {
  temp.remove();
}
