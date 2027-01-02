import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { AnimationMixer, BoxGeometry, Group, LoopOnce, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';

test('the bag follows the animated grip and hangs down in world space', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { createHeldBagFit } = await vite.ssrLoadModule('/src/game/characters/heldBagFit.ts');
    const { prepareVillager } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
    const { buildEmoteClips, findGaragePreviewEmote } = await vite.ssrLoadModule('/src/game/characters/garageEmotes.ts');
    const { scene } = await new GLTFLoader().parseAsync(await readFile('tests/fixtures/villager-female-rig.json', 'utf8'), '');
    const model = prepareVillager(scene, { female: true, bag: true });
    const grip = model.root.getObjectByName('middle_01_l');
    const holder = new Group(), stand = new Group();
    const fit = createHeldBagFit(model.root);
    assert(fit);
    stand.add(model.root, holder);
    stand.position.set(1, .2, -2);
    stand.rotation.set(.19, -.7, .23);
    stand.scale.setScalar(.85);

    const mixer = new AnimationMixer(model.root);
    for (const id of ['001', 'bag-lift', 'bag-check']) {
      const [clip] = buildEmoteClips(model.root, [findGaragePreviewEmote(id, true)]);
      const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
      const headings = [];
      for (const phase of [0, .3, .55, .75]) {
        mixer.setTime(phase * clip.duration);
        const pose = model.root.getObjectByName('foot_l').getWorldPosition(new Vector3());
        fit(holder);
        assert(holder.getWorldPosition(new Vector3()).distanceTo(grip.getWorldPosition(new Vector3())) < 1e-7);
        const angle = holder.getWorldQuaternion(new Quaternion());
        assert(new Vector3(0, -1, 0).applyQuaternion(angle).y < -.94, 'the bag body stays below its grip');
        assert(model.root.getObjectByName('foot_l').getWorldPosition(new Vector3()).distanceTo(pose) < 1e-7);
        headings.push(new Vector3(0, 0, 1).applyQuaternion(angle).setY(0).normalize());
      }
      if (id === 'bag-lift') assert(headings[0].dot(headings[2]) < .85, 'the lifted bag follows the wrist heading');
      action.stop();
    }
    mixer.uncacheRoot(model.root);
    model.dispose();

    const simpleDriver = new Group(), hand = new Group();
    hand.name = 'hand_l';
    hand.position.set(.25, .9, .16);
    simpleDriver.add(hand);
    stand.add(simpleDriver);
    createHeldBagFit(simpleDriver)(holder);
    assert(holder.getWorldPosition(new Vector3()).distanceTo(hand.getWorldPosition(new Vector3())) < 1e-7);
    assert(new Vector3(0, -1, 0).applyQuaternion(holder.getWorldQuaternion(new Quaternion())).y < -.94);
  } finally { await vite.close(); }
});

test('the carrying hand clears a full skirt without spreading the free arm', async () => {
  const vite = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', middlewareMode: true, hmr: false, ws: false },
    appType: 'custom', logLevel: 'error',
  });
  const skirt = new Mesh(new BoxGeometry(1, .1, .2), new MeshStandardMaterial());
  skirt.name = 'CLOTH_BOTTOM_SKIRT';
  skirt.position.y = .9;
  try {
    const { prepareVillager } = await vite.ssrLoadModule('/src/game/characters/villagerModel.ts');
    const { buildEmoteClips, findGaragePreviewEmote } = await vite.ssrLoadModule('/src/game/characters/garageEmotes.ts');
    const { scene } = await new GLTFLoader().parseAsync(await readFile('tests/fixtures/villager-female-rig.json', 'utf8'), '');
    scene.add(skirt);
    function pose(radius, fitted, bag = true) {
      skirt.scale.x = 2 * radius;
      const model = prepareVillager(scene, { female: true, bag, fitted });
      const { root } = model;
      const mixer = new AnimationMixer(root);
      try {
        const grip = root.getObjectByName('middle_01_l');
        const rest = grip.getWorldPosition(new Vector3());
        const free = root.getObjectByName('hand_r').getWorldPosition(new Vector3());
        const [clip] = buildEmoteClips(root, [findGaragePreviewEmote('002', true)]);
        mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
        mixer.setTime(.825 * clip.duration);
        return { rest, free, reach: grip.getWorldPosition(new Vector3()) };
      } finally {
        mixer.stopAllAction();
        mixer.uncacheRoot(root);
        model.dispose();
      }
    }
    const narrow = pose(.22, true);
    const full = pose(.298, true);
    const stock = pose(.298, false);
    const wide = pose(.35, true);
    const empty = pose(.298, true, false);
    assert(full.rest.x > .37 && full.rest.x < .40, 'allow for the hanging bag at the Village waist');
    assert(full.reach.x > .32, 'the grip stays outside the skirt on the return stroke');
    assert(full.rest.x > narrow.rest.x + .03, 'use measured skirt width');
    assert(full.rest.distanceTo(wide.rest) < 1e-6, 'cap the spread on very wide skirts');
    assert(full.rest.distanceTo(stock.rest) < 1e-6, 'stock and fitted tops share the same clearance');
    assert(full.free.distanceTo(empty.free) < 1e-6, 'no change to the opposite arm');
  } finally {
    skirt.geometry.dispose();
    skirt.material.dispose();
    await vite.close();
  }
});
