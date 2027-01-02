import { Bone, Box3, Group, MathUtils, Mesh, Object3D, Quaternion, Vector3, type MeshPhysicalMaterial } from "three";
import { aimDriverJoint, aimLimb, alignJointNormal, driverArm, driverHand } from "../characters/garageEmotes";
import { sampleCityDriving } from "./cityDrivingMotion";
import { needsDrivingSet, type CockpitTake } from "../characters/cockpitEmotes";
import { rookDorianRoot } from "../characters/driverFaceRig";
import { driverFaceTargets } from "../characters/villagerFace";
import type { BrzExitPose, DriveOutPose } from "./garageDriveMotion";
import type { VehiclePartHinge } from "./vehiclePartRig";
import { GARAGE_STATIONS, garageControlTargets, garageStationCamera, type GarageStation } from "./garageStations";

import { createGarageShifter } from "./garageShifter";
import { createGaragePedalRig } from "./garagePedalRig";
import { cockpitWardrobe } from "../characters/cockpitWardrobe";
import { createGarageHorn } from "../../audio/garageHorn";
import { workshopWheelFit } from "../../vehicles/tools/workshopHubs";
import { BRZ_NEUTRAL_KNOB, moveBrzGearLever, prepareBrzGearLever } from "../../vehicles/cockpit/brzGearLever";

type TakeId = CockpitTake["id"];
type HandControl = keyof ReturnType<typeof garageControlTargets> | "horn";
export type CockpitPlayback = {
  hasDoor?: boolean;
  exitDoor?: VehiclePartHinge;
  sample: (id: TakeId | null, phase: number, drive?: DriveOutPose, exit?: BrzExitPose, relaxed?: boolean) => void;
  stop: () => void;
};
export type GarageCockpit = (driver: Object3D, characterPreview?: boolean, fromOpenDoor?: boolean, passenger?: boolean) => CockpitPlayback | null;

const AXLE = new Vector3(1, 0, 0);
const UP = new Vector3(0, 1, 0);
const ELBOW_HINGE = new Vector3(0, 0, -1);
const ROLL_START = .285;
const RACE_FACE = [-.21, -.28] as const;
// The short outer finger follows the outside edge of the rim with a shallower curl.
const RIM_FINGER_CURL = {
  index: [.28, .46, .65],
  middle: [.28, 1.1, .65],
  ring: [.2, .94, .86],
  pinky: [.2, .3, .42],
  thumb: [.3, .3, .3],
} as const;
const PULL_FINGER_CURL = [.48, .92, .66] as const;
const TAKE_HAND_CONTROLS: Partial<Record<TakeId, HandControl>> = {
  "drive-shift-up": "shift", "drive-shift-down": "shift", "drive-clutch": "shift",
  "drive-handbrake": "handbrake", "drive-honk": "horn", "drive-ignition": "ignition",
  "drive-signals": "signal", "drive-wipers": "wipers", "drive-cruise": "cruise",
};

export function sampleCockpitMotion(id: TakeId | null, phase: number, steeringSide = 1) {
  const city = sampleCityDriving(id, phase, steeringSide);
  if (city) return { ...city, firstGearGate: 0, firstGearForward: 0, handControl: undefined,
    reachControl: 0, actuate: 0, horn: false, travel: 0, heading: 0, across: 0, along: 0,
    focus: .65 * MathUtils.smoothstep(phase, 0, .2) * (1 - MathUtils.smoothstep(phase, .78, 1)), closeShot: true };
  const ease = (from: number, to: number) => MathUtils.smoothstep(phase, from, to);
  const pulse = (start: number, full: number, release: number, done: number) => ease(start, full) - ease(release, done);
  const mirrors = id === "086";
  const steeringTest = id === "199" ? 1 : id === "200" ? -1 : 0;
  const drift = id === "drive-drift";
  const raceStart = id === "drive-race-start";
  const firstGearGate = raceStart ? ease(.265, .305) : 0;
  const firstGearForward = raceStart ? ease(.305, .355) : 0;
  const throttleBeat = .24 * pulse(.35, .395, .42, .49) + pulse(.42, .49, .57, .64);
  const brakeBeat = pulse(.72, .77, .88, .96);
  const handControl: HandControl | undefined = raceStart ? "shift" : drift ? phase < .42 ? "shift" : "handbrake"
    : id ? TAKE_HAND_CONTROLS[id] : undefined;
  const reachControl = raceStart ? pulse(.17, .265, .36, .46) : !handControl ? 0 : !drift ? pulse(.12, .31, .67, .91)
    : handControl === "shift" ? pulse(.05, .17, .29, .41) : pulse(.43, .55, .65, .76);
  const actuate = raceStart ? firstGearForward : !handControl ? 0 : !drift ? pulse(.34, .47, .53, .65)
    : handControl === "shift" ? pulse(.17, .23, .27, .31) : pulse(.55, .60, .64, .68);
  const clutch = raceStart ? pulse(.13, .225, .395, .53) + pulse(.79, .88, .96, 1) : id === "drive-clutch" ? pulse(.18, .32, .59, .79)
    : drift ? pulse(.055, .15, .29, .38) : 0;
  const throttle = raceStart ? throttleBeat : id === "drive-gas" ? pulse(.20, .42, .64, .88)
    : drift ? pulse(.34, .41, .43, .49) + pulse(.66, .76, .86, .98) : 0;
  const horn = id === "drive-honk" && phase >= .38 && phase < .57;
  const parked = id === null || id === "068" || mirrors || steeringTest !== 0 || id.startsWith("drive-");
  const reversing = id === "070";
  const overtake = id === "076";
  const gesture = id === "101" || id === "102" ? ease(.33, .44) - ease(.58, .73) : 0;
  const distance = reversing ? -.77 : overtake ? 1.18 : .9;
  const travel = parked ? 0 : distance * (ease(ROLL_START, .49) - ease(.63, .95));
  const curve = reversing ? -.13 : overtake ? .23 : .12;
  const heading = travel * curve;
  const steering = raceStart ? .12 * pulse(.47, .52, .56, .67) : steeringTest ? steeringTest * .32 * pulse(.14, .41, .62, .89)
    : drift ? .36 * pulse(.39, .51, .57, .69) - .34 * pulse(.62, .74, .83, .98)
    : id === "068" ? .23 * (ease(.16, .36) - 2 * ease(.41, .65) + ease(.7, .92))
    : parked ? 0 : Math.atan(2.4 * curve) * (ease(.06, .22) - ease(.78, .98));
  const brake = raceStart ? brakeBeat : id === "drive-brake" ? pulse(.19, .41, .63, .87)
    : drift ? pulse(.46, .53, .58, .66)
    : parked ? 0 : pulse(.39, .49, .55, .63) + pulse(.87, .95, .96, 1);
  const sideCheck = reversing ? -.82 * (ease(.045, .14) - ease(.49, .67)) : -.57 * (ease(.035, .115) - ease(.145, .205));
  const farMirror = mirrors ? .62 * (ease(.25, .48) - ease(.61, .83)) : 0;
  const nod = .18 * (ease(.165, .218) - ease(.225, ROLL_START));
  const focus = ease(.19, .29) - ease(.85, 1);
  const brakeFoot = raceStart ? pulse(.64, .72, .96, 1)
    : id === "drive-brake" ? pulse(.07, .19, .87, 1) : brake;
  const stare = pulse(.05, .22, .90, 1);
  const brakeNod = .27 * pulse(.73, .80, .83, .93) - .045 * pulse(.88, .93, .95, 1);
  return { bodyPitch: 0, bodyYaw: 0, brakeFoot, firstGearGate, firstGearForward, handControl, reachControl, actuate, clutch, throttle, horn, travel, heading, across: (1 - Math.cos(heading)) / curve, along: Math.sin(heading) / curve, steering, brake,
    lookYaw: raceStart ? .46 * pulse(.05, .17, .24, .34) : steeringTest ? steering * .66 : sideCheck + farMirror + steering * .24 - gesture * .12,
    lookPitch: raceStart ? -.085 * throttle + brakeNod : steeringTest ? 0 : nod + reachControl * .10,
    focus: raceStart ? stare : focus * (1 - gesture * .65),
    gesture, closeShot: parked || id === "077" || id === "101" || id === "102" || phase < ROLL_START };
}

function localRest(object: Object3D) {
  return { object, position: object.position.clone(), rotation: object.quaternion.clone() };
}

function restore({ object, position, rotation }: ReturnType<typeof localRest>) {
  object.position.copy(position);
  object.quaternion.copy(rotation);
}

function measureSteeringRim(car: Object3D, wheels: readonly Object3D[]) {
  car.updateWorldMatrix(true, true);
  const inverse = car.matrixWorld.clone().invert();
  const left = new Vector3(Infinity, 0, 0), right = new Vector3(-Infinity, 0, 0);
  const bottom = new Vector3(0, Infinity, 0), top = new Vector3(0, -Infinity, 0);
  const point = new Vector3();
  const parts: { mesh: Mesh; toCar: ReturnType<typeof inverse.clone> }[] = [];
  for (const wheel of wheels) wheel.traverse(part => {
    if (!(part instanceof Mesh)) return;
    const positions = part.geometry.getAttribute("position");
    if (!positions) return;
    const toCar = inverse.clone().multiply(part.matrixWorld);
    parts.push({ mesh: part, toCar });
    for (let i = 0; i < positions.count; i++) {
      part.getVertexPosition(i, point).applyMatrix4(toCar);
      if (point.x < left.x) left.copy(point);
      if (point.x > right.x) right.copy(point);
      if (point.y < bottom.y) bottom.copy(point);
      if (point.y > top.y) top.copy(point);
    }
  });
  if (!Number.isFinite(left.x)) return;
  // The hub protrudes forward. Use the rim extremes to locate its actual plane.
  const center = left.clone().lerp(right, .5);
  const up = new Vector3(0, top.y - bottom.y, top.z - bottom.z).normalize();
  const axis = up.clone().cross(AXLE);
  let hubDepth = -Infinity;
  for (const { mesh, toCar } of parts) {
    const positions = mesh.geometry.getAttribute("position");
    for (let i = 0; i < positions.count; i++) {
      mesh.getVertexPosition(i, point).applyMatrix4(toCar).sub(center);
      if (Math.abs(point.x) < .064 && Math.abs(point.dot(up)) < .064)
        hubDepth = Math.max(hubDepth, point.dot(axis));
    }
  }
  return { center, up, axis, hubDepth: Number.isFinite(hubDepth) ? MathUtils.clamp(hubDepth, -.085, .115) : .038,
    radius: (right.x - left.x) * .5 - .014 };
}

function directionIn(source: Object3D, target: Object3D, direction: Vector3) {
  const origin = target.worldToLocal(source.getWorldPosition(new Vector3()));
  return target.worldToLocal(source.localToWorld(direction.clone())).sub(origin).normalize();
}

export function prepareGarageCockpit(
  car: Object3D, glassMaterials: Iterable<MeshPhysicalMaterial>, door?: VehiclePartHinge, station: GarageStation = GARAGE_STATIONS.ae86,
  passengerSeat?: Vector3,
) {
  const road = station.kind === "wheel" ? station : undefined;
  const bridge = station.kind === "bridge" ? station : undefined;
  const levers = station.kind === "levers" ? station : undefined;
  const classic = station === GARAGE_STATIONS.ae86;
  const objects = new Map<string, Object3D>();
  car.traverse(object => objects.set(object.name.toUpperCase(), object));
  const steeringParts = road?.steeringParts?.flatMap(name => {
    const part = objects.get(name.toUpperCase());
    return part ? [part] : [];
  }) ?? [];
  // BRZ and Camaro export the wheel as separate meshes. Keep their bind
  // transforms and turn them around the same measured rim plane as the hands.
  const measured = steeringParts.length ? measureSteeringRim(car, steeringParts) : undefined;
  const center = measured?.center ?? new Vector3(...(road?.rim ?? (station.kind === "bridge" ? station.deck : station.seat)));
  const up = measured?.up ?? new Vector3(0, 1, road?.tilt ?? 0).normalize();
  const axis = measured?.axis ?? up.clone().cross(AXLE);
  const radius = measured?.radius ?? road?.radius ?? 0;
  const hornPad = center.clone().addScaledVector(axis, measured?.hubDepth ?? .038);
  const steering = steeringParts.flatMap(object => {
    if (!object.parent) return [];
    return [{
      ...localRest(object),
      pivot: object.parent.worldToLocal(car.localToWorld(center.clone())),
      axis: directionIn(car, object.parent, axis),
    }];
  });
  const preparedScale = car.getWorldScale(new Vector3()).y;
  const roadWheels = road ? ["FL", "FR", "RL", "RR"].flatMap(corner => {
    const object = objects.get(`WHEEL_${corner}`) ?? objects.get(`${corner}_WHEEL`);
    if (!object?.parent) return [];
    const spin = object.getObjectByName(`SPIN_${corner}`) ?? object.getObjectByName(`${corner}_WHEEL_SPIN`);
    const caliper = classic ? objects.get(`CALIPER_${corner}`) : undefined;
    const fit = workshopWheelFit(object);
    return [{ ...localRest(object), front: corner.startsWith("F"), spin: spin && localRest(spin),
      axle: fit?.axle ?? directionIn(car, spin ?? object, AXLE), steerAxis: directionIn(car, object.parent, UP),
      radius: fit?.radius ?? (classic ? .311 : Math.max(.1, new Box3().setFromObject(object).getSize(new Vector3()).y / (2 * preparedScale))),
      caliper: caliper && localRest(caliper) }];
  }) : [];
  const shot = garageStationCamera(station);
  const controls = road ? garageControlTargets(road) : undefined;

  return (driver: Object3D, motion: Group, characterPreview = false, fromOpenDoor = false): CockpitPlayback | null => {
    const parent = driver.parent;
    const head = driver.getObjectByName("head");
    const torso = driver.getObjectByName("spine_02");
    const wardrobe = cockpitWardrobe(driver);
    const horn = createGarageHorn();
    const scale = car.getWorldScale(new Vector3()).y;
    const driverScale = driver.getWorldScale(new Vector3()).y;
    const localScale = bridge?.units ?? levers?.units ?? 1;
    const modelScale = localScale * scale / driverScale;
    const driverRest = localRest(driver);
    const restScale = driver.scale.clone();
    const arms = (["l", "r"] as const).flatMap(side => {
      const arm = driverArm(driver, side), hand = driverHand(driver, side);
      if (!arm) return [];
      const palmReach = hand ? hand.middle.getWorldPosition(new Vector3()).distanceTo(arm.hand.getWorldPosition(new Vector3())) / scale * modelScale : .085 * localScale;
      return [{ ...arm, rig: hand, side: side === "l" ? 1 : -1, palmReach }];
    });
    const legs = (["l", "r"] as const).flatMap(side => {
      const hip = driver.getObjectByName(`thigh_${side}`);
      const knee = driver.getObjectByName(`calf_${side}`);
      const foot = driver.getObjectByName(`foot_${side}`);
      return hip && knee && foot ? [{ hip, knee, foot, ball: driver.getObjectByName(`ball_${side}`), side: side === "l" ? 1 : -1 }] : [];
    });
    if (!parent || !head || arms.length !== 2 || legs.length !== 2) return null;
    const motionRest = localRest(motion);
    const context = characterPreview ? "character" : "garage";
    const driverShadow = motion.getObjectByName(`${context}-driver-shadow`);
    const standingHip = legs[0].hip.getWorldPosition(new Vector3()).lerp(legs[1].hip.getWorldPosition(new Vector3()), .5);
    const hip = driver.worldToLocal(standingHip.clone());
    car.worldToLocal(standingHip);
    const standingAnkles = legs.map(({ foot }) => car.worldToLocal(foot.getWorldPosition(new Vector3())));
    const inverseCarRotation = car.getWorldQuaternion(new Quaternion()).normalize().invert();
    const standingFeet = legs.map(({ foot }) => inverseCarRotation.clone().multiply(foot.getWorldQuaternion(new Quaternion())).normalize());
    const openDoorAtStart = door?.angle ?? 0;
    const headHeight = (driver.worldToLocal(head.getWorldPosition(new Vector3())).y - hip.y) * localScale;
    // Leave roof clearance for longer torsos. A shorter driver can sit
    // upright to reach the console without pulling the hips off the seat.
    const seatedRecline = .36 * MathUtils.smoothstep(headHeight, .61, .70);
    // Shorter torsos need less rearward lean to keep both the door pull
    // and the shifter within reach while the shoulders follow the panel.
    const pullRecline = MathUtils.lerp(.30, .50, MathUtils.smoothstep(headHeight, .61, .67));
    let crown = headHeight + .18 * localScale;
    const vertex = new Vector3();
    // First seating can precede the renderer's visit to a newly attached hero.
    // SkinnedMesh refreshes its attached bind inverse in updateMatrixWorld,
    // not updateWorldMatrix. Otherwise world elevation enters the measured
    // crown height and pushes the seat and eye down by that same amount.
    parent.updateWorldMatrix(true, false);
    driver.updateMatrixWorld(true);
    const driverInverse = driver.matrixWorld.clone().invert();
    driver.traverse(part => {
      if (!(part instanceof Mesh) || !/hat|hair|head|face/i.test(part.name)) return;
      part.updateWorldMatrix(true, false);
      const positions = part.geometry.getAttribute("position");
      const toDriver = driverInverse.clone().multiply(part.matrixWorld);
      for (let i = 0; positions && i < positions.count; i++) {
        part.getVertexPosition(i, vertex).applyMatrix4(toDriver);
        crown = Math.max(crown, (vertex.y - hip.y) * localScale);
      }
    });
    const seat = station.kind === "bridge"
      ? new Vector3(...station.deck).setY(station.deck[1] + hip.y * localScale)
      : new Vector3(...station.seat).setY(Math.min(station.seat[1], station.roof - crown - .035 * localScale));
    if (classic) seat.set(center.x, Math.min(.42, Math.min(1.04 - headHeight, (road?.roof ?? 1.21) - crown - .035)), center.z - .435);
    if (passengerSeat) {
      seat.copy(passengerSeat);
      seat.y = Math.min(seat.y, (road?.roof ?? 1.19) - crown - .035 * localScale);
    }
    const closedHandle = door?.handle && car.worldToLocal(door.handle.getWorldPosition(new Vector3()));
    const doorSide = Math.sign(standingHip.x - seat.x) || 1;
    // Measure from the actual planted stance in car space. In a wide or
    // staggered stance the seat sign alone doesn't tell us which foot is inboard.
    const depth = doorSide * (standingAnkles[0].x - standingAnkles[1].x);
    // Handleless emote previews have no approach marker. Preserve the
    // authored support foot there and when both ankles are level.
    const firstFoot = !closedHandle || Math.abs(depth) < .005 ? -doorSide : depth < 0 ? 1 : -1;
    // The walker stops behind the door swing. Once it clears, take a short
    // step alongside the sill before committing the inboard foot to the car.
    const supportFoot = standingAnkles[firstFoot === 1 ? 1 : 0];
    const advance = closedHandle && !fromOpenDoor && firstFoot === -doorSide
      ? MathUtils.clamp(seat.z - supportFoot.z - .32, 0, .38) : 0;
    const inset = Math.min(advance * .20, Math.max(0, Math.abs(depth) - .15));
    // Keep the driver on the left hand. A blocked driver door can send the
    // same actor through the right door, reaching with the opposite hand.
    const leftDriverEntry = road && !passengerSeat && seat.x > 0 && doorSide > 0;
    const rightPassengerEntry = passengerSeat && doorSide < 0 && seat.x < 0;
    const lowDoor = road?.lowCoupe && (leftDriverEntry || rightPassengerEntry) && !fromOpenDoor && closedHandle && closedHandle.y < .82;
    // The Camaro's world approach stops wide of the long door. Scale the
    // crouch down for closer garage stances and skip already-open doors.
    const longReach = road?.longReach && leftDriverEntry && !fromOpenDoor && closedHandle
      ? MathUtils.smoothstep(standingHip.x - closedHandle.x, .42, .68) : 0;
    const handleHand = closedHandle && (leftDriverEntry || lowDoor || closedHandle.z >= standingHip.z ? doorSide : -doorSide);
    // The server leaves a wider gap to the latch than the garage path.
    // Keep the close garage stance and ease back behind the swinging panel.
    const wideStance = lowDoor && closedHandle ? MathUtils.smoothstep(doorSide * (standingHip.x - closedHandle.x), .435, .51) : 0;
    const approachHip = standingHip.clone();
    if (closedHandle) {
      const shoulder = car.worldToLocal(arms.find(arm => arm.side === handleHand)!.shoulder.getWorldPosition(new Vector3()));
      const reachLimit = lowDoor ? .11 : .36;
      approachHip.z += MathUtils.clamp(closedHandle.z - standingHip.z, -reachLimit, reachLimit);
      approachHip.x -= doorSide * (lowDoor ? .068 : .14);
      approachHip.y -= lowDoor ? MathUtils.clamp(shoulder.y - closedHandle.y - .41, .08, .345)
        : MathUtils.clamp(shoulder.y - closedHandle.y - .30, 0, .28);
    }
    const pedals = station.kind === "bridge" ? null : new Vector3(...station.pedals);
    if (passengerSeat && pedals) pedals.set(seat.x, pedals.y, seat.z + .59);
    const collar = lowDoor ? driver.getObjectByName("clavicle_l") : undefined;
    const neck = lowDoor ? driver.getObjectByName("neck_01") : undefined;
    const rest = [head, ...(neck ? [neck] : []), ...(collar ? [collar] : []), ...(torso ? [torso] : []), ...arms.flatMap(({ shoulder, elbow, hand, rig }) =>
      [shoulder, elbow, hand, ...(rig?.fingers.map(({ joint }) => joint) ?? [])]), ...legs.flatMap(({ hip, knee, foot }) => [hip, knee, foot])].map(localRest);
    const pedalRig = !passengerSeat && road?.drivingSet && pedals ? createGaragePedalRig(car, pedals, road.drivingSet) : undefined;
    // Use the BRZ's actual levers. The generic preview knob sits over its parking brake.
    const leverKey = `preview-${car.uuid}`;
    const leversRig = pedalRig && road?.lowCoupe ? prepareBrzGearLever(car, leverKey) : undefined;
    const shifter = !leversRig && pedalRig && controls
      ? createGarageShifter(car, road?.lowCoupe ? new Vector3(...BRZ_NEUTRAL_KNOB) : controls.shift) : undefined;
    const expression = (["smile", "brow"] as const).flatMap((shape, channel) => driverFaceTargets(driver, shape)
      .map(({ mesh, index }) => ({ weights: mesh.morphTargetInfluences!, index, rest: mesh.morphTargetInfluences![index],
        focus: RACE_FACE[channel], greeting: channel === 0 ? .55 : .21 })));
    const driverRotation = driver.getWorldQuaternion(new Quaternion()).invert();
    const seatedFeet = legs.map(({ foot }) => driverRotation.clone().multiply(foot.getWorldQuaternion(new Quaternion())).normalize());
    const rook = (pedalRig || lowDoor) && rookDorianRoot(driver);
    const ballOffsets = pedalRig ? legs.map(({ foot, ball }, index) => {
      if (!ball) return new Vector3(0, -.047, .125).applyQuaternion(seatedFeet[index].clone().invert());
      // The ball joint sits inside the shoe. Move the contact marker down to its sole.
      const wedgeSandals = Boolean(driver.getObjectByName("wardrobe-local-wave-wedges"));
      const point = driver.worldToLocal(ball.getWorldPosition(new Vector3())).add(new Vector3(0, wedgeSandals ? -.034 : -.012, 0));
      // Rook's foot bones use centimetres. Keep the ankle-to-sole distance in
      // driver metres and undo only the foot rotation before the pedal pitch.
      if (rook) return point.sub(driver.worldToLocal(foot.getWorldPosition(new Vector3())))
        .applyQuaternion(seatedFeet[index].clone().invert());
      return foot.worldToLocal(driver.localToWorld(point));
    }) : undefined;
    const camera = new Object3D();
    camera.name = `${context}-cockpit-camera`;
    const lens = new Object3D();
    camera.add(lens);
    const overview = new Object3D();
    overview.name = `${context}-cockpit-overview`;
    const bounds = road ? null : new Box3().setFromObject(car);
    const span = bounds?.getSize(new Vector3()).length() ?? 4.2;
    if (bounds) car.worldToLocal(bounds.getCenter(overview.position));
    else overview.position.set(0, .60, .08);
    const overviewLens = new Object3D();
    overviewLens.position.set(-4.8, 2.48, 4.15).multiplyScalar(road ? 1 : span / (4.2 * scale));
    overview.add(overviewLens);
    car.add(camera, overview);
    const shadowWasVisible = driverShadow?.visible;
    if (driverShadow) driverShadow.visible = false;
    const glass = [...glassMaterials].map(material => ({ material, opacity: material.opacity, reflection: material.envMapIntensity }));
    for (const { material } of glass) {
      material.opacity = .06;
      material.envMapIntensity = .06;
    }
    const carRotation = new Quaternion(), roll = new Quaternion(), steer = new Quaternion(), rimTurn = new Quaternion();
    const wheelTurn = new Quaternion(), seatRotation = new Quaternion(), entryRotation = new Quaternion(), parentRotation = new Quaternion();
    const rootWorldRotation = new Quaternion(), footRotation = new Quaternion(), anklePitch = new Quaternion();
    const entryHip = new Vector3(), reach = new Vector3(), standingAtDoor = new Vector3();
    const doorFacing = new Quaternion(), shoeTurn = new Quaternion();
    const headAxes = new Quaternion(), localAxis = new Vector3();
    const shotTarget = new Vector3(...shot.at), shotEye = new Vector3(...shot.eye);
    const steeringSide = Math.sign(center.x);
    const releaseHand = arms.find(arm => arm.side === doorSide);
    const releaseTarget = new Vector3(), fingerDirection = new Vector3(), releaseWrist = new Vector3();
    const leverRest = road?.lowCoupe ? new Vector3(...BRZ_NEUTRAL_KNOB).add(new Vector3(0, .04, -.016)) : controls?.shift;
    let parked: boolean | undefined;

    return {
      hasDoor: Boolean(door),
      exitDoor: characterPreview && door?.interiorHandle ? door : undefined,
      sample(id, phase, drive, exit, relaxed = false) {
        if (passengerSeat) id = null;
        if (id && needsDrivingSet(id) && !pedalRig) id = null;
        const idle = !drive && !exit && id === null;
        if (idle && parked === relaxed) return;
        parked = idle ? relaxed : undefined;
        // Keep the console arm down throughout boarding. Explicit actions and
        // the live steering solver still start from their two-handed pose.
        const casual = road && !passengerSeat && id === null && !exit && (relaxed || drive?.insidePull !== undefined);
        const pose = sampleCockpitMotion(id, phase, steeringSide);
        const raceStart = Boolean(pedalRig && id === "drive-race-start");
        const shiftShot = raceStart && phase >= .235 && phase < .375;
        const pedalsShot = raceStart && phase >= .375 && phase < .64;
        camera.userData.drivingSetShot = raceStart ? (shiftShot ? "shift" : pedalsShot ? "pedals" : phase < .235 ? "stare" : "brake") : undefined;
        const forward = raceStart ? pose.firstGearForward
          : pose.handControl === "shift" ? pose.actuate * (id === "drive-shift-down" ? -1 : 1) : 0;
        const brakeLever = pose.handControl === "handbrake" && !!leversRig;
        const shiftKnob = leversRig
          ? moveBrzGearLever(leverKey, pose.firstGearGate, forward, brakeLever ? pose.actuate : 0, brakeLever ? 1 : 0)
          : shifter?.sample(pose.firstGearGate, forward);
        horn.setPressed(Boolean(road && pose.horn));
        if (passengerSeat) {
          camera.position.copy(seat).add(new Vector3(0, headHeight * .72, .06));
          lens.position.set(Math.sign(seat.x) * 1.42, .28, .62);
        } else if (!road) {
          camera.position.copy(shotTarget);
          lens.position.copy(shotEye);
        } else if (pose.closeShot) {
          camera.position.copy(center).add(new Vector3(0, .015, .03));
          const eye = new Vector3(seat.x, Math.min(road.roof - .12, seat.y + headHeight + .04), seat.z + .18);
          if (pose.reachControl && controls && pose.handControl) {
            const focus = pose.handControl === "horn" ? hornPad
              : (pose.handControl === "shift" || brakeLever) && shiftKnob ? shiftKnob : controls[pose.handControl];
            camera.position.lerp(focus, pose.reachControl * .30);
          }
          if (pedals && (id === "drive-brake" || id === "drive-gas")) {
            const press = Math.max(pose.brake, pose.throttle);
            camera.position.lerp(pedals, press * .88);
            eye.lerp(new Vector3(seat.x - steeringSide * .22, center.y - .08, seat.z + .22), press);
          }
          if (raceStart && !pedalsShot) {
            camera.position.set(seat.x, seat.y + headHeight + .035, seat.z + .058);
            eye.set(seat.x - Math.sign(seat.x) * .36, seat.y + headHeight + .09, seat.z + .57);
          }
          if (shiftShot && shiftKnob) {
            camera.position.copy(shiftKnob);
            eye.set(seat.x - Math.sign(seat.x) * .47, shiftKnob.y + .28, shiftKnob.z + .22);
          }
          if (pedalRig && (pedalsShot || id === "drive-gas" || id === "drive-brake")) {
            const brakeSide = id === "drive-brake" ? pose.brakeFoot : 0;
            camera.position.copy(pedalRig.throttle(0)).lerp(pedalRig.brake(0), brakeSide);
            eye.set(seat.x + Math.sign(seat.x) * .27, camera.position.y + .14, camera.position.z - .34);
          }
          lens.position.copy(eye).sub(camera.position);
        } else {
          camera.position.copy(overview.position);
          lens.position.copy(overviewLens.position);
        }
        if (road) {
          motion.position.set(pose.across * scale, 0, (drive?.travel ?? pose.along) * scale).add(motionRest.position);
          motion.quaternion.copy(motionRest.rotation).multiply(steer.setFromAxisAngle(UP, pose.heading));
        }
        car.getWorldQuaternion(carRotation);

        // The rim axis points toward the seat. Positive angle turns left
        // counterclockwise from the driver's side of the wheel.
        const wheelAngle = pose.steering * 2.25;
        const rookPreview = rook && pedalRig && road?.lowCoupe && !drive && !exit;
        // Let the rim slide under the grip on deep turns, before a cuff reaches the lap.
        const handAngle = rookPreview ? MathUtils.clamp(wheelAngle, -.72, .72) : wheelAngle;
        rimTurn.setFromAxisAngle(axis, steering.length ? handAngle : 0);
        for (const part of steering) {
          wheelTurn.setFromAxisAngle(part.axis, wheelAngle);
          part.object.position.copy(part.position).sub(part.pivot).applyQuaternion(wheelTurn).add(part.pivot);
          part.object.quaternion.copy(wheelTurn).multiply(part.rotation);
        }
        for (const part of roadWheels) {
          const { object, rotation, position, front, caliper, spin } = part;
          roll.setFromAxisAngle(part.axle, (drive?.travel ?? pose.travel) / part.radius);
          const rolling = spin ?? part;
          rolling.object.quaternion.copy(rolling.rotation).multiply(roll);
          if (!front) continue;
          steer.setFromAxisAngle(part.steerAxis, pose.steering);
          if (spin) object.quaternion.copy(rotation);
          object.quaternion.premultiply(steer);
          if (caliper) {
            caliper.object.quaternion.copy(steer).multiply(caliper.rotation);
            caliper.object.position.copy(caliper.position).sub(position).applyQuaternion(steer).add(position);
          }
        }

        rest.forEach(restore);
        parent.getWorldQuaternion(parentRotation).invert();
        seatRotation.copy(parentRotation).multiply(carRotation);
        if (bridge?.heading === -1) seatRotation.multiply(entryRotation.setFromAxisAngle(UP, Math.PI));
        driver.scale.copy(restScale).multiplyScalar(modelScale);
        const enter = exit?.enter ?? drive?.enter ?? 1;
        const sit = MathUtils.smoothstep(enter, .12, .93);
        if (drive && door) {
          door.angle = drive.closeDoor === 1 ? door.closed ?? 0
            : door.open * drive.door + openDoorAtStart * (1 - drive.door - drive.closeDoor);
          door.pivot.rotation[door.axis] = door.angle;
          if (driverShadow) driverShadow.visible = enter < .52;
        }
        const insidePull = door?.interiorPull ? drive?.insidePull ?? 0 : 0;
        // An already open door can be wider than the boarding swing.
        const leanToPull = insidePull * (door?.open ? door.angle / door.open : 0);
        const faceDoor = closedHandle && !fromOpenDoor ? drive?.faceDoor ?? 0 : 0;
        const gripDoor = closedHandle && !fromOpenDoor ? drive?.handlesDoor ?? 0 : 0;
        const coupeReach = lowDoor && drive?.insidePull !== undefined;
        const coupe = coupeReach && !passengerSeat;
        const boarding = road && drive && !exit;
        const support = boarding ? drive.supportStep ?? 0 : 0;
        // Leave room over Rook's trailing knee while the heel crosses the high
        // sill. The free hand returns before the interior pull takes over.
        const rookEntry = rook && boarding && coupe && firstFoot === -doorSide;
        const armLift = rookEntry ? MathUtils.smoothstep(enter, .36, .58) - MathUtils.smoothstep(enter, .72, .91) : 0;
        const hipRoll = rookEntry ? MathUtils.smoothstep(enter, .52, .66) - MathUtils.smoothstep(enter, .74, .90) : 0;
        // Stay tucked while reaching for the inside pull, then settle upright
        // in one smooth motion when the long door is almost latched.
        const tuck = coupe && neck ? MathUtils.smoothstep(enter, .25, .66) * (1 - MathUtils.smoothstep(drive.closeDoor, .73, 1)) : 0;
        const recline = coupe ? sit * MathUtils.lerp(MathUtils.lerp(.50, pullRecline, insidePull),
          seatedRecline, MathUtils.smoothstep(drive.closeDoor, .72, 1)) : 0;
        const reachDown = coupeReach ? gripDoor * (1 - .54 * MathUtils.smoothstep(drive.door, .05, .61)) : 0;
        const duckIn = coupe ? MathUtils.smoothstep(enter, .04, .5) * (1 - MathUtils.smoothstep(enter, .6, .99)) : 0;
        driver.quaternion.copy(seatRotation);
        entryHip.copy(seat);
        standingAtDoor.copy(standingHip).lerp(approachHip, faceDoor);
        if (coupeReach && enter < 1) {
          // Keep both shoes planted for the latch. Advance along the sill
          // before the hips cross it, then duck under the roof rail.
          standingAtDoor.copy(standingHip).lerp(approachHip, reachDown);
          const crouch = wideStance * reachDown;
          standingAtDoor.z -= .31 * crouch;
          standingAtDoor.y -= .16 * crouch;
          standingAtDoor.y -= .082 * faceDoor * (1 - reachDown);
          driver.quaternion.copy(driverRest.rotation)
            .multiply(entryRotation.setFromAxisAngle(UP, -doorSide * .48 * reachDown))
            .slerp(seatRotation, MathUtils.smoothstep(enter, .02, .56));
          entryHip.copy(standingAtDoor).lerp(seat, MathUtils.smoothstep(enter, .17, .84));
          entryHip.y = MathUtils.lerp(standingAtDoor.y, seat.y, MathUtils.smoothstep(enter, .07, .72));
          // Keep the trailing thigh above the inner trim until the heel is in.
          entryHip.y += .025 * (MathUtils.smoothstep(enter, .44, .60) - MathUtils.smoothstep(enter, .64, .76));
          entryHip.z = MathUtils.lerp(standingAtDoor.z, seat.z, MathUtils.smoothstep(enter, .01, .56));
        } else if (enter < 1) {
          const turn = MathUtils.smoothstep(enter, .02, .52);
          const acrossSill = MathUtils.smoothstep(enter, .10, .85);
          const lowerToSeat = MathUtils.smoothstep(enter, .12, .87);
          const duck = Math.sin(Math.PI * acrossSill);
          doorFacing.copy(seatRotation).multiply(entryRotation.setFromAxisAngle(UP, -doorSide * Math.PI / 2));
          // Turn through the nose of the car to keep both the body and shoes on
          // the same side of the half-turn.
          if (faceDoor < .5) driver.quaternion.copy(driverRest.rotation).slerp(seatRotation, faceDoor * 2);
          else driver.quaternion.copy(seatRotation).slerp(doorFacing, faceDoor * 2 - 1);
          driver.quaternion.slerp(seatRotation, turn)
            .multiply(entryRotation.setFromAxisAngle(AXLE, duck * .16));
          entryHip.copy(standingAtDoor).lerp(seat, acrossSill);
          entryHip.y = MathUtils.lerp(standingAtDoor.y, seat.y, lowerToSeat) - (exit ? duck * .075 : 0);
          entryHip.z -= duck * .09;
        }
        entryHip.z += .24 * advance * support * (1 - MathUtils.smoothstep(enter, 0, .46));
        // Shift back from the moving panel before solving the planted legs.
        const latchLean = longReach * gripDoor;
        if (latchLean) {
          entryHip.z -= .21 * latchLean;
          entryHip.y -= .14 * latchLean;
        }
        if (exit) entryHip.x += doorSide * .065 * exit.insideGrip;
        entryHip.y -= .04 * tuck * MathUtils.smoothstep(enter, .66, .79);
        entryHip.x += doorSide * (coupe ? .065 : .20) * leanToPull;
        entryHip.z += (coupe ? .035 : .165) * leanToPull;
        // Rock back over the cushion and counterbalance at the spine.
        // The feet still follow the same car-space targets.
        if (hipRoll) {
          entryHip.y += .035 * hipRoll;
          driver.quaternion.multiply(entryRotation.setFromAxisAngle(AXLE, -.43 * hipRoll));
        }
        driver.position.copy(parent.worldToLocal(car.localToWorld(entryHip)))
          .sub(hip.clone().multiply(driver.scale).applyQuaternion(driver.quaternion));
        if (exit && door) {
          door.releaseLever?.place(exit.release);
          door.angle = MathUtils.lerp(door.closed, door.open, exit.door);
          door.pivot.rotation[door.axis] = door.angle;
          overviewLens.position.x = doorSide * Math.abs(overviewLens.position.x);
          if (driverShadow) driverShadow.visible = enter < .52;
        }
        const bodyPitch = raceStart ? -.055 * pose.throttle + .14 * pose.brake
          : pedalRig && id === "drive-brake" ? .095 * pose.brake : pose.bodyPitch;
        if (torso && (pose.reachControl || bodyPitch || pose.bodyYaw || leanToPull || coupeReach)) {
          torso.getWorldQuaternion(headAxes).invert().multiply(carRotation);
          const lean = pose.handControl === "horn" ? .17 : .06;
          if (pose.bodyYaw) torso.rotateOnAxis(localAxis.copy(UP).applyQuaternion(headAxes), pose.bodyYaw);
          torso.rotateOnAxis(localAxis.copy(AXLE).applyQuaternion(headAxes),
            pose.reachControl * lean + bodyPitch + (coupe ? .98 : .28) * leanToPull +
            .47 * reachDown + .28 * duckIn - recline + .82 * hipRoll);
          if (coupeReach) torso.getWorldQuaternion(headAxes).invert().multiply(carRotation);
          torso.rotateOnAxis(localAxis.set(0, 0, 1).applyQuaternion(headAxes),
            doorSide * .79 * reachDown - .92 * duckIn + .04 * armLift - doorSide * (coupe ? .70 : .58) * leanToPull);
        }
        if (latchLean && torso) {
          torso.getWorldQuaternion(headAxes).invert().multiply(carRotation);
          // Bend toward the latch in car space and rise as it swings out.
          const lift = MathUtils.smoothstep(drive?.door ?? 0, .06, .49);
          torso.rotateOnAxis(localAxis.set(-.36, 0, .93).normalize().applyQuaternion(headAxes), latchLean * (.90 - .39 * lift));
        }
        if (coupe && collar && leanToPull) {
          // Let the collarbone follow the reaching shoulder rather than
          // sliding the driver's legs forward under the steering column.
          collar.getWorldQuaternion(headAxes).invert().multiply(carRotation);
          collar.rotateOnAxis(localAxis.copy(UP).applyQuaternion(headAxes), -.50 * leanToPull);
          collar.rotateOnAxis(localAxis.set(0, 0, 1).applyQuaternion(headAxes), .35 * leanToPull);
        }
        if (neck && tuck) {
          neck.getWorldQuaternion(headAxes).invert().multiply(carRotation);
          neck.rotateOnAxis(localAxis.copy(AXLE).applyQuaternion(headAxes), .50 * tuck);
        }
        head.getWorldQuaternion(headAxes).invert().multiply(carRotation);
        const checkHandle = exit?.insideGrip ?? insidePull;
        head.rotateOnAxis(localAxis.copy(UP).applyQuaternion(headAxes), pose.lookYaw + doorSide * .27 * checkHandle);
        const brakeHead = pedalRig && id === "drive-brake" ? .13 * pose.brake : 0;
        head.rotateOnAxis(localAxis.copy(AXLE).applyQuaternion(headAxes), pose.lookPitch + brakeHead + .11 * checkHandle + (coupe ? .10 * sit : 0));
        for (const { weights, index, rest, focus, greeting } of expression) {
          weights[index] = MathUtils.lerp(MathUtils.lerp(rest, focus, pose.focus), greeting, pose.gesture);
        }
        driver.getWorldQuaternion(rootWorldRotation);
        const throttlePlate = pedalRig?.throttle(pose.throttle * sit);
        const brakePlate = pedalRig?.brake((id === null ? drive?.brake ?? pose.brake : pose.brake) * sit);
        const clutchPlate = pedalRig?.clutch(pose.clutch * sit);
        if (pedals && (enter > 0 || faceDoor > 0)) for (const [index, { hip, knee, foot, side }] of legs.entries()) {
          const brake = road && side < 0 ? (id === null ? drive?.brake ?? pose.brake : pose.brake) : 0;
          const throttle = road && side < 0 ? pose.throttle : 0;
          const parkingPedal = road?.parkingBrake === "pedal" && pose.handControl === "handbrake" ? pose.actuate : 0;
          const clutch = road && side > 0 ? Math.max(pose.clutch, parkingPedal) : 0;
          const ankle = pedals.clone().add(new Vector3(side * .102 * localScale, 0, 0));
          if (classic) ankle.x = seat.x + side * .102;
          if (road) ankle.add(new Vector3(.055 * brake, .034 * brake + .010 * clutch - .018 * throttle,
            .038 + .042 * brake + .060 * throttle + .065 * clutch));
          const leading = side === (boarding ? firstFoot : -Math.sign(seat.x || steeringSide));
          const step = leading
            ? MathUtils.smoothstep(enter, boarding ? .01 : .02, boarding ? .64 : .61)
            : MathUtils.smoothstep(enter, boarding ? .30 : .40, boarding ? .98 : .97);
          const lifted = Math.sin(Math.PI * step);
          shoeTurn.setFromAxisAngle(UP, boarding ? 0 : -doorSide * Math.PI * faceDoor);
          const planted = standingAnkles[index].clone();
          if (!leading && support && advance) {
            // Keep the shorter reach through the weight transfer, then guide
            // the lifted heel back onto the existing path around the trim.
            const gather = support * (1 - MathUtils.smoothstep(enter, .47, .74));
            planted.z += advance * gather;
            planted.x -= doorSide * inset * gather;
            planted.y += Math.min(.042, .16 * advance) * Math.sin(Math.PI * support);
          }
          if (faceDoor && !boarding) {
            planted.sub(standingHip).applyQuaternion(shoeTurn).add(standingAtDoor);
            planted.y = standingAnkles[index].y;
          }
          const pitch = .13 * throttle + .12 * brake + .12 * clutch - .11 * lifted;
          anklePitch.setFromAxisAngle(AXLE, pitch + (driver.getObjectByName("wardrobe-local-wave-wedges") ? .105 * step : 0));
          footRotation.copy(standingFeet[index]).premultiply(shoeTurn).slerp(seatedFeet[index], step).premultiply(anklePitch);
          if (throttlePlate && brakePlate && clutchPlate && ballOffsets) {
            ankle.copy(side > 0 ? clutchPlate : reach.copy(throttlePlate).lerp(brakePlate, id === null && drive ? brake : pose.brakeFoot));
            ankle.sub(reach.copy(ballOffsets[index]).multiplyScalar(localScale).applyQuaternion(footRotation));
            if (side < 0) ankle.y -= .023 * Math.sin(Math.PI * pose.brakeFoot);
          }
          if (boarding) {
            // Follow the sill before swinging into the footwell. Keep the
            // last part of the pedal reach for when the hips follow the shoe.
            if (coupe) { ankle.y += .037; ankle.z += .043; }
            const across = leading ? MathUtils.smoothstep(enter, .17, .62) : MathUtils.smoothstep(enter, .41, .91);
            const along = leading ? MathUtils.smoothstep(enter, .01, .47) : MathUtils.smoothstep(enter, .26, .94);
            const settle = MathUtils.smoothstep(enter, .35, .58);
            ankle.z = MathUtils.lerp(planted.z, ankle.z, leading ? .87 * along + .13 * settle : along);
            ankle.x = MathUtils.lerp(planted.x, ankle.x, across);
            ankle.y = MathUtils.lerp(planted.y, ankle.y, step) + lifted * (coupe ? .29 : .20);
          } else {
            ankle.lerp(planted, 1 - step);
            ankle.y += lifted * .16;
          }
          car.localToWorld(ankle);
          // Tuck the trailing knee past the nearer door trim as the hips
          // lower. Let it open again before the heel crosses the sill.
          const kneeTuck = coupe && !leading
            ? .34 * (MathUtils.smoothstep(enter, .27, .45) - MathUtils.smoothstep(enter, .52, .65)) : 0;
          const kneeSpread = leading ? .26 : .26 - .16 * lifted - kneeTuck
            - .20 * armLift * (1 - MathUtils.smoothstep(enter, .81, .88));
          // Guide the knees around the bottom of the wheel without moving the
          // soles. The right knee opens as the foot crosses to the brake.
          const seatedSpread = rookPreview ? (side > 0 ? .18 : .15 + .17 * pose.brakeFoot) : .10;
          const kneePole = boarding ? new Vector3(side * kneeSpread, step * .86, 1 - step * .77).applyQuaternion(carRotation)
            : road ? new Vector3(side * seatedSpread, sit * .86, 1 - sit * .77).applyQuaternion(rootWorldRotation)
            : new Vector3(side * .11, 1, .12).applyQuaternion(carRotation);
          aimLimb(hip, knee, foot, ankle, kneePole);
          // Maintain the parked shoe's world orientation while its ankle is planted.
          // Turn the toes toward the pedals during the swing, independent of knee IK.
          footRotation.premultiply(carRotation);
          foot.quaternion.copy(knee.getWorldQuaternion(new Quaternion()).invert().multiply(footRotation));
        }
        for (const { shoulder, elbow, hand, rig, side, palmReach } of arms) {
          if (bridge) continue;
          const resting = casual && side === -steeringSide;
          const opening = gripDoor > 0 && side === handleHand && door?.handle;
          if ((passengerSeat && !(coupeReach && opening)) || (resting && road?.selector === "column")) {
            const leg = legs.find(leg => leg.side === side)!;
            const wrist = leg.hip.getWorldPosition(new Vector3()).lerp(leg.knee.getWorldPosition(new Vector3()), .78)
              .addScaledVector(UP, .057 * scale).lerp(hand.getWorldPosition(reach), 1 - sit);
            if (sit > 0) {
              aimLimb(shoulder, elbow, hand, wrist, new Vector3(side * .42, -1, -.2).applyQuaternion(carRotation));
              if (rig) {
                const fingers = new Vector3(0, -.20, 1).applyQuaternion(carRotation).normalize();
                const restHand = hand.quaternion.clone();
                aimDriverJoint(hand, rig.middle, fingers);
                alignJointNormal(hand, fingers, rig.palm, new Vector3(0, -1, 0).applyQuaternion(carRotation));
                hand.quaternion.slerp(restHand, 1 - sit);
              }
            }
            continue;
          }
          if (opening && door) {
            // Roll the wrist away from the opening panel while the fingers
            // stay on the latch, so the sleeve clears the door skin.
            const turn = coupeReach ? .70 * MathUtils.smoothstep(drive.door, .02, .20) : 0;
            const fingers = new Vector3(-doorSide * turn, 0, coupeReach ? 1 : doorSide).normalize().applyQuaternion(door.pivot.getWorldQuaternion(new Quaternion()));
            const normal = new Vector3(-doorSide, 0, 0).applyQuaternion(door.pivot.getWorldQuaternion(new Quaternion()));
            const wrist = hand.getWorldPosition(reach).clone();
            const target = opening.getWorldPosition(new Vector3()).addScaledVector(fingers, -palmReach * scale);
            const initial = coupeReach || longReach ? [shoulder.quaternion.clone(), elbow.quaternion.clone()] : null;
            wrist.lerp(target, initial ? 1 : gripDoor);
            // Aim the elbow forward through the pull. Blending the solved
            // joints from rest avoids a pole flip at first reach and release.
            const pole = (longReach || coupeReach ? new Vector3(doorSide * .48, -.3, 1)
              : new Vector3(doorSide * .25, -1, side * .4)).applyQuaternion(carRotation);
            aimLimb(shoulder, elbow, hand, wrist, pole, shoulder instanceof Bone ? ELBOW_HINGE : undefined);
            if (initial) {
              shoulder.quaternion.slerp(initial[0], 1 - gripDoor);
              elbow.quaternion.slerp(initial[1], 1 - gripDoor);
            }
            if (rig) {
              const relaxed = hand.quaternion.clone();
              aimDriverJoint(hand, rig.middle, fingers.clone());
              alignJointNormal(hand, fingers, rig.palm, normal);
              hand.quaternion.slerp(relaxed, 1 - gripDoor);
              for (const { joint, axis, name, segment } of rig.fingers) {
                joint.rotateOnAxis(axis, RIM_FINGER_CURL[name][segment] * gripDoor);
              }
            }
            continue;
          }
          if (enter === 0) continue;
          const radial = casual && road?.lowCoupe ? new Vector3(side, 0, 0)
            : new Vector3(side * .73, 0, 0).addScaledVector(up, .68).normalize().applyQuaternion(rimTurn);
          // Aim the knuckles beyond the outer rim. The palm faces inward and
          // the fingers wrap down over the far side of the rim.
          const grip = levers ? new Vector3(...levers.grips[side > 0 ? 0 : 1]) : radial.clone().multiplyScalar(radius + .036).add(center);
          const release = road && side === steeringSide ? pose.gesture : 0;
          const wave = id === "101" ? Math.sin((phase - .44) * Math.PI * 25)
            : id === "drive-yield" ? Math.sin((phase - .38) * Math.PI * 7) : 0;
          const gripDirection = levers ? new Vector3(0, -.15, 1).normalize()
            : new Vector3(-side * .11, -.04, .99).applyQuaternion(rimTurn).projectOnPlane(radial).normalize();
          const wrist = grip.clone().addScaledVector(gripDirection, -palmReach);
          const control = resting ? "shift" : pose.handControl;
          const consoleHand = control === "shift" || control === "handbrake" ? -steeringSide
            : control === "signal" ? 1 : -1;
          const controlWeight = resting ? 1
            : road && side === consoleHand && !(control === "handbrake" && road.parkingBrake === "pedal") ? pose.reachControl : 0;
          const columnReach = rookPreview && (control === "signal" || control === "cruise" || control === "ignition");
          const wiperReach = rookPreview && control === "wipers";
          let controlDirection: Vector3 | undefined;
          let controlNormal: Vector3 | undefined;
          if (controlWeight && control && controls) {
            const target = control === "horn"
              ? hornPad.clone().addScaledVector(axis, MathUtils.lerp(.057, .026, pose.actuate))
              : (control === "shift" || brakeLever) && shiftKnob ? shiftKnob.clone()
              : resting && leverRest ? leverRest.clone() : controls[control].clone();
            if (control === "shift" && !shiftKnob) target.z += pose.actuate * (id === "drive-shift-down" ? -.045 : .045);
            if (control === "handbrake" && !brakeLever && !road?.parkingBrake) target.y += pose.actuate * .065;
            // Use the direction of the reaching forearm before backing the
            // wrist off the control by the driver's measured palm length.
            controlDirection = control === "horn" ? up.clone().lerp(new Vector3(0, 0, 1), .24).normalize()
              : control === "handbrake" ? new Vector3(side * .63, -.52, .62).normalize()
              : new Vector3(0, -.28, .96);
            controlNormal = control === "horn" ? axis.clone().negate() : new Vector3(-side, -.35, 0).normalize();
            const coupeLever = road?.lowCoupe && shiftKnob && (control === "shift" || brakeLever);
            if (coupeLever) {
              target.y += .052;
              target.z -= .016;
              if (rook && brakeLever) target.x -= .020;
            }
            if (resting) {
              controlDirection.set(side * .20, -.34, .92).normalize();
              controlNormal.set(-side * .13, -.95, -.32).normalize();
            }
            if (control === "ignition") {
              controlDirection.applyAxisAngle(AXLE, pose.actuate * .25);
              controlNormal.applyAxisAngle(AXLE, pose.actuate * .25);
            }
            // Reach around the column from outside the rim. Press the horn
            // with the palm across the pad so the forearm stays above the knee.
            if (columnReach) {
              if (control === "signal") controlDirection.set(0, -.48, .86).normalize();
              else controlDirection.set(-side * .60, -.64, .86).normalize();
            }
            if (rookPreview && control === "horn") {
              controlDirection.copy(up).multiplyScalar(.26).add(new Vector3(1, 0, .10)).normalize();
              target.addScaledVector(axis, .016);
            }
            if (control === "signal") target.y -= pose.actuate * .018;
            // Rook flicks the underside of the stalk with the index knuckle.
            if (control === "wipers") target.y += pose.actuate * .025 - (wiperReach ? .022 : 0);
            if (control === "cruise") target.z += pose.actuate * .018;
            wrist.lerp(target.addScaledVector(controlDirection, -palmReach), controlWeight);
            const arc = Math.sin(Math.PI * controlWeight);
            if (columnReach) {
              wrist.x += side * (control === "cruise" ? .13 : .068) * arc;
              wrist.z -= (control === "cruise" ? .03 : .075) * arc;
            }
            if (wiperReach) {
              // Unhook the fingers over the rim, then circle outside the stalk.
              wrist.x -= .09 * arc;
              wrist.y += .08 * arc * (1 - controlWeight);
              wrist.z += (.30 * (1 - controlWeight) ** 5 - .03) * arc;
            }
            if (rookPreview && control === "horn") wrist.z -= .11 * arc;
            if (coupeLever) {
              wrist.z -= (rook && brakeLever ? .11 : .14) * arc;
              if (rook && brakeLever) wrist.x -= .05 * arc;
            }
          }
          if (release) wrist.lerp(new Vector3(side * (.198 - wave * .021), .235, -.195).add(center), release);
          car.localToWorld(wrist);
          if (enter < 1) {
            wrist.lerp(hand.getWorldPosition(reach), 1 - sit);
            const tuck = Math.sin(Math.PI * enter) * .40;
            wrist.lerp(car.localToWorld(reach.copy(entryHip).add(new Vector3(side * .17, .16, .16))), tuck);
          }
          const freeHand = side === doorSide ? armLift : 0;
          if (freeHand)
            wrist.addScaledVector(reach.set(doorSide * .50, .27, -.18).applyQuaternion(carRotation), freeHand * scale);
          // Let the low-side elbow move out as Rook follows the BRZ rim.
          let spread = road ? .19 : .47;
          if (rookPreview) {
            if (side > 0) spread += .19 * (1 - release);
            spread += .36 * MathUtils.smoothstep(side * wheelAngle, .12, .62) * (1 - controlWeight);
            if (columnReach || control === "horn") spread += (columnReach ? .36 : 1.05) * controlWeight;
          }
          const pole = new Vector3(side * spread, -1, road ? .39 : -.16).applyQuaternion(carRotation);
          // Avoid an elbow flip as the reaching hand passes below the shoulder.
          if (control === "handbrake" && controlWeight)
            pole.lerp(new Vector3(side * .32, -1, .05).applyQuaternion(carRotation), controlWeight);
          aimLimb(shoulder, elbow, hand, wrist, pole, shoulder instanceof Bone ? ELBOW_HINGE : undefined);
          if (!rig || sit === 0) continue;
          const standingHand = sit < 1 ? hand.quaternion.clone() : null;
          const direction = car.localToWorld(grip).sub(hand.getWorldPosition(new Vector3())).normalize();
          const palmNormal = (levers ? new Vector3(-side * .24, -1, 0) : radial.negate()).applyQuaternion(carRotation);
          if (freeHand) {
            // While lifted, follow the forearm instead of pointing back at the rim.
            const forward = hand.getWorldPosition(new Vector3()).sub(elbow.getWorldPosition(reach)).normalize();
            direction.lerp(forward, freeHand).normalize();
            palmNormal.lerp(reach.set(-doorSide, -.4, 0).applyQuaternion(carRotation), freeHand).normalize();
          }
          if (release) {
            const thumbsUp = id === "102";
            const raisedFingers = thumbsUp ? new Vector3(-side * .23, .15, .96) : new Vector3(side * (.06 - wave * .28), .95, .25);
            const raisedPalm = thumbsUp ? new Vector3(-side, -.08, -.04) : new Vector3(-side * .17, -.12, 1);
            direction.lerp(raisedFingers.applyQuaternion(carRotation).normalize(), release).normalize();
            palmNormal.lerp(raisedPalm.applyQuaternion(carRotation), release);
          }
          if (controlDirection && controlNormal) {
            // Keep the fingers facing forward as the wrist swings away from the rim.
            if (wiperReach) direction.copy(gripDirection).applyQuaternion(carRotation);
            direction.lerp(controlDirection.applyQuaternion(carRotation), controlWeight).normalize();
            palmNormal.lerp(controlNormal.applyQuaternion(carRotation), controlWeight).normalize();
          }
          aimDriverJoint(hand, rig.middle, direction.clone());
          alignJointNormal(hand, direction, rig.palm, palmNormal);
          if (standingHand) hand.quaternion.slerp(standingHand, 1 - sit);
          for (const { joint, axis, name, segment } of rig.fingers) {
            const gripCurl = RIM_FINGER_CURL[name][segment];
            const gestureCurl = id === "101" || id === "drive-yield" ? .05 : name === "thumb" ? .04 : [1.04, 1.27, .64][segment];
            const controlCurl = control === "horn" ? (name === "thumb" ? .05 : .10)
              : name === "thumb" ? .35 : [.48, .88, .65][segment];
            // Open the near hand as it leaves the wheel. Its grip on the
            // inside pull takes over as the fingers settle.
            const wheelWeight = side === doorSide ? (1 - Math.min(1, 2 * insidePull)) * (1 - .70 * freeHand) : 1;
            joint.rotateOnAxis(axis, sit * wheelWeight * MathUtils.lerp(MathUtils.lerp(gripCurl, gestureCurl, release), controlCurl, controlWeight));
          }
          const thumbOpen = wiperReach
            ? MathUtils.smoothstep(controlWeight, 0, .05) * (1 - MathUtils.smoothstep(controlWeight, .05, .4))
            : control === "horn" ? controlWeight : 0;
          if (thumbOpen && rig.thumb) {
            // Keep the thumb clear of the rim during release and above the horn pad when pressing.
            const [base, middle, tip] = rig.thumb;
            const thumbOut = new Vector3(-side, 0, 0).addScaledVector(up, .50).addScaledVector(axis, .38);
            const thumbTip = new Vector3(-side * .35, 0, 0).addScaledVector(up, .78).addScaledVector(axis, .35);
            for (const [joint, child, direction] of [[base, middle, thumbOut], [middle, tip, thumbTip]] as const) {
              const relaxed = joint.quaternion.clone();
              aimDriverJoint(joint, child, direction.applyQuaternion(carRotation));
              joint.quaternion.slerp(relaxed, 1 - thumbOpen);
            }
          }
          if (release && id === "102" && rig.thumb) {
            const [base, middle, tip] = rig.thumb;
            const thumbDirection = new Vector3(-side * .05, 1, .08).applyQuaternion(carRotation);
            for (const [joint, child] of [[base, middle], [middle, tip]]) {
              const gripRotation = joint.quaternion.clone();
              aimDriverJoint(joint, child, thumbDirection.clone());
              joint.quaternion.slerp(gripRotation, 1 - release);
            }
          }
        }
        const interiorTarget = insidePull ? door?.interiorPull : door?.interiorHandle;
        if (checkHandle && interiorTarget && releaseHand) {
          const { shoulder, elbow, hand, rig } = releaseHand;
          interiorTarget.getWorldPosition(releaseTarget);
          fingerDirection.copy(releaseTarget).sub(shoulder.getWorldPosition(reach)).normalize();
          const span = rig ? rig.middle.getWorldPosition(reach).distanceTo(hand.getWorldPosition(releaseWrist)) : 0;
          releaseWrist.copy(releaseTarget).addScaledVector(fingerDirection, -span)
            .lerp(hand.getWorldPosition(reach), 1 - checkHandle);
          // Clear the lip of the armrest on both approach and release.
          releaseWrist.addScaledVector(UP, .16 * scale * insidePull * (1 - insidePull));
          aimLimb(shoulder, elbow, hand, releaseWrist, localAxis.set(doorSide * .22, -1, -.38).applyQuaternion(carRotation));
          if (rig) {
            const restHand = hand.quaternion.clone();
            aimDriverJoint(hand, rig.middle, fingerDirection);
            alignJointNormal(hand, fingerDirection, rig.palm, localAxis.set(doorSide * .6, -1, 0).applyQuaternion(carRotation));
            hand.quaternion.slerp(restHand, 1 - checkHandle);
            for (const { joint, axis, name, segment } of rig.fingers) {
              const bend = insidePull ? MathUtils.smoothstep(insidePull, .54, 1) *
                (name === "thumb" ? .28 : PULL_FINGER_CURL[segment]) : checkHandle * (.30 + segment * .14);
              joint.rotateOnAxis(axis, bend);
            }
          }
        }
        if (road && !passengerSeat) wardrobe.sample(car, center, radius, sit);
        if (drive && drive.enter < .98 && road) {
          camera.position.copy(standingHip).lerp(seat, drive.enter);
          camera.position.y += headHeight * .45;
          lens.position.set(Math.sign(seat.x || steeringSide) * 1.6, .35, .65);
        }
      },
      stop() {
        horn.stop();
        pedalRig?.dispose();
        shifter?.dispose();
        leversRig?.dispose();
        wardrobe.stop();
        rest.forEach(restore);
        restore(driverRest);
        driver.scale.copy(restScale);
        restore(motionRest);
        steering.forEach(restore);
        if (door) {
          door.releaseLever?.place(0);
          door.angle = fromOpenDoor ? door.closed ?? 0 : openDoorAtStart;
          door.pivot.rotation[door.axis] = door.angle;
        }
        for (const part of roadWheels) {
          restore(part);
          if (part.spin) restore(part.spin);
          if (part.caliper) restore(part.caliper);
        }
        for (const { material, opacity, reflection } of glass) {
          material.opacity = opacity;
          material.envMapIntensity = reflection;
        }
        for (const { weights, index, rest } of expression) weights[index] = rest;
        if (driverShadow && shadowWasVisible !== undefined) driverShadow.visible = shadowWasVisible;
        camera.removeFromParent();
        overview.removeFromParent();
      },
    };
  };
}
