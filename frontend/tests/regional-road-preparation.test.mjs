import assert from "node:assert/strict";
import test from "node:test";
import { Worker } from "node:worker_threads";
import { roadProcessor } from "../src/world/regionalRoadProcessor.ts";
import { packRoad, prepareRoad } from "../src/world/regionalRoadPreparation.ts";

function encode(paint = false) {
  const data = new ArrayBuffer(8 + (paint ? 24 + 72 : 16 + 144));
  new Uint8Array(data,0,8).set(new TextEncoder().encode(paint ? "AVMARK01" : "AVSURF01"));
  const view = new DataView(data);
  let at = 8;
  function strip(width, y) {
    view.setUint32(at,4,true);
    view.setUint32(at+4,2,true);
    new Float32Array(data,at+8,12).set([-width,y,0,-width,y,60,width,y,60,width,y,0]);
    new Uint32Array(data,at+56,6).set([0,1,2,0,2,3]);
    at += 80;
  }
  if (paint) { at += 8; strip(.1,.035); }
  else { strip(3,.15); strip(4,0); }
  return data;
}

// Exercise the real module in a separate thread with the browser message API.
test("prepared layers and normals survive transfer and leave the source bytes intact", async t => {
  const entry = new URL("../src/world/regionalPavement.worker.ts", import.meta.url).href;
  const shim = `
    import { parentPort } from "node:worker_threads";
    globalThis.self = {
      addEventListener(type, fn) { parentPort.on(type, data => fn({ data })); },
      postMessage(message, options) { parentPort.postMessage(message, options?.transfer); }
    };
    await import(${JSON.stringify(entry)});
  `;
  const worker = new Worker(new URL("data:text/javascript," + encodeURIComponent(shim)));
  const ac = new AbortController();
  t.after(() => ac.abort());
  const prepare = roadProcessor(ac.signal, () => worker);
  let replies = 0;
  worker.on("message", data => { replies++; worker.onmessage({ data }); });
  const data = encode(), paint = encode(true), pristine = data.slice(0);
  const [estimated, authored] = await Promise.all([prepare(data),prepare(data,paint)]);
  assert.equal(replies,2);
  assert.deepEqual(data,pristine);
  assert.deepEqual(estimated.map(p => p.layer),[1,2,3,4]);
  assert.deepEqual(authored.map(p => p.layer),[1,2,3]);
  assert.ok(estimated[0].geometry.getAttribute("position").getY(0) < -.05);
  assert.deepEqual(packRoad(estimated),packRoad(prepareRoad({id:1,surface:pristine.slice(0)})));
  assert.deepEqual(packRoad(authored),packRoad(prepareRoad({id:2,surface:pristine.slice(0),paint})));
  await assert.rejects(prepare(new ArrayBuffer(8)),/geometry/);
});

test("a blocked worker falls back without mutating the cache or losing unpainted roads", async () => {
  const ac = new AbortController();
  const data = encode(), pristine = data.slice(0);
  const prepare = roadProcessor(ac.signal, () => { throw Error("workers disabled"); });
  const result = await prepare(data,new ArrayBuffer(8));
  assert.deepEqual(result.map(p => p.layer),[1,2,3,4]);
  assert.deepEqual(data,pristine);
  ac.abort();
});

test("worker failure releases the queue, while abort discards unfinished work", async () => {
  for (const abort of [true,false]) {
    let closed = 0;
    const worker = { postMessage() {}, terminate() { closed++; } };
    const ac = new AbortController();
    const prepare = roadProcessor(ac.signal, () => worker);
    const job = prepare(encode());
    if (abort) {
      ac.abort();
      await assert.rejects(job, {name:"AbortError"});
      await assert.rejects(prepare(encode()), {name:"AbortError"});
    } else {
      worker.onmessageerror();
      assert.equal((await job).length,4);
      ac.abort();
    }
    assert.equal(closed,1);
  }
});

test("Only a station installation cuts the old eastbound road and its paint off the graded bank",async t=>{
  const surface=encode(),paint=encode(true);
  for(const [bytes,offset] of [[surface,16],[surface,96],[paint,24]]) {
    const points=new Float32Array(bytes,offset,12);
    for(let i=0;i<points.length;i+=3) {
      points[i]+=7410.74;
      points[i+1]+=22;
      points[i+2]=14656+points[i+2]/6;
    }
  }
  const controller=new AbortController();
  const prepare=roadProcessor(controller.signal,()=>{throw Error("local fallback")});
  t.after(()=>controller.abort());
  const old=await prepare(surface,paint,true,true,true,true,true);
  const live=await prepare(surface,paint,true,true,true,true,true,true);
  for(const layer of [2,3]) {
    assert.equal(old.find(l=>l.layer===layer).geometry.index.count,6);
    assert.equal(live.find(l=>l.layer===layer)?.geometry.index.count??0,0);
  }
  assert.ok(live[0].geometry.attributes.position.getY(0)<12.4);
  assert.ok(old[0].geometry.attributes.position.getY(0)>21);
  assert.deepEqual(packRoad(live),packRoad(prepareRoad({id:3,surface:surface.slice(0),paint:paint.slice(0),
    coastal:true,exit5a:true,crossing:true,west:true,rainbow:true,station:true})));
});
