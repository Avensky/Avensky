import assert from 'node:assert/strict';
import test from 'node:test';
import { Bone, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, BufferGeometry, SphereGeometry, Float32BufferAttribute, Uint16BufferAttribute, Uint32BufferAttribute, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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
    const { scalpContactGeometry } = await vite.ssrLoadModule('/src/game/characters/fittedWardrobe/scalpContact.ts');
    const { bindFittedHair } = await vite.ssrLoadModule('/src/game/characters/fittedHair.ts');
    const { hairPortraitFitRevision } = await vite.ssrLoadModule('/src/game/characters/catalogHairImage.ts');
    for (const [rig, center] of [['RCut_', new Vector3(-.0016, 1.682, .053)], ['VCut_', new Vector3(0, 1.575, .016)]]) {
      await t.test(rig + 'fits the scalp and preserves the knot, neck and skinning', () => {
        const head = new SphereGeometry(.09, 128, 64).translate(...center.toArray());
        const indices = head.index.array.slice();
        const source = fixture(7, [0, 1, 2, 3, 4, 5, 6, 1, 2]);
        const p = source.attributes.position;
        const points = [[0, .5, .866, .083], [1, .4, 0, .095], [0, .7, -.7, .084],
          [0, 1, 0, .17], [0, -1, 0, .09], [0, 1, 0, .046], [0, .5, .866, .088]];
        for (const [i, [x, y, z, r]] of points.entries()) {
          const v = new Vector3(x, y, z).normalize().multiplyScalar(r).add(center);
          p.setXYZ(i, ...v.toArray());
        }
        const original = p.array.slice(), style = rig + '02';
        const fit = scalpContactGeometry(style, source, 'Chestnut STRAIGHT', head);
        const base = scalpContactGeometry(style, source, 'Under strands', head);
        const distance = (g, i) => new Vector3().fromBufferAttribute(g.attributes.position, i).distanceTo(center);
        for (const i of [0, 1, 2]) {
          assert(distance(base, i) > .0904 && distance(base, i) < .0912);
          assert(distance(fit, i) > .0918 && distance(fit, i) < .094);
        }
        assert.deepEqual(fit.attributes.position.array.slice(9, 18), original.slice(9, 18));
        assert(distance(fit, 6) > distance(fit, 0), 'overlapping roots retain depth order');
        const hair = new Group(), bone = new Bone(), skeleton = new Skeleton([bone]);
        hair.name = style; bone.name = 'head';
        const mesh = new SkinnedMesh(source, new MeshStandardMaterial({ name: 'Chestnut STRAIGHT' }));
        mesh.bind(skeleton); hair.add(mesh);
        const bound = bindFittedHair(hair, skeleton, head);
        assert.equal(bound.children.length, 1);
        assert.equal(bound.children[0].geometry, fit);
        assert.equal(bound.children[0].skeleton.bones[0], bone);
        assert.equal(mesh.geometry, source);
        bound.children[0].skeleton.dispose(); skeleton.dispose(); mesh.material.dispose();
        assert.deepEqual(p.array, original);
        assert.deepEqual(head.index.array, indices);
        assert.equal(fit.index, source.index);
        for (const k of ['skinIndex', 'skinWeight', 'normal', 'color']) assert.equal(fit.attributes[k], source.attributes[k]);
        assert.equal(scalpContactGeometry(style, source, 'Chestnut STRAIGHT', head), fit);
        assert.equal(scalpContactGeometry(style, source, 'Under strands'), undefined);
        assert.equal(scalpContactGeometry('Jasmine_01', source, 'Under strands', head), undefined);
        assert.equal(hairPortraitFitRevision(style), 'shared-cut-dye-v1');
        const larger = new SphereGeometry(.093, 128, 64).translate(...center.toArray());
        assert(distance(scalpContactGeometry(style, source, 'Under strands', larger), 0) > .0934);
        const loose = scalpContactGeometry(rig + '18', source, 'Chestnut CURLY', head);
        assert(distance(loose, 1) < .095 && distance(loose, 1) > .092);
        let disposed = 0;
        fit.addEventListener('dispose', () => disposed++);
        source.dispose(); larger.dispose(); head.dispose();
        assert.equal(disposed, 1);
      });

      await t.test(rig + 'tucks short sides behind both ears and keeps loose lengths outside', () => {
        const head = mergeGeometries([
          new SphereGeometry(.09, 96, 48).scale(.7, 1, 1),
          ...[-1, 1].map(sign => new SphereGeometry(.015, 24, 16).scale(1, 1.55, .77).translate(sign * .065, -.021, -.013)),
        ]).translate(...center.toArray());
        const points = [[.072, -.021, -.013], [-.072, -.021, -.013], [.079, -.021, .021], [-.079, -.021, .021],
          [0, .024, .126], [0, -.072, -.096], [0, .10, 0], [.079, -.021, -.030], [-.079, -.021, -.030], [.065, .018, 0], [0, .119, 0]];
        const source = fixture(points.length, [0, 2, 4, 1, 3, 5]);
        points.forEach((v, i) => source.attributes.position.setXYZ(i, ...new Vector3(...v).add(center).toArray()));
        const at = (style, i, mat = 'Chestnut STRAIGHT') => new Vector3().fromBufferAttribute(
          scalpContactGeometry(style, source, mat, head).attributes.position, i).sub(center);
        for (const cut of ['01', '02', '03', '04', '05', '06', '10', '13', '15', '17', '19', '20']) {
          for (const sign of [1, -1]) {
            const i = sign === 1 ? 0 : 1;
            const tucked = at(rig + cut, i);
            assert(tucked.x * sign > .052 && tucked.x * sign < .065 && tucked.z < -.017, cut + ' exposes the ear');
            const fold = at(rig + cut, 7 + i);
            assert(fold.x * sign > .050 && fold.x * sign < .066, cut + ' follows the skull behind the ear');
            const sideburn = at(rig + cut, i + 2).x * sign;
            assert(sideburn > .058 && sideburn < .066, 'sideburn touches the cheek in front of the ear');
          }
          assert(at(rig + cut, 4).z < .116, 'fringe comes back toward the forehead');
        }
        for (const cut of ['14', '18']) {
          assert(at(rig + cut, 0).x > .080 && at(rig + cut, 1).x < -.080, 'loose lengths clear the rim');
        }
        assert(at(rig + '10', 5).z > -.084, 'broken side part follows the nape');
        const roots = at(rig + '01', 6, 'Under strands').y;
        const outer = at(rig + '01', 10).y;
        assert(roots > .097 && roots < outer && outer - roots < .004, 'swept layers stay just above their backing');
        assert(at(rig + '01', 9, 'Under strands').y < .006, 'swept backing covers the upper ear gap');
        const nape = -at(rig + '01', 5).z;
        assert(nape > .052 && nape < .074, 'swept ends stay against the taper of the neck');
        for (const cut of ['10', '17', '19', '20']) {
          const layer = at(rig + cut, 7, 'Under strands');
          assert(layer.y < -.040 && layer.x < .062, 'backing follows the groove behind the ear');
        }
        if (rig === 'RCut_') {
          for (const style of ['Rook_Mia', 'Rook_Camille', 'Rook_Bridget', 'Rook_Yuki']) {
            assert.equal(hairPortraitFitRevision(style), 'scalp-contact-v3');
            assert(at(style, 0).x > .080);
            assert(at(style, 4).distanceTo(new Vector3(...points[4])) < 1e-6);
          }
          assert.equal(scalpContactGeometry('Rook_Mia', source, 'Mia ponytail tie', head), undefined);
        }
        source.dispose(); head.dispose();
      });
    }

    await t.test('tied locs seat each tube and both cards together and preserve hanging ends', () => {
      const center = new Vector3(-.0016, 1.682, .053);
      const head = new SphereGeometry(.09, 128, 64).translate(...center.toArray());
      const points = [], uv = [], indices = [], starts = [];
      // Seventeen locs, each with a core, shell and two strand cards.
      for (let loc = 0; loc < 17; loc++) {
        for (const [layer, size] of [99, 99, 39, 39].entries()) {
          const first = points.length / 3, width = size === 99 ? 7 : 3;
          starts.push(first);
          for (let i = 0; i < size; i++) {
            const row = Math.floor(i / width), across = i % width - (width - 1) / 2;
            const y = .02 + row * (loc < 2 ? -.008 : .005);
            points.push(center.x + (loc - 8) * .005 + across * .0005, center.y + y, center.z + .10 + layer * .0004);
            uv.push(layer === 0 ? .2 : .6, 1 - row / 16);
            const v = first + i;
            if (i >= width) indices.push(v - width, v, i % width ? v - 1 : v - width + 1);
          }
        }
      }
      const source = fixture(points.length / 3, indices);
      source.attributes.position.array.set(points);
      source.setAttribute('uv', new Float32BufferAttribute(uv, 2));
      const original = source.attributes.position.array.slice();
      const fit = g => scalpContactGeometry('RCut_08', g, 'Chestnut DREADLOCKS', head).attributes.position;
      const moved = fit(source);
      const at = (p, i) => new Vector3().fromBufferAttribute(p, i);
      const delta = i => at(moved, i).sub(at(source.attributes.position, i));
      const root = starts[8 * 4];
      assert(Math.abs(at(moved, root + 3).distanceTo(center) - .087) < .0002);
      assert(Math.abs(at(moved, root + 7 + 3).distanceTo(center) - .093) < .0002);
      for (const [layer, first] of starts.slice(8 * 4, 9 * 4).entries()) {
        for (let i = 0; i < (layer < 2 ? 7 : 3); i++) {
          assert(delta(first + i).distanceTo(delta(root)) < 1e-6, 'preserve ring shape and layer spacing');
        }
      }
      assert(delta(0).length() > .01, 'the hanging loc attaches at the forehead');
      for (const [layer, first] of starts.slice(0, 8).entries()) {
        const end = starts[layer + 1], drop = first + 5 * (layer % 4 < 2 ? 7 : 3);
        const shift = new Vector3(-.004, 0, -.021);
        for (let i = drop; i < end; i++) assert(delta(i).distanceTo(shift) < 1e-6);
      }
      const vesper = new Vector3(0, 1.575, .016);
      const face = new SphereGeometry(.085, 96, 48).translate(...vesper.toArray());
      const shared = scalpContactGeometry('VCut_08', source, 'Chestnut DREADLOCKS', face);
      assert(Math.abs(at(shared.attributes.position, root + 3).distanceTo(vesper) - .082) < .0003);
      assert.equal(shared.attributes.skinWeight, source.attributes.skinWeight);
      assert.equal(shared.attributes.uv, source.attributes.uv);
      const unknown = source.clone();
      unknown.attributes.uv.setX(starts[1], .2); // Extra core makes the layout ambiguous.
      assert.equal(scalpContactGeometry('VCut_08', unknown, 'Chestnut DREADLOCKS', face), undefined);
      face.dispose();
      const fallback = fit(unknown);
      const radius = at(fallback, root + 3).distanceTo(center);
      assert(radius > .09 && radius < .101, 'unknown topology uses ordinary scalp contact');
      assert.deepEqual(source.attributes.position.array, original);
      unknown.dispose(); source.dispose(); head.dispose();
    });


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
