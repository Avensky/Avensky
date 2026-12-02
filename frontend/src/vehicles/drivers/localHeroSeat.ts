import { Group, Mesh, type Object3D } from "three";
import { prepareGarageCockpit } from "../../game/preview/garageCockpit";
import { GARAGE_STATIONS } from "../../game/preview/garageStations";
import { driverCabin } from "./driverCabin";

/** First person keeps the selected body/hands while hiding only head-mounted
 * surfaces around the camera. Restore exact authored visibility on exit. */
export function createDriverViewMask(root: Object3D, fittedHair?: Object3D) {
  const parts: Object3D[] = [];
  root.traverse(object => {
    const materials = object instanceof Mesh ? (Array.isArray(object.material) ? object.material : [object.material]) : [];
    if (object === fittedHair || /(?:HEAD_FACE|HAIR_|ACC_HAT|bonnet|scalp-cap|short-hair|glasses|tearline|face-focus|eye-focus)/i.test(object.name)
      || materials.some(material => /SkinFace|Hair|Lash|Cornea|Eye|Brow/.test(material.name))) parts.push(object);
  });
  let hidden: { object: Object3D; visible: boolean }[] | undefined;
  const restore = () => { hidden?.forEach(({ object, visible }) => { object.visible = visible; }); hidden = undefined; };
  return {
    update(firstPerson: boolean) {
      if (!firstPerson) { restore(); return; }
      if (hidden) return;
      hidden = parts.map(object => ({ object, visible: object.visible }));
      parts.forEach(object => { object.visible = false; });
    },
    restore,
  };
}

/** Calibrate the actual hero once in the same source-model coordinates as the
 * vehicle. The interpolated parent carries the seated skeleton each frame;
 * driving does not rebuild emote clips or run the full cockpit IK every tick. */
export function prepareLocalHeroSeat(root: Object3D, vehicle: string | null | undefined, fittedHair?: Object3D) {
  const cabin = driverCabin(vehicle), parent = root.parent;
  if (!cabin || !parent) return;
  const source = GARAGE_STATIONS[cabin.model];
  const station = source.kind === "wheel" && source.drivingSet ? { ...source, drivingSet: undefined } : source;
  const frame = new Group(), motion = new Group();
  frame.name = "local-hero-seat-frame";
  parent.add(frame);
  parent.updateWorldMatrix(true, true);
  const cockpit = prepareGarageCockpit(frame, [], undefined, station)(root, motion, true);
  if (!cockpit) { frame.removeFromParent(); return; }
  const view = createDriverViewMask(root, fittedHair);
  cockpit.sample(null, 0);
  root.updateWorldMatrix(true, true);
  let stopped = false;
  return {
    vehicle: cabin.model,
    update(firstPerson: boolean) { if (!stopped) view.update(firstPerson); },
    stop() {
      if (stopped) return;
      stopped = true; view.restore(); cockpit.stop(); frame.removeFromParent();
    },
  };
}
