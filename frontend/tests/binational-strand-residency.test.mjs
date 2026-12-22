import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {openStrandTrial, StrandQueue, StrandTrial, strandBatch} from "../src/worldBuilder/document/strandWindow.ts";

const id="E487260-N3609330";
const sha=b=>createHash("sha256").update(b).digest("hex");

test("Strand transport publishes the exact owned bytes even after buffer reuse",async()=>{
  const bytes=new Uint8Array(1764);
  const expected=sha(bytes);
  let published;
  const ok=await new StrandQueue().load(new Map([[id,expected]]),async()=>bytes,
    batch=>{published=batch.get(id)});
  assert.equal(ok,true);
  bytes.fill(255);
  assert.equal(sha(published),expected);
  assert.throws(()=>strandBatch(new Map([[id,published]])),/height/);
});

test("Strand rejects mismatched border or diagonal samples before publishing meshes",async()=>{
  // Use measured values strictly as byte sentinels for the decoder, never
  // as an elevation source or a claim about the locations in these keys.
  const map=JSON.parse(readFileSync(new URL("../public/terrain-tests/silver-strand-1to1-test.json",import.meta.url),"utf8"));
  const grid=map.authored_layout.objects[0];
  const sample=i=>grid.position[1]+grid.size[1]*grid.terrain.points[i][1]+map.metadata.terrain_test.gameZeroNavd88;
  const a=new Uint8Array(1764), b=new Uint8Array(1764);
  const write=(bytes,i,h)=>new DataView(bytes.buffer).setFloat32(i*4,h,true);
  for(let i=0;i<441;i++) write(a,i,sample(i));
  for(const [other,offset] of [["E487270-N3609330",20],["E487260-N3609320",420],["E487270-N3609320",440]]){
    b.set(a);
    for(let j=0;j<=20;j++) for(let i=0;i<=20;i++){
      if((offset===20 && i===0)||(offset===420 && j===0)||(offset===440 && i+j===0))
        write(b,21*j+i,sample(offset+21*j+i));
    }
    const plan=new Map([[id,a],[other,b]]);
    assert.equal(strandBatch(plan).length,2);
    write(b,0,sample(offset)+0.001);
    assert.throws(()=>strandBatch(plan),/seam mismatch/);
    const manifest=new Map([[id,sha(a)],[other,sha(b)]]);
    const queue=new StrandQueue();
    let calls=0;
    const load=()=>queue.loadTerrain(manifest,async key=>plan.get(key),()=>{calls++});
    assert.equal(await load(),false);
    assert.equal(calls,0);
    write(b,0,sample(offset));
    manifest.set(other,sha(b));
    assert.equal(await load(),true);
    assert.equal(calls,1);
  }
  assert.throws(()=>strandBatch(new Map()),/residency/);
});

test("Trial renderer sees only committed, immutable batches and clears on disconnect",async()=>{
  const map=JSON.parse(readFileSync(new URL("../public/terrain-tests/silver-strand-1to1-test.json",import.meta.url),"utf8"));
  const grid=map.authored_layout.objects[0];
  // Measured byte sentinel for transport only, never a published terrain tile.
  const bytes=new Uint8Array(1764);
  for(let i=0;i<441;i++) new DataView(bytes.buffer).setFloat32(i*4,
    grid.position[1]+grid.size[1]*grid.terrain.points[i][1]+map.metadata.terrain_test.gameZeroNavd88,true);
  const rev=sha(bytes), second="E487290-N3609330";
  const queue=new StrandQueue();
  const trial=new StrandTrial(rev,new Map([[id,rev],[second,rev]]),queue);
  const changes=[];
  const unsubscribe=trial.subscribe(()=>changes.push(trial.snapshot()?.epoch??null));
  const first=await trial.prepare(rev,1,[id],async()=>bytes);
  assert.equal(trial.snapshot(),null);
  assert.throws(()=>first.objects.pop(),TypeError);
  assert.throws(()=>first.keys.push(second),TypeError);
  assert.throws(()=>{first.objects[0].terrain.points[0][1]=0},TypeError);
  assert.equal(trial.commit(rev,2),false);
  assert.equal(trial.commit(rev,1),true);
  assert.equal(trial.snapshot(),first);
  assert.equal(await trial.prepare(rev,2,[id,second],async()=>new Uint8Array(1)),undefined);
  assert.equal(trial.commit(rev,2),false);
  assert.equal(trial.snapshot(),first);
  const next=await trial.prepare(rev,3,[id,second],async k=>{assert.equal(k,second);return bytes});
  assert.equal(next.objects[0],first.objects[0]);
  assert.equal(trial.snapshot(),first);
  assert.equal(trial.commit(rev,3),true);
  assert.equal(trial.snapshot(),next);
  trial.close();
  trial.close();
  unsubscribe();
  assert.deepEqual(changes,[1,3,null]);
  assert.equal(trial.snapshot(),null);
  assert.equal(trial.commit(rev,3),false);
});

test("Private Strand trial rejects truncated and unrecognized catalogs",async()=>{
  const queue=new StrandQueue();
  await assert.rejects(openStrandTrial(new Uint8Array(111910),queue),/length/);
  await assert.rejects(openStrandTrial(new Uint8Array(111911),queue),/unrecognized/);
});

test("Strand visual review never infers marine coverage from missing inputs",async()=>{
  const {openStrandMarineReview,strandVisualWaterNAVD88}=await import("../src/worldBuilder/document/strandMarine.ts");
  assert.equal(strandVisualWaterNAVD88,0.75);
  await assert.rejects(openStrandMarineReview(new Uint8Array(),new Uint8Array()),/size/);
  await assert.rejects(openStrandMarineReview(new Uint8Array(111911),new Uint8Array(65537)),/size/);
  await assert.rejects(openStrandMarineReview(new Uint8Array(111911),new Uint8Array()),/source/);
});
