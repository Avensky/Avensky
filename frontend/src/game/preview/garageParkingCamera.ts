import { Vector3, type PerspectiveCamera } from "three";
import type { GarageEntryShot } from "./LiveGarage";
import { initialGaragePose } from "./garageParkingPhysics";
import { garageFootprintsOverlap, garagePropFootprint, type GarageObjectId, type GaragePropPose } from "./garageServiceLayout";

export const garageParkingPose = initialGaragePose();

export const garageParkingFootprint = { width: 2.03, length: 4.34, height: 1.24 };
export function isGaragePropOnParkedCar(id: GarageObjectId, pose: GaragePropPose) {
  const car = garageParkingPose, size = garageParkingFootprint;
  return garageFootprintsOverlap(car.x, car.z, car.yaw, size.width / 2, size.length / 2, garagePropFootprint(id, pose));
}

export function garageParkingCamera(roof = false): GarageEntryShot {
  const aim = new Vector3();
  let portrait = false;
  function orbit(camera: PerspectiveCamera) {
    const c = Math.cos(garageParkingPose.yaw), s = Math.sin(garageParkingPose.yaw);
    if (roof) {
      // Fleet pickups have no calibrated cabin anchors. Mount just above
      // this truck's measured roof and follow its actual heading.
      const { x, z } = garageParkingPose;
      const y = garageParkingFootprint.height + .12;
      camera.position.set(x, y, z);
      camera.lookAt(aim.set(x + s, y - .14, z + c));
      return;
    }
    const trail = portrait ? 5.6 : 5.1;
    // Keep the chase camera above the workshop fittings and in front of the rear wall.
    camera.position.set(Math.max(-6.3, Math.min(8.15, garageParkingPose.x - trail * s)), portrait ? 4.5 : 3.65,
      Math.max(-5.78, garageParkingPose.z - trail * c));
    aim.set(garageParkingPose.x + s, .68, garageParkingPose.z + c);
    camera.lookAt(aim);
  }
  return {
    subject: "ready", orbit,
    frame(camera, width, height) {
      portrait = height > width;
      camera.fov = roof ? 75 : portrait ? 68 : 59;
      camera.clearViewOffset();
      camera.updateProjectionMatrix();
      orbit(camera);
    },
  };
}
