import { Group, Mesh, Vector3, type Object3D } from "three";
import { prepareGarageCockpit } from "../../game/preview/garageCockpit";
import { GARAGE_STATIONS } from "../../game/preview/garageStations";
import { driverEyeFit } from "../../game/characters/driverFaceRig";
import { createRearDriverMask } from "../../game/characters/seatedDriverBounds";
import { cockpitWardrobe } from "../../game/characters/cockpitWardrobe";
import { driverCabin } from "./driverCabin";
import { publishDriverEye, registerDriverHeadView } from "./driverEye";
import { releaseDriverSteering } from "./driverSteering";
import { applyBrzWheelCenter, brzWheelScale, readBrzWheelLift } from "../cockpit/brzWheelPosition";
import { readIgnitionGesture } from "../cockpit/brzIgnition";
import { driverWindow } from "../cockpit/brzDoors";
import { BRZ_NEUTRAL_KNOB, moveBrzGearLever } from "../cockpit/brzGearLever";
import { createDriverShift, type DriveInput } from "./driverShift";
import { prepareDriverPedals } from "./driverPedals";
import { prepareDriverSteeringPose } from "./driverSteeringPose";

const restingKnob = new Vector3(...BRZ_NEUTRAL_KNOB);
const restingGrip = { left: 0, forward: 0, pull: 0, brakeGrip: 0, knobStyle: 0, windowRest: 0, reach: 1 };

/** First person keeps the selected body/hands while hiding only head-mounted
 * surfaces around the camera. Restore exact authored visibility on exit. */
export function createDriverViewMask(root: Object3D, fittedHair?: Object3D) {
  const parts: Object3D[] = [];
  root.traverse(object => {
    const materials = object instanceof Mesh ? (Array.isArray(object.material) ? object.material : [object.material]) : [];
    if (object === fittedHair || /(?:HEAD_FACE|HAIR_|ACC_HAT|bonnet|scalp-cap|short-hair|glasses|tearline|face-focus|eye-focus)/i.test(object.name)
      || materials.some(material => /SkinFace|Hair|Lash|Cornea|Eye|Brow|Teeth|Tongue/.test(material.name)
        || ["hair", "iris", "teeth"].includes(String(material.userData.appearanceRole)))) parts.push(object);
  });
  const maskedParts = new Set(parts);
  let hidden: { object: Object3D; visible: boolean }[] | undefined;
  const restore = () => { hidden?.forEach(({ object, visible }) => { object.visible = visible; }); hidden = undefined; };
  return {
    /** Read the surfaces that the authored head mask would reveal. Do not
     * toggle visibility: a mirror may already be rendering this same rig. */
    meshes(): readonly Mesh[] {
      for (let parent = root.parent; parent; parent = parent.parent) if (!parent.visible) return [];
      const authored = new Map<Object3D, boolean>();
      hidden?.forEach(({ object, visible }) => { authored.set(object, visible); });
      const meshes: Mesh[] = [];
      const visit = (object: Object3D, selectedAncestor: boolean) => {
        if (!(authored.get(object) ?? object.visible)) return;
        const selected = selectedAncestor || maskedParts.has(object);
        if (selected && object instanceof Mesh) {
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          if (materials.some(material => material.visible)) meshes.push(object);
        }
        object.children.forEach(child => visit(child, selected));
      };
      visit(root, false);
      return meshes;
    },
    update(firstPerson: boolean) {
      if (!firstPerson) { restore(); return; }
      if (hidden) return;
      hidden = parts.map(object => ({ object, visible: object.visible }));
      parts.forEach(object => { object.visible = false; });
    },
    withHeadVisible<T>(render: () => T): T {
      if (!hidden) return render();
      const masked = hidden;
      masked.forEach(({ object, visible }) => { object.visible = visible; });
      try { return render(); }
      finally { masked.forEach(({ object }) => { object.visible = false; }); }
    },
    restore,
  };
}

/** Calibrate the actual hero once in the same source-model coordinates as the
 * vehicle. The interpolated parent carries the seated skeleton each frame;
 * driving does not rebuild emote clips or run the full cockpit IK every tick. */
export function prepareLocalHeroSeat(root: Object3D, vehicle: string | null | undefined, fittedHair?: Object3D,
  actorId?: string) {
  const cabin = driverCabin(vehicle), parent = root.parent;
  if (!cabin || !parent) return;
  const source = GARAGE_STATIONS[cabin.model];
  const station = source.kind === "wheel" && source.drivingSet ? { ...source, drivingSet: undefined } : source;
  const frame = new Group(), motion = new Group();
  frame.name = "local-hero-seat-frame";
  parent.add(frame);
  parent.updateWorldMatrix(true, true);
  // The face calibration is authored in the standing root's space (including
  // Rook's native eye fit). Capture it in the head joint before the seat solver
  // moves the skeleton, then measure the settled result in the vehicle frame.
  const head = root.getObjectByName("head"), face = driverEyeFit(root);
  const eyeInHead = head?.worldToLocal(root.localToWorld(new Vector3(0, face.y, face.z)));
  const cockpit = prepareGarageCockpit(frame, [], undefined, station)(root, motion, true);
  if (!cockpit) { frame.removeFromParent(); return; }
  const view = createDriverViewMask(root, fittedHair);
  // The live BRZ solver needs the two closed wheel grips as its bind pose.
  cockpit.sample(null, 0, undefined, undefined, cabin.model !== "brz");
  root.updateWorldMatrix(true, true);
  const eye = head && eyeInHead ? parent.worldToLocal(head.localToWorld(eyeInHead)).toArray() as [number, number, number] : undefined;
  const releaseEye = actorId && eye ? publishDriverEye(actorId, cabin.model, eye) : undefined;
  const mask = actorId && cabin.model === "brz" ? createRearDriverMask(root) : undefined;
  const releaseHead = actorId ? registerDriverHeadView(actorId, (render, rear) =>
    view.withHeadVisible(() => rear && mask ? mask(rear, render) : render()), view.meshes) : undefined;
  const steering = cabin.model === "brz" ? prepareDriverSteeringPose(root, parent, station) : undefined;
  const wardrobe = steering ? cockpitWardrobe(root, cabin.model) : undefined;
  const rim = station.kind === "wheel" ? new Vector3(...station.rim) : undefined;
  let shift: ReturnType<typeof createDriverShift> | undefined;
  const pedals = steering && actorId ? prepareDriverPedals(root, frame, actorId) : undefined;
  const updateSteering = (steer: number, firstPerson = false, drive?: DriveInput, lift = 0, peek = 0) => {
    if (!steering) return;
    if (drive && actorId && !shift) shift = createDriverShift();
    const sill = actorId && shift ? driverWindow(actorId) : undefined;
    const pose = shift?.(drive, steer, sill?.available && !readIgnitionGesture().held, peek);
    if (sill) sill.occupied = Boolean(pose?.windowRest);
    const grip = pose && actorId ? moveBrzGearLever(actorId, pose.left, pose.forward, pose.pull, pose.brakeGrip) : undefined;
    if (pose) pedals?.update(pose, Boolean(drive));
    // The exterior mesh has a stationary knob. Use the same one-handed palm
    // stroke as the cockpit from seat attachment through full steering lock.
    const hands = firstPerson ? (drive ? pose : undefined) : restingGrip;
    const ignitionDelta = drive && !drive.reducedMotion ? drive.delta : undefined;
    if (steering.update(steer, hands, firstPerson ? grip : restingKnob, lift, peek, ignitionDelta) && rim && station.kind === "wheel") {
      applyBrzWheelCenter(rim, lift);
      wardrobe?.sample(frame, rim, station.radius * brzWheelScale(lift), 1, pose?.windowRest);
    }
  };
  updateSteering(0);
  let stopped = false;
  return {
    vehicle: cabin.model,
    eye,
    update(firstPerson: boolean, steer?: number, drive?: DriveInput, peek = 0) {
      if (stopped) return;
      if (firstPerson) mask?.warmSide();
      view.update(firstPerson);
      if (steer !== undefined || shift) updateSteering(steer ?? 0, firstPerson, firstPerson ? drive : undefined,
        firstPerson && steering ? readBrzWheelLift(actorId) : 0, peek);
    },
    stop() {
      if (stopped) return;
      stopped = true; releaseEye?.(); releaseHead?.();
      if (actorId) releaseDriverSteering(actorId, cabin.model);
      if (shift && actorId) {
        const sill = driverWindow(actorId);
        if (sill) sill.occupied = false;
        moveBrzGearLever(actorId, 0, 0);
      }
      pedals?.dispose();
      view.restore(); steering?.dispose(); cockpit.stop(); frame.removeFromParent();
    },
  };
}
