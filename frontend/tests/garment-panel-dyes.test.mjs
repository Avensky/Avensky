import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three';
import { createServer } from 'vite';

test('court sleeves and the last rear flounce follow their matching live dyes without changing cached panels', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { matchGarmentPanelDyes } = await vite.ssrLoadModule('/src/game/characters/garmentPanelDyes.ts');
    for (const [sourceName, targetName, uv] of [
      ['CLOTH_MEDIEVAL_04_2_1', 'CLOTH_MEDIEVAL_04_3_1', [[.30, .70], [.20, .72], [.50, .86], [.25, .88]]],
      ['CLOTH_PANTS_04_FABRIC', 'CLOTH_PANTS_04_TRIM', [[.12, .35], [.12, .43], [.38, .37], [.54, .35]]],
    ]) {
      const garment = new Group();
      const cached = new BufferGeometry().setIndex(Array.from({ length: 12 }, (_, i) => i));
      cached.setAttribute('uv', new Float32BufferAttribute(uv.flatMap(pair => [...pair, ...pair, ...pair]), 2));
      const original = new MeshStandardMaterial({ color: '#ae78a5' });
      const panel = new Mesh(cached, original);
      const target = new Mesh(undefined, new MeshStandardMaterial());
      panel.name = sourceName;
      target.name = targetName;
      garment.add(panel, target);
      const owned = [];
      matchGarmentPanelDyes(garment, owned);
      matchGarmentPanelDyes(garment, owned);
      assert.equal(owned.length, 1);
      assert.equal(owned[0], panel.geometry);
      assert.equal(cached.groups.length, 0);
      assert.deepEqual([...cached.index.array], Array.from({ length: 12 }, (_, i) => i));
      assert.deepEqual([...panel.geometry.index.array], [3, 4, 5, 9, 10, 11, 0, 1, 2, 6, 7, 8]);
      assert.deepEqual(panel.geometry.groups, [
        { start: 0, count: 6, materialIndex: 0 }, { start: 6, count: 6, materialIndex: 1 },
      ]);
      target.material.color.set('#e0b46e');
      assert.equal(panel.material[0].color.getHexString(), 'ae78a5');
      assert.equal(panel.material[1].color.getHexString(), 'e0b46e');
    }
  } finally {
    await vite.close();
  }
});
