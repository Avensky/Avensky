import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Bone, Box3, BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  Quaternion, Skeleton, SkinnedMesh, Texture, Uint16BufferAttribute, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";

test("workshop authoring saves bounded pose tracks and resolves fitted chair targets", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  const load = path => vite.ssrLoadModule("/src/game/characters/" + path);
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const stored = new Map();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
  } });
  try {
    const { CHARACTER_TABS, GROWTH_TABS, WARDROBE_TABS } = await load("CharacterPage.tsx");
    assert.deepEqual(GROWTH_TABS.map(item => item.id), ["attributes", "traits", "specialties", "style", "talents", "voice", "body"]);
    assert.deepEqual(WARDROBE_TABS.map(item => item.id), ["appearance", "body", "emotes", "poses", "accessories", "settings"]);
    assert.deepEqual(CHARACTER_TABS.map(item => item.id), ["attributes", "traits", "specialties", "style", "talents", "voice", "body", "appearance", "emotes", "poses", "accessories", "settings"]);

    const { createdEmoteClip, defaultEmoteFrame, creatorTimeline, readCreatedEmotes, writeCreatedEmotes } = await load("emoteAuthoring.ts");
    const frames = [defaultEmoteFrame(), { ...defaultEmoteFrame("pose-greeting"), hold: .8, hands: "Open", facing: "Left" }];
    const draft = { id: "a".repeat(36), name: "Pit crew wave", frames };
    const { markers, duration } = creatorTimeline(frames);
    const clip = createdEmoteClip(draft);
    assert.ok(markers[1] > markers[0] + frames[0].hold);
    assert.equal(clip.duration, duration);
    assert.deepEqual(clip.keys[3][1].fingers, ["open", "open"]);
    assert.equal(clip.keys[3][1].turn, Math.PI / 4);
    assert.deepEqual(clip.keys.at(-1), [1, {}]);
    writeCreatedEmotes("one", [draft]);
    assert.deepEqual(readCreatedEmotes("one"), [draft]);
    assert.deepEqual(readCreatedEmotes("another"), []);
    assert.throws(() => writeCreatedEmotes("one", [{ ...draft, frames: [{ ...frames[0], hold: -10 }] }]));
    assert.deepEqual(readCreatedEmotes("one"), [draft]);

    const { chairSitClip, CHAIR_SEAT } = await load("garageInteractions.ts");
    const stage = new Group();
    stage.position.set(1, .1, 3);
    stage.rotation.y = .7;
    const actor = new Group();
    stage.add(actor);
    for (const [side, x] of [["l", .08], ["r", -.08]]) {
      const hip = new Group();
      hip.name = "thigh_" + side;
      hip.position.set(x, .9, 0);
      actor.add(hip);
    }
    const seat = new Group();
    seat.name = CHAIR_SEAT;
    seat.position.set(.2, .47, -.3);
    seat.rotation.y = .25;
    stage.add(seat);
    const sit = chairSitClip(actor, seat);
    assert.ok(sit);
    const goal = sit.keys.at(-1)[1];
    assert.ok(Math.abs(goal.rise - (-.36)) < .0001);
    assert.ok(Math.abs(goal.sway - .2) < .0001);
    assert.ok(Math.abs(goal.travel - (-.3)) < .0001);
    assert.ok(Math.abs(goal.turn - .25) < .0001);
    actor.userData.longGown = true;
    const gownSit = chairSitClip(actor, seat);
    assert.deepEqual(gownSit.keys.slice(0, 2), sit.keys.slice(0, 2));
    for (const pose of gownSit.keys.slice(2).map(([, pose]) => pose)) {
      assert(pose.left[1][1] > goal.left[1][1]);
      assert(pose.right[1][1] > goal.right[1][1]);
      assert.deepEqual(pose.feet, goal.feet);
    }
    assert.equal(gownSit.keys.at(-1)[1].rise, goal.rise);
    seat.position.z = -3;
    assert.equal(chairSitClip(actor, seat), undefined);
    assert.equal(chairSitClip(actor, undefined), undefined);

    const { createVehiclePartRig } = await vite.ssrLoadModule("/src/game/preview/vehiclePartRig.ts");
    const { preparePanelOpening } = await load("garageInteractions.ts");
    const car = new Group();
    const mesh = (name, dimensions, position) => {
      const part = new Mesh(new BoxGeometry(...dimensions));
      part.name = name;
      part.position.set(...position);
      car.add(part);
      return part;
    };
    mesh("BODY", [1.8, 1, 4.4], [0, .5, 0]);
    mesh("HEADLIGHT_LEFT_LENS_COVER", [.4, .15, .3], [-.6, .6, -1.8]);
    mesh("HOOD", [1.4, .19, 1.1], [0, .72, -1.47]);
    const vent = mesh("HOOD_VENT_FRAME", [.8, .06, .3], [0, .78, -1.47]);
    const latch = mesh("HOOD_LATCH_LOCK", [.22, .04, .05], [0, .6, -1.85]);
    const trunk = mesh("TRUNK", [1.3, .16, .6], [0, .8, 1.85]);
    const right = mesh("Mesh155_body_0", [.13, .65, 1.4], [.82, .5, -.07]);
    const glass = mesh("WINDOW_RIGHT_TINT", [.04, .35, .95], [.78, 1, 0]);
    const rigs = createVehiclePartRig(car, "brz");
    const hood = rigs.find(hinge => hinge.part === "hood");
    const boot = rigs.find(hinge => hinge.part === "trunk");
    const door = rigs.find(hinge => hinge.part === "door-right");
    assert.equal(vent.parent, hood.pivot);
    assert.equal(latch.parent, hood.latch);
    assert.equal(trunk.parent, boot.pivot);
    assert.equal(right.parent, door.pivot);
    assert.equal(glass.parent, door.pivot);
    assert.ok(hood.stance.point.z < -2.2 && boot.stance.point.z > 2.2, "approach points clear the vehicle bounds");
    for (const hinge of [hood, boot]) {
      const height = hinge.handle.getWorldPosition(new Vector3()).y;
      hinge.pivot.rotation[hinge.axis] = hinge.open;
      assert.ok(hinge.handle.getWorldPosition(new Vector3()).y > height + .15);
      hinge.pivot.rotation[hinge.axis] = hinge.closed;
    }
    const arm = new Group(), elbow = new Group(), hand = new Group();
    arm.name = "upperarm_r"; elbow.name = "lowerarm_r"; hand.name = "hand_r";
    arm.position.set(.14, 1.2, -2.5); elbow.position.y = -.38; hand.position.y = -.32;
    actor.add(arm); arm.add(elbow); elbow.add(hand);
    const opening = preparePanelOpening(actor, hood);
    opening.sample(.45);
    assert.equal(hood.angle, 0, "release the latch before lifting the hood");
    assert.notEqual(hood.latch.rotation[hood.axis], 0);
    opening.sample(1.8);
    assert.equal(hood.angle, hood.open);
    opening.stop();
    assert.equal(hood.latch.rotation[hood.axis], 0);

    const { brzWalkRoute, crossesBrzHull } = await vite.ssrLoadModule("/src/game/preview/brzApproach.ts");
    const envelope = new Box3(new Vector3(-1.3, 0, -2.5), new Vector3(1.3, 1.2, 2.5));
    const from = new Vector3(1.5, 0, 0), to = new Vector3(-1.5, 0, 0);
    assert.equal(crossesBrzHull(from, to, envelope), true);
    const route = brzWalkRoute(from, to, envelope);
    assert.ok(route.length >= 4, "crossing to the other door must go around the body");
    for (let i = 1; i < route.length; i++) assert.equal(crossesBrzHull(route[i-1], route[i], envelope), false);
    assert.equal(brzWalkRoute(from, new Vector3(0, 0, 0), envelope), undefined, "reject a stopping point inside the vehicle");

    const { scene: rig } = await new GLTFLoader().parseAsync(await readFile("tests/fixtures/villager-female-rig.json", "utf8"), "");
    const standing = new Group();
    standing.position.set(1.30, .07, -.26);
    standing.rotation.y = -Math.PI / 2;
    standing.add(rig);
    const gripPivot = new Group(), driverGrip = new Group();
    driverGrip.position.set(.889, .656, -.42);
    gripPivot.add(driverGrip);
    const lowReach = preparePanelOpening(rig, { part: "door-left", pivot: gripPivot, axis: "y", closed: 0, open: 1,
      handle: driverGrip, angle: 0 }, false, true, normal => normal.set(1, 0, 0));
    lowReach.sample(.44);
    for (const side of ["l", "r"]) {
      assert.ok(rig.getObjectByName(`calf_${side}`).getWorldPosition(new Vector3()).x > 1.04,
        `the ${side} knee stays outside the sill during the low reach`);
    }
    lowReach.stop();

    const { BRZ_HOOD_SECONDS, BRZ_INSPECT_SECONDS, BRZ_TWEAK_SECONDS, CLOSE_BRZ_HOOD, INSPECT_BRZ_ENGINE,
      TWEAK_BRZ_ENGINE, sampleBrzHood } = await load("brzHoodMotion.ts");
    const { CLOSE_DRIVER_DOOR, ENTER_PASSENGER, garageDoorForEmote, garagePanelForEmote } = await load("garageInteractions.ts");
    assert.equal(garageDoorForEmote(ENTER_PASSENGER), "passenger-door");
    const openDriverDoor = { part: "door-left", pivot: gripPivot, handle: driverGrip, axis: "y", closed: 0, open: -1, angle: -1 };
    const closeDoor = preparePanelOpening(rig, openDriverDoor, false, true, normal => normal.set(1, 0, 0), CLOSE_DRIVER_DOOR);
    closeDoor.sample(.40);
    assert.equal(openDriverDoor.angle, openDriverDoor.open, "grip the open door before pushing");
    closeDoor.sample(.72);
    assert.ok(openDriverDoor.angle > openDriverDoor.open && openDriverDoor.angle < openDriverDoor.closed);
    closeDoor.sample(closeDoor.duration);
    assert.equal(openDriverDoor.angle, openDriverDoor.closed);
    closeDoor.stop();
    assert.equal(garagePanelForEmote(CLOSE_BRZ_HOOD), "hood");
    assert.equal(sampleBrzHood(.56).hood, 0, "reach the safety catch before lifting");
    assert.ok(sampleBrzHood(.56).catch > 0);
    assert.equal(sampleBrzHood(1.5).rightGrip, 0, "the left hand lifts the hood");
    const readyToBrace = sampleBrzHood(2.38);
    assert.equal(readyToBrace.hood, 1);
    assert.equal(readyToBrace.leftGrip, 1);
    assert.equal(readyToBrace.rightGrip, 1);
    assert.equal(readyToBrace.prop, 0);
    assert.equal(sampleBrzHood(BRZ_HOOD_SECONDS).prop, 1);
    let prior = sampleBrzHood(0, true);
    for (let t = .025; t < BRZ_HOOD_SECONDS; t += .025) {
      const closing = sampleBrzHood(t, true);
      if (closing.hood < prior.hood) assert.equal(closing.prop, 0, "stow the prop before lowering the lid");
      prior = closing;
    }
    assert.equal(sampleBrzHood(BRZ_HOOD_SECONDS, true).hood, 0);

    const { prepareBrzGait } = await vite.ssrLoadModule("/src/game/preview/brzGait.ts");
    const ground = new Group();
    standing.position.set(0, .023, 0);
    standing.rotation.y = 0;
    ground.add(standing);
    const shoe = rig.getObjectByName("foot_r");
    const stance = shoe.getWorldPosition(new Vector3());
    const gait = prepareBrzGait(rig, ground, 2, (distance, at, direction) => {
      at.set(0, .023, distance);
      direction.set(0, 0, 1);
    }, new Vector3(0, 0, 1));
    for (const distance of [.08, .16, .22]) {
      standing.position.z = distance;
      gait.sample(distance);
      const drift = shoe.getWorldPosition(new Vector3()).distanceTo(stance);
      assert.ok(drift < .015, `the stance shoe drifted ${drift.toFixed(4)} m at ${distance} m`);
    }
    gait.stop();

    const { fitBrzEngineBay } = await vite.ssrLoadModule("/src/game/preview/brzEngineBay.ts");
    const engineCar = new Group();
    engineCar.rotation.y = Math.PI;
    const surface = (x, y, z) => [new Vector3(x - .019, y, z - .019), new Vector3(x, y, z + .019), new Vector3(x + .019, y, z - .019)];
    const frontSupport = new Mesh(new BufferGeometry().setFromPoints(surface(.40, .634, -1.95)));
    const intake = new Mesh(new BufferGeometry().setFromPoints([
      ...surface(-.10, .662, -1.792), ...surface(-.171, .634, -1.745),
    ]));
    frontSupport.name = "ENGINE_04";
    intake.name = "ENGINE";
    engineCar.add(frontSupport);
    assert.equal(fitBrzEngineBay(engineCar), undefined, "an incomplete engine bay gets no interaction targets");
    assert.equal(engineCar.children.length, 1, "no partial contact locators remain");
    engineCar.add(intake);
    const engineBay = fitBrzEngineBay(engineCar);
    assert.ok(engineBay);

    standing.position.set(0, .023, 2.25);
    standing.rotation.y = Math.PI;
    const bonnet = new Group(), bonnetGrip = new Group();
    bonnetGrip.position.set(.12, .65, 1.96);
    bonnet.add(bonnetGrip);
    let support = 0;
    const engineHood = { part: "hood", pivot: bonnet, handle: bonnetGrip, axis: "x", closed: 0, open: -.68, angle: 0, engineBay,
      hoodProp: { grip: new Group(), place: amount => { support = amount; } } };
    const outward = vector => vector.set(0, 0, 1);
    assert.equal(garagePanelForEmote(TWEAK_BRZ_ENGINE), "hood");
    assert.equal(preparePanelOpening(rig, engineHood, false, true, outward, TWEAK_BRZ_ENGINE), undefined, "tweak requires a supported hood");
    const inspect = preparePanelOpening(rig, engineHood, true, true, outward, INSPECT_BRZ_ENGINE);
    assert.equal(inspect.duration, BRZ_HOOD_SECONDS + BRZ_INSPECT_SECONDS);
    inspect.sample(BRZ_HOOD_SECONDS + 1.2);
    const knuckle = side => rig.getObjectByName(`middle_03_${side}`).getWorldPosition(new Vector3());
    const assertContact = (side, anchor) => assert.ok(knuckle(side).distanceTo(anchor.getWorldPosition(new Vector3())) < .012);
    assertContact("l", engineBay.brace);
    assertContact("r", engineBay.intake);
    assert.equal(engineHood.angle, engineHood.open);
    assert.equal(support, 1);
    inspect.stop();

    const work = preparePanelOpening(rig, engineHood, false, true, outward, TWEAK_BRZ_ENGINE);
    const plant = shoe.getWorldPosition(new Vector3());
    const wrench = rig.getObjectByName("brz-engine-wrench");
    const { BRZ_WRENCH_REACH } = await load("brzWrench.ts");
    const wrenchGrip = () => wrench.getWorldPosition(new Vector3());
    const wrenchJaw = () => wrench.localToWorld(new Vector3(0, 0, BRZ_WRENCH_REACH));
    const fitting = engineBay.fitting.getWorldPosition(new Vector3()).add(new Vector3(0, .013, 0));
    work.sample(.04);
    const pocket = wrenchGrip();
    work.sample(.64);
    assert.ok(wrenchGrip().distanceTo(pocket) < .035, "the hand picks up the wrench at the hip");
    const grippingHand = rig.getObjectByName("middle_01_r");
    work.sample(1.98);
    const wrenchStart = wrench.getWorldQuaternion(new Quaternion());
    for (const time of [1.98, 2.20, 2.40, 2.68, 3.0, 3.28]) {
      work.sample(time);
      assertContact("l", engineBay.brace);
      assert.ok(wrenchGrip().distanceTo(grippingHand.getWorldPosition(new Vector3())) < .001);
      assert.ok(wrenchJaw().distanceTo(fitting) < .012, "the wrench turns about the actual fitting");
    }
    work.sample(2.39);
    assert.ok(wrench.getWorldQuaternion(new Quaternion()).angleTo(wrenchStart) > .27, "the right hand turns the wrench");
    assert.ok(shoe.getWorldPosition(new Vector3()).distanceTo(plant) < .008, "the feet stay planted during the reach");
    work.sample(BRZ_TWEAK_SECONDS);
    assert.equal(engineHood.angle, engineHood.open);
    assert.equal(support, 1);
    work.stop();
    assert.equal(rig.getObjectByName("brz-engine-wrench"), undefined);

    const { prepareBrzCabin, validBrzCabinColors } = await vite.ssrLoadModule("/src/game/preview/brzCabin.ts");
    const shared = new MeshStandardMaterial({ color: "#6c0e24" });
    const leftSeat = mesh("Mesh132_red1_0", [1, 1, 1], [0, 1, 0]);
    const rightSeat = mesh("Mesh134_red1_0", [1, 1, 1], [1, 1, 0]);
    const fixed = mesh("DASH_TRIM", [1, 1, 1], [0, 1, 1]);
    leftSeat.material = rightSeat.material = fixed.material = shared;
    const cabin = prepareBrzCabin(car);
    assert.deepEqual(leftSeat.userData.brzPart, { id: "seat-fabric", label: "Seat upholstery", side: "left", sourceName: "Mesh132_red1_0" });
    assert.deepEqual(validBrzCabinColors({ "seat-fabric": "#22bb66", "seat-shell": "red", dashboard: "#ffffff" }), { "seat-fabric": "#22bb66" });
    cabin.apply({ "seat-fabric": "#22bb66" }, "factory");
    assert.equal(leftSeat.material.color.getHex(), 0x22bb66);
    assert.equal(rightSeat.material.color.getHex(), 0x22bb66);
    assert.equal(fixed.material.color.getHex(), 0x6c0e24);
    cabin.apply({}, "factory");
    assert.equal(leftSeat.material.color.getHex(), 0x6c0e24);
    cabin.dispose();
  } finally {
    await vite.close();
    if (before) Object.defineProperty(globalThis, "localStorage", before);
    else delete globalThis.localStorage;
  }
});

test("gown cuff and binding follow the forearm without changing the skirt or authored UVs", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  const skeleton = new Skeleton(["l", "r"].flatMap((side, index) => {
    const sign = index === 0 ? 1 : -1;
    return [["upperarm", .128, 1.355, -.026], ["lowerarm", .278, 1.162, -.026], ["hand", .399, 1.022, .097]]
      .map(([name, x, y, z]) => {
        const joint = new Bone();
        joint.name = `${name}_${side}`;
        joint.position.set(x * sign, y, z);
        joint.updateMatrixWorld();
        return joint;
      });
  }));
  const original = new BufferGeometry().setIndex([0, 1, 2]).setAttribute("position",
    new Float32BufferAttribute([.378, .998, .145, -.378, .998, .145, .12, .68, .075], 3))
    .setAttribute("skinIndex", new Uint16BufferAttribute([0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0], 4))
    .setAttribute("skinWeight", new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4))
    .setAttribute("uv", new Float32BufferAttribute([0, 1, 1, 1, 1, 0], 2));
  original.computeVertexNormals();
  const rearFold = original.clone(), body = original.clone();
  const flaredSleeve = original.clone();
  flaredSleeve.attributes.position.setXYZ(0, .322, .876, .015);
  flaredSleeve.attributes.skinIndex.setXYZW(0, 1, 6, 7, 0);
  flaredSleeve.attributes.skinWeight.setXYZW(0, .44, .27, .29, 0);
  rearFold.attributes.position.setXYZ(0, .211, 1.235, -.125);
  body.attributes.position.setXYZ(0, .211, 1.235, -.052);
  rearFold.attributes.position.setXYZ(1, -.16, 1.342, -.118);
  body.attributes.position.setXYZ(1, -.16, 1.342, -.067);
  let sleeve, band, fittedFold, fittedFlare;
  try {
    const { prepareDressSleeves } = await vite.ssrLoadModule("/src/game/characters/dressSleeves.ts");
    const fit = prepareDressSleeves(skeleton, true);
    sleeve = fit(original);
    band = fit(original, undefined, true);
    fittedFold = prepareDressSleeves(skeleton, true, body)(rearFold);
    fittedFlare = prepareDressSleeves(skeleton, false)(flaredSleeve, undefined, false, true);
    assert.equal(fittedFlare.attributes.skinIndex.getX(0), 1);
    assert.equal(fittedFlare.attributes.skinWeight.getX(0), 1, "the flared cuff follows the forearm through the entire bend");
    assert.equal(fittedFlare.attributes.position.getY(2), flaredSleeve.attributes.position.getY(2));
    assert.deepEqual([...fittedFlare.attributes.uv.array], [...flaredSleeve.attributes.uv.array]);
    assert(fittedFold.attributes.position.getZ(0) > -.087, "the rear sleeve still wraps the measured upper arm");
    assert(fittedFold.attributes.position.getZ(0) < -.053, "the rear sleeve leaves clearance for skin");
    assert(fittedFold.attributes.position.getZ(1) > -.09, "the rear shoulder seam stays near the open-arm fit");
    assert.deepEqual(Array.from(sleeve.attributes.uv.array), Array.from(original.attributes.uv.array));
    assert.deepEqual(Array.from(sleeve.attributes.position.array.slice(6)), Array.from(original.attributes.position.array.slice(6)));
    for (const [vertex, lower] of [[0, 1], [1, 4]]) {
      assert.equal(sleeve.attributes.skinIndex.getX(vertex), lower);
      assert(sleeve.attributes.skinWeight.getX(vertex) > .5);
      assert.deepEqual(Array.from(band.attributes.skinWeight.array.slice(vertex * 4, vertex * 4 + 4)),
        Array.from(sleeve.attributes.skinWeight.array.slice(vertex * 4, vertex * 4 + 4)));
      const position = new Vector3().fromBufferAttribute(original.attributes.position, vertex);
      const fitted = new Vector3().fromBufferAttribute(sleeve.attributes.position, vertex);
      const edging = new Vector3().fromBufferAttribute(band.attributes.position, vertex);
      assert(position.distanceTo(fitted) > .005, "the flared fabric narrows");
      assert(edging.distanceTo(fitted) > .002, "the binding has clearance from the cloth");
    }
    assert.equal(original.attributes.skinIndex.getX(0), 0, "the shared source is immutable");
  } finally {
    fittedFold?.dispose();
    fittedFlare?.dispose();
    flaredSleeve.dispose();
    rearFold.dispose();
    body.dispose();
    band?.dispose();
    sleeve?.dispose();
    original.dispose();
    skeleton.dispose();
    await vite.close();
  }
});

test("Bell gown panels share leg motion and the free cuff drops stay vertical on a turned actor", async () => {
  const vite = await createServer({ configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const root = new Group();
  function joint(name, x, y, z) {
    const bone = new Bone();
    bone.name = name;
    bone.position.set(x, y, z);
    root.add(bone);
    return bone;
  }
  const bones = [
    joint("pelvis", 0, .92, 0), joint("thigh_l", .10, .89, 0), joint("thigh_r", -.10, .89, 0),
    joint("calf_l", .11, .49, 0), joint("calf_r", -.11, .49, 0),
    joint("lowerarm_l", .278, 1.162, -.026), joint("hand_l", .399, 1.022, .097),
    joint("lowerarm_r", -.278, 1.162, -.026), joint("hand_r", -.399, 1.022, .097),
  ];
  root.updateMatrixWorld(true);
  const rig = new Skeleton(bones);
  function part(name, vertices, initialJoint) {
    const count = vertices.length / 3;
    const geometry = new BufferGeometry().setIndex(Array.from({ length: count }, (_, i) => i))
      .setAttribute("position", new Float32BufferAttribute(vertices, 3))
      .setAttribute("skinIndex", new Uint16BufferAttribute(Array.from({ length: count * 4 }, (_, i) => i % 4 ? 0 : initialJoint), 4))
      .setAttribute("skinWeight", new Float32BufferAttribute(Array.from({ length: count * 4 }, (_, i) => i % 4 ? 0 : 1), 4));
    geometry.computeVertexNormals();
    const mesh = new SkinnedMesh(geometry);
    mesh.name = name;
    mesh.bind(rig);
    root.add(mesh);
    return mesh;
  }
  const panel = [.09, .81, .12, .08, .83, .12, .08, .81, .13];
  const cloth = part("CLOTH_MEDIEVAL_02_0_0", [...panel,
    .35, .85, .06, .35, .90, .06, .36, .85, .07, -.35, .85, .06, -.35, .90, .06, -.36, .85, .07], 0);
  const outer = part("CLOTH_MEDIEVAL_02_1_1", panel, 1), lining = part("CLOTH_MEDIEVAL_LINING", panel, 2);
  const originals = [cloth, outer, lining].map(mesh => mesh.geometry);
  let fit;
  try {
    const { fitBellSleeveGown } = await vite.ssrLoadModule("/src/game/characters/bellSleeveGown.ts");
    fit = fitBellSleeveGown([cloth, outer, lining]);
    assert.equal(fit.lined, true);
    assert.equal(fitBellSleeveGown([]).lined, false);
    for (const mesh of [outer, lining]) {
      for (const name of ["skinIndex", "skinWeight"]) {
        const values = geometry => Array.from(geometry.attributes[name].array.slice(0, 4));
        assert.deepEqual(values(cloth.geometry), values(mesh.geometry));
      }
    }
    assert.ok(lining.geometry.attributes.position.getZ(0) < outer.geometry.attributes.position.getZ(0) - .01);
    assert.equal(originals[2].attributes.skinIndex.getX(0), 2);
    assert.equal(rig.bones.length, bones.length);
    bones[5].rotation.set(.7, -.4, 1.1);
    bones[7].rotation.set(-.9, .3, .6);
    root.rotation.set(.35, .8, -.18);
    root.scale.setScalar(1.8);
    root.updateMatrixWorld(true);
    for (const i of [3, 6]) {
      const tip = cloth.localToWorld(cloth.getVertexPosition(i, new Vector3()));
      const fold = cloth.localToWorld(cloth.getVertexPosition(i + 1, new Vector3()));
      assert.ok(tip.sub(fold).distanceTo(new Vector3(0, -.05 * 1.8, 0)) < 1e-5);
    }
  } finally {
    fit?.disposeCuffs?.();
    assert.equal(root.getObjectByName("bell_cuff_l"), undefined);
    assert.equal(cloth.skeleton, rig);
    for (const geometry of [...originals, ...(fit?.geometries ?? [])]) geometry.dispose();
    rig.dispose();
    await vite.close();
  }
});

test("the laced linen skirt keeps clearance and follows the overdress as the legs move", async () => {
  const vite = await createServer({
    configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  const panel = (width, z) => {
    const geometry = new BufferGeometry().setIndex([0, 1, 2, 1, 3, 2])
      .setAttribute("position", new Float32BufferAttribute([0, .4, z, width, .4, z, 0, 1.06, z, width, 1.06, z], 3))
      .setAttribute("skinIndex", new Uint16BufferAttribute(16, 4))
      .setAttribute("skinWeight", new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4))
      .setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    geometry.computeVertexNormals();
    return geometry;
  };
  const outerSource = panel(.32, .20), innerSource = panel(.13, .19);
  let fitted = [];
  try {
    const { fitLacedLinenLayers, LACED_LINEN_OVERDRESS, LACED_LINEN_UNDERSKIRT } =
      await vite.ssrLoadModule("/src/game/characters/lacedLinenLayers.ts");
    const bones = ["pelvis", "thigh_l", "thigh_r"].map(name => Object.assign(new Bone(), { name }));
    const outer = { name: LACED_LINEN_OVERDRESS, geometry: outerSource, skeleton: { bones } };
    const inner = { name: LACED_LINEN_UNDERSKIRT, geometry: innerSource };
    fitted = fitLacedLinenLayers([outer, inner]);
    assert.equal(fitted.length, 2);
    assert.ok(inner.geometry.attributes.position.count > innerSource.attributes.position.count);
    const center = [...Array(inner.geometry.attributes.position.count).keys()].find(i =>
      inner.geometry.attributes.position.getX(i) === 0 && inner.geometry.attributes.position.getY(i) < .41);
    assert.ok(inner.geometry.attributes.position.getZ(center) <= .166);
    const sharedWeights = (geometry, i) => [...geometry.attributes.skinWeight.array.slice(i * 4, i * 4 + 4)];
    assert.deepEqual(sharedWeights(outer.geometry, 0), sharedWeights(inner.geometry, center));
    assert.ok(sharedWeights(inner.geometry, center)[1] > .29, "the center panel follows both thighs");
  } finally {
    for (const geometry of [outerSource, innerSource, ...fitted]) geometry.dispose();
    await vite.close();
  }
});

test("the linen hem and skirt share the same skinned seam and keep the upper binding", async () => {
  const vite = await createServer({
    configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  const strip = (heights, uvOrigin) => {
    const geometry = new BufferGeometry().setIndex([0, 1, 2, 2, 1, 3])
      .setAttribute("position", new Float32BufferAttribute([
        -.25, heights[0], .17, .25, heights[0], .17, -.25, heights[1], .17, .25, heights[1], .17,
      ], 3))
      .setAttribute("uv", new Float32BufferAttribute([
        uvOrigin, uvOrigin, uvOrigin + .2, uvOrigin, uvOrigin, uvOrigin + .2, uvOrigin + .2, uvOrigin + .2,
      ], 2))
      .setAttribute("skinIndex", new Uint16BufferAttribute([1, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0, 4, 0, 0, 0], 4))
      .setAttribute("skinWeight", new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    geometry.computeVertexNormals();
    return geometry;
  };
  const fabric = strip([.16, .34], .1);
  const lower = strip([.12, .195], .42), upper = strip([1.05, 1.15], .71);
  const { mergeGeometries } = await import("three/addons/utils/BufferGeometryUtils.js");
  const originalBinding = mergeGeometries([lower, upper]);
  let fit;
  try {
    const { fitBoundGownHem } = await vite.ssrLoadModule("/src/game/characters/boundGownHem.ts");
    fit = fitBoundGownHem(originalBinding, fabric);
    assert(fit);
    const seam = geometry => {
      const { position, skinIndex, skinWeight } = geometry.attributes;
      const vertices = new Map();
      for (let i = 0; i < position.count; i++) {
        if (Math.abs(position.getY(i) - .196) > .00001) continue;
        const key = position.getX(i).toFixed(6);
        const joints = Array.from(skinIndex.array.slice(i * 4, i * 4 + 4));
        const weights = Array.from(skinWeight.array.slice(i * 4, i * 4 + 4));
        vertices.set(key, { joints, weights });
      }
      return vertices;
    };
    assert.equal(seam(fit.skirt).size, 3);
    assert.deepEqual(seam(fit.binding), seam(fit.skirt));
    const { position, uv } = fit.binding.attributes;
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) < .25) assert(uv.getX(i) >= .419 && uv.getX(i) <= .621);
      else assert(uv.getX(i) >= .709 && uv.getX(i) <= .911);
    }
    assert(fit.binding.boundingBox.min.y < .14);
    assert(fit.binding.boundingBox.max.y > 1.14);
  } finally {
    fit?.binding.dispose();
    fit?.skirt.dispose();
    for (const geometry of [fabric, lower, upper, originalBinding]) geometry.dispose();
    await vite.close();
  }
});

test("ribbon gown keeps the outward-facing panel across a UV seam and drops its doubled facing", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  const original = new BufferGeometry();
  let fitted;
  try {
    const { gownOuterSurface } = await vite.ssrLoadModule("/src/game/characters/gownFacings.ts");
    // Two front-panel triangles use separate UV vertices at their common edge.
    const panel = [-.1, .6, .14, .1, .6, .14, .1, 1.1, .13, -.1, .6, .14, .1, 1.1, .13, -.1, 1.1, .13];
    const facing = panel.map((value, i) => i % 3 === 2 ? value - .004 : value);
    original.setAttribute("position", new Float32BufferAttribute([...panel, ...facing], 3));
    original.setIndex([0, 1, 2, 3, 4, 5, 6, 8, 7, 9, 11, 10]);
    fitted = gownOuterSurface(original, "ribbon-panels");
    assert.deepEqual(Array.from(fitted.index.array), [0, 1, 2, 3, 4, 5]);
    assert.equal(original.index.count, 12);
  } finally {
    fitted?.dispose();
    original.dispose();
    await vite.close();
  }
});

test("court dress removes both slashed sleeve patterns and retains the bodice and its facings", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  const source = new BufferGeometry();
  let fitted;
  try {
    const { gownOuterSurface } = await vite.ssrLoadModule("/src/game/characters/gownFacings.ts");
    const panels = [[-.16, .16, 0], [.16, .34, .30], [-.16, -.29, -.31], [-.1, .1, 0]];
    const xyz = panels.flatMap(([a, b, c], i) => [a, 1.18, .06, b, 1.18, .06, c, 1.30, .06 - .001 * i]);
    source.setAttribute("position", new Float32BufferAttribute(xyz, 3));
    source.setIndex(Array.from({ length: 12 }, (_, i) => i));
    fitted = gownOuterSurface(source, "court-overdress");
    assert.deepEqual(Array.from(fitted.index.array), [0, 1, 2, 9, 10, 11]);
    assert.equal(source.index.count, 12);
    source.setIndex([0, 1, 2, 3, 4, 5, 9, 10, 11]);
    assert.equal(gownOuterSurface(source, "court-overdress"), undefined);
  } finally {
    fitted?.dispose();
    source.dispose();
    await vite.close();
  }
});

test("medieval garments preserve their atlas and use distinct fabric, quilting and leather finishes", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  const atlas = new Texture();
  const parts = [
    ["medieval-01", "Shirt_FRONT_3102", "trim", "linen"],
    ["medieval-02", "Sleeves-Front Part_FRONT_979937", "trim", "silk"],
    ["medieval-04", "Dress_FRONT_6394288", "fabric", "silk"],
    ["medieval-06", "Belt_FRONT_12468970", "trim", "leather"],
    ["medieval-07", "Crop_FRONT_3765473", "trim", "quilt"],
    ["medieval-08", "Jerkin_FRONT_38265049", "fabric", "quilt"],
  ];
  try {
    const { restoreDressMaterial } = await vite.ssrLoadModule("/src/game/characters/dressMaterials.ts");
    const finishes = new Map();
    for (const [id, name, channel, finish] of parts) {
      const material = new MeshStandardMaterial({ name, normalMap: atlas });
      restoreDressMaterial(material, id, channel, true);
      assert.equal(material.normalMap, atlas);
      assert.equal(material.map.name, `Medieval ${finish}`);
      if (finishes.has(finish)) assert.equal(material.map, finishes.get(finish));
      finishes.set(finish, material.map);
      material.dispose();
    }
    assert.equal(new Set(finishes.values()).size, 4);
  } finally {
    atlas.dispose();
    await vite.close();
  }
});

test("gown necklines follow the donor with enough room for the overdress and attached ribbons", async () => {
  const vite = await createServer({ configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const geometries = [];
  function panel(name, vertices, joint) {
    const geometry = new BufferGeometry().setIndex([0, 1, 2])
      .setAttribute("position", new Float32BufferAttribute(vertices, 3))
      .setAttribute("skinIndex", new Uint16BufferAttribute([joint, 0, 0, 0, joint, 0, 0, 0, joint, 0, 0, 0], 4))
      .setAttribute("skinWeight", new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    geometry.computeVertexNormals();
    geometries.push(geometry);
    const mesh = new SkinnedMesh(geometry);
    mesh.name = name;
    return mesh;
  }
  try {
    const { fitGownBodices, fitGownTrim } = await vite.ssrLoadModule("/src/game/characters/gownBodiceFit.ts");
    const body = panel("body", [-.18, 1.26, .09, .18, 1.26, .09, 0, 1.50, .09], 2);
    const patch = z => [-.045, 1.35, z, .045, 1.35, z, 0, 1.42, z];
    const blouse = panel("CLOTH_MEDIEVAL_03_2_0", patch(.12), 3);
    const outer = panel("CLOTH_MEDIEVAL_03_0_1", patch(.13), 3);
    const ribbon = panel("CLOTH_MEDIEVAL_03_4_1", patch(.133), 3);
    const parts = [blouse, outer, ribbon];
    const original = new Map(parts.map(mesh => [mesh.name, mesh.geometry]));
    geometries.push(...fitGownBodices(parts, body.geometry), ...fitGownTrim(parts, original));
    for (let i = 0; i < 3; i++) {
      const innerDepth = blouse.geometry.attributes.position.getZ(i), outerDepth = outer.geometry.attributes.position.getZ(i);
      assert.ok(innerDepth > .094 && innerDepth < .10);
      assert.ok(outerDepth > innerDepth + .006);
      assert.ok(Math.abs(ribbon.geometry.attributes.position.getZ(i) - outerDepth - .003) < .001);
      for (const part of parts) assert.equal(part.geometry.attributes.skinIndex.getX(i), 2);
      assert.equal(original.get(outer.name).attributes.position.getZ(i), Math.fround(.13));
      assert.equal(original.get(blouse.name).attributes.skinIndex.getX(i), 3);
    }
  } finally {
    for (const geometry of geometries) geometry.dispose();
    await vite.close();
  }
});

test("court armholes bend on both sides without pulling the lining through the strap", async () => {
  const vite = await createServer({ configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const skeleton = new Skeleton(["spine_04", "clavicle_l", "upperarm_l", "clavicle_r", "upperarm_r"].map(name => {
    const bone = new Bone();
    bone.name = name;
    if (name !== "spine_04") bone.position.set(name.endsWith("_l") ? .128 : -.128, 1.355, -.026);
    bone.updateMatrixWorld();
    return bone;
  }));
  const geometries = new Set();
  function panel(name, points) {
    const geometry = new BufferGeometry().setIndex([0, 1, 2])
      .setAttribute("position", new Float32BufferAttribute(points.flat(), 3))
      .setAttribute("skinIndex", new Uint16BufferAttribute(new Uint16Array(12), 4))
      .setAttribute("skinWeight", new Float32BufferAttribute(points.flatMap(() => [1, 0, 0, 0]), 4));
    geometry.computeVertexNormals();
    geometries.add(geometry);
    const mesh = new SkinnedMesh(geometry);
    mesh.name = name;
    mesh.bind(skeleton);
    return mesh;
  }
  try {
    const { fitGownBodices } = await vite.ssrLoadModule("/src/game/characters/gownBodiceFit.ts");
    const body = panel("body", [[-.4, 1.15, .015], [.4, 1.15, .015], [0, 1.65, .015]]);
    for (const side of [1, -1]) {
      const patch = z => [[.15 * side, 1.30, z], [.11 * side, 1.25, z], [.14 * side, 1.38, z]];
      const blouse = panel("CLOTH_MEDIEVAL_04_2_1", patch(.034));
      const strap = panel("CLOTH_MEDIEVAL_04_3_1", patch(.043));
      const source = strap.geometry;
      for (const geometry of fitGownBodices([blouse, strap], body.geometry)) geometries.add(geometry);
      assert.equal(source.index.count, 3);
      assert.ok(strap.geometry.index.count > 3);
      const arm = skeleton.bones[side === 1 ? 2 : 4];
      const atSeam = mesh => mesh.getVertexPosition(0, new Vector3());
      const resting = atSeam(blouse);
      for (const angle of [.95, -.85]) {
        arm.rotation.y = side * angle;
        arm.updateMatrixWorld();
        const sleeve = atSeam(blouse), outer = atSeam(strap);
        assert.ok(sleeve.distanceTo(resting) > .007);
        assert.ok(outer.z > sleeve.z + .004 && outer.distanceTo(sleeve) < .04);
      }
      arm.rotation.y = 0;
      arm.updateMatrixWorld();
    }
  } finally {
    for (const geometry of geometries) geometry.dispose();
    await vite.close();
  }
});
