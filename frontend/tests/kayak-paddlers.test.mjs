import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Box3, BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';
import { decodeCompactSnapshot } from '../src/net/compactSnapshot.ts';
import { blendCrew, blendStroke, validSmallCraftFields } from '../src/net/smallCraftSnapshot.ts';

const tandem = 'stage-marina-tandem-wood-kayak', solo = 'stage-marina-solo-wood-kayak';
test('compact, named, and interpolated strokes preserve the separate seat identities and the wrap at port catch', async () => {
  const { compact } = JSON.parse(await readFile('tests/fixtures/compact-snapshot-v3.json', 'utf8'));
  const rows = compact.data[3], metadata = compact.data[6];
  rows[0][2] = tandem;
  rows[1][2] = 'stage-marina-blue-sail-dinghy';
  Object.assign(metadata, { paddle_strokes: [[0,[.95,1,-.3]]], paddle_crews: [[0,'guest',.12,-.5,0]], sail_trims: [[1,[.8,-50]]] });
  const frame = decodeCompactSnapshot(compact);
  assert.deepEqual(frame.data.entities[0].paddle_crew, ['guest',.12,-.5,0]);
  assert.deepEqual(frame.data.entities[1].sail_trim, [.8,-50]);
  assert.equal(frame.data.server_timing.paddle_strokes, undefined);
  assert.ok(blendStroke([.95,1,0],[.05,0,1],.5)[0] < .00001);
  assert.deepEqual(blendCrew(['former',.85,1,0],['guest',.1,0,0],.1),['guest',.1,0,0]);
  for (const invalid of [[0,'guest',1.1,0,0],[0,rows[0][0],.4,1,0],[1,'guest',0,1,0],[0,'guest',.3,NaN,0]]) {
    metadata.paddle_crews = [invalid];
    assert.equal(decodeCompactSnapshot(compact),null);
  }
  assert.equal(validSmallCraftFields({ vehicle_id: solo, paddle_crew: ['guest',.1,.3,0] },new Set()),false);
  assert.equal(validSmallCraftFields({ vehicle_id: rows[1][2], sail_trim: [.6,Infinity] },new Set()),false);
});

test('both hero skeletons stay on the pan, grip both ends and return to their original pose after disembarking', async () => {
  const server = await createServer({ server: { middlewareMode:true, hmr:false, ws:false }, appType:'custom', logLevel:'error' });
  try {
    const { prepareKayakPaddler, sampleKayakStroke } = await server.ssrLoadModule('/src/game/hub/kayakPaddler.ts');
    const { prepareKayakPaddles } = await server.ssrLoadModule('/src/vehicles/kayakPaddleModel.ts');
    const origin = new Vector3(), axis = new Vector3();
    sampleKayakStroke([.18,1,0],'solo',origin,axis);
    assert.ok(origin.y + axis.y < 0, 'port blade passes the waterline on the drive');
    assert.ok(origin.y - axis.y > .6, 'starboard blade is clear');
    sampleKayakStroke([.68,1,0],'solo',origin,axis);
    assert.ok(origin.y - axis.y < 0, 'starboard blade passes the waterline half a cycle later');
    sampleKayakStroke([.42,1,0],'solo',origin,axis);
    assert.equal(Math.abs(axis.y),0, 'no blade is buried during recovery');
    sampleKayakStroke([.1,1,.9],'stern',origin,axis); const sternAxis = axis.clone();
    sampleKayakStroke([.1,1,.9],'bow',origin,axis); assert.ok(sternAxis.distanceTo(axis) > .08);
    const model = new Group(), material = new MeshBasicMaterial();
    for (const name of ['02','03']) {
      const mesh = new Mesh(new BoxGeometry(.12,.04,2.2),material);
      mesh.name = 'arch48_020_obj_'+name; mesh.position.set(.455,.15,.20); model.add(mesh);
    }
    const props = prepareKayakPaddles(model,solo);
    assert.equal(props.paddles.length,1);
    assert.ok(model.children.every(node => !node.visible));
    const size = new Box3().setFromObject(props.paddles[0]).getSize(new Vector3());
    assert.ok(size.x > 2.1 && size.z < .2);
    props.dispose(); assert.ok(model.children.every(node => node.visible));
    for (const character of ['female','male']) {
      const {scene: hero} = await new GLTFLoader().parseAsync(await readFile('tests/fixtures/villager-'+character+'-rig.json','utf8'),'');
      const seat = new Group(), paddle = new Group(); seat.position.set(123,8,-65); seat.rotation.set(.09,.75,-.13);
      paddle.visible = false;
      seat.add(hero,paddle); const rest = new Map(); hero.traverse(b => rest.set(b,b.quaternion.clone()));
      const original = hero.position.clone();
      const rig = prepareKayakPaddler(hero,paddle); assert.ok(rig);
      for (const role of ['solo','bow','stern']) for (const phase of [.01,.12,.24,.38,.58,.82,.94]) {
        rig.update([phase,1,.8],role);
        assert.ok(seat.worldToLocal(hero.getObjectByName('pelvis').getWorldPosition(new Vector3())).distanceTo(new Vector3(0,.09,0)) < .001);
        const direction = new Vector3(1,0,0).applyQuaternion(paddle.quaternion);
        const grips = [-1,1].map(sign => paddle.position.clone().addScaledVector(direction,sign*.235));
        for (const side of ['l','r']) {
          const hand = hero.getObjectByName('hand_'+side).getWorldPosition(new Vector3());
          const middle = hero.getObjectByName('middle_01_'+side).getWorldPosition(new Vector3());
          const palm = seat.worldToLocal(hand.lerp(middle,.72));
          const miss = Math.min(...grips.map(grip => grip.distanceTo(palm)));
          assert.ok(miss < .025, character+' '+role+' phase '+phase+' grip missed by '+miss.toFixed(3)+' m');
        }
      }
      rig.update([.24,0,0],'solo'); assert.ok(Math.abs(paddle.position.y-.26)<.001);
      rig.stop();
      assert.ok(!paddle.visible && hero.position.equals(original));
      for (const [bone, rotation] of rest) assert.ok(bone.quaternion.equals(rotation),bone.name);
    }
  } finally { await server.close(); }
});
