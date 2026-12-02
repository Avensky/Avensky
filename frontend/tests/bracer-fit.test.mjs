import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { AnimationMixer, BufferGeometry, Float32BufferAttribute, Matrix4, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { createServer } from 'vite';
import { loadWardrobeGeometry } from '../scripts/load-wardrobe-geometry.mjs';

const models = new URL('../public/models/characters/', import.meta.url);
const point = new Vector3();
function posedSurface(mesh) {
  const count = mesh.geometry.getAttribute('position').count;
  const positions = new Float32BufferAttribute(new Float32Array(3 * count), 3);
  for (let i = 0; i < count; i++) {
    mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
    positions.setXYZ(i, point.x, point.y, point.z);
  }
  const { index, drawRange } = mesh.geometry;
  const indices = Array.from(index.array.subarray(drawRange.start, drawRange.start + drawRange.count));
  return new MeshBVH(new BufferGeometry().setAttribute('position', positions).setIndex(indices));
}

test('the Three-buckle bracer clears visible skin through wrist and arm motion on both tiers', async t => {
  const paths = ['villagers/villager-female/villager-female.garage.glb', 'wardrobe/gothic-02.mobile.glb',
    ...['garage', 'mobile'].map(tier => 'female/wardrobe/bracers/bracer-01.' + tier + '.glb')];
  const files = await Promise.all(paths.map(path => readFile(new URL(path, models))));
  if (files.some(file => file.toString('ascii', 0, 4) !== 'glTF')) {
    if (process.env.AVENLAB_WARDROBE_REQUIRE_ASSETS === '1') assert.fail('Materialize both bracers and the two body fixtures.');
    return t.skip('Materialize the bracer and character GLBs.');
  }
  const [actor, bundle, ...bracers] = await Promise.all(files.map(loadWardrobeGeometry));
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { prepareVillager, applyVillagerLook } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
    const { DEFAULT_CHARACTER, characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const { getWardrobeGarment } = await vite.ssrLoadModule('/src/game/characters/wardrobeGarments.ts');
    const { buildEmoteClips, findGaragePreviewEmote } = await vite.ssrLoadModule('/src/game/characters/garageEmotes.ts');
    const item = getWardrobeGarment('bracer-01');
    const failures = [];
    for (const [tier, scene] of bracers.entries()) {
      for (const bodyDonor of [undefined, bundle.getObjectByName('BODY_WARDROBE')]) {
        const removedClothing = bodyDonor ? ['top', 'sleeves'] : [];
        const model = prepareVillager(actor, { fitted: true, garmentBody: bodyDonor, garments: [{ item, scene }], removedClothing });
        try {
          const { root } = model;
          applyVillagerLook(model, characterLook({ ...DEFAULT_CHARACTER, removedClothing, garments: { bracer: item.id } }));
          const skin = root.getObjectByName('fitting-room-body') ?? root.getObjectByName('BODY_OUTFIT_CUT');
          const parts = root.getObjectByName('wardrobe-bracer-01').children;
          assert.equal(parts.length, 3);
          for (const part of parts) {
            const source = scene.getObjectByName(part.name).geometry;
            const from = source.getAttribute('position'), to = part.geometry.getAttribute('position');
            assert.equal(from.count, to.count);
            assert.deepEqual(source.index.array, part.geometry.index.array);
            assert.deepEqual(source.getAttribute('uv').array, part.geometry.getAttribute('uv').array);
            const offset = new Vector3();
            for (let i = 0; i < from.count; i++) {
              assert(offset.fromBufferAttribute(to, i).distanceTo(point.fromBufferAttribute(from, i)) < .0061);
            }
          }
          const wrist = root.getObjectByName('hand_l'), twist = root.getObjectByName('lowerarm_twist_01_l');
          const wristRest = wrist.quaternion.clone(), twistRest = twist.quaternion.clone();
          function check(label) {
            root.updateMatrixWorld(true);
            const body = posedSurface(skin);
            for (const part of parts) {
              const cuff = posedSurface(part);
              const intersects = body.bvhcast(cuff, new Matrix4(), { intersectsTriangles: (a, b) => a.intersectsTriangle(b) });
              if (intersects) failures.push([paths[2 + tier], skin.name, label, part.name].join(' '));
              cuff.geometry.dispose();
            }
            body.geometry.dispose();
          }
          check('rest');
          for (const bend of ['rotateX', 'rotateY', 'rotateZ']) {
            for (const sign of [-1, 1]) {
              wrist.quaternion.copy(wristRest);
              twist.quaternion.copy(twistRest);
              wrist[bend](sign * .85);
              twist.rotateX(sign * .65);
              check(bend + ' and forearm twist ' + sign);
            }
          }
          wrist.quaternion.copy(wristRest);
          twist.quaternion.copy(twistRest);
          const [clip] = buildEmoteClips(root, [findGaragePreviewEmote('heart-overhead', false)]);
          const mixer = new AnimationMixer(root);
          mixer.clipAction(clip).play();
          mixer.setTime(clip.duration * .5);
          check('heart overhead');
          mixer.stopAllAction();
          mixer.uncacheRoot(root);
        } finally { model.dispose(); }
      }
    }
    assert.deepEqual(failures, []);
  } finally { await vite.close(); }
});
