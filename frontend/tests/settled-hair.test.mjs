import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute, Uint32BufferAttribute, Vector3 } from 'three';
import { createServer } from 'vite';

function fixture(vertices, indices) {
  const source = new BufferGeometry();
  source.setAttribute('position', new Float32BufferAttribute(new Float32Array(vertices * 3), 3));
  source.setAttribute('normal', new Float32BufferAttribute(new Float32Array(vertices * 3), 3));
  source.setAttribute('color', new Float32BufferAttribute(new Float32Array(vertices * 3).fill(.5), 3));
  source.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(vertices * 4), 4));
  source.setAttribute('skinWeight', new Float32BufferAttribute(new Float32Array(vertices * 4), 4));
  source.setIndex(new Uint32BufferAttribute(new Uint32Array(indices), 1));
  return source;
}

function strand(source, start, points, seed) {
  const p = source.attributes.position, n = source.attributes.normal, groom = source.attributes._avensky_groom;
  for (const [ring, [x, y, z]] of points.entries()) {
    for (let corner = 0; corner < 3; corner++) {
      const i = start + ring * 3 + corner, angle = corner * Math.PI * 2 / 3;
      p.setXYZ(i, x + Math.cos(angle) * .0004, y, z + Math.sin(angle) * .0004);
      n.setXYZ(i, Math.cos(angle), 0, Math.sin(angle));
      groom.setXYZ(i, ring / (points.length - 1), seed, 6);
    }
  }
}

test('bow and loose end fits preserve source assets, binding channels and geometry ownership', async t => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error' });
  try {
    const { settledHairGeometry } = await vite.ssrLoadModule('/src/game/characters/fittedWardrobe/settledHair.ts');
    await t.test('the ribbon moves rigidly outside its hair without changing the hairstyle or weights', () => {
      const source = fixture(4897, 28719), p = source.attributes.position;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, (i % 31) * .002 - .03, 1.52 + (i % 13) * .002, -.10 + (i % 7) * .002);
      const original = p.array.slice();
      const fitted = settledHairGeometry('Jasmine_01', source, 'BowAcc');
      assert(fitted);
      assert.notEqual(fitted.attributes.position, p);
      for (let i = 0; i < p.count; i++) {
        assert.equal(fitted.attributes.position.getX(i), p.getX(i));
        assert(Math.abs(fitted.attributes.position.getY(i) - p.getY(i) - .004) < 1e-6);
        assert(Math.abs(fitted.attributes.position.getZ(i) - p.getZ(i) + .012) < 1e-6);
      }
      for (const key of ['normal', 'color', 'skinIndex', 'skinWeight']) assert.equal(fitted.attributes[key], source.attributes[key]);
      assert.equal(fitted.index, source.index);
      assert.deepEqual(p.array, original);
      assert.equal(settledHairGeometry('Jasmine_01', source, 'BowAcc'), fitted);
      assert.equal(settledHairGeometry('Jasmine_01', source, 'Wave strands'), undefined);
      assert.equal(settledHairGeometry('Sophie_01', source, 'BowAcc'), undefined);
      let disposed = 0;
      fitted.addEventListener('dispose', () => disposed++);
      source.dispose();
      assert.equal(disposed, 1);
      source.dispose();
      assert.equal(disposed, 1, 'the source disposal listener is released');
    });

    await t.test('only outward loose tips bend down; rooted sections and hanging strands stay exact', () => {
      const source = fixture(164644, 931869);
      source.setAttribute('_avensky_groom', new Float32BufferAttribute(new Float32Array(164644 * 3), 3));
      const points = [[0,1.64,-.05],[0,1.60,-.08],[0,1.54,-.10],[0,1.48,-.10],[0,1.43,-.10],
        [.005,1.40,-.11],[.012,1.38,-.14],[.02,1.375,-.18]];
      strand(source, 0, points, .25);
      strand(source, 24, [[-.03,1.62,-.09],[-.03,1.57,-.09],[-.03,1.52,-.09],[-.03,1.47,-.09],
        [-.03,1.42,-.09],[-.03,1.37,-.09],[-.03,1.32,-.09],[-.03,1.27,-.09]], .75);
      const original = source.attributes.position.array.slice();
      const originalNormals = source.attributes.normal.array.slice();
      const fitted = settledHairGeometry('Elara_01', source, 'Wave strands');
      assert(fitted);
      const p = fitted.attributes.position;
      assert.deepEqual(p.array.slice(0, 15 * 3), original.slice(0, 15 * 3), 'root and upper 60% stay exact');
      assert.deepEqual(p.array.slice(24 * 3), original.slice(24 * 3), 'hanging lock, crown and underlayer stay exact');
      assert(p.getY(21) < source.attributes.position.getY(21) - .010, 'the outward tip drops');
      assert(p.getZ(21) > source.attributes.position.getZ(21) + .010, 'the back tip rests closer to the body');
      for (let i = 0; i < 24; i++) {
        const distance = new Vector3().fromBufferAttribute(p, i).distanceTo(new Vector3().fromBufferAttribute(source.attributes.position, i));
        assert(distance < .06, 'the adjustment stays local');
        assert(Math.abs(new Vector3().fromBufferAttribute(fitted.attributes.normal, i).length() - 1) < 1e-5);
      }
      for (const key of ['color', 'skinIndex', 'skinWeight', '_avensky_groom']) assert.equal(fitted.attributes[key], source.attributes[key]);
      assert.equal(fitted.index, source.index);
      assert.deepEqual(source.attributes.position.array, original);
      assert.deepEqual(source.attributes.normal.array, originalNormals);
      assert.equal(settledHairGeometry('Elara_01', source, 'Wave strands'), fitted);
      assert.equal(settledHairGeometry('Flora_01', source, 'Wave strands'), undefined);
      let disposed = 0;
      fitted.addEventListener('dispose', () => disposed++);
      source.dispose();
      assert.equal(disposed, 1);
      const rebuilt = settledHairGeometry('Elara_01', source, 'Wave strands');
      assert.notEqual(rebuilt, fitted, 'source release clears the shared fit');
      source.dispose();
    });

    await t.test('different exports and missing groom metadata keep their source geometry', () => {
      const unknown = fixture(12, 12);
      assert.equal(settledHairGeometry('Jasmine_01', unknown, 'BowAcc'), undefined);
      assert.equal(settledHairGeometry('Elara_01', unknown, 'Wave strands'), undefined);
      unknown.dispose();
      const noGroom = fixture(164644, 931869);
      assert.equal(settledHairGeometry('Elara_01', noGroom, 'Wave strands'), undefined);
      noGroom.dispose();
    });
  } finally { await vite.close(); }
});
