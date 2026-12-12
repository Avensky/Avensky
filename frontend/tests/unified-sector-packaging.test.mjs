import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempDisposableSync,readFileSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {partitionWorldObjects,verifySectorPackage,inventoryInstalledMaps,buildUnifiedSectorPackage,restoreOriginalWorld,verifySavedSectorPackage,openSectorReader}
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
  const {cell_m,world_map}=buildUnifiedSectorPackage({out:temp.path});
  assert.equal(world_map,source.map_id);
  const reader=openSectorReader(temp.path);
  let window;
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
        if(window?.cell!==cell) window=reader.load(cell);
        const loaded=window.objects;
        initial??=window;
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
  assert.deepEqual(window,initial);
});

test("a failed Strand handoff preserves the village and another reader's return",t=>{
  const temp=mkdtempDisposableSync(join(tmpdir(),"avensky-strand-"));
  t.after(()=>temp.remove());
  const manifest=buildUnifiedSectorPackage({out:temp.path});
  const a=openSectorReader(temp.path), b=openSectorReader(temp.path);
  const village=a.load("s_-1_0"), strand=b.load("s_-1_1");
  const order=new Map(manifest.original_object_order.map((id,i)=>[id,i]));
  for(const window of [village,strand]){
    const indices=window.objects.map(o=>order.get(o.id));
    assert.ok(indices.every((index,i)=>Number.isInteger(index) && (!i || index>indices[i-1])));
    assert.deepEqual(window.owners,manifest.coverage.find(c=>c.id===window.cell).load_sectors);
  }
  assert.equal(village.world_map,strand.world_map);
  assert.equal(village.source_map_sha256,manifest.source_map_sha256);
  assert.ok(village.objects.some(o=>o.id==="bay-village-0"));
  assert.ok(strand.objects.some(o=>o.id==="bay-strand-0"));
  const fresh=strand.owners.filter(id=>!village.owners.includes(id));
  assert.ok(fresh.length>=2);
  const file=id=>join(temp.path,manifest.sectors.find(e=>e.id===id).file);
  const first=file(fresh[0]), last=file(fresh.at(-1));
  const savedFirst=readFileSync(first), savedLast=readFileSync(last);
  writeFileSync(last,"{");
  const cold=openSectorReader(temp.path);
  assert.equal(cold.snapshot(),null);
  assert.throws(()=>cold.load(strand.cell),SyntaxError);
  assert.equal(cold.snapshot(),null);
  assert.deepEqual(cold.load(village.cell),village);
  assert.throws(()=>a.load(strand.cell),SyntaxError);
  assert.deepEqual(a.snapshot(),village);
  assert.deepEqual(b.snapshot(),strand);
  // A partial attempt must not cache the first owner. Corrupt that file
  // after repairing the last and ensure the retry really reads it again.
  writeFileSync(last,savedLast);
  const damaged=JSON.parse(savedFirst);
  damaged.objects[0].position[1]+=1;
  writeFileSync(first,JSON.stringify(damaged));
  assert.throws(()=>a.load(strand.cell),/Restored world differs/);
  assert.throws(()=>a.load("s_unknown"),/No sector coverage/);
  assert.deepEqual(a.snapshot(),village);
  assert.deepEqual(b.load(village.cell),village);
  writeFileSync(first,savedFirst);
  const restored=a.load(strand.cell);
  assert.deepEqual(restored,strand);
  restored.objects[0].position[0]+=1;
  restored.owners.length=0;
  assert.deepEqual(a.snapshot(),strand);
  assert.deepEqual(a.load(village.cell),village);
  assert.deepEqual(openSectorReader(temp.path).load(strand.cell),strand);
});

test("a cold resume binds a saved spot to its room and exact archive before loading",t=>{
  const temp=mkdtempDisposableSync(join(tmpdir(),"avensky-resume-"));
  t.after(()=>temp.remove());
  const manifest=buildUnifiedSectorPackage({out:temp.path});
  const binding={worldId:7,mapId:manifest.world_map,sourceSha256:manifest.source_map_sha256};
  // Synthetic saved coordinates straddle zero and the 512 m cell boundary.
  // This only chooses a window. It does not authorize a vehicle spawn.
  const saved={world_id:7,world_map:manifest.world_map,district_id:"harbor",
    kind:"street",position:[-.1,1,512],garage_id:null,yaw:0,revision:42};
  const before=structuredClone(saved);
  const reader=openSectorReader(temp.path);
  const expected=reader.load("s_-1_1");
  reader.load("s_0_0");
  const cold=openSectorReader(temp.path);
  assert.throws(()=>cold.resume(saved,{...binding,worldId:8}),/checkpoint/);
  assert.throws(()=>cold.resume(saved,{...binding,sourceSha256:"0".repeat(64)}),/archive/);
  assert.throws(()=>cold.resume({...saved,world_map:"harbor_loop"},{...binding,mapId:"harbor_loop"}),/archive/);
  assert.equal(cold.snapshot(),null);
  assert.deepEqual(cold.resume(saved,binding),expected);
  assert.deepEqual(saved,before);
  assert.throws(()=>cold.resume({...saved,revision:-1},binding),/checkpoint/);
  assert.throws(()=>cold.resume({...saved,position:[999999,0,999999]},binding),/coverage/);
  assert.deepEqual(cold.snapshot(),expected);
  assert.deepEqual(reader.snapshot(),reader.load("s_0_0"));
});

test("a replacement parking claim cannot load the old career window after reconnect",t=>{
  const temp=mkdtempDisposableSync(join(tmpdir(),"avensky-claim-"));
  t.after(()=>temp.remove());
  const manifest=buildUnifiedSectorPackage({out:temp.path});
  const source=JSON.parse(readFileSync(new URL(
    "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json",import.meta.url),"utf8"));
  const bays=source.authored_layout.objects.filter(o=>o.piece==="parking-bay");
  const mid=bays.find(o=>o.id.startsWith("curb-park-bin-mid-city-"));
  const palm=bays.find(o=>o.id.startsWith("curb-park-bin-ib-palm-"));
  const binding={worldId:7,mapId:manifest.world_map,sourceSha256:manifest.source_map_sha256};
  // Synthetic records. Y is deliberately not vehicle spawn evidence.
  const saved=bay=>({world_id:7,world_map:binding.mapId,district_id:"world",kind:"parking",
    position:bay.position.map(Math.fround),yaw:Math.fround(Math.atan2(
      Math.sin(bay.yaw*Math.PI/180),Math.cos(bay.yaw*Math.PI/180))),garage_id:null,revision:1});
  const a=openSectorReader(temp.path), b=openSectorReader(temp.path);
  const old=saved(mid), current=saved(palm);
  const first=a.resume(old,{...binding,bayId:mid.id});
  const other=b.resume(current,{...binding,bayId:palm.id});
  assert.notEqual(first.cell,other.cell);
  for(const bayId of [undefined,null,"missing",first.objects.find(o=>o.piece!=="parking-bay").id,
      bays[1].id,palm.id]){
    assert.throws(()=>a.resume(old,{...binding,bayId}),/parking/);
    assert.deepEqual(a.snapshot(),first);
  }
  const cold=openSectorReader(temp.path);
  const claim={...binding,bayId:palm.id};
  for(const stale of [old,{...current,yaw:current.yaw+Math.PI},
      {...current,position:[current.position[0]+.01,...current.position.slice(1)]}]) {
    assert.throws(()=>cold.resume(stale,claim),/parking/);
    assert.equal(cold.snapshot(),null);
  }
  assert.deepEqual(cold.resume(current,claim),other);
  assert.deepEqual(a.resume(current,claim),other);
  assert.deepEqual(b.snapshot(),other);
  for(const bay of bays) {
    const window=a.resume(saved(bay),{...binding,bayId:bay.id});
    assert.deepEqual(window.objects.find(o=>o.id===bay.id),bay);
  }
});
