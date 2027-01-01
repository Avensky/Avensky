import { Vector3, type Object3D } from "three";
import { TIMECAR_DRIVER_DOOR } from "./timecarDriverDoorParts";
import { TIMECAR_PASSENGER_DOOR } from "./timecarPassengerDoorParts";
import { splitVehicleAssembly } from "./splitGarageSteering";
import { bindDoorHandle, boundsInRoot, type VehiclePartHinge } from "./vehiclePartRig";

function splitGullwing(root: Object3D, side: 1 | -1) {
  const driver = side === 1;
  const assembly = splitVehicleAssembly(root, driver ? TIMECAR_DRIVER_DOOR : TIMECAR_PASSENGER_DOOR,
    driver ? "garage-gullwing-driver" : "garage-gullwing-passenger", new Vector3(side * .145, .486, .01));
  if (!assembly) return;
  const hinge: VehiclePartHinge = {
    part: driver ? "door-left" : "door-right", pivot: assembly.root,
    axis: "z", closed: 0, open: side * Math.PI * .39, angle: 0,
  };
  bindDoorHandle(root, hinge, boundsInRoot(root, [assembly.root]), 1, "z", false);
  return { hinge, dispose: assembly.dispose };
}

export function splitTimecarDoors(root: Object3D) {
  const driver = splitGullwing(root, 1);
  if (!driver) return;
  const passenger = splitGullwing(root, -1);
  if (!passenger) {
    driver.dispose();
    return;
  }
  // The doors and steering wheel partition shared meshes. Unwind in reverse order.
  return { hinges: [driver.hinge, passenger.hinge], dispose() {
    passenger.dispose();
    driver.dispose();
  } };
}
