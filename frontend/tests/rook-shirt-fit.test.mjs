import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, InterleavedBuffer, InterleavedBufferAttribute, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { createServer } from 'vite';
import { loadWardrobeGeometry } from '../scripts/load-wardrobe-geometry.mjs';

let vite, fit;
test.before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error' });
  fit = await vite.ssrLoadModule('/src/game/characters/rookShirtFit.ts');
});
test.after(async () => { await vite?.close(); });

const values = attribute => Array.from({ length: attribute.count }, (_, i) =>
  Array.from({ length: attribute.itemSize }, (_, c) => attribute.getComponent(i, c)));
function originals(geometry) {
  return { attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([name, a]) => [name, values(a)])),
    index: geometry.index && values(geometry.index), userData: structuredClone(geometry.userData) };
}
function fixture() {
  const body = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([
    -.6,.9,0, .6,.9,0, .6,1.7,0, -.6,1.7,0,
  ], 3)).setIndex([0,1,2,0,2,3]);
  // Real GLB positions share their buffer with normals, UVs and skin weights.
  const points = [[0,1.2,.04], [0,1.2,.04], [0,1.5,.04], [0,1.08,.04], [.4,1.1,.04], [.3,1.3,.04], [0,1.2,.008], [0,1.2,-.02]];
  const data = new InterleavedBuffer(new Float32Array(points.flatMap((p, i) => [
    ...p, ...(i === 1 ? [.6,0,.8] : [0,0,1]), i/10, .5, .75, .25, 0, 0,
  ])), 12);
  const shirt = new BufferGeometry().setAttribute('position', new InterleavedBufferAttribute(data,3,0))
    .setAttribute('normal', new InterleavedBufferAttribute(data,3,3)).setAttribute('uv', new InterleavedBufferAttribute(data,2,6))
    .setAttribute('skinWeight', new InterleavedBufferAttribute(data,4,8))
    .setAttribute('skinIndex', new Uint16BufferAttribute(points.flatMap(() => [0,1,0,0]),4)).setIndex([0,2,3,1,4,5]);
  shirt.userData = { source: 'test-shirt' };
  return { body, shirt };
}

test('tailoring is bounded and preserves openings, existing close contacts, seam splits and interleaved rig data', () => {
  const { body, shirt } = fixture(), before = originals(shirt), fitted = fit.fitRookStarterShirt(shirt, [body]);
  assert(fitted); assert.notEqual(fitted, shirt); assert.deepEqual(originals(shirt), before);
  const p = fitted.attributes.position, source = shirt.attributes.position;
  assert(Math.abs(source.getZ(0)-p.getZ(0)-.012)<1e-7, 'torso take-in is capped at 12 mm');
  assert(Math.abs(source.getZ(5)-p.getZ(5)-.007)<1e-7, 'sleeve take-in is capped at 7 mm');
  for (const i of [2,3,4,6,7]) assert.deepEqual(values(p)[i], values(source)[i], `protected/contact vertex ${i}`);
  assert.deepEqual(values(p)[0], values(p)[1], 'coincident seam positions stay coincident');
  assert.notDeepEqual(values(fitted.attributes.normal)[0], values(fitted.attributes.normal)[1], 'split authored normals stay split');
  for (const name of ['uv','skinWeight','skinIndex']) assert.deepEqual(values(fitted.attributes[name]), before.attributes[name]);
  assert.deepEqual(values(fitted.index), before.index);
  assert(fitted.boundingBox && fitted.boundingSphere);
  assert(fitted.attributes.normal && values(fitted.attributes.normal).flat().every(Number.isFinite));
  assert.equal(fitted.userData.rookShirtFit, fit.ROOK_SHIRT_FIT);
  assert.equal(shirt.userData.rookShirtFit, undefined, 'clone metadata must not mark the loader source as already fitted');
  fitted.dispose(); shirt.dispose(); body.dispose();
});

test('warm fits own their buffers, survive disposal of another actor and invalidate when the body changes', () => {
  const { body, shirt } = fixture(), source = originals(shirt);
  const a = fit.fitRookStarterShirt(shirt, [body]), b = fit.fitRookStarterShirt(shirt, [body]);
  assert(a && b); assert.notEqual(a,b); assert.notEqual(a.attributes.position.data.array,b.attributes.position.data.array);
  assert.deepEqual(originals(a), originals(b));
  a.attributes.position.setZ(0,42); a.dispose();
  const c = fit.fitRookStarterShirt(shirt, [body]); assert(c); assert.deepEqual(originals(b),originals(c));
  for(let i=0;i<body.attributes.position.count;i++)body.attributes.position.setZ(i,.026);
  const changed = fit.fitRookStarterShirt(shirt,[body]); assert(changed);
  assert(changed.attributes.position.getZ(0)>c.attributes.position.getZ(0), 'closer body leaves less available take-in');
  assert.deepEqual(originals(shirt),source);
  for(const geometry of [shirt,body,b,c,changed])geometry.dispose();
});

test('only the tagged native starter shirt is fitted and cleanup restores the shared source', () => {
  const { body, shirt } = fixture(), root = new Group(), bone = new Bone(), skeleton = new Skeleton([bone]);
  root.userData.avenskyRig = 'rook-dorian-v1'; root.add(bone);
  const garment = new SkinnedMesh(shirt), skin = new SkinnedMesh(body);
  garment.userData = { clothingPiece: 'shirt', wardrobeBundle: 'rook-starter-v1' }; skin.userData.bodyPart = true;
  root.add(garment,skin); garment.bind(skeleton); skin.bind(skeleton);
  const release = fit.prepareRookShirtFit(root); assert(release); assert.notEqual(garment.geometry,shirt);
  assert.equal(fit.prepareRookShirtFit(root),undefined, 'the same actor is not fitted twice');
  release(); assert.equal(garment.geometry,shirt);
  delete root.userData.avenskyRig; assert.equal(fit.prepareRookShirtFit(root),undefined);
  root.userData.avenskyRig = 'rook-dorian-v1'; skin.position.x = .01;
  assert.equal(fit.prepareRookShirtFit(root),undefined, 'independent transforms require a separate conversion recipe');
  shirt.dispose(); body.dispose(); skeleton.dispose();
});

test('licensed Rook source keeps its skinning, UVs, faces, collar, cuffs and tucked hem exactly', async t => {
  const path = process.env.AVENLAB_ROOK_ASSET ?? new URL('../public/models/characters/male/rook/rook-dorian.v1.glb',import.meta.url);
  let bytes;
  try {
    bytes = await readFile(path);
    if (bytes.toString('ascii',0,4) !== 'glTF') throw Error('Git LFS pointer: Rook runtime source');
  } catch(error) {
    if ((error.code === 'ENOENT' || error.message.startsWith('Git LFS pointer:')) && process.env.AVENLAB_ROOK_REQUIRE_ASSETS !== '1') return t.skip(error.message);
    throw error;
  }
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'7d861d0898b603142fcb61c706d65895e1226aaff623f2e1bf9c658b414241ed', 'review a new source revision before changing the fit recipe');
  const root = await loadWardrobeGeometry(bytes), shirt = root.getObjectByName('Rook_Shirt'), source = shirt.geometry, before = originals(source);
  const release = fit.prepareRookShirtFit(root); assert(release); const fitted = shirt.geometry;
  assert.deepEqual(originals(source),before);
  for(const name of ['uv','skinIndex','skinWeight'])assert.deepEqual(values(fitted.attributes[name]),before.attributes[name]);
  assert.deepEqual(values(fitted.index),before.index);
  assert.equal(fitted.attributes.position.count,2236);
  const p = new Vector3(), q = new Vector3(); let changed=0,protectedCount=0;
  for(let i=0;i<source.attributes.position.count;i++) {
    p.fromBufferAttribute(source.attributes.position,i);q.fromBufferAttribute(fitted.attributes.position,i);
    const d=p.distanceTo(q);assert(d<=.012001,'bounded displacement');if(d>1e-7)changed++;
    if((Math.abs(p.x)<.12&&p.y>1.445)||(Math.abs(p.x)<.19&&p.y<=1.105)||(Math.abs(p.x)>.25&&p.y<=1.145)) {
      assert(p.equals(q),'collar / hem / cuff opening pinned');protectedCount++;
    }
    assert(Number.isFinite(d));
  }
  assert.equal(changed,1034);assert.equal(protectedCount,753);
  const accepted = originals(fitted); release();
  const warm = fit.prepareRookShirtFit(root);assert(warm);assert.deepEqual(originals(shirt.geometry),accepted);warm();
  assert.deepEqual(originals(source),before);
});
