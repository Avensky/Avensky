import test from 'node:test';
import assert from 'node:assert/strict';
import { privateSurfaceEnabled, validManifest, matchesRoom, sectorsNear, decodeSector } from '../src/world/regionalSurface.ts';

const id = (digit) => digit.repeat(64);
const manifest = {
  version: 1, sector_m: 160, map_id: 'binational_practice', map_revision: id('a'),
  manifest_sha256: id('b'), collision_sha256: id('c'),
  sectors: {'0_0':[id('d'),[0,0],[24,24]],'10_4':[id('e'),[1600,640],[1620,660]]},
};
const room = {
  map: manifest.map_id, map_revision: manifest.map_revision, world_id: 17,
  native:{source:'regional_mixed',halted:false,manifest_sha256:id('b'),collision_sha256:id('c')},
};
test('hidden, unregistered and unpinned builds never mount the private loader', () => {
  assert.equal(privateSurfaceEnabled('binational_practice',true,true,id('a')),true);
  assert.equal(privateSurfaceEnabled('binational_practice',false,true,id('a')),false);
  assert.equal(privateSurfaceEnabled('binational_practice',true,false,id('a')),false);
  assert.equal(privateSurfaceEnabled('binational_practice',true,true,undefined),false);
  assert.equal(privateSurfaceEnabled('harbor_loop',true,true,id('a')),false);
});
test('private graphics follow the admitted room and exact native installation', () => {
  assert.ok(validManifest(manifest));
  assert.equal(validManifest({...manifest,sectors:{'p':[id('d'),[24,2],[0,1]]}}),false);
  assert.ok(matchesRoom(manifest,room,17,id('a')));
  assert.equal(matchesRoom(manifest,room,18,id('a')),false);
  assert.equal(matchesRoom(manifest,{...room,native:{...room.native,collision_sha256:id('f')}},17,id('a')),false);
  assert.equal(matchesRoom(manifest,{...room,native:{...room.native,halted:true}},17,id('a')),false);
  assert.deepEqual(sectorsNear(manifest,15,15),[id('d')]);
  assert.deepEqual(sectorsNear(manifest,1610,650),[id('e')]);
});
test('sector decoder preserves position, winding and rejects invalid face indices', () => {
  const bytes=new ArrayBuffer(72);
  new Uint8Array(bytes).set(new TextEncoder().encode('AVSURF01'));
  const v=new DataView(bytes);v.setUint32(8,3,true);v.setUint32(12,1,true);
  const coords=[0,0,0, 0,0,1, 1,0,0];new Float32Array(bytes,16,9).set(coords);
  new Uint32Array(bytes,52,3).set([0,1,2]);
  const [{layer,geometry}]=decodeSector(bytes);
  assert.equal(layer,1);
  assert.deepEqual(Array.from(geometry.attributes.position.array),coords);
  assert.deepEqual(Array.from(geometry.index.array),[0,1,2]);
  geometry.dispose();
  v.setUint32(60,3,true);
  assert.throws(()=>decodeSector(bytes),/face/);
  assert.throws(()=>decodeSector(bytes.slice(0,22)),/bounds/);
});
