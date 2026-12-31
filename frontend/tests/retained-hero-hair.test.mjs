import test from 'node:test';
import assert from 'node:assert/strict';
import { Bone, BoxGeometry, Group, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three';
import { createServer } from 'vite';

test('a retained garage hero finishes its pending selected hairstyle without requesting another body or garment set', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    define: { __FITTED_HAIR_IDS__: JSON.stringify(['Space_Buns']), __STAGING_ASSET_RELEASE__: 'null' },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error' });
  const geometry = new BoxGeometry(), material = new MeshStandardMaterial();
  const bones = [new Bone(), new Bone()]; bones[0].name = 'root'; bones[1].name = 'head'; bones[0].add(bones[1]);
  const skeleton = new Skeleton(bones);
  try {
    const { resolveRetainedWardrobePreview } = await vite.ssrLoadModule('/src/game/characters/wardrobePreviewAssets.ts');
    const { characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const scene = new Group(), body = new SkinnedMesh(geometry, material); body.name = 'BODY_WARDROBE';
    scene.add(body, bones[0]); body.bind(skeleton);
    const hairScene = new Group(), hair = new Group(); hair.name = 'Space_Buns';
    const locks = new SkinnedMesh(geometry, material); locks.bind(skeleton); hair.add(locks); hairScene.add(hair);
    const look = characterLook({ id: 'mara-vega', outfit: 'dockwear', appearance: {
      hair: 'Space_Buns', hair_color: 'original', skin: 'original', headwear: 'hat', color: 'original',
    } });
    const retained = { scene, look, garments: [] };
    const waiting = resolveRetainedWardrobePreview(retained, {});
    assert.equal(waiting.preview, retained, 'the visible prepared hero survives a slow optional download');
    assert.deepEqual(waiting.pendingUrls, [], 'there are no duplicate portrait, body or garment requests');
    assert.equal(waiting.optionalHairUrl, '/models/characters/female/wardrobe/alpha/space-buns.glb');
    const loaded = { [waiting.optionalHairUrl]: hairScene };
    const complete = resolveRetainedWardrobePreview(retained, loaded, retained);
    assert.equal(complete.preview.scene, retained.scene); assert.equal(complete.preview.garments, retained.garments);
    assert.equal(complete.preview.hairSource, hair, 'the selected fit becomes eligible for the next committed rig');
    assert.equal(complete.optionalHairUrl, undefined);
    assert.equal(resolveRetainedWardrobePreview(retained, loaded, complete.preview).preview, complete.preview,
      'a settled attachment cannot trigger an endless render/reprepare loop');
    const failed = resolveRetainedWardrobePreview(retained, { [waiting.optionalHairUrl]: null });
    assert.equal(failed.preview, retained); assert.equal(failed.optionalHairUrl, undefined, 'settled optional failure does not retry every frame');
    assert.equal(resolveRetainedWardrobePreview(complete.preview, {}).preview, complete.preview,
      'an already fitted hair source needs no new load on subsequent handoffs');
  } finally { skeleton.dispose(); geometry.dispose(); material.dispose(); await vite.close(); }
});
