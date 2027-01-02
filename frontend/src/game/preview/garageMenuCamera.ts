import { MathUtils, Vector3, type Box3, type PerspectiveCamera } from "three";
import type { GarageWalker } from "./garageWalkInput";
import { garageSightline } from "./garageWalk.ts";
import type { GarageEntryShot } from "./LiveGarage";
import { garageOrbitDirection, garageOrbitDistance, placeGarageOrbit } from "./garageCameraTravel.ts";
import { GARAGE_MENU_LANDMARKS, type GarageMenuStation } from "./garageMenuLandmarks.ts";

// Eye positions in the clear aisle, in floor metres from the character.
// Portrait views look farther along the aisle to fit the station and actor side by side.
const stationEyes = {
  wardrobe: { wide: [3.6, 1.77, .62], tall: [2.70, 1.65, 1.75], tallFov: 70, tallStationWeight: .5 },
  vehicle: { wide: [4.50, 2.30, 6.30], tall: [5.90, 2.48, 6.95], tallFov: 80, tallStationWeight: .5 },
  world_editor: { wide: [3.00, 2.1, 3.95], tall: [-3.0, 2.55, 5.55], tallFov: 77, tallStationWeight: .55 },
} as const;

export function garageMenuCamera(station: GarageMenuStation, anchor: readonly [number, number, number] = GARAGE_MENU_LANDMARKS[station], walker?: GarageWalker): GarageEntryShot {
  const landmark = new Vector3(...anchor);
  const base = GARAGE_MENU_LANDMARKS[station];
  const bearingChange = Math.atan2(landmark.x, landmark.z) - Math.atan2(base[0], base[2]);
  const actor = new Vector3(0, .88, 0), target = new Vector3();
  const actorRay = new Vector3(), stationRay = new Vector3();
  let distance = 2.57, heading = 2.94, elevation = .17, stationWeight = .5;
  function orbit(camera: PerspectiveCamera, yaw: number, pitch: number, bounds?: Box3) {
    if (walker) {
      target.set(walker.x, .96, walker.z);
      // Read the same heading as locomotion, even when stationary or reversing.
      const ray = garageOrbitDirection(actorRay, walker.yaw + Math.PI, walker.elevation);
      const clear = garageSightline(walker, ray.x, ray.z, 3.05, walker.obstacles);
      const length = garageOrbitDistance(target, ray, clear, bounds);
      camera.position.copy(target).addScaledVector(ray, length);
      const trail = Math.hypot(camera.position.x - target.x, camera.position.z - target.z);
      camera.position.y = Math.max(camera.position.y, 3.15 - .32 * trail);
      if (bounds) camera.position.y = Math.min(bounds.max.y, camera.position.y);
      camera.lookAt(target);
      return;
    }
    if (station === "enter_world") {
      placeGarageOrbit(camera, target, distance, heading - yaw, elevation + pitch, bounds);
      return;
    }
    garageOrbitDirection(actorRay, heading - yaw, elevation + pitch);
    camera.position.copy(actor).addScaledVector(actorRay, garageOrbitDistance(actor, actorRay, distance, bounds));
    actorRay.negate();
    // The normalized sightlines keep the near character and the distant station
    // in frame independently of depth. The narrow vehicle shot gives its nose more room.
    stationRay.subVectors(landmark, camera.position).normalize();
    // Ease off the station when inspecting from a different side. Trying to look
    // halfway between opposite sightlines makes the camera flip past the actor.
    const alignment = Math.cos(yaw) * Math.cos(pitch);
    const weight = stationWeight * MathUtils.smoothstep(alignment, .55, .94);
    target.copy(camera.position).addScaledVector(actorRay, 1 - weight).addScaledVector(stationRay, weight);
    camera.lookAt(target);
  }

  return {
    subject: "ready",
    get framingRevision() { return walker ? 1 : 0; },
    frame(camera, width, height) {
      const aspect = width / height;
      const portrait = aspect < 1;
      let centerX = .50, centerY = portrait ? .36 : .49;
      if (walker) {
        camera.fov = portrait ? 72 : 56;
        centerY = portrait ? .40 : .48;
      } else if (station === "enter_world") {
        target.set(landmark.x * .50 / landmark.z, 1.17, .50);
        camera.fov = portrait ? 80 : 66;
        centerX = portrait ? .52 : .56;
        centerY = portrait ? .34 : .40;
      } else {
        const view = stationEyes[station];
        const [x, y, z] = view[portrait ? "tall" : "wide"];
        const horizontal = Math.hypot(x, z);
        distance = Math.hypot(horizontal, y - actor.y);
        heading = Math.atan2(x, z) + bearingChange;
        elevation = Math.atan2(y - actor.y, horizontal);
        camera.fov = portrait ? view.tallFov : 59;
        stationWeight = portrait ? view.tallStationWeight : .5;
      }
      camera.setViewOffset(width, height, width * (.5 - centerX), height * (.5 - centerY), width, height);
      orbit(camera, 0, 0);
    },
    orbit,
  };
}
