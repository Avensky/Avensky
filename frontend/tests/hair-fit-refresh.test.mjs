import assert from 'node:assert/strict';
import test from 'node:test';
import { Bone, BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, MeshStandardMaterial,
  Skeleton, SkinnedMesh, Uint16BufferAttribute } from 'three';
import { createServer } from 'vite';

function fixture(style) {
  const resources = new Set();
  const own = resource => { resources.add(resource); return resource; };
  const actor = new Group(), spine = new Bone(), head = new Bone();
  spine.name = 'spine_05'; head.name = 'head'; head.position.y = 1.5;
  spine.add(head); actor.add(spine); actor.updateMatrixWorld(true);
  const skeleton = own(new Skeleton([spine, head]));
  function skinned(name, geometry, bone, materialName) {
    own(geometry);
    const count = geometry.attributes.position.count;
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(Array.from({ length: count }, () => [bone, 0, 0, 0]).flat(), 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(Array.from({ length: count }, () => [1, 0, 0, 0]).flat(), 4));
    const material = own(new MeshStandardMaterial({ name: materialName }));
    const mesh = new SkinnedMesh(geometry, material);
    mesh.name = name; mesh.bind(skeleton); return mesh;
  }
  actor.add(skinned('BODY_WARDROBE', new BoxGeometry(.32, .60, .20, 16, 30, 4).translate(0, 1.22, 0), 0, 'MAT_SkinBody'));
  actor.add(skinned('CLOTH_TOP_CORSET', new BoxGeometry(.34, .31, .24).translate(0, 1.24, 0), 0, 'MAT_ClothUpper'));
  const hair = new Group(); hair.name = style;
  const positions = [], groom = [], indices = [], front = [], rear = [];
  function strand(x, z, section, heights, target) {
    const start = positions.length / 3;
    for (const [row, y] of heights.entries()) for (const dx of [-.002, .002]) {
      target.push(positions.length / 3);
      positions.push(x + dx, y, z);
      groom.push(row / (heights.length - 1), x + .5, section);
    }
    for (let row = 0; row < heights.length - 1; row++) {
      const i = start + row * 2;
      indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
    }
  }
  const heights = Array.from({ length: 35 }, (_, i) => 1.52 - i * .01);
  strand(-.075, .105, 4, heights, front);
  strand(.075, .105, style === 'Mia_01' ? 5 : 6, heights, front);
  strand(0, -.20, style === 'Mia_01' ? 8 : 6, heights, rear);
  const geometry = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('_avensky_groom', new Float32BufferAttribute(groom, 3))
    .setAttribute('color', new Float32BufferAttribute(positions.map(() => .45), 3))
    .setIndex(indices);
  geometry.computeVertexNormals();
  const locks = skinned(style + ' strands', geometry, 1, 'Wave strands');
  hair.add(locks);
  return { actor, hair, locks, front, rear, dispose() { for (const resource of resources) resource.dispose(); } };
}

test('live bra changes refresh contact fits from the source while dye edits reuse them', async t => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true },
    define: { __STAGING_ASSET_RELEASE__: 'null',
      __DRESSING_ROOM_IMPORTED_IDS__: '[]', __DRESSING_ROOM_MOBILE_IDS__: '[]', __DRESSING_ROOM_REVISION_IDS__: '[]',
      __WARDROBE_SET_IDS__: '[]', __STANDALONE_CORSET_LODS__: '{}', __BUNDLED_WARDROBE_LODS__: '{}' },
    server: { middlewareMode: true, hmr: false, ws: false }, logLevel: 'error' });
  try {
    const { prepareVillager, applyVillagerLook } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
    const { characterLook, DEFAULT_CHARACTER } = await vite.ssrLoadModule('/src/game/characters/characterCatalog.ts');
    for (const style of ['Sophie_01', 'Mia_01']) await t.test(style, () => {
      const f = fixture(style), source = f.locks.geometry;
      const snapshot = source.attributes.position.array.slice();
      let sourceDisposals = 0;
      source.addEventListener('dispose', () => sourceDisposals++);
      const model = prepareVillager(f.actor, { hairSource: f.hair, removedClothing: ['top'] });
      const choice = { ...DEFAULT_CHARACTER, removedClothing: ['top'], bra: false,
        appearance: { ...characterLook(DEFAULT_CHARACTER).appearance, hair: style } };
      const locks = model.fittedHair.children[0];
      const apply = (bra, braStyle, extra = {}) => applyVillagerLook(model, characterLook({
        ...choice, bra, appearance: { ...choice.appearance, bra_style: braStyle, ...extra },
      }));
      const positions = () => locks.geometry.attributes.position.array.slice();
      const frontDepths = () => f.front.filter(i => source.attributes.position.getY(i) < 1.27
        && source.attributes.position.getY(i) > 1.20).map(i => locks.geometry.attributes.position.getZ(i));
      const fitted = [];
      const track = () => {
        const entry = { geometry: locks.geometry, released: 0 };
        entry.geometry.addEventListener('dispose', () => entry.released++);
        fitted.push(entry); return entry.geometry;
      };
      try {
        assert(model.trialGarments, 'the actual wardrobe prepares removable upper clothing and underwear');
        apply(false);
        const bare = track(), barePositions = positions(), bareDepths = frontDepths();
        assert.notEqual(bare, source);
        apply(true);
        const classic = track(), classicPositions = positions(), classicDepths = frontDepths();
        assert.equal(model.root.getObjectByName('wardrobe-underwear-bra').visible, true);
        assert.notEqual(classic, bare, 'showing the real bra recalculates its contact surface');
        assert(classicDepths.some((z, i) => z > bareDepths[i] + .0003), 'front hair follows the added fabric');
        apply(true, 'push-up');
        const padded = track(), paddedDepths = frontDepths();
        assert.equal(model.root.getObjectByName('wardrobe-underwear-bra-push-up').visible, true);
        assert.equal(model.root.getObjectByName('wardrobe-underwear-bra').visible, false);
        assert.notEqual(padded, classic, 'switching to the actual padded bra refreshes the fit');
        assert(paddedDepths.some((z, i) => z > classicDepths[i] + .0003), 'the new padding is represented by the hair surface');
        const paddedPositions = positions();
        apply(true, 'push-up', { hair_color: 'copper', color: '#654321' });
        assert.equal(locks.geometry, padded, 'dye-only edits do not rerun the geometry fitter');
        assert.deepEqual(positions(), paddedPositions);
        apply(true);
        track();
        assert.deepEqual(positions(), classicPositions, 'undoing the bra style reproduces the original classic fit');
        apply(false);
        track();
        assert.deepEqual(positions(), barePositions, 'removing the bra returns to the original bare fit');
        if (style === 'Mia_01') {
          const tip = f.rear.at(-1);
          assert(locks.geometry.attributes.position.getY(tip) > source.attributes.position.getY(tip), 'the authored tail shortening is present');
          for (const entry of fitted) assert.equal(entry.geometry.attributes.position.getY(tip), bare.attributes.position.getY(tip),
            'refitting never compounds the tail shortening');
        }
        assert.deepEqual(source.attributes.position.array, snapshot, 'the shared private export is unchanged');
        assert.equal(sourceDisposals, 0);
      } finally {
        model.dispose();
        assert.equal(locks.geometry, source, 'disposing the actor restores the source geometry');
        assert(fitted.every(entry => entry.released === 1), 'each replaced fit is released exactly once');
        assert.equal(sourceDisposals, 0, 'the actor does not release shared source geometry');
        f.dispose();
      }
    });
  } finally { await vite.close(); }
});
