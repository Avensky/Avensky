import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Group, Mesh, MeshStandardMaterial, BoxGeometry, BufferGeometry, Float32BufferAttribute,
  Uint16BufferAttribute, ShaderLib, Skeleton, SkinnedMesh, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';

test('the actual female and male rigs sit under BRZ/AE86 roofs and follow the interpolated car frame', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error' });
  try {
    const { prepareLocalHeroSeat, createDriverViewMask } = await vite.ssrLoadModule('/src/vehicles/drivers/localHeroSeat.ts');
    const { driverWheelGrip } = await vite.ssrLoadModule('/src/vehicles/drivers/driverSteeringPose.ts');
    const { readDriverEye, registerDriverHeadView, withDriverHeadVisible } = await vite.ssrLoadModule('/src/vehicles/drivers/driverEye.ts');
    const { driverEyeFit } = await vite.ssrLoadModule('/src/game/characters/driverFaceRig.ts');
    const { GARAGE_STATIONS, garageControlTargets } = await vite.ssrLoadModule('/src/game/preview/garageStations.ts');
    const { BRZ_NEUTRAL_KNOB } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzGearLever.ts');
    for (const sex of ['female', 'male']) for (const vehicle of ['brz', 'ae86']) {
      const { scene: root } = await new GLTFLoader().parseAsync(await readFile(`tests/fixtures/villager-${sex}-rig.json`, 'utf8'), '');
      root.name = `garage-villager-${sex}`;
      let sleeve, clothSource, clothShader;
      if (sex === 'female') {
        // A small public fixture exercises the post-skinning drape owner,
        // which a bone-only reach check cannot see when the wrists cross.
        const joints = [];
        root.traverse(object => { if (object.isBone) joints.push(object); });
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new Float32BufferAttribute([.23,1.25,.01,.24,1.25,.01,.23,1.26,.01,
          -.23,1.25,.01,-.24,1.25,.01,-.23,1.26,.01], 3));
        geometry.setAttribute('skinIndex', new Uint16BufferAttribute(['l','l','l','r','r','r'].flatMap(side =>
          [joints.findIndex(joint => joint.name === `lowerarm_${side}`),0,0,0]), 4));
        geometry.setAttribute('skinWeight', new Float32BufferAttribute(Array.from({length:6}, () => [1,0,0,0]).flat(), 4));
        sleeve = new SkinnedMesh(geometry, new MeshStandardMaterial({name:'MAT_ClothUpper'}));
        sleeve.name = 'CLOTH_ARMS_SLEEVES'; root.add(sleeve);
        root.updateMatrixWorld(true); sleeve.bind(new Skeleton(joints));
        clothSource = Object.fromEntries(Object.entries(geometry.attributes).map(([key, attribute]) => [key, Array.from(attribute.array)]));
      }
      const frame = new Group(); frame.add(root);
      // First seating can happen while the car is already pitched and moving.
      // Eye and rim targets are still measured in the authored source frame.
      if (sex === 'male') { frame.position.set(5, 2, -7); frame.rotation.set(.08, .7, -.03); }
      frame.updateWorldMatrix(true, true);
      const point = name => frame.worldToLocal(root.getObjectByName(name).getWorldPosition(new Vector3()));
      const standing = point('head'), rest = root.position.clone();
      const shoulderRest = ['l', 'r'].map(side => {
        const joint = root.getObjectByName(`clavicle_${side}`);
        return [joint, joint.quaternion.clone()];
      });
      const actorId = `${sex}-${vehicle}`;
      const face = driverEyeFit(root), head = root.getObjectByName('head');
      const eyeInHead = head.worldToLocal(root.localToWorld(new Vector3(0, face.y, face.z)));
      const seat = prepareLocalHeroSeat(root, vehicle, undefined, actorId);
      assert(seat, `${sex}/${vehicle} has all required authored joints`);
      if (sleeve) {
        clothShader = { ...ShaderLib.standard, uniforms: {} };
        sleeve.material.onBeforeCompile(clothShader, {});
        assert.match(clothShader.vertexShader, /dot\(skinWeight, vec4\(garageArmSide/,
          'sleeve ownership follows the immutable joint palette when wrists cross');
        assert.doesNotMatch(clothShader.vertexShader, /leftDistance|rightDistance/);
      }
      const hip = point('thigh_l').lerp(point('thigh_r'), .5), station = GARAGE_STATIONS[vehicle];
      assert(Math.abs(hip.x - station.seat[0]) < .002, `${sex}/${vehicle} stays on the actual driver side`);
      assert(Math.abs(hip.z - station.seat[2]) < .003, `${sex}/${vehicle} uses calibrated seat depth`);
      const seatedHead = point('head');
      const actualEye = frame.worldToLocal(head.localToWorld(eyeInHead));
      assert(actualEye.distanceTo(new Vector3(...readDriverEye(actorId, vehicle))) < 1e-8, 'eye is measured from this actual head and face calibration');
      assert(Math.abs(actualEye.x - station.seat[0]) < .00001, 'eye stays on the actual driver side');
      assert(seatedHead.y < station.roof - .10, `${sex}/${vehicle} head stays under roof`);
      assert(standing.y - seatedHead.y > .25);
      for (const side of ['l', 'r']) {
        const hand = point(`hand_${side}`), foot = point(`foot_${side}`);
        if (vehicle === 'ae86' && side === 'l') {
          assert(point('middle_01_l').distanceTo(garageControlTargets(station).shift) < .08,
            'the right-hand-drive AE86 rests the left hand at its shifter');
        } else if (vehicle === 'brz' && side === 'r') {
          assert(point('middle_01_r').distanceTo(new Vector3(...BRZ_NEUTRAL_KNOB)) < .06,
            'the right hand is on the knob before the first driving frame');
        } else assert(hand.distanceTo(new Vector3(...station.rim)) < .3, 'steering hand stays near the wheel');
        assert(foot.distanceTo(new Vector3(...station.pedals)) < .3, 'feet stay near the pedal box');
      }
      const bones = [];
      root.traverse(object => { if (object.isBone) bones.push([object, object.quaternion.clone()]); });
      frame.position.set(20, 3, -12); frame.rotation.y = 1.3; frame.updateMatrixWorld(true);
      for (let i = 0; i < 300; i++) seat.update(i % 2 === 0);
      assert(point('head').distanceTo(seatedHead) < .001, 'body follows vehicle without rerunning IK');
      bones.forEach(([bone, before]) => assert(bone.quaternion.equals(before)));
      if (vehicle === 'brz') {
        const axis = new Vector3(0, 1, station.tilt).normalize().cross(new Vector3(1, 0, 0));
        const center = new Vector3(...station.rim), turn = new Quaternion();
        const knob = new Vector3(...BRZ_NEUTRAL_KNOB);
        const restHand = point('middle_01_r');
        for (const sign of [-1, 1]) {
          for (let i = 0; i <= 80; i++) {
            const steer = sign * Math.min(i, 80 - i) / 40;
            seat.update(false, steer);
            const left = point('middle_01_l').sub(center), depth = left.dot(axis);
            const gap = Math.hypot(depth, left.projectOnPlane(axis).length() - station.radius);
            assert(Math.abs(gap - .036) < .002, 'the left palm rolls around the wheel tube through full lock');
            const right = point('middle_01_r');
            assert(right.distanceTo(knob) < .06 && right.distanceTo(restHand) < .001, 'the right hand stays on the knob');
          }
        }
        assert(!frame.getObjectByName('garage-drive-pedals'), 'resting outside the cockpit view requires no pedal rig');
        // With no telemetry, the cockpit retains its two-handed steering fallback.
        seat.update(true, 0);
        const neutral = bones.map(([bone]) => [bone, bone.quaternion.clone()]);
        for (const steer of [0, .15, 2/9, .25, 1/3, 4/9, .5, 2/3, .75, 5/6, 1, -.75, -1, -.25, 0]) {
          seat.update(true, steer);
          let holding = 0;
          for (const [side, sign] of [['l', 1], ['r', -1]]) {
            const pose = driverWheelGrip(steer, side);
            turn.setFromAxisAngle(axis, pose.angle);
            const target = new Vector3(sign, 0, 0).applyQuaternion(turn).multiplyScalar(station.radius + .036)
              .add(center).addScaledVector(axis, .025 * pose.release);
            const actual = point(`middle_01_${side}`);
            assert(actual.distanceTo(target) < .002, `${sex}/${side} reaches its physical grip or released return at ${steer}`);
            if (pose.release < 1e-6) {
              holding++;
              assert(Math.abs(actual.clone().sub(center).dot(axis)) < .002, 'the holding knuckle stays in the real rim plane');
            } else if (pose.release > .99) {
              assert(actual.clone().sub(center).dot(axis) > .023, 'the returning hand visibly clears the rim instead of sliding a closed grip');
            }
          }
          assert(holding >= 1, 'one hand keeps physical contact throughout every shuffle');
          if (steer === 0 || Math.abs(steer) === 1) assert.equal(holding, 2, 'both hands grip at center and full lock');
          assert(point('head').distanceTo(seatedHead) < 1e-8, 'steering never moves the head/camera');
          assert.deepEqual(readDriverEye(actorId, vehicle), seat.eye, 'the published settled eye does not follow animated joints');
          if (clothShader) for (const [uniform, name] of [['garageLeftElbow','lowerarm_l'], ['garageLeftWrist','hand_l'],
            ['garageRightElbow','lowerarm_r'], ['garageRightWrist','hand_r']]) {
            assert(clothShader.uniforms[uniform].value.distanceTo(point(name)) < 1e-8,
              `${uniform} follows the final steering pose at ${steer}, not the initial garage grip`);
          }
        }
        neutral.forEach(([bone, before]) => assert(bone.quaternion.clone().normalize().angleTo(before.clone().normalize()) < .00001,
          `returning to center restores ${bone.name} without accumulated twist`));
        // Test both phase boundaries with the real joints. A fixed contact can
        // pass reach tests while taking the upper arm through the driver's eye;
        // the return must stay continuous and the raised elbow must stay low.
        let previous = neutral.map(([bone]) => bone.quaternion.clone());
        const contact = new Map();
        const sweep = [...Array.from({length:241}, (_,i) => i/240),
          ...Array.from({length:480}, (_,i) => 1-(i+1)/240), ...Array.from({length:240}, (_,i) => -1+(i+1)/240)];
        for (const steer of sweep) {
          seat.update(true, steer);
          neutral.forEach(([bone], index) => {
            const rotation = bone.quaternion.clone().normalize();
            assert(rotation.angleTo(previous[index].normalize()) < .12, `${bone.name} has no shuffle jump at ${steer}`);
            previous[index] = rotation;
          });
          for (const side of ['l', 'r']) {
            assert(point(`lowerarm_${side}`).y < actualEye.y - .25, 'shuffle keeps the upper sleeve below the seated eye');
            const pose = driverWheelGrip(steer, side), actual = point(`middle_01_${side}`), before = contact.get(side);
            if (pose.release < 1e-6 && before?.release < 1e-6) {
              const expected = before.point.clone().sub(center).applyAxisAngle(axis, -(steer-before.steer)*3*Math.PI/4).add(center);
              assert(actual.distanceTo(expected) < .003, 'a closed grip follows the same physical wheel point instead of sliding');
            }
            contact.set(side, {point:actual,release:pose.release,steer});
          }
        }
        seat.update(true, 1);
      }
      seat.stop(); assert(root.position.distanceTo(rest) < .001);
      shoulderRest.forEach(([joint, before]) => assert(joint.quaternion.equals(before), 'leaving at full lock restores authored clavicles for walking'));
      assert.equal(readDriverEye(actorId, vehicle), undefined, 'walking/actor disposal releases the seated eye');
      assert(!frame.getObjectByName('local-hero-seat-frame'));
      if (sleeve) {
        assert.equal(clothShader.uniforms.garageLap.value, 0, 'exit restores ordinary walking cloth');
        assert.deepEqual(Object.fromEntries(Object.entries(sleeve.geometry.attributes).map(([key, attribute]) => [key, Array.from(attribute.array)])),
          clothSource, 'cockpit fitting never changes authored vertex or skin streams');
        sleeve.skeleton.dispose(); sleeve.geometry.dispose(); sleeve.material.dispose();
      }
    }
    const root = new Group(), hair = new Group(); hair.name = 'fitted-custom-hair';
    const head = new Mesh(new BoxGeometry(), new MeshStandardMaterial()); head.name = 'HEAD_FACE4';
    const body = new Mesh(new BoxGeometry(), new MeshStandardMaterial()); body.name = 'BODY_OUTFIT_CUT';
    const hiddenHat = new Group(); hiddenHat.name = 'ACC_HAT'; hiddenHat.visible = false;
    root.add(head, body, hair, hiddenHat);
    const view = createDriverViewMask(root, hair);
    view.update(true); assert(!head.visible); assert(!hair.visible); assert(body.visible);
    let renders = 0;
    const releaseView = registerDriverHeadView('masked-driver', view.withHeadVisible);
    withDriverHeadVisible('masked-driver', () => { renders++; assert(head.visible); assert(hair.visible); assert(!hiddenHat.visible); });
    assert.equal(renders, 1); assert(!head.visible); assert(!hair.visible); assert(body.visible);
    assert.throws(() => view.withHeadVisible(() => { assert(head.visible); throw new Error('secondary-render-failed'); }), /secondary-render-failed/);
    assert(!head.visible); assert(!hair.visible); assert(!hiddenHat.visible);
    withDriverHeadVisible('unmounted-driver', () => { renders++; });
    assert.equal(renders, 2, 'a missing mirror actor runs the render exactly once');
    releaseView();
    view.update(false); assert(head.visible); assert(hair.visible); assert(!hiddenHat.visible);
    view.update(true); view.restore(); assert(head.visible); assert(body.visible);
    for (const mesh of [head, body]) { mesh.geometry.dispose(); mesh.material.dispose(); }
  } finally { await vite.close(); }
});

test('first seating of a skinned hero is invariant to the vehicle world transform', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom', logLevel: 'error' });
  try {
    const { prepareLocalHeroSeat } = await vite.ssrLoadModule('/src/vehicles/drivers/localHeroSeat.ts');
    const { driverEyeFit } = await vite.ssrLoadModule('/src/game/characters/driverFaceRig.ts');
    const { readDriverEye } = await vite.ssrLoadModule('/src/vehicles/drivers/driverEye.ts');
    const poses = [
      { name: 'origin', position: [0, 0, 0], rotation: [0, 0, 0] },
      { name: 'harbor entry', position: [-57.2, .43211, -270], rotation: [0, 0, 0] },
      { name: 'raised tilted road', position: [20, 3, -12], rotation: [.17, 1.3, -.09] },
      { name: 'lower tilted road', position: [-100, -5, 200], rotation: [-.2, -.6, .1] },
      { name: 'transformed ancestor', position: [4, 2, -5], rotation: [0, .4, 0], ancestor: true },
    ];
    for (const sex of ['female', 'male']) for (const vehicle of ['brz', 'ae86']) {
      const source = await readFile(`tests/fixtures/villager-${sex}-rig.json`, 'utf8');
      let baseline;
      for (const pose of poses) {
        const { scene: root } = await new GLTFLoader().parseAsync(source, '');
        root.name = `garage-villager-${sex}`;
        const bones = [];
        root.traverse(object => { if (object.isBone) bones.push(object); });
        // A public head-weighted surface exercises the crown measurement used
        // by the complete hero. Bone-only fixtures cannot expose stale skin
        // transforms when the actor first mounts into an already moving car.
        const crownY = driverEyeFit(root).y + .16;
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new Float32BufferAttribute([
          -.05, crownY - .02, 0, .05, crownY - .02, 0, 0, crownY, .05,
        ], 3));
        const headIndex = bones.findIndex(bone => bone.name === 'head');
        geometry.setAttribute('skinIndex', new Uint16BufferAttribute(Array.from({ length: 3 }, () => [headIndex, 0, 0, 0]).flat(), 4));
        geometry.setAttribute('skinWeight', new Float32BufferAttribute(Array.from({ length: 3 }, () => [1, 0, 0, 0]).flat(), 4));
        const crown = new SkinnedMesh(geometry, new MeshStandardMaterial());
        crown.name = 'HEAD_FACE_crown'; root.add(crown);
        root.updateMatrixWorld(true); crown.bind(new Skeleton(bones));
        const world = new Group(), frame = new Group(); world.add(frame); frame.add(root);
        frame.position.fromArray(pose.position); frame.rotation.set(...pose.rotation);
        if (pose.ancestor) {
          world.position.set(120, 7, -80); world.rotation.set(.05, -.9, .03); world.scale.setScalar(1.25);
        }
        const actorId = `${sex}-${vehicle}-${pose.name}`;
        let seat;
        try {
          // No renderer has visited this newly attached skin before seating.
          seat = prepareLocalHeroSeat(root, vehicle, undefined, actorId);
          assert(seat);
          const point = name => frame.worldToLocal(root.getObjectByName(name).getWorldPosition(new Vector3()));
          const measure = () => {
            root.updateMatrixWorld(true);
            return Object.fromEntries(['head', 'thigh_l', 'thigh_r', 'middle_01_l', 'middle_01_r', 'foot_l', 'foot_r']
              .map(name => [name, point(name)]).concat([['crown', frame.worldToLocal(crown.localToWorld(crown.getVertexPosition(2, new Vector3())))]]));
          };
          const eye = new Vector3(...readDriverEye(actorId, vehicle));
          const seated = measure();
          seat.update(true, .65);
          const steering = measure();
          if (!baseline) baseline = { eye, seated, steering };
          else {
            assert(eye.distanceTo(baseline.eye) < 1e-6,
              `${sex}/${vehicle} seated eye must not depend on ${pose.name}: ${eye.toArray()} vs ${baseline.eye.toArray()}`);
            for (const [phase, points] of [['seated', seated], ['steering', steering]]) for (const [name, value] of Object.entries(points)) {
              assert(value.distanceTo(baseline[phase][name]) < .0001,
                `${sex}/${vehicle} ${phase} ${name} stays in the same vehicle-local pose at ${pose.name}`);
            }
          }
          assert.deepEqual(readDriverEye(actorId, vehicle), seat.eye, 'steering keeps the calibrated eye fixed');
        } finally {
          seat?.stop(); crown.skeleton.dispose(); crown.geometry.dispose(); crown.material.dispose();
        }
        assert.equal(readDriverEye(actorId, vehicle), undefined);
      }
    }
  } finally { await vite.close(); }
});
