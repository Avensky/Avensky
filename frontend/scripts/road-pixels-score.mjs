import assert from 'node:assert/strict';
import fs from 'node:fs';
const r=JSON.parse(fs.readFileSync(process.argv[2]));assert.equal(r.renderers,1);assert.deepEqual(r.failures,[]);assert.deepEqual(r.frames.map(f=>f.ordinal),[1,3]);
for(const f of r.frames){
 assert(!f.error,f.error);assert.equal(f.glError,0);assert(f.slots.length>0);
 assert(f.slots.every(s=>s.samplerMatch&&s.separateSource&&s.separateImage&&/^[a-f0-9]{64}$/.test(s.encodedSha256)));
 assert(f.slots.some(s=>s.otherEmbeddedBlob),'independently decode another matching embedded image');
 for(const op of f.comparisons){assert.equal(op.unverified,0);assert.equal(op.count,f.width*f.height);assert(op.nonBlack>100);
   if(op.mode==='removeRoad')assert(op.changed>100,'visible road negative control');
   else {assert.equal(op.changed,0);assert.equal(op.max,0);assert(op.draws['road-visual-surface']>0);assert(op.draws['road-visual-markings']>0);}}
}console.log('Actual visible road and markings matched independent embedded WebP decode, material samplers and full default framebuffer at first and third original-HUD frames.');
