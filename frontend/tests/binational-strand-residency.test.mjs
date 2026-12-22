import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {StrandQueue, strandBatch} from "../src/worldBuilder/document/strandWindow.ts";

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
