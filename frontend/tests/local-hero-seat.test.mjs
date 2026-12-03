import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Group, Mesh, MeshStandardMaterial, BoxGeometry, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';

test('the actual female and male rigs sit under BRZ/AE86 roofs and follow the interpolated car frame', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error' });
  try {
    const { prepareLocalHeroSeat, createDriverViewMask } = await vite.ssrLoadModule('/src/vehicles/drivers/localHeroSeat.ts');
    const { GARAGE_STATIONS } = await vite.ssrLoadModule('/src/game/preview/garageStations.ts');
    for (const sex of ['female', 'male']) for (const vehicle of ['brz', 'ae86']) {
      const { scene: root } = await new GLTFLoader().parseAsync(await readFile(`tests/fixtures/villager-${sex}-rig.json`, 'utf8'), '');
      const frame = new Group(); frame.add(root);
      const point = name => frame.worldToLocal(root.getObjectByName(name).getWorldPosition(new Vector3()));
      const standing = point('head'), rest = root.position.clone();
      const seat = prepareLocalHeroSeat(root, vehicle);
      assert(seat, `${sex}/${vehicle} has all required authored joints`);
      const hip = point('thigh_l').lerp(point('thigh_r'), .5), station = GARAGE_STATIONS[vehicle];
      assert(Math.abs(hip.x - station.seat[0]) < .002, `${sex}/${vehicle} stays on the actual driver side`);
      assert(Math.abs(hip.z - station.seat[2]) < .003, `${sex}/${vehicle} uses calibrated seat depth`);
      const seatedHead = point('head');
      assert(seatedHead.y < station.roof - .10, `${sex}/${vehicle} head stays under roof`);
      assert(standing.y - seatedHead.y > .25);
      for (const side of ['l', 'r']) {
        const hand = point(`hand_${side}`), foot = point(`foot_${side}`);
        assert(hand.distanceTo(new Vector3(...station.rim)) < .3, 'hands stay near the wheel');
        assert(foot.distanceTo(new Vector3(...station.pedals)) < .3, 'feet stay near the pedal box');
      }
      const bones = [];
      root.traverse(object => { if (object.isBone) bones.push([object, object.quaternion.clone()]); });
      frame.position.set(20, 3, -12); frame.rotation.y = 1.3; frame.updateMatrixWorld(true);
      for (let i = 0; i < 300; i++) seat.update(i % 2 === 0);
      assert(point('head').distanceTo(seatedHead) < .001, 'body follows vehicle without rerunning IK');
      bones.forEach(([bone, before]) => assert(bone.quaternion.equals(before)));
      seat.stop(); assert(root.position.distanceTo(rest) < .001);
      assert(!frame.getObjectByName('local-hero-seat-frame'));
    }
    const root = new Group(), hair = new Group(); hair.name = 'fitted-custom-hair';
    const head = new Mesh(new BoxGeometry(), new MeshStandardMaterial()); head.name = 'HEAD_FACE4';
    const body = new Mesh(new BoxGeometry(), new MeshStandardMaterial()); body.name = 'BODY_OUTFIT_CUT';
    const hiddenHat = new Group(); hiddenHat.name = 'ACC_HAT'; hiddenHat.visible = false;
    root.add(head, body, hair, hiddenHat);
    const view = createDriverViewMask(root, hair);
    view.update(true); assert(!head.visible); assert(!hair.visible); assert(body.visible);
    view.update(false); assert(head.visible); assert(hair.visible); assert(!hiddenHat.visible);
    view.update(true); view.restore(); assert(head.visible); assert(body.visible);
    for (const mesh of [head, body]) { mesh.geometry.dispose(); mesh.material.dispose(); }
  } finally { await vite.close(); }
});
