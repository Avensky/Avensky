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

test('court sleeves share seams as the wrist bends and stop before the hand ruffle', async () => {
  const { Bone, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } = await import('three');
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true }, appType: 'custom' });
  const skeleton = new Skeleton(['l', 'r'].flatMap((side, i) =>
    [['upperarm', .128, 1.355, -.026], ['lowerarm', .278, 1.162, -.026], ['hand', .399, 1.022, .097]].map(([joint, x, y, z]) => {
      const bone = new Bone();
      bone.name = joint + '_' + side;
      bone.position.set(i ? -x : x, y, z);
      bone.updateMatrixWorld();
      return bone;
    })));
  const garment = new Group();
  const cloth = (name, points, uv) => {
    const geometry = new BufferGeometry().setIndex(points.map((_, i) => i))
      .setAttribute('position', new Float32BufferAttribute(points.flat(), 3))
      .setAttribute('uv', new Float32BufferAttribute(uv.flat(), 2))
      .setAttribute('skinIndex', new Uint16BufferAttribute(points.flatMap(() => [1, 0, 0, 0]), 4))
      .setAttribute('skinWeight', new Float32BufferAttribute(points.flatMap(() => [1, 0, 0, 0]), 4));
    geometry.computeVertexNormals();
    const mesh = new SkinnedMesh(geometry);
    mesh.name = name;
    mesh.bind(skeleton);
    garment.add(mesh);
    return mesh;
  };
  const sleeve = cloth('CLOTH_MEDIEVAL_04_2_1', [
    [.35, 1.08, .03], [.36, 1.03, .12], [.40, 1.05, .10],
    [.36, 1.03, .12], [.44, .96, .16], [.40, 1.05, .10],
    [.44, .96, .16], [.47, .93, .20], [.45, .94, .18],
  ], [[.31, .66], [.4, .70], [.39, .74], [.50, .886], [.57, .936], [.58, .886], [.50, .96], [.52, .96], [.56, .95]]);
  const silk = cloth('CLOTH_MEDIEVAL_04_3_1', [
    [-.16, 1.30, .04], [.16, 1.30, .04], [0, 1.15, .10],
    [.16, 1.30, .04], [.34, 1.16, .07], [.37, 1.10, .08],
    [-.16, 1.30, .04], [-.34, 1.16, .07], [-.37, 1.10, .08],
  ], Array.from({ length: 9 }, () => [0, 0]));
  const original = sleeve.geometry;
  try {
    const { rebuildCourtSleeves } = await vite.ssrLoadModule('/src/game/characters/dressSleeves.ts');
    assert.equal(rebuildCourtSleeves(garment).length, 2);
    assert.deepEqual([...silk.geometry.index.array], [0, 1, 2]);
    assert.deepEqual([...sleeve.geometry.index.array], [0, 1, 2, 3, 4, 5]);
    assert.equal(original.index.count, 9);
    assert.notEqual(original, sleeve.geometry);
    assert.deepEqual(sleeve.geometry.attributes.uv.array, original.attributes.uv.array);
    const wrist = skeleton.bones[2];
    assert(sleeve.getVertexPosition(4, new Vector3()).distanceTo(wrist.position) < .045);
    wrist.rotateX(.85);
    wrist.updateMatrixWorld();
    for (const [a, b] of [[1, 3], [2, 5]]) {
      assert(sleeve.getVertexPosition(a, new Vector3()).distanceTo(sleeve.getVertexPosition(b, new Vector3())) < 1e-6);
    }
    assert.equal(rebuildCourtSleeves(garment), undefined);
  } finally {
    await vite.close();
  }
});
