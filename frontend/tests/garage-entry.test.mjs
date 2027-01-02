import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Box3, BoxGeometry, Group, Mesh, Vector3, Quaternion } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';

async function entryDriver(gender) {
  const fixture = gender === 'rook' ? 'male' : gender;
  const { scene: driver } = await new GLTFLoader().parseAsync(await readFile(`tests/fixtures/villager-${fixture}-rig.json`, 'utf8'), '');
  if (gender === 'rook') {
    // Match Rook's centimetre rig without checking the private actor into the test suite.
    const rig = new Group();
    rig.userData.avenskyRig = 'rook-dorian-v1';
    rig.add(...driver.children);
    rig.traverse(node => node.position.multiplyScalar(100));
    rig.scale.setScalar(.01);
    driver.add(rig);
  }
  return driver;
}

// Use the shipped joint transforms without loading geometry or textures.
test('the door opens independently, entry keeps planted shoes stable, and seated controls preserve contact', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { prepareGarageCockpit, sampleCockpitMotion } = await vite.ssrLoadModule('/src/game/preview/garageCockpit.ts');
    const { BRZ_ENTRY_SECONDS, BRZ_EXIT_SECONDS, GARAGE_ENTRY_START_SECONDS,
      sampleBrzEntry, sampleBrzExit, sampleCockpitEntry } =
      await vite.ssrLoadModule('/src/game/preview/garageDriveMotion.ts');
    const { GARAGE_STATIONS } = await vite.ssrLoadModule('/src/game/preview/garageStations.ts');
    for (const gender of ['female', 'male']) for (const side of [-1, 1]) {
      const { scene: driver } = await new GLTFLoader().parseAsync(await readFile(`tests/fixtures/villager-${gender}-rig.json`, 'utf8'), '');
      driver.name = `garage-villager-${gender}`;
      const motion = new Group(), car = new Group(), stand = new Group(), tilt = new Group(), door = new Group();
      motion.add(car, stand); stand.position.set(side * 1.2, .023, -.4); stand.rotation.y = side * Math.PI / 2;
      stand.add(tilt); tilt.rotation.set(-.095, -.16, -.045); tilt.add(driver); car.add(door);
      const station = side < 0 ? GARAGE_STATIONS.ae86 : {
        ...GARAGE_STATIONS.ae86,
        rim: [Math.abs(GARAGE_STATIONS.ae86.rim[0]), ...GARAGE_STATIONS.ae86.rim.slice(1)],
        seat: [Math.abs(GARAGE_STATIONS.ae86.seat[0]), ...GARAGE_STATIONS.ae86.seat.slice(1)],
        pedals: [Math.abs(GARAGE_STATIONS.ae86.pedals[0]), ...GARAGE_STATIONS.ae86.pedals.slice(1)],
      };
      const position = name => driver.getObjectByName(name).getWorldPosition(new Vector3());
      const orientation = name => driver.getObjectByName(name).getWorldQuaternion(new Quaternion()).normalize();
      const feet = ['foot_l', 'foot_r'];
      const trailing = side < 0 ? 'foot_r' : 'foot_l';
      const leading = side < 0 ? 'foot_l' : 'foot_r';
      const starting = Object.fromEntries([...feet, 'hand_l', 'hand_r'].map(name => [name, position(name)]));
      const initialRotation = Object.fromEntries(feet.map(name => [name, orientation(name)]));
      const cabin = prepareGarageCockpit(car, [], { pivot: door, axis: 'y', open: side * 1.2, angle: 0 }, station)(driver, motion);
      assert(cabin);
      cabin.sample(null, 0, sampleCockpitEntry(1.2));
      assert.equal(door.rotation.y, side * 1.2);
      for (const [name, point] of Object.entries(starting)) assert(position(name).distanceTo(point) < .001, `${gender} ${name} stays put while the door opens`);
      cabin.sample(null, 0, sampleCockpitEntry(1.70));
      assert(position(trailing).distanceTo(starting[trailing]) < .025, 'supporting ankle stays planted');
      assert(orientation(trailing).angleTo(initialRotation[trailing]) < .001, 'supporting shoe does not swivel with the knee');
      assert(position(leading).y > starting[leading].y + .07, 'leading shoe rises over the sill');
      let previousFeet = initialRotation;
      let previousRoot = driver.getWorldQuaternion(new Quaternion());
      for (let frame = 0; frame <= 249; frame++) {
        cabin.sample(null, 0, sampleCockpitEntry(frame / 60));
        const rotation = driver.getWorldQuaternion(new Quaternion());
        if (frame) assert(rotation.angleTo(previousRoot) < .10, 'the torso turns smoothly into the forward seated pose');
        previousRoot = rotation;
        for (const foot of feet) {
          const rotation = orientation(foot);
          assert(rotation.angleTo(previousFeet[foot]) < .10, `${gender} ${foot} turns smoothly`);
          previousFeet[foot] = rotation;
        }
      }
      assert.equal(door.rotation.y, 0);
      const forward = new Vector3(0, 0, 1).applyQuaternion(driver.getWorldQuaternion(new Quaternion()));
      assert(forward.z > .99, 'the seated driver faces forward');
      const feetAtRest = feet.map(position);
      for (const ankle of feetAtRest) assert(ankle.z > station.pedals[2] + .026, 'ankles reach farther into the pedal box');
      for (const side of ['l', 'r']) {
        const wrist = position(`hand_${side}`);
        assert(position(`lowerarm_${side}`).y < wrist.y - .04, 'elbows rest lower than the wheel grip');
        assert(position(`middle_01_${side}`).distanceTo(new Vector3(...station.rim)) < station.radius + .07, 'knuckles stay at the wheel rim');
      }

      cabin.sample('drive-brake', .5);
      assert(position('foot_r').x > feetAtRest[1].x + .035, 'the right foot moves inward onto the brake');
      cabin.sample('drive-gas', .5);
      assert(position('foot_r').z > feetAtRest[1].z + .04, 'the right foot reaches forward onto the gas');
      cabin.sample('drive-clutch', .5);
      assert(position('foot_l').z > feetAtRest[0].z + .04, 'the left foot reaches forward onto the clutch');
      cabin.sample('drive-honk', .49);
      const padAxis = new Vector3(0, station.tilt, -1).normalize();
      assert(position('thumb_03_r').sub(new Vector3(...station.rim)).dot(padAxis) > .02, 'thumb remains on the driver side of the horn pad');
      cabin.stop();
      assert(driver.position.length() < 1e-9, 'exit restores the standing root');
    }
    const { createVehiclePartRig } = await vite.ssrLoadModule('/src/game/preview/vehiclePartRig.ts');
    const shell = new Group();
    const panel = new Mesh(new BoxGeometry(.10, .5, 1.3));
    panel.name = 'Door_Front_Left';
    panel.position.set(.86, .77, 0);
    shell.add(panel);
    const trim = new Mesh(new BoxGeometry(.03, .035, .13));
    trim.name = 'Exterior_Handle';
    trim.position.set(.93, .87, -.38);
    shell.add(trim);
    const body = new Mesh(new BoxGeometry(1.5, 1, 4));
    shell.add(body);
    const [bound] = createVehiclePartRig(shell, 'brz');
    assert(bound?.handle, 'a separately named front panel gets a grip anchor');
    assert.equal(trim.parent, bound.pivot, 'the named handle mesh follows the door panel');
    assert(bound.handle.getWorldPosition(new Vector3()).distanceTo(trim.getWorldPosition(new Vector3())) < .0001);
    bound.pivot.rotation.y = bound.open;
    assert(trim.getWorldPosition(new Vector3()).x > 1, 'the selected hinge swings the handle outward');

    for (const side of [-1, 1]) {
      const { scene: driver } = await new GLTFLoader().parseAsync(await readFile('tests/fixtures/villager-female-rig.json', 'utf8'), '');
      const motion = new Group(), car = new Group(), stand = new Group(), pivot = new Group(), handle = new Group();
      motion.add(car, stand);
      stand.position.set(side * 1.18, 0, -.30);
      stand.rotation.y = side * Math.PI / 2;
      stand.add(driver);
      car.add(pivot);
      pivot.position.set(side * .88, .75, .48);
      pivot.add(handle);
      handle.position.set(0, .15, -.72);
      const station = { ...GARAGE_STATIONS.ae86, seat: [side * .397, .42, -.07], rim: [side * .397, .745, .365] };
      const cabin = prepareGarageCockpit(car, [], { pivot, handle, axis: 'y', open: -side * 1.1, angle: 0 }, station)(driver, motion);
      const knuckle = driver.getObjectByName(side > 0 ? 'middle_01_l' : 'middle_01_r');
      const contactError = () => knuckle.getWorldPosition(new Vector3()).distanceTo(handle.getWorldPosition(new Vector3()));
      cabin.sample(null, 0, sampleCockpitEntry(0));
      assert(contactError() > .25);
      cabin.sample(null, 0, sampleCockpitEntry(.47));
      assert.equal(pivot.rotation.y, 0);
      assert(contactError() < .085, `side ${side} reaches the closed exterior handle (${contactError()})`);
      cabin.sample(null, 0, sampleCockpitEntry(.74));
      assert(Math.abs(pivot.rotation.y) > .15);
      assert(contactError() < .085, `side ${side} tracks the handle as it swings (${contactError()})`);
      cabin.stop();
      assert.equal(pivot.rotation.y, 0);
    }
    const { scene: brzDriver } = await new GLTFLoader().parseAsync(await readFile('tests/fixtures/villager-female-rig.json', 'utf8'), '');
    const brzMotion = new Group(), brz = new Group(), brzStand = new Group(), brzDoor = new Group(), brzHandle = new Group();
    brzMotion.add(brz, brzStand);
    brzStand.position.set(1.25, .023, -.42);
    brzStand.rotation.y = -.59;
    brzStand.add(brzDriver);
    brz.add(brzDoor);
    brzDoor.add(brzHandle);
    brzDoor.position.set(.88, .75, .48);
    brzHandle.position.set(0, .15, -.72);
    brzDoor.rotation.y = -Math.PI / 3;
    const ankle = side => brzDriver.getObjectByName(`foot_${side}`).getWorldPosition(new Vector3());
    const leftPlant = ankle('l'), rightPlant = ankle('r');
    const facing = brzDriver.getWorldQuaternion(new Quaternion());
    const brzCabin = prepareGarageCockpit(brz, [], { pivot: brzDoor, handle: brzHandle, axis: 'y',
      open: brzDoor.rotation.y, angle: brzDoor.rotation.y }, GARAGE_STATIONS.brz)(brzDriver, brzMotion, true, true);
    assert(brzCabin);
    brzCabin.sample(null, 0, sampleCockpitEntry(GARAGE_ENTRY_START_SECONDS));
    assert(facing.angleTo(brzDriver.getWorldQuaternion(new Quaternion())) < .001, 'entry starts in the door-opening stance');
    assert(ankle('l').distanceTo(leftPlant) < .001 && ankle('r').distanceTo(rightPlant) < .001, 'entry begins without moving either shoe');
    brzCabin.sample(null, 0, sampleCockpitEntry(GARAGE_ENTRY_START_SECONDS + .46));
    assert(ankle('l').distanceTo(leftPlant) < .025, 'the left shoe supports the driver during the first step');
    assert(ankle('r').y > rightPlant.y + .06, 'the right shoe leads into the left-side seat');
    brzCabin.stop();

    brzStand.position.set(-1.25, .023, -.42);
    brzStand.rotation.y = .59;
    brzDoor.position.x *= -1;
    brzDoor.rotation.y = Math.PI / 3;
    const passengerSeat = new Vector3(-.358, .40, -.239);
    const passenger = prepareGarageCockpit(brz, [], { pivot: brzDoor, handle: brzHandle, axis: 'y', closed: 0,
      open: brzDoor.rotation.y, angle: brzDoor.rotation.y }, GARAGE_STATIONS.brz, passengerSeat)(brzDriver, brzMotion, true, true);
    assert(passenger);
    const waitingLeft = ankle('l'), waitingRight = ankle('r');
    passenger.sample(null, 0, sampleCockpitEntry(GARAGE_ENTRY_START_SECONDS + .46));
    assert(ankle('r').distanceTo(waitingRight) < .025, 'the right shoe stays planted at the passenger door');
    assert(ankle('l').y > waitingLeft.y + .06, 'the passenger steps in with the left foot');
    passenger.sample(null, 0, sampleCockpitEntry(4.14));
    const joint = name => brzDriver.getObjectByName(name).getWorldPosition(new Vector3());
    const passengerHip = joint('thigh_l').lerp(joint('thigh_r'), .5);
    assert(Math.hypot(passengerHip.x - passengerSeat.x, passengerHip.z - passengerSeat.z) < .01);
    assert(joint('hand_l').x < 0 && joint('hand_r').x < 0, 'passenger hands rest on her own side');
    assert.equal(brzDoor.rotation.y, 0);
    passenger.stop();

    for (const side of [1, -1]) {
      const exit = new Group(), lever = new Group(), release = new Group(), pull = new Group();
      exit.position.set(side * .82, .52, .76);
      lever.position.set(side * -.098, .187, -.499);
      release.position.z = -.035;
      lever.add(release);
      pull.position.set(side * -.12, .097, -.553);
      exit.add(lever, pull);
      brz.add(exit);
      brzStand.position.set(side * 1.29, .023, -.65);
      brzStand.rotation.y = side * -.59;
      const hinge = { pivot: exit, axis: 'y', closed: 0, open: side * -Math.PI / 3, angle: 0,
        interiorHandle: release, interiorPull: pull, releaseLever: { place: amount => { lever.rotation.y = side * .44 * amount; } } };
      hinge.angle = hinge.open;
      exit.rotation.y = hinge.open;
      const outside = [ankle('l'), ankle('r')];
      const cabin = prepareGarageCockpit(brz, [], hinge, GARAGE_STATIONS.brz, side < 0 ? passengerSeat : undefined)
        (brzDriver, brzMotion, true, true);
      assert.equal(cabin.exitDoor, hinge);
      const hand = side > 0 ? 'middle_01_l' : 'middle_01_r';
      cabin.sample(null, 0, sampleBrzEntry(3.62));
      assert.equal(hinge.angle, hinge.open, 'an already open door stays fully open until the pull');
      assert(joint(hand).distanceTo(pull.getWorldPosition(new Vector3())) < .03);
      cabin.sample(null, 0, sampleBrzEntry(4.1));
      assert(side * hinge.angle < 0 && Math.abs(hinge.angle) < Math.abs(hinge.open));
      assert(joint(hand).distanceTo(pull.getWorldPosition(new Vector3())) < .03, 'the hand follows the inside pull');
      cabin.sample(null, 0, sampleBrzEntry(BRZ_ENTRY_SECONDS));
      assert.equal(hinge.angle, hinge.closed);
      const seated = [ankle('l'), ankle('r')];
      cabin.sample(null, 0, undefined, sampleBrzExit(.57));
      assert.equal(hinge.angle, 0, 'the hand reaches the lever before the door opens');
      assert(Math.abs(lever.rotation.y) > .4, 'the release lever moves before the door');
      assert(joint(hand).distanceTo(release.getWorldPosition(new Vector3())) < .025, 'the near hand reaches the interior release');
      cabin.sample(null, 0, undefined, sampleBrzExit(1.06));
      assert(Math.abs(lever.rotation.y) < .001 && Math.abs(hinge.angle) > .1, 'the release springs back as the door swings');
      cabin.sample(null, 0, undefined, sampleBrzExit(1.50));
      assert.equal(hinge.angle, hinge.open, 'the door opens all the way before stepping out');
      for (const [index, foot] of ['l', 'r'].entries()) assert(ankle(foot).distanceTo(seated[index]) < .001);
      cabin.sample(null, 0, undefined, sampleBrzExit(2.53));
      assert(side * ankle(side > 0 ? 'l' : 'r').x > 1.02, 'the near foot clears the sill first');
      assert(side * ankle(side > 0 ? 'r' : 'l').x < 1.02, 'the other foot remains in the footwell');
      cabin.sample(null, 0, undefined, sampleBrzExit(BRZ_EXIT_SECONDS));
      for (const [index, foot] of ['l', 'r'].entries()) assert(ankle(foot).distanceTo(outside[index]) < .001, 'the exit hands off to a planted stand');
      cabin.stop();
      exit.removeFromParent();
    }

    const { prepareBrzApproach } = await vite.ssrLoadModule('/src/game/preview/brzApproach.ts');
    const { scene: broadDriver } = await new GLTFLoader().parseAsync(await readFile('tests/fixtures/villager-male-rig.json', 'utf8'), '');
    const wideStand = new Group(), openPanel = new Group(), outsideHandle = new Group();
    brzMotion.add(wideStand);
    wideStand.position.set(1.43, .023, -.31);
    wideStand.add(broadDriver);
    brz.add(openPanel);
    openPanel.position.set(.822, .52, .765);
    openPanel.rotation.y = -Math.PI / 3;
    outsideHandle.position.set(.073, .14, -1.22);
    openPanel.add(outsideHandle);
    const hull = new Box3(new Vector3(-1.025, .02, -2.20), new Vector3(1.025, 1.26, 2.20));
    const wing = new Box3(new Vector3(-.189, -.327, -1.42), new Vector3(.189, .61, 0));
    const closing = prepareBrzApproach(broadDriver, wideStand, { car: brz, hull }, {
      part: 'door-left', pivot: openPanel, axis: 'y', angle: openPanel.rotation.y, handle: outsideHandle, doorSweep: wing,
    }, true);
    assert(closing, 'a wider rig can walk behind the open door to close it');
    const initialStand = wideStand.position.clone();
    closing.sample(0, .06);
    assert(wideStand.position.distanceTo(initialStand) < .001, 'closing begins at the last action position');
    closing.sample(closing.duration, .06);
    assert(wideStand.position.x > 1.8);
    assert(Math.abs(wideStand.position.y - initialStand.y) < .001, 'opening the door never changes the ground height');
    closing.stop();

    const { cockpitTakesForWheel } = await vite.ssrLoadModule('/src/game/characters/cockpitEmotes.ts');
    assert(!cockpitTakesForWheel(true, false).some(take => take.id === 'drive-race-start'));
    assert(cockpitTakesForWheel(true, true).some(take => take.id === 'drive-race-start'));
    const race = phase => sampleCockpitMotion('drive-race-start', phase);
    assert(race(.20).lookYaw > .4 && race(.20).focus > .85, 'looks toward the rival');
    assert.equal(race(.25).clutch, 1, 'the clutch is down before the lever moves');
    assert(race(.29).firstGearGate > 0 && race(.29).firstGearForward === 0, 'selects the left gate before pushing forward');
    assert(race(.36).firstGearForward === 1 && race(.36).clutch === 1, 'first gear engages with the clutch down');
    assert(race(.44).clutch < 1 && race(.44).clutch > 0 && race(.44).throttle > 0, 'throttle and clutch release overlap');
    assert.equal(race(.49).throttle, 1);
    assert.equal(race(.49).lookYaw, 0, 'eyes return to the road for the throttle beat');
    assert.equal(race(.69).throttle + race(.69).brake, 0, 'foot transfers before the brake depresses');
    assert(race(.81).brake === 1 && race(.81).lookPitch > .25, 'braking pitches the head forward');
    assert.equal(race(1).brake + race(1).throttle + race(1).lookPitch, 0);

    for (const gender of ['female', 'male', 'rook']) {
      const driver = await entryDriver(gender);
      const motion = new Group(), car = new Group(), stand = new Group();
      motion.add(car, stand);
      stand.add(driver);
      stand.position.set(1.2, .023, -.17);
      const cabin = prepareGarageCockpit(car, [], undefined, GARAGE_STATIONS.brz)(driver, motion);
      const stage = car.getObjectByName('garage-drive-pedals');
      const shifter = car.getObjectByName('garage-preview-shifter');
      const knob = shifter.children[0].children[1];
      const neutral = knob.getWorldPosition(new Vector3());
      const gas = stage.getObjectByName('garage-pedal-throttle');
      const brake = stage.getObjectByName('garage-pedal-brake');
      const clutchPedal = stage.getObjectByName('garage-pedal-clutch');
      const shoe = driver.getObjectByName('ball_r');
      const error = pedal => shoe.getWorldPosition(new Vector3()).distanceTo(pedal.children[1].localToWorld(new Vector3(0, 0, -.010)));
      cabin.sample('drive-race-start', .356);
      const selected = knob.getWorldPosition(new Vector3());
      assert(selected.x > neutral.x + .03 && selected.z > neutral.z + .03);
      assert(clutchPedal.rotation.x < -.35 && gas.rotation.x < .02);
      const grip = driver.getObjectByName('middle_01_r').getWorldPosition(new Vector3());
      assert(grip.distanceTo(selected) < .09, `${gender} shift hand contact (${grip.distanceTo(selected)})`);
      cabin.sample('drive-race-start', .49);
      assert(gas.rotation.x > .25 && brake.rotation.x === 0);
      assert(error(gas) < .048, `${gender} throttle contact (${error(gas)})`);
      cabin.sample('drive-race-start', .81);
      assert(gas.rotation.x === 0 && brake.rotation.x < -.30);
      assert(error(brake) < .048, `${gender} brake contact (${error(brake)})`);
      cabin.sample('drive-clutch', .48);
      assert(clutchPedal.rotation.x < -.35);
      cabin.sample(null, 0);
      assert.equal(brake.rotation.x + gas.rotation.x + clutchPedal.rotation.x, 0);
      for (const side of ['l', 'r']) {
        const hip = driver.getObjectByName('thigh_' + side).getWorldPosition(new Vector3());
        const ankle = driver.getObjectByName('foot_' + side).getWorldPosition(new Vector3());
        const knee = driver.getObjectByName('calf_' + side).getWorldPosition(new Vector3());
        assert(ankle.z > hip.z && knee.z > hip.z, `${gender} ${side} leg stays forward`);
      }
      cabin.stop();
      assert(!car.getObjectByName('garage-drive-pedals'));
      assert(!car.getObjectByName('garage-preview-shifter'));
    }
    const drift = phase => sampleCockpitMotion('drive-drift', phase);
    assert(drift(.25).handControl === 'shift' && drift(.25).clutch === 1);
    assert(drift(.60).handControl === 'handbrake' && drift(.60).actuate === 1);
    assert(drift(.80).steering < 0 && drift(.80).throttle === 1);
    assert.equal(drift(1).throttle, 0);
    assert.equal(sampleCockpitMotion('drive-wipers', .5).handControl, 'wipers');
    assert.equal(sampleCockpitMotion('drive-cruise', .5).handControl, 'cruise');
  } finally { await vite.close(); }
});

test('both hero rigs open the left driver door with their left hand, including a handle behind the approach', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { prepareGarageCockpit } = await vite.ssrLoadModule('/src/game/preview/garageCockpit.ts');
    const { sampleBrzEntry } = await vite.ssrLoadModule('/src/game/preview/garageDriveMotion.ts');
    const { GARAGE_STATIONS } = await vite.ssrLoadModule('/src/game/preview/garageStations.ts');
    for (const gender of ['female', 'male']) for (const behind of [false, true]) {
      const { scene: driver } = await new GLTFLoader().parseAsync(await readFile(`tests/fixtures/villager-${gender}-rig.json`, 'utf8'), '');
      const motion = new Group(), car = new Group(), stand = new Group(), pivot = new Group(), handle = new Group();
      motion.add(car, stand); stand.add(driver); car.add(pivot); pivot.add(handle);
      // Retain the existing measured contact fixture; move only the approach
      // across its handle to exercise the former right-hand selection branch.
      pivot.position.set(.88, .75, .48); handle.position.set(0, .15, -.72);
      stand.position.set(1.18, .023, behind ? -.14 : -.34); stand.rotation.y = -.59;
      motion.updateMatrixWorld(true);
      const position = name => driver.getObjectByName(name).getWorldPosition(new Vector3());
      const hip = position('thigh_l').lerp(position('thigh_r'), .5);
      assert.equal(handle.getWorldPosition(new Vector3()).z < hip.z, behind);
      const resting = new Map(['upperarm_l', 'lowerarm_l', 'hand_l', 'upperarm_r', 'lowerarm_r', 'hand_r']
        .map(name => [name, driver.getObjectByName(name).quaternion.clone()]));
      const hinge = { part: 'door-left', pivot, handle, axis: 'y', closed: 0, open: -1.1, angle: 0 };
      const cabin = prepareGarageCockpit(car, [], hinge, GARAGE_STATIONS.brz)(driver, motion);
      assert(cabin);
      for (const seconds of [.47, .60, .74]) {
        cabin.sample(null, 0, sampleBrzEntry(seconds));
        const contact = handle.getWorldPosition(new Vector3());
        const gap = position('middle_01_l').distanceTo(contact);
        assert(gap < .001, `${gender}, handle ${behind ? 'behind' : 'ahead'}: left grip at ${seconds}s (${gap})`);
        assert(position('middle_01_r').distanceTo(contact) > .20, 'the right hand does not open the door');
        for (const name of ['upperarm_r', 'lowerarm_r', 'hand_r'])
          assert(driver.getObjectByName(name).quaternion.equals(resting.get(name)), `${name} keeps its relaxed pose`);
      }
      const planted = ['foot_l', 'foot_r'].map(position);
      assert.equal(sampleBrzEntry(1.46).handlesDoor, 0);
      assert.equal(sampleBrzEntry(1.46).enter, 0);
      cabin.sample(null, 0, sampleBrzEntry(1.46));
      for (const [name, rotation] of resting)
        assert(driver.getObjectByName(name).quaternion.equals(rotation), `${name} releases before stepping in`);
      ['foot_l', 'foot_r'].forEach((name, index) =>
        assert(position(name).distanceTo(planted[index]) < .001, 'the supporting shoes stay planted during release'));
      assert.equal(hinge.angle, .75 * hinge.open, 'the door finishes its shorter swing after the hand releases');
      cabin.stop();
      assert.equal(hinge.angle, 0);
      assert(driver.position.length() < .000001, 'stopping restores the standing hero');
    }
  } finally { await vite.close(); }
});

test('BRZ boarding keeps the fixed interior pull when optional cabin hardware is disabled', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error',
    plugins: [{ name: 'fixed-door-pull', enforce: 'pre', load(id) {
      if (id.endsWith('/brzCabin.ts')) return 'export const BRZ_GARAGE_ENABLED = false;';
    } }] });
  try {
    const { createVehiclePartRig } = await vite.ssrLoadModule('/src/game/preview/vehiclePartRig.ts');
    const car = new Group();
    const trim = new Mesh(new BoxGeometry(.04, .72, 1.5).translate(-.72, .62, 0));
    trim.name = 'Mesh139_black1_0';
    trim.rotation.y = Math.PI;
    car.add(trim);
    const [hinge] = createVehiclePartRig(car, 'brz', ['door-left']);
    assert.equal(hinge.interiorPull?.parent, hinge.pivot);
    assert.equal(hinge.interiorHandle, undefined);
    const grip = () => hinge.interiorPull.getWorldPosition(new Vector3());
    const closed = grip();
    assert(closed.distanceTo(new Vector3(.70, .617, .244)) < .001);
    hinge.pivot.rotation.y = hinge.open * .75;
    assert(grip().distanceTo(closed) > .35, 'the fixed pull moves with the actual 45° panel');
    trim.geometry.dispose();
    trim.material.dispose();
  } finally { await vite.close(); }
});

test('drivers lead with the nearer leg, avoid crossing and settle into the footwell on either side', async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { prepareGarageCockpit } = await vite.ssrLoadModule('/src/game/preview/garageCockpit.ts');
    const { sampleBrzEntry, BRZ_ENTRY_SECONDS } = await vite.ssrLoadModule('/src/game/preview/garageDriveMotion.ts');
    const { GARAGE_STATIONS, garageControlTargets } = await vite.ssrLoadModule('/src/game/preview/garageStations.ts');
    const { BRZ_NEUTRAL_KNOB } = await vite.ssrLoadModule('/src/vehicles/cockpit/brzGearLever.ts');
    for (const gender of ['male', 'female', 'rook']) for (const model of ['brz', 'camaro', 'ae86']) {
      if (gender === 'rook' && model !== 'brz') continue;
      const label = `${model}/${gender}`, coupe = model === 'brz';
      const station = { ...GARAGE_STATIONS[model], drivingSet: undefined };
      const side = Math.sign(station.seat[0]);
      const driver = await entryDriver(gender);
      const car = new Group(), stand = new Group(), pivot = new Group(), handle = new Group(), interiorPull = new Group();
      car.add(stand, pivot); stand.add(driver); pivot.add(handle, interiorPull);
      // Use the measured BRZ door for the high sill and a mirrored fixture
      // to exercise the same diagonal approach on a right-hand-drive car.
      pivot.position.set(side * .823, .521, .765);
      handle.position.set(side * .894, coupe ? .661 : .87, -.455).sub(pivot.position);
      interiorPull.position.set(side * .699, .617, .207).sub(pivot.position);
      stand.position.set(side * 1.307, .002, coupe ? -1 : -.65); stand.rotation.y = -side * .59;
      car.updateMatrixWorld(true);
      const hinge = { part: side > 0 ? 'door-left' : 'door-right', pivot, handle, interiorPull,
        axis: 'y', closed: 0, open: -side * Math.PI / 3, angle: 0 };
      const bind = prepareGarageCockpit(car, [], hinge, station);
      const cabin = bind(driver, new Group());
      const point = name => driver.getObjectByName(name).getWorldPosition(new Vector3());
      // Measure distance perpendicular to the door. A staggered stance can
      // put the nearer ankle farther from the pedals along the car's length.
      const feet = ['foot_l', 'foot_r'].sort((a, b) => side * (point(a).x - point(b).x));
      const knees = feet.map(foot => foot.replace('foot', 'calf'));
      const start = feet.map(point), crossed = new Set(), lifted = new Set();
      let lastAnkles = start, lastKnees = knees.map(point);
      let peakAnkle = 0, peakKnee = 0, widest = 0;
      let peakSwing = 0, peakHand = 0, previous = point('hand_l');
      for (let frame = 0; frame <= 60 * BRZ_ENTRY_SECONDS; frame++) {
        const t = frame / 60, angle = hinge.angle;
        cabin.sample(null, 0, sampleBrzEntry(t, coupe));
        assert(Math.abs(hinge.angle) <= Math.PI / 4, `${label} keeps the entry swing within 45° at ${t}`);
        if (t >= 1.48 && t <= 3.64) assert.equal(hinge.angle, -side * Math.PI / 4, `${label} holds through the step`);
        if (coupe && t >= 3.57 && t <= 4.58) {
          assert(point('middle_01_l').distanceTo(interiorPull.getWorldPosition(new Vector3())) < .008,
            `${label} keeps the left hand on the pull from before the swing through latch at ${t}`);
          assert(point('middle_01_r').distanceTo(new Vector3(...BRZ_NEUTRAL_KNOB)) < .08,
            `${label} leaves the other hand on the shifter at ${t}`);
        }
        if (coupe && t <= 1.48) {
          peakSwing = Math.max(peakSwing, 60 * Math.abs(hinge.angle - angle));
          const hand = point('hand_l');
          peakHand = Math.max(peakHand, 60 * hand.distanceTo(previous));
          previous = hand;
          if (t >= .47 && t <= .80)
            assert(point('middle_01_l').distanceTo(handle.getWorldPosition(new Vector3())) < .008, `${gender} grip at ${t}`);
        }
        const ankles = feet.map(point), kneePoints = knees.map(point);
        if (gender === 'rook' && t >= 2.52 && t <= 3.04) {
          const wrist = point('hand_l'), elbow = point('lowerarm_l'), knee = point('calf_l');
          const forearm = elbow.clone().sub(wrist);
          const along = Math.max(0, Math.min(1, knee.clone().sub(wrist).dot(forearm) / forearm.lengthSq()));
          const clearance = wrist.clone().addScaledVector(forearm, along).distanceTo(knee);
          assert(clearance > .12, `trailing knee needs clearance under the leather sleeve at ${t} (${clearance} m)`);
          const fingers = point('middle_01_l').sub(wrist).normalize();
          assert(fingers.dot(forearm.normalize()) < -.1, `free wrist turns back at ${t}`);
        }
        for (const [near, far] of [ankles, kneePoints]) {
          assert(side * (far.x - near.x) >= 0 && far.distanceTo(near) > .10,
            `${label} keeps knees and ankles separated in door order at ${t}`);
        }
        widest = Math.max(widest, ankles[0].distanceTo(ankles[1]));
        for (const [i, foot] of feet.entries()) {
          const ankle = ankles[i];
          peakAnkle = Math.max(peakAnkle, 60 * ankle.distanceTo(lastAnkles[i]));
          peakKnee = Math.max(peakKnee, 60 * kneePoints[i].distanceTo(lastKnees[i]));
          if (coupe && t <= (i === 0 ? 1.48 : .96))
            assert(ankle.distanceTo(start[i]) < .004, `${label} plants ${foot} through the pull`);
          if (coupe && i === 1 && t >= 1.48 && t <= 1.95) {
            const advance = ankle.z - start[i].z;
            assert(advance > .30 && advance < .41 && Math.abs(ankle.y - start[i].y) < .005,
              `${label} sets the outside foot down closer before reaching in at ${t} (${advance} m)`);
          }
          if (ankle.y > start[i].y + .05) lifted.add(foot);
          if (side * ankle.x < .66 || side * ankle.x > .84) continue;
          if (coupe) assert(ankle.y > .38, `${label} ${foot} clears the sill at ${t}`);
          if (!crossed.size) assert(ankles[1].y < start[1].y + .05, `${label} far foot supports the first step`);
          crossed.add(foot);
        }
        lastAnkles = ankles;
        lastKnees = kneePoints;
      }
      if (coupe) assert(peakSwing < 1.65 && peakHand < 3.7, `${label} peak door rad/s ${peakSwing}, hand m/s ${peakHand}`);
      assert(peakAnkle < 5 && peakKnee < 6, `${label} peak ankle m/s ${peakAnkle}, knee m/s ${peakKnee}`);
      assert(widest < (coupe ? 1.23 : 1.5), `${label} avoids a split while lowering onto the seat (${widest} m)`);
      assert.deepEqual([...lifted], feet, `${label} lifts the nearer foot first`);
      assert.deepEqual([...crossed], feet, `${label} crosses the sill with the nearer foot first`);
      const hip = point('thigh_l').lerp(point('thigh_r'), .5);
      assert(Math.hypot(hip.x - station.seat[0], hip.z - station.seat[2]) < .01, `${label} centers on the seat`);
      const rim = new Vector3(...station.rim);
      const knob = coupe ? new Vector3(...BRZ_NEUTRAL_KNOB) : garageControlTargets(station).shift;
      const steering = point(side > 0 ? 'middle_01_l' : 'middle_01_r');
      const consoleHand = point(side > 0 ? 'middle_01_r' : 'middle_01_l');
      assert(steering.distanceTo(rim) < station.radius + .07, `${label} leaves one hand on the rim`);
      assert(consoleHand.distanceTo(rim) > station.radius + .10 && consoleHand.distanceTo(knob) < .08,
        `${label} rests the other hand on the shift knob (${consoleHand.distanceTo(knob)} m)`);
      for (const ankle of lastAnkles) {
        assert(Math.abs(ankle.x - station.pedals[0]) < .16 && Math.abs(ankle.z - station.pedals[2]) < .13,
          `${label} finishes with both feet in the footwell`);
      }
      assert.equal(hinge.angle, 0);
      cabin.stop();

      // Change only the stance so the other shoe is nearer the same door.
      // A fixed rule based on seat side alone would lift the wrong one here.
      stand.rotation.y = -side * 1.84;
      car.updateMatrixWorld(true);
      const [outer, inner] = feet.map(point);
      assert(side * (outer.x - inner.x) > .05);
      const turned = bind(driver, new Group());
      turned.sample(null, 0, sampleBrzEntry(coupe ? 1.88 : 1.61, coupe));
      assert(point(feet[1]).y > inner.y + .06, `${label} adapts to the new inboard foot`);
      assert(point(feet[0]).distanceTo(outer) < .025, `${label} leaves the new support foot planted`);
      turned.stop();
    }
  } finally { await vite.close(); }
});
