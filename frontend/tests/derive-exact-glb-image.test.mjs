import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { packGlb, parseGlb, deriveExactEmbeddedDuplicate } from "../scripts/derive-exact-glb-image.mjs";
const sha=b=>createHash("sha256").update(b).digest("hex");
function fixture() {
  const bin=Buffer.from([1,2,3,0, 1,2,3,0, 8,9,10,11]);
  const doc={
    asset:{version:"2.0"},buffers:[{byteLength:bin.length}],
    bufferViews:[{buffer:0,byteOffset:0,byteLength:3},{buffer:0,byteOffset:4,byteLength:3},{buffer:0,byteOffset:8,byteLength:4}],
    images:[{bufferView:0,mimeType:"image/jpeg",name:"a"},{bufferView:1,mimeType:"image/jpeg",name:"b"}],
    textures:[{source:0,sampler:0},{source:1,sampler:1}],samplers:[{wrapS:10497},{wrapS:33071}],
    materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0,texCoord:0}}},{pbrMetallicRoughness:{baseColorTexture:{index:1,texCoord:1}}}],
    accessors:[{bufferView:2,componentType:5126,count:1,type:"SCALAR"}],
    extras:{bufferView:99}, extensionsUsed:["KHR_materials_transmission"],
  };
  return {doc,bin,input:packGlb(doc,bin)};
}
test("binary dedup preserves both image IDs, texture semantics and geometry bytes",()=>{
  const {input}=fixture();
  const {output,receipt}=deriveExactEmbeddedDuplicate(input,0,1,sha(input));
  const {doc,bin}=parseGlb(output);
  assert.equal(receipt.removedBinBytes,4);
  assert(receipt.bytesSaved>0);
  assert.deepEqual(doc.images,[{bufferView:0,mimeType:"image/jpeg",name:"a"},{bufferView:0,mimeType:"image/jpeg",name:"b"}]);
  assert.deepEqual(doc.textures,[{source:0,sampler:0},{source:1,sampler:1}]);
  assert.equal(doc.accessors[0].bufferView,1);
  assert.deepEqual([...bin],[1,2,3,0,8,9,10,11]);
  assert.equal(doc.extras.bufferView,99);
  assert.equal(receipt.derivedSha256,sha(output));
});
test("reversed canonical view is supported",()=>{
  const {input}=fixture();
  const {output}=deriveExactEmbeddedDuplicate(input,1,0,sha(input));
  assert.deepEqual(parseGlb(output).doc.images.map(i=>i.bufferView),[0,0]);
});
test("rejects unpinned, unequal, shared or overlapping images and unsupported offsets",()=>{
  const {input}=fixture();
  assert.throws(()=>deriveExactEmbeddedDuplicate(input,0,1,"0".repeat(64)),/SHA-256 mismatch/);
  const cases=[
    [({bin})=>bin[4]=5,/not identical/],
    [({doc})=>doc.accessors[0].bufferView=1,/shared/],
    [({doc})=>doc.bufferViews[2].byteOffset=7,/overlaps/],
    [({doc})=>doc.extensionsUsed.push("EXT_meshopt_compression"),/unsupported extension/],
    [({bin})=>bin[7]=5,/padding not zero/],
    [({doc})=>doc.images[1].mimeType="image/png",/same core MIME/],
  ];
  for (const [mutate,why] of cases) {
    const f=fixture(); mutate(f); const bad=packGlb(f.doc,f.bin);
    assert.throws(()=>deriveExactEmbeddedDuplicate(bad,0,1,sha(bad)),why);
  }
});