// Narrow, lossless embedded-image dedup pilot. No encoder, loader, or network.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const supportedExtensions = new Set(["KHR_materials_transmission"]);
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const aligned = n => Math.ceil(n / 4) * 4;
const integer = n => Number.isSafeInteger(n) && n >= 0;

export function parseGlb(bytes) {
  assert(Buffer.isBuffer(bytes) && bytes.length >= 28, "GLB buffer required");
  assert.equal(bytes.readUInt32LE(0), 0x46546c67, "not GLB");
  assert.equal(bytes.readUInt32LE(4), 2, "GLB version");
  assert.equal(bytes.readUInt32LE(8), bytes.length, "GLB length");
  const n = bytes.readUInt32LE(12);
  assert(n > 0 && n % 4 === 0 && n + 28 <= bytes.length, "JSON chunk length");
  assert.equal(bytes.readUInt32LE(16), JSON_CHUNK);
  const doc = JSON.parse(bytes.subarray(20,20+n).toString("utf8"));
  const binOffset = 28+n;
  const binLength = bytes.readUInt32LE(20+n);
  assert.equal(bytes.readUInt32LE(24+n), BIN_CHUNK);
  assert(binLength % 4 === 0 && binOffset+binLength === bytes.length, "exactly one BIN chunk required");
  assert.equal(doc.asset?.version, "2.0");
  assert.equal(doc.buffers?.length, 1, "single internal buffer required");
  const logicalLength = doc.buffers[0].byteLength;
  assert(!("uri" in doc.buffers[0]) && integer(logicalLength) && binLength === aligned(logicalLength), "invalid internal buffer");
  const bin = bytes.subarray(binOffset);
  assert(bin.subarray(logicalLength).every(v=>v===0), "invalid BIN padding");
  return { doc, bin: bin.subarray(0,logicalLength) };
}
export function packGlb(doc, bin) {
  const json=Buffer.from(JSON.stringify(doc),"utf8");
  const n=aligned(json.length), length=aligned(bin.length);
  const out=Buffer.alloc(28+n+length);
  out.writeUInt32LE(0x46546c67,0); out.writeUInt32LE(2,4); out.writeUInt32LE(out.length,8);
  out.writeUInt32LE(n,12); out.writeUInt32LE(JSON_CHUNK,16);
  out.fill(0x20,20,20+n); json.copy(out,20);
  out.writeUInt32LE(length,20+n);out.writeUInt32LE(BIN_CHUNK,24+n);
  bin.copy(out,28+n);
  return out;
}

// Only standard bufferView consumers for the explicitly supported extension set.
// Extras are opaque metadata. Reject extension structures outside this audited set.
function refsAndValidateExtensions(doc) {
  for (const name of [...(doc.extensionsUsed??[]),...(doc.extensionsRequired??[])]) {
    assert(supportedExtensions.has(name),"unsupported extension: "+name);
  }
  const refs=[];
  function add(owner) {
    if (owner && Object.hasOwn(owner,"bufferView")) refs.push(owner);
  }
  for (const image of doc.images??[]) add(image);
  for (const acc of doc.accessors??[]) {
    add(acc); add(acc.sparse?.indices); add(acc.sparse?.values);
  }
  function walk(obj) {
    if (!obj || typeof obj!=="object") return;
    if (Object.hasOwn(obj,"bufferView")) assert(refs.includes(obj),"unrecognized bufferView consumer");
    if (obj.extensions) {
      for (const name of Object.keys(obj.extensions)) {
        assert(supportedExtensions.has(name),"unsupported nested extension: "+name);
      }
    }
    for (const [k,v] of Object.entries(obj)) if(k!=="extras")walk(v);
  }
  walk(doc);
  return refs;
}
function viewsFor(doc,bin) {
  assert(Array.isArray(doc.bufferViews),"bufferViews required");
  return doc.bufferViews.map((v,i)=>{
    const start=v.byteOffset??0;
    assert(v.buffer===0 && integer(start) && integer(v.byteLength) &&
      v.byteLength>0 && start+v.byteLength<=bin.length,"invalid bufferView: "+i);
    return { start, end:start+v.byteLength, bytes:bin.subarray(start,start+v.byteLength) };
  });
}

export function deriveExactEmbeddedDuplicate(input, keepImage, duplicateImage, expectedSha) {
  assert(/^[0-9a-f]{64}$/.test(expectedSha??""),"pinned source SHA-256 required");
  assert.equal(sha256(input),expectedSha,"source SHA-256 mismatch");
  assert(integer(keepImage)&&integer(duplicateImage)&&keepImage!==duplicateImage,"distinct image indexes required");
  const {doc,bin}=parseGlb(input);
  const originalDoc=structuredClone(doc);
  const before=viewsFor(doc,bin);
  const refs=refsAndValidateExtensions(doc);
  for (const r of refs) assert(integer(r.bufferView)&&r.bufferView<before.length,"invalid bufferView consumer");
  assert(Array.isArray(doc.images),"images required");
  // No URI-backed resources: no external dependency to validate or rewrite.
  for (const image of doc.images) assert(!("uri" in image) && integer(image.bufferView),"embedded images only");
  const keep=doc.images[keepImage], dup=doc.images[duplicateImage];
  assert(keep&&dup,"image index missing");
  assert(keep.mimeType===dup.mimeType && ["image/jpeg","image/png"].includes(keep.mimeType),"same core MIME required");
  const a=keep.bufferView,b=dup.bufferView;
  assert(a!==b,"already share bufferView");
  for (const v of [doc.bufferViews[a],doc.bufferViews[b]]) {
    assert(Object.keys(v).every(k=>["buffer","byteOffset","byteLength"].includes(k)),"nontrivial image bufferView");
  }
  assert(refs.filter(r=>r.bufferView===b).length===1,"duplicate view shared with another consumer");
  assert.equal(refs.find(r=>r.bufferView===b),dup);
  assert(before[a].bytes.equals(before[b].bytes),"image bytes are not identical");
  const start=before[b].start,end=aligned(before[b].end);
  assert(start%4===0 && end<=bin.length,"duplicate span must be aligned and fully internal");
  assert(bin.subarray(before[b].end,end).every(v=>v===0),"duplicate image padding not zero");
  for (let i=0;i<before.length;i++)if(i!==b) {
    assert(before[i].end<=start || before[i].start>=end,"another view overlaps removed span");
  }
  const removed=end-start;
  // Keep both image IDs and every texture, sampler, material, and mesh primitive.
  // Adjust all known bufferView indexes and subsequent byte offsets.
  const remap=idx=> {
    const chosen=idx===b?a:idx;
    return chosen>b?chosen-1:chosen;
  };
  for (const r of refs) r.bufferView=remap(r.bufferView);
  doc.bufferViews.splice(b,1);
  for (const v of doc.bufferViews) if((v.byteOffset??0)>=end)v.byteOffset-=removed;
  const newBin=Buffer.concat([bin.subarray(0,start),bin.subarray(end)]);
  doc.buffers[0].byteLength=newBin.length;
  const output=packGlb(doc,newBin);
  // Independent readback and all-view byte comparison. The discarded view is
  // rechecked via its canonical replacement; geometry/accessor bytes are intact.
  const checked=parseGlb(output);
  refsAndValidateExtensions(checked.doc);
  const after=viewsFor(checked.doc,checked.bin);
  for (let i=0;i<before.length;i++)assert(before[i].bytes.equals(after[remap(i)].bytes),"bufferView readback mismatch: "+i);
  assert.equal(checked.doc.images.length, originalDoc.images.length);
  for (let i=0;i<originalDoc.images.length;i++) {
    assert.deepEqual(checked.doc.images[i],{...originalDoc.images[i],bufferView:remap(originalDoc.images[i].bufferView)});
  }
  for (const k of ["materials","textures","samplers","meshes","nodes","scenes","animations","skins"]) {
    assert.deepEqual(checked.doc[k],originalDoc[k],k+" semantics changed");
  }
  assert(output.length<input.length,"derived output does not save bytes");
  return {
    output,
    receipt: {
      sourceSha256: expectedSha, derivedSha256:sha256(output), imageSha256:sha256(before[a].bytes),
      canonicalImage:keepImage, duplicateImage, imageMime:keep.mimeType,
      sourceBytes:input.length, derivedBytes:output.length, removedBinBytes:removed,
      bytesSaved:input.length-output.length, originalBufferViews:before.length, derivedBufferViews:after.length,
    },
  };
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [, , inputPath, outputPath, digest, keep, duplicate]=process.argv;
  assert(process.argv.length===7 && inputPath && outputPath && /^\d+$/.test(keep) && /^\d+$/.test(duplicate),
    "usage: node derive-exact-glb-image.mjs <source.glb> <new-output.glb> <source-sha256> <keep-image> <duplicate-image>");
  const result=deriveExactEmbeddedDuplicate(readFileSync(inputPath),Number(keep),Number(duplicate),digest);
  // New output only: cannot replace source, destination, symlink or existing file.
  writeFileSync(outputPath,result.output,{flag:"wx",mode:0o600});
  console.log(JSON.stringify(result.receipt,null,2));
}
