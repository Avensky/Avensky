import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { encodePortrait, portraitJobs, verifyModel } from '../scripts/roster-portraits.mjs';

test('a portrait bake preserves selection identity and rejects wrong releases or model bytes', () => {
  const bytes = Buffer.from('test');
  const pin = {size:4,sha256:'9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08'};
  const row = {id:'mechanic',access:'garage',url:'test.glb',sha256:pin.sha256};
  const release = {id:'fixture',assets:{[row.url]:pin}};
  const input = {release:release.id,vehicles:[row]};
  const [job] = portraitJobs(release,input);
  assert.equal(job.options.model,'fortuner');
  assert.equal(job.options.id,'mechanic');
  verifyModel(bytes,job.pin);
  assert.throws(()=>verifyModel(Buffer.from('diff'),job.pin),/digest/);
  assert.throws(()=>portraitJobs(release,{...input,release:'earlier'}),/mismatch/);
  assert.throws(()=>portraitJobs(release,{...input,vehicles:[row,row]}),/Duplicate/);
  assert.throws(()=>portraitJobs(release,{...input,vehicles:[{...row,sha256:'old'}]}),/stale/);
});

test('the offline encoder keeps transparency, rejects clipped and blank frames, and records the encoded bytes',async t=>{
  const folder = await mkdtemp(join(tmpdir(),'vehicle-preview-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const image = background => sharp({create:{width:512,height:300,channels:4,background}});
  for(const color of ['transparent','red'])
    await assert.rejects(encodePortrait('test',await image(color).png().toBuffer(),folder),/Empty/);
  const png = await image('transparent').composite([{input:{create:{width:360,height:140,channels:4,background:'red'}}}]).png().toBuffer();
  const pin = await encodePortrait('test',png,folder);
  const bytes = await readFile(join(folder,'test.webp'));
  verifyModel(bytes,pin);
  const {format,width,height,hasAlpha} = await sharp(bytes).metadata();
  assert.deepEqual([format,width,height,hasAlpha],['webp',512,300,true]);
});

test('a released review link gets a unique portrait even when its player tile is hidden',async()=>{
  const readRows = async file => JSON.parse(await readFile(new URL('../scripts/'+file,import.meta.url),'utf8'));
  const review = await readRows('pending-fleet.json');
  const portraits = await readRows('staging-road-portraits.json');
  const spec = review.find(r=>r.id==='review-wrx-sti-spec-c');
  const sti = review.find(r=>r.id==='review-wrx-sti-sti');
  const release = {id:'fixture',assets:{[sti.url]:sti,[spec.url]:spec}};
  const catalog = {release:release.id,vehicles:[sti]};
  const jobs = portraitJobs(release,catalog);
  assert.deepEqual(jobs.map(j=>j.options.id),[sti.id,spec.id]);
  assert.equal(jobs[1].pin.sha256,spec.sha256);
  const pin = row=>portraits.find(p=>p.url.endsWith('/'+row.id+'.webp')).sha256;
  assert.notEqual(pin(sti),pin(spec));
  assert.equal(portraitJobs(release,{...catalog,vehicles:[sti,spec]}).length,2);
  delete release.assets[spec.url];
  assert.deepEqual(portraitJobs(release,catalog).map(j=>j.options.id),[sti.id]);
});
