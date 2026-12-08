import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createServer } from 'vite';

const catalog = JSON.parse(await readFile(new URL('../../packages/wardrobe-catalog/swimwear-exports.json', import.meta.url)));
const base = { id: 'mara-vega', outfit: 'dockwear' };
const top = 'vesper-swim-11-top', bottom = 'vesper-swim-15-bottom';
const preview = { ...base, removedClothing: ['top', 'corset', 'skirt'], bra: true };

test('Vesper can mix separately fitted foundations and retain the selection and dyes under outerwear', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, logLevel: 'error' });
  try {
    const { setWardrobeGarment, setWardrobeRemoval } = await vite.ssrLoadModule('/src/game/characters/wardrobeGarments.ts');
    const { characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const { clothingColors, clothingColorKey, wornClothing, withClothingColors } = await vite.ssrLoadModule('/src/game/characters/clothingPieces.ts');
    const { publicHubCharacter } = await vite.ssrLoadModule('/src/game/hub/hubCharacters.ts');
    const both = setWardrobeGarment(setWardrobeGarment(preview, 'bra', top), 'briefs', bottom);
    assert.deepEqual(both.garments, { bra: top, briefs: bottom });
    assert.deepEqual(wornClothing(both).filter(piece => ['bra', 'briefs'].includes(piece)).sort(), ['bra', 'briefs']);
    const dyed = withClothingColors(withClothingColors(both, 'bra', { color: '#543489' }), 'briefs', { color: '#201f26' });
    assert.deepEqual(dyed.appearance.item_colors, { [top + ':bra']: { color: '#543489' }, [bottom + ':briefs']: { color: '#201f26' } });
    const covered = setWardrobeGarment(setWardrobeGarment(dyed, 'top', 'top-03'), 'pants', 'pants-01');
    assert.deepEqual(covered.garments, { bra: top, briefs: bottom, pants: 'pants-01', top: 'top-03' });
    assert(!wornClothing(covered).some(piece => ['bra', 'briefs'].includes(piece)));
    const restored = setWardrobeRemoval(setWardrobeRemoval(covered, 'top', true), 'skirt', true);
    assert.equal(clothingColors(characterLook(restored), 'bra').color, '#543489');
    assert.equal(publicHubCharacter(JSON.parse(JSON.stringify(restored))), true);
    assert.equal(publicHubCharacter({ ...restored, garments: { bra: bottom } }), false);
    assert.equal(publicHubCharacter({ ...restored, garments: { bra: top }, appearance: { ...restored.appearance, item_colors: { [bottom + ':bra']: { color: '#201f26' } } } }), false);
    assert.equal(setWardrobeGarment(both, 'briefs', top), both);
    const stockTop = setWardrobeGarment(dyed, 'bra');
    assert.equal(stockTop.garments.briefs, bottom);
    assert.equal(clothingColorKey(stockTop, 'bra'), 'underwear:bra');
    assert.equal(clothingColors(characterLook(stockTop), 'bra'), undefined);
    assert.equal(clothingColorKey(preview, 'briefs'), 'underwear:briefs');
    assert.equal(setWardrobeGarment({ id: 'jules-okafor', outfit: 'race-crew' }, 'bra', top).garments, undefined);
    assert.equal(catalog.filter(item => item.slot === 'dress').length, 1);
    assert.equal(catalog.filter(item => item.slot === 'skirt').length, 1);
  } finally {
    await vite.close();
  }
});

test('private swimwear exports bind, draw independently, reset their fabric dyes and replace the built-in cut', {
  skip: !(process.env.VESPER_SWIM_MODELS && process.env.VESPER_ACTOR && process.env.VESPER_BODY) && 'Supply the private fit directory, actor and body donor',
}, async () => {
  const { join } = await import('node:path');
  const { clone } = await import('three/addons/utils/SkeletonUtils.js');
  const { loadWardrobeGeometry } = await import('../scripts/load-wardrobe-geometry.mjs');
  const load = async path => loadWardrobeGeometry(await readFile(path));
  const [actor, donor] = await Promise.all([load(process.env.VESPER_ACTOR), load(process.env.VESPER_BODY)]);
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, logLevel: 'error' });
  try {
    const { prepareWardrobeGarments, hasBindableWardrobeGarment } = await vite.ssrLoadModule('/src/game/characters/wardrobeGarmentFit.ts');
    const { characterLook } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    const { getWardrobeActorBody } = await vite.ssrLoadModule('/src/game/characters/wardrobeBody.ts');
    const { withClothingColors } = await vite.ssrLoadModule('/src/game/characters/clothingPieces.ts');
    for (let i = 1; i <= 15; i++) {
      const stem = 'vesper-swim-' + String(i).padStart(2, '0') + '-';
      const items = catalog.filter(item => item.id.startsWith(stem));
      const outfit = { ...base, garments: Object.fromEntries(items.map(item => [item.slot, item.id])),
        removedClothing: i === 2 ? [] : i === 3 ? ['top', 'corset'] : ['top', 'corset', 'skirt'], bra: true };
      const root = clone(actor);
      const skeleton = getWardrobeActorBody(root).skeleton;
      const sources = await Promise.all(items.map(async item => {
        const scene = await load(join(process.env.VESPER_SWIM_MODELS, item.id + '.glb'));
        assert(hasBindableWardrobeGarment({ item, scene }, skeleton), item.id);
        return { item, scene };
      }));
      const fitted = prepareWardrobeGarments(root, sources, donor.getObjectByName('BODY_WARDROBE'), undefined, outfit.removedClothing);
      try {
        fitted.apply(characterLook(outfit));
        assert(root.getObjectByName('fitting-room-body')?.visible, stem + ' missing full donor');
        assert(!root.getObjectByName('wardrobe-underwear-briefs'), stem + ' duplicate briefs');
        assert(!root.getObjectByName('wardrobe-underwear-bra'), stem + ' duplicate bra');
        for (const item of items) {
          const group = root.getObjectByName('wardrobe-' + item.id);
          assert(group?.visible, item.id + ' hidden');
          const dyed = withClothingColors(outfit, item.piece, { color: '#734da0' });
          let primitiveCount = 0;
          const materials = [];
          group.traverse(mesh => {
            if (!mesh.isMesh) return;
            primitiveCount++;
            assert.equal(mesh.skeleton, skeleton, 'piece must animate on the actor skeleton');
            for (const material of [mesh.material].flat()) {
              if ((material.userData.tintChannel ?? 'fabric') === 'fabric') materials.push([material, material.color.getHexString()]);
            }
          });
          assert(primitiveCount && materials.length, item.id + ' has no bound fabric');
          fitted.apply(characterLook(dyed));
          for (const [m] of materials) assert.equal(m.color.getHexString(), '734da0');
          fitted.apply(characterLook(outfit));
          for (const [m, color] of materials) assert.equal(m.color.getHexString(), color);
        }
      } finally {
        fitted.dispose();
        assert(!root.getObjectByName('fitting-room-garments'));
      }
    }
  } finally {
    await vite.close();
  }
});
