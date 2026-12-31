import {test} from "node:test";
import assert from "node:assert/strict";
import {StrandQueue, strandTerrain} from "../src/worldBuilder/document/strandWindow.ts";
import {createHash} from "node:crypto";

test("Strand rejects invalid terrain bytes, grid keys and stale transactions",async()=>{
  const id="E487260-N3609330";
  assert.throws(()=>strandTerrain(id,new Uint8Array(1763)));
  assert.throws(()=>strandTerrain(id,new Uint8Array(1764)));
  assert.throws(()=>strandTerrain("E487261-N3609330",new Uint8Array(1764)));
  const bytes=new Uint8Array(1764);
  const hash=createHash("sha256").update(bytes).digest("hex");
  const plan=new Map([[id,hash]]);
  const q=new StrandQueue();
  let count=0;
  const publish=()=>{ count++ };
  assert.equal(await q.load(plan,async()=>new Uint8Array(1765),publish),false);
  assert.equal(await q.load(plan,async()=>bytes.slice().fill(1),publish),false);
  const old=q.load(plan,async()=>bytes,publish);
  q.cancel();
  assert.equal(await old,false);
  assert.equal(count,0);
});
