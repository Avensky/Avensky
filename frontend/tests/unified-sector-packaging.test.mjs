import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempDisposableSync,readFileSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {partitionWorldObjects,verifySectorPackage,inventoryInstalledMaps,buildUnifiedSectorPackage,restoreOriginalWorld,verifySavedSectorPackage}
  from "../../scripts/prepare-unified-world-sectors.mjs";

const object=(id,x,z,width=3,depth=3)=>({
  id,piece:"terrain-grid",name:id,position:[x,0,z],size:[width,.3,depth],
  yaw:0,locked:false,solid:true,parts:[],
});
test("sectors retain exact original objects and include neighboring water-coverage sectors",()=>{
  const objects=[object("road-a",4,4),object("road-b",540,4),object("water-long",510,10,1040,70)];
  const encoded=JSON.stringify(objects);
  const data=partitionWorldObjects(objects);
  assert.equal(data.object_count,3);
  assert.equal(data.sectors.length,2);
  assert.equal(verifySectorPackage(objects,data),true);
  assert.equal(JSON.stringify(objects),encoded,"never mutate stored layouts");
  const overlapping=data.coverage.find(s=>s.id==="s_1_0");
  assert.ok(overlapping?.load_sectors.includes("s_0_0"),"neighbor streams the large water surface");
  assert.ok(overlapping?.load_sectors.includes("s_1_0"));
  const two=partitionWorldObjects(objects);
  assert.deepEqual(data,two,"deterministic pack");
});
test("duplicate identifiers and ungrounded transforms cannot be silently merged",()=>{
  assert.throws(()=>partitionWorldObjects([object("same",2,2),object("same",6,6)]),/Duplicate/);
  assert.throws(()=>partitionWorldObjects([object("bad",NaN,0)]),/Invalid authored/);
  assert.throws(()=>partitionWorldObjects([object("bad",0,0,-1)]),/Invalid authored/);
});
test("unrelated source maps remain quarantined until their coordinate frames are verified",()=>{
  const list=inventoryInstalledMaps([{id:"binational_practice",name:"Region"},{id:"lake_aster",name:"Lake"}],
    id=>JSON.stringify({map_id:id,authored_layout:{objects:[object("a",0,0)]}}));
  assert.equal(list[0].alignment,"authoritative_regional_frame");
  assert.equal(list[1].alignment,"needs_verified_transform");
  assert.equal(list[1].migration_state,"archive_source_only");
  const missing=inventoryInstalledMaps([{id:"missing",name:"Unknown"}],()=>{const e=Error();e.code="ENOENT";throw e});
  assert.equal(missing[0].migration_state,"source_unavailable");
});
test("real installed regional world partitions without loss or unsafe claims",()=>{
  const doc=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json",import.meta.url),"utf8"));
  const parts=partitionWorldObjects(doc.authored_layout.objects);
  assert.equal(verifySectorPackage(doc.authored_layout.objects,parts),true);
  assert.ok(parts.object_count>=1000);
  assert.ok(parts.sectors.length>1);
  const manifest=buildUnifiedSectorPackage({check:true});
  assert.equal(manifest.runtime_ready,false);
  assert.equal(manifest.source_object_count,parts.object_count);
  assert.equal(manifest.world_map,"binational_practice");
  assert.ok(manifest.queued_map_ids.includes("lake_aster"));
  assert.ok(manifest.queued_map_ids.includes("mini_san_diego"));
  const restored=restoreOriginalWorld(manifest,parts.sectors);
  assert.deepEqual(restored,doc,"round trip preserves sky, spawns, groups, order and authored geometry");
});
test("a rotated deck reaches neighbouring sectors along its world-space axis",()=>{
  const deck={...object("deck",480,200,4,180),yaw:90};
  const data=partitionWorldObjects([deck]);
  assert.ok(data.coverage.find(c=>c.id==="s_1_0")?.load_sectors.includes("s_0_0"));
  assert.throws(()=>partitionWorldObjects([{...deck,yaw:Infinity}]),/yaw/);
  assert.throws(()=>partitionWorldObjects([object("overflow",1e30,0)]),/coverage/);
  assert.match(buildUnifiedSectorPackage({check:true}).source_map_sha256,/^[a-f0-9]{64}$/);
});

test("the neighboring sector must request an overlapping bridge from its real owner",()=>{
  const source=[object("bridge",500,100,160,12),object("pier",540,100,20,15)];
  const data=partitionWorldObjects(source);
  const row=data.coverage.find(c=>c.id==="s_1_0");
  assert.deepEqual(row.load_sectors,["s_0_0","s_1_0"]);
  row.load_sectors.shift();
  assert.throws(()=>verifySectorPackage(source,data),/coverage/);
  row.load_sectors.unshift("s_0_0");
  const [a,b]=data.sectors;
  [a.objects,b.objects]=[b.objects,a.objects];
  assert.throws(()=>verifySectorPackage(source,data),/ownership/);
});

test("a repeated restore ID cannot conceal a lost object with an unchanged count",()=>{
  const source=[object("bridge",500,100),object("pier",540,100)];
  const data=partitionWorldObjects(source);
  const manifest={source_object_count:2,original_object_order:["bridge","bridge"]};
  assert.throws(()=>restoreOriginalWorld(manifest,data.sectors),/duplicate original object order/);
});

test("read back the regional export and reject missing dependencies, wrong sectors and modified geometry",t=>{
  const temp=mkdtempDisposableSync(join(tmpdir(),"avensky-sector-check-"));
  t.after(()=>temp.remove());
  const manifest=buildUnifiedSectorPackage({out:temp.path});
  const verify=()=>verifySavedSectorPackage(temp.path);
  assert.deepEqual(verify(),manifest);
  const write=(file,data)=>writeFileSync(join(temp.path,file),JSON.stringify(data));
  const [a,b]=manifest.sectors;
  const left=JSON.parse(readFileSync(join(temp.path,a.file),"utf8"));
  const right=JSON.parse(readFileSync(join(temp.path,b.file),"utf8"));
  write(a.file,{...left,map_id:"harbor_loop"});
  assert.throws(verify,/identity/);
  write(a.file,{...left,objects:[{...left.objects[0],yaw:77.25},...left.objects.slice(1)]});
  assert.throws(verify,/Restored world differs/);
  [left.objects[0],right.objects[0]]=[right.objects[0],left.objects[0]];
  write(a.file,left);
  write(b.file,right);
  assert.throws(verify,/ownership/);
  write("manifest.json",{...manifest,coverage:manifest.coverage.slice(1)});
  assert.throws(verify,/Stored manifest/);
});

test("Harbor Loop loads neighboring owners outbound through the village and back through the park",t=>{
  const source=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json",import.meta.url)));
  const temp=mkdtempDisposableSync(join(tmpdir(),"avensky-harbor-"));
  t.after(()=>temp.remove());
  buildUnifiedSectorPackage({out:temp.path});
  const read=file=>JSON.parse(readFileSync(join(temp.path,file),"utf8"));
  const {sectors,coverage,cell_m,world_map}=read("manifest.json");
  assert.equal(world_map,source.map_id);
  const files=new Map(sectors.map(s=>[s.id,s.file]));
  const cells=new Map(coverage.map(c=>[c.id,c.load_sectors]));
  const resident=new Map();
  function load(cell){
    const required=new Set(cells.get(cell));
    for(const key of resident.keys()) if(!required.has(key)) resident.delete(key);
    for(const key of required){
      if(resident.has(key)) continue;
      const sector=read(files.get(key));
      assert.equal(sector.map_id,world_map);
      assert.equal(sector.id,key);
      resident.set(key,sector.objects);
    }
    return [...resident.values()].flat();
  }
  const bridge=["bay-bridge-0","bay-bridge-1"];
  const strand=Array.from({length:5},(_,i)=>"bay-strand-"+i);
  const outbound=[...bridge,"bay-village-0",...strand];
  const alternate=[...bridge,"bay-park-0","bay-orange-0","bay-shops-0",...strand];
  // Decode the installed two-column decks independently of the sector bounds.
  // At a join the receiving cell must be able to request both deck owners.
  let previous,initial;
  const visited=new Set();
  for(const [route,back] of [[outbound,false],[alternate.reverse(),true]]){
    for(const id of route){
      const deck=source.authored_layout.objects.find(o=>o.id===id);
      assert.ok(deck?.solid && deck.yaw===0 && deck.terrain.columns===2,id);
      const points=deck.terrain.points;
      for(let offset=0;offset<points.length;offset+=2){
        const i=back?points.length-2-offset:offset;
        const center=deck.position.map((v,k)=>v+deck.size[k]*(points[i][k]+points[i+1][k])/2);
        const cell="s_"+Math.floor(center[0]/cell_m)+"_"+Math.floor(center[2]/cell_m);
        visited.add(cell);
        const loaded=load(cell);
        initial??=new Set(resident.keys());
        assert.equal(loaded.filter(o=>o.id===id).length,1,id+" in "+cell);
        if(offset===0 && previous){
          assert.ok(Math.hypot(...center.map((v,k)=>v-previous.center[k]))<.01,id);
          assert.ok(loaded.some(o=>o.id===previous.id),previous.id+" into "+cell);
        }
        previous={id,center};
      }
    }
  }
  assert.ok(visited.size>1);
  assert.deepEqual(new Set(resident.keys()),initial);
});
