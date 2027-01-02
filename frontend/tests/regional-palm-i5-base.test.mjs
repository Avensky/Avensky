import test from "node:test";
import assert from "node:assert/strict";
import {sampleBase,screenAlignment,classifyWindow,traceSupport} from "../audit-i5-base.mjs";

const rows=[["west",0,0,10],["west",25,0,-15]];
function pack(width,levels=[2],flags=2) {
  const data=Buffer.alloc(52+72*levels.length);
  data.write("AVMIX001");
  data.writeUInt32LE(1,24);
  data.writeUInt32LE(flags,40);
  data.writeUInt32LE(4*levels.length,44);
  data.writeUInt32LE(2*levels.length,48);
  let p=52,q=p+48*levels.length;
  levels.forEach((h,i)=>{
    for(const n of [-width,h,-30,width,h,-30,width,h,30,-width,h,30]){
      data.writeFloatLE(n,p);p+=4;
    }
    for(const n of [0,1,2,2,3,0]){
      data.writeUInt32LE(i*4+n,q);q+=4;
    }
  });
  return data;
}

test("I-5 cross sections distinguish coincident seams, stacked decks, missing wheels and bare terrain",()=>{
  for(const [bytes,label] of [[pack(7),"wide"],[pack(2),"limited"],[pack(.6),"wheelGap"],
    [pack(8,[2,2]),"wide"],[pack(8,[2,9]),"multiple"],[pack(9,[2],1),"missing"]]){
    assert.deepEqual(sampleBase(bytes,rows),[label,label]);
    assert.deepEqual(sampleBase(bytes,rows.slice().reverse()),[label,label]);
  }
  assert.deepEqual(sampleBase(pack(2),[["east",0,-1,0],["east",25,1,0]]),["wide","wide"]);
  const invalid=pack(7);
  invalid.writeUInt32LE(99,100);
  assert.throws(()=>sampleBase(invalid,rows),/Invalid face/);
  assert.throws(()=>sampleBase(pack(7).subarray(0,90),rows),/Incomplete/);
});

test("I-5 alignment looks to both sides without following a crossing or switching decks",()=>{
  const trace=x=>Array.from({length:162},(_,i)=>["east",9975+25*i,x,25-25*i]);
  assert.equal(screenAlignment(pack(2),trace(0)).length,160);
  const check=(width,x,levels)=>screenAlignment(pack(width,levels),trace(x))[0].label;
  assert.equal(check(2,0),"aligned");
  assert.equal(check(2,5),"shifted");
  assert.equal(check(2,-5),"shifted");
  assert.equal(check(.9,0),"partial");
  assert.equal(check(2,12),"absent");
  assert.equal(check(3,0,[2,7]),"stacked");
  const cuts=Array.from({length:11},()=>Array.from({length:65},()=>[2]));
  cuts[3]=cuts[3].map(()=>[7]);
  assert.equal(classifyWindow(cuts),"interrupted");
  cuts[3]=cuts[3].map((_,i)=>i<5?[2]:[]);
  cuts[7]=cuts[7].map((_,i)=>i>=5?[2]:[]);
  assert.equal(classifyWindow(cuts),"interrupted");
  assert.throws(()=>classifyWindow(cuts.slice(1)),/Incomplete/);
  assert.throws(()=>screenAlignment(pack(2),trace(0).slice(1)),/context/);
});

test("I-5 support keeps alternative paths but cannot jump between parallel strips",()=>{
  const cut=(indices,h=0)=>Array.from({length:245},(_,i)=>indices.includes(Math.floor(i/5))?[h]:[]);
  assert.deepEqual(traceSupport([cut([0,32]),cut([1,31]),cut([30]),cut([29],.3)]),
    ["start","linked","linked","linked"]);
  assert.deepEqual(traceSupport([cut([0]),cut([1,40]),cut([41]),cut([41],1),cut([]),cut([48])]),
    ["start","linked","break","break","unsupported","start"]);
  const stacked=cut([24]);
  stacked[122].push(5);
  assert.deepEqual(traceSupport([stacked]),["unsupported"]);
  assert.throws(()=>traceSupport([cut([]).slice(1)]),/Incomplete/);
});
