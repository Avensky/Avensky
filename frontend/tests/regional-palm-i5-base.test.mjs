import test from "node:test";
import assert from "node:assert/strict";
import {sampleBase} from "../audit-i5-base.mjs";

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
