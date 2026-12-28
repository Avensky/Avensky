import test from 'node:test';
import assert from 'node:assert/strict';
import { privateSurfaceEnabled, selectSurfacePin, validManifest, matchesRoom, sectorsNear, decodeSector } from '../src/world/regionalSurface.ts';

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
const configured = 'a169d16f53832e886383da466c87f6f7420b1b9e6097e71738b1da5ac88460dc';
const visual = '0b2c2a0b49d2c9f16e51b81ac9253af395b55d3d4f565cdb4df15f25ec5693af';
const pointLoma = {
  ...room, main_world_id: 17, profile_id: 'driver',
  map_revision: '60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87',
  native: { ...room.native,
    manifest_sha256: 'd9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f',
    collision_sha256: '3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c',
  },
};
test('the native installation selects the visual pin even when the map revision stays the same', () => {
  const previous = { ...pointLoma, native: room.native, visual_sha256: visual };
  const selected = [previous, pointLoma, previous].map(receipt =>
    selectSurfacePin(configured, receipt, 17, pointLoma.map_revision));
  assert.deepEqual(selected, [configured, visual, configured]);
  assert.equal(selectSurfacePin(visual, previous, 17, pointLoma.map_revision), null);
  assert.equal(selectSurfacePin(configured, room, 17, room.map_revision), configured);
});
test('Point Loma requires regional opt-in and the complete signed-in main-world receipt', () => {
  for (const pin of [undefined, '', 'invalid']) {
    assert.equal(selectSurfacePin(pin, pointLoma, 17, pointLoma.map_revision), null);
  }
  for (const patch of [
    { main_world_id: 18 }, { world_id: 18 }, { profile_id: null }, { profile_id: '' },
    { map: 'harbor_loop' }, { map_revision: id('f') }, { native: null },
  ]) {
    assert.equal(selectSurfacePin(configured, { ...pointLoma, ...patch }, 17, pointLoma.map_revision), null);
  }
  assert.equal(selectSurfacePin(configured, { ...pointLoma, map_revision: id('f') }, 17, id('f')), null);
});
test('partial native matches, a stopped room and a different provider fail before downloading', () => {
  for (const patch of [
    { manifest_sha256: id('f') }, { collision_sha256: id('f') }, { halted: true }, { source: 'strand' },
  ]) {
    const receipt = { ...pointLoma, native: { ...pointLoma.native, ...patch } };
    assert.equal(selectSurfacePin(configured, receipt, 17, pointLoma.map_revision), null);
  }
});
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

test('the compact staging index preserves every approved path and rejects unlisted neighbors', async () => {
  const {packAssetPaths,unpackAssetPaths,resolveAssetUrl,hasAssetUrl} = await import('../src/assets/assetPaths.ts');
  const {readFileSync} = await import('node:fs');
  const catalog = JSON.parse(readFileSync(new URL('../scripts/staging-point-loma-room.json', import.meta.url)));
  const paths = [...Object.keys(catalog), '/models/car/Body A.glb', '/textures/car/color.png'];
  const packed = packAssetPaths('road', paths);
  const decoded = unpackAssetPaths(JSON.parse(JSON.stringify(packed)));
  assert.deepEqual(Object.keys(decoded.paths).sort(), [...paths].sort());
  assert.equal(resolveAssetUrl('/models/car/Body A.glb?t=2',decoded), '/__staging-assets/road/models/car/Body%20A.glb');
  assert.equal(hasAssetUrl('/models/regional-surface/'+id('0')+'.bin',decoded),false);
  assert.equal(hasAssetUrl('/models/car/../body.glb',decoded),false);
  assert.equal(unpackAssetPaths(decoded),decoded);
  assert.equal(unpackAssetPaths(null),null);
  assert.ok(JSON.stringify(packed).length < JSON.stringify(decoded).length);
});
