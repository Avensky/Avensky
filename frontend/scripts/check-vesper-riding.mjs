// Run from frontend with node scripts/check-vesper-riding.mjs after materializing the character assets.
// Exercise both actor tiers using the game resolver. A missing preferred source is a failure.
// This checks opaque corset–trouser contacts, not the body, other garments or visual quality.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'vite';
import { MeshBVH } from 'three-mesh-bvh';
import { AnimationMixer, Group, Vector3, Float32BufferAttribute, BufferGeometry, Matrix4 } from 'three';
import { loadWardrobeGeometry } from './load-wardrobe-geometry.mjs';

const directory = '/models/characters/';
function lods(path) {
  const entries = {};
  for (const file of readdirSync('public' + directory + path)) {
    const match = /^(.+)\.(garage|mobile)\.glb$/.exec(file);
    if (match) (entries[match[1]] ??= { garage: false, mobile: false })[match[2]] = true;
  }
  return entries;
}
globalThis.__STANDALONE_CORSET_LODS__ = lods('female/wardrobe/corsets');
globalThis.__BUNDLED_WARDROBE_LODS__ = lods('wardrobe');

const sources = new Map();
function load(url) {
  if (!sources.has(url)) sources.set(url, loadWardrobeGeometry(readFileSync('public' + url)));
  return sources.get(url);
}

function meshes(group) {
  const visible = [];
  group.traverseVisible(mesh => {
    if (mesh.isSkinnedMesh && mesh.geometry.drawRange.count > 0) visible.push(mesh);
  });
  return visible;
}

function posedSurface(mesh) {
  const { index, drawRange, attributes } = mesh.geometry;
  const point = new Vector3();
  const positions = new Float32BufferAttribute(attributes.position.count * 3, 3);
  for (let i = 0; i < positions.count; ++i) {
    mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
    positions.setXYZ(i, point.x, point.y, point.z);
  }
  const indices = index.array.subarray(drawRange.start, drawRange.start + drawRange.count);
  assert(indices.length > 0);
  const geometry = new BufferGeometry().setAttribute('position', positions).setIndex(Array.from(indices));
  return new MeshBVH(geometry, { indirect: true, maxLeafSize: 5 });
}

const identity = new Matrix4();
function checkContacts(upper, lower, label) {
  const surfaces = group => meshes(group).filter(mesh => !mesh.material.transparent).map(posedSurface);
  const top = surfaces(upper), bottom = surfaces(lower);
  assert(top.length && bottom.length, label + ' missing surfaces');
  for (const a of top) for (const b of bottom) {
    const hit = a.bvhcast(b, identity, {
      intersectsTriangles(first, second) { return first.intersectsTriangle(second); },
    });
    assert(!hit, label + ' crosses riding trousers');
  }
}

const vite = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true }, logLevel: 'silent',
});
const actor = name => vite.ssrLoadModule('/src/game/characters/' + name + '.ts');
try {
  const { prepareVillager, applyVillagerLook } = await actor('villagerModel');
  const { DEFAULT_CHARACTER, characterLook } = await actor('characterCatalog');
  const { getWardrobeGarment } = await actor('wardrobeGarments');
  const { corsetModelUrl } = await actor('wardrobe');
  const { fitHighCollarBust } = await actor('highCollarBust');
  const { profile } = await actor('skirtWaistProfile');
  const { buildEmoteClips, findGaragePreviewEmote } = await actor('garageEmotes');
  const { measureHubGait, measureHubVaultRig, createHubCharacterEmotes } =
    await vite.ssrLoadModule('/src/game/hub/hubCharacterMotion.ts');
  const { prepareBenchHero } = await vite.ssrLoadModule('/src/vehicles/bus/busHero.ts');
  const donor = await load(directory + 'wardrobe/gothic-02.mobile.glb');
  const garmentBody = donor.getObjectByName('BODY_WARDROBE');
  assert(garmentBody);
  const pants = 'pants-05', item = getWardrobeGarment(pants);
  assert(item);

  function pose(model, sample) {
    const { root } = model;
    const mixer = new AnimationMixer(root);
    function frame(name) {
      root.parent.updateMatrixWorld(true);
      model.detachedCorset.updateShoulders?.();
      sample(name);
    }
    frame('rest');
    const actions = [
      ['002', [0, .25, .38, .5, .62]], ['013', [.45]], ['heart-overhead', [.5]],
    ].map(([id, times]) => [findGaragePreviewEmote(id, false), times, id]);
    const rig = measureHubGait(root);
    for (const emote of createHubCharacterEmotes(rig, measureHubVaultRig(root))) {
      if (['walk', 'run'].includes(emote.name)) {
        actions.push([emote, [0, .125, .25, .375, .5, .625, .75, .875], emote.name]);
      }
    }
    for (const [emote, times, id] of actions) {
      const [clip] = buildEmoteClips(root, [emote]);
      mixer.clipAction(clip).play();
      for (const phase of times) {
        mixer.setTime(clip.duration * phase);
        frame(id + '@' + phase);
      }
      mixer.stopAllAction();
      mixer.uncacheClip(clip);
    }
    const bench = prepareBenchHero(root, .4402);
    assert(bench);
    try {
      for (const sit of [true, false]) for (let i = 1; i <= 75; ++i) {
        bench.update(sit, 1 / 60);
        if ([15, 30, 45, 75].includes(i)) frame((sit ? 'sit' : 'stand') + i);
      }
    } finally { bench.stop(); }
  }

  const preferred = ['gothic-laced-bodice', 'gothic-02', 'gothic-03', 'gothic-underbust-vest-tucked', 'gothic-high-collar'];
  for (const kind of ['garage', 'portrait']) {
    const tier = kind === 'garage' ? 'garage' : 'mobile';
    const base = await load(directory + 'villagers/villager-female/villager-female.' + kind + '.glb');
    const garments = [{ item, scene: await load(directory + 'female/wardrobe/pants/' + pants + '.' + tier + '.glb') }];
    for (const [index, name] of preferred.entries()) {
      const set = 'gothic-0' + (index + 1);
      const wardrobeTrial = { set, waist: 'tucked', shirt: 'none' };
      const look = characterLook({ ...DEFAULT_CHARACTER, wardrobeTrial, garments: { pants }, ...(set === 'gothic-04' && { bra: true }) });
      const url = corsetModelUrl(wardrobeTrial, kind);
      assert.equal(url, directory + 'female/wardrobe/corsets/' + name + '.' + tier + '.glb');
      const corsetSource = { set, scene: await load(url) };
      function fit() {
        const model = prepareVillager(base, { fitted: true, garmentBody, corsetSource, garments });
        applyVillagerLook(model, look);
        const { root } = model;
        new Group().add(root).updateMatrixWorld(true);
        root.userData.animationRigName = 'Vesper';
        root.userData.fittedClothing = true;
        const cloth = model.detachedCorset.group.getObjectByName('CLOTH_CORSET_TUCKED');
        const trousers = root.getObjectByName('wardrobe-' + pants);
        assert(root.getObjectByName('fitting-room-body')?.visible && cloth?.visible && trousers?.visible);
        return { model, cloth, trousers };
      }
      const { model, cloth, trousers } = fit();
      const label = set + ' / ' + tier;
      try {
        const shell = meshes(cloth);
        const fabric = meshes(trousers).find(mesh => mesh.name === 'CLOTH_PANTS_05_FABRIC');
        assert(shell.length && fabric, label);
        // A tucked fastener can move with the hem, but must keep its original shape in bind space.
        for (const mesh of shell) {
          if (mesh.material.userData.color_slot !== 'hardware') continue;
          const source = corsetSource.scene.getObjectByName(mesh.name);
          assert(source, label + ' hardware source ' + mesh.name);
          // The High Collar has already received its independent upper-body fit before the waist pass.
          const initial = set === 'gothic-05' ? fitHighCollarBust(source.geometry) : source.geometry;
          const before = initial.attributes.position, after = mesh.geometry.attributes.position;
          const edges = mesh.geometry.index.array;
          const a = new Vector3(), b = new Vector3();
          const length = (p, i, j) => a.fromBufferAttribute(p, i).distanceTo(b.fromBufferAttribute(p, j));
          let error = 0;
          for (let i = 0; i < edges.length; ++i) {
            const u = edges[i], v = edges[i % 3 === 2 ? i - 2 : i + 1];
            error = Math.max(error, Math.abs(length(before, u, v) - length(after, u, v)));
          }
          assert(error < 1e-6, label + ' stretched ' + mesh.name + ' by ' + error);
        }
        const hem = profile(shell.map(mesh => mesh.geometry)), waist = profile([fabric.geometry]);
        assert(hem.found && waist.found);
        const overlap = Math.min(...waist.upper.map((y, i) => y - hem.lower[i]));
        assert(overlap > 0, label + ' tucked outline must reach waistband');
        let frames = 0;
        pose(model, frame => {
          checkContacts(cloth, trousers, label + ' ' + frame);
          ++frames;
        });
        assert.equal(frames, 32);
        const repeat = fit();
        try {
          const other = meshes(repeat.cloth);
          assert.equal(other.length, shell.length);
          for (const [i, mesh] of other.entries()) for (const key of ['position', 'normal', 'skinIndex', 'skinWeight']) {
            const a = mesh.geometry.attributes[key].array, b = shell[i].geometry.attributes[key].array;
            assert.equal(a.length, b.length);
            assert(a.every((v, j) => v === b[j]), label + ' repeat ' + key + ' ' + mesh.name);
          }
        } finally { repeat.model.dispose(); }
        console.log(label, frames, 'samples clear, minimum outline overlap', Math.round(1000 * overlap), 'mm');
      } finally { model.dispose(); }
    }
  }
} finally { await vite.close(); }
