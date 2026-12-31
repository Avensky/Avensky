import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, MeshStandardMaterial, Texture } from 'three';
import { applyFrontLacedTrim } from '../src/game/characters/frontLacedTrousers.ts';

test('only the masked front-laced cloth shares the live button dye', () => {
  const garment = new Group();
  const cloth = new MeshStandardMaterial({ map: new Texture() });
  const button = new MeshStandardMaterial({ color: '#9a797e' });
  const fabric = new Mesh(undefined, cloth);
  fabric.name = 'CLOTH_PANTS_01_FABRIC';
  const trim = new Mesh(undefined, button);
  trim.name = 'CLOTH_PANTS_01_TRIM';
  garment.add(fabric, trim);

  const legacyProgram = cloth.onBeforeCompile;
  applyFrontLacedTrim(garment);
  assert.equal(cloth.onBeforeCompile, legacyProgram);

  cloth.userData.frontLacedTrimMask = true;
  applyFrontLacedTrim(garment);
  const shader = { fragmentShader: '#include <map_fragment>', uniforms: {} };
  cloth.onBeforeCompile(shader);
  button.color.set('#4169a8');
  assert.equal(shader.uniforms.trouserTrim.value.getHexString(), '4169a8');
  assert.match(shader.fragmentShader, /1\.0 - sampledDiffuseColor\.a/);
  assert.match(shader.fragmentShader, /betweenBands && sampledDiffuseColor\.a > [\d.]+\) discard;/);
  assert.equal(cloth.transparent, false);
});

test('laced trousers retain skin at cuffs and only behind the selected pair’s openings', async () => {
  const { createServer } = await import('vite');
  const { Vector3, BufferGeometry, Float32BufferAttribute } = await import('three');
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { prepareLacedTrouserCoverage } = await vite.ssrLoadModule('/src/game/characters/lacedTrouserCoverage.ts');
    const { wardrobeCoverageSurface } = await vite.ssrLoadModule('/src/game/characters/wardrobeCoverage.ts');
    const panel = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([
      -.2, .10, .06, .2, .10, .06, .2, 1.04, .06, -.2, 1.04, .06,
    ], 3)).setIndex([0, 1, 2, 2, 3, 0]);
    const surface = wardrobeCoverageSurface(panel);
    try {
      const front = prepareLacedTrouserCoverage('pants-01', [surface]);
      const side = prepareLacedTrouserCoverage('pants-02', [surface]);
      function patch(x, y, z) {
        return [new Vector3(x, y, z), new Vector3(x - .004, y - .004, z),
          new Vector3(x + .004, y - .004, z), new Vector3(x, y + .008, z)];
      }
      for (const x of [-.15, .15]) {
        for (const [y, z] of [[.23, .01], [.5, .04], [.61, .06]]) {
          const leg = patch(Math.sign(x) * (y < .3 ? .135 : .11), y, z);
          assert.equal(front(...leg), false);
          assert.equal(front(...patch(leg[0].x, y, -.09)), true);
        }
        assert.equal(side(...patch(x, .23, .01)), true);
        const slit = patch(x, .76, .018);
        assert.equal(front(...slit), true);
        assert.equal(side(...slit), false);
        const border = patch(x, .76, .056);
        assert.equal(side(...border), true);
        border[1].z = .04;
        assert.equal(side(...border), false);
      }
      for (const fit of [front, side]) {
        assert.equal(fit(...patch(.08, .64, -.06)), true);
        assert.equal(fit(...patch(.08, .116, .055)), true);
        assert.equal(fit(...patch(.08, .101, .055)), false);
        assert.equal(fit(...patch(.08, 1.04, .055)), false);
        assert.equal(fit(...patch(.08, .06, .055)), false);
        assert.equal(fit(...patch(.33, .73, 0)), false);
      }
      const absent = prepareLacedTrouserCoverage('pants-02', []);
      assert.equal(absent, undefined);
    } finally {
      surface.geometry.dispose();
      panel.dispose();
    }
  } finally {
    await vite.close();
  }
});

test('open waist lacing restores both hips and excludes the resting hand and closed cloth', async () => {
  const { createServer } = await import('vite');
  const { Bone, BufferGeometry, Float32BufferAttribute, Skeleton, Uint16BufferAttribute } = await import('three');
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true }, appType: 'custom' });
  const geometry = new BufferGeometry();
  try {
    const { waistLacingSkinVertices } = await vite.ssrLoadModule('/src/game/characters/lacedTrouserCoverage.ts');
    const bones = ['pelvis', 'thigh_l', 'hand_r'].map(name => Object.assign(new Bone(), { name }));
    const points = [[-.14, .97, .02], [.14, .97, .02], [.14, .97, .02],
      [.14, .97, -.11], [.14, .80, .02], [.14, .855, .080]];
    geometry.setAttribute('position', new Float32BufferAttribute(points.flat(), 3));
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(points.flatMap((_, i) => i === 2
      ? [2, 0, 1, 0] : [0, 1, 2, 0]), 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(points.flatMap((_, i) => i === 2
      ? [.8, .1, .1, 0] : [.4, .4, .2, 0]), 4));
    assert.deepEqual([...waistLacingSkinVertices(geometry, new Skeleton(bones))], [1, 1, 0, 0, 0, 0]);
  } finally {
    geometry.dispose();
    await vite.close();
  }
});
