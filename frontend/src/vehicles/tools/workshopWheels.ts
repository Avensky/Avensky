import { Group, Mesh, Vector3, type Object3D } from "three";
import type { StagingTestVehicle } from "../stagingTestVehicles.ts";
import { registerWheelHub } from "./wheelAxis.ts";

function piece(parent: Object3D, material: string) {
  let part: Mesh | undefined;
  parent.traverse(node => {
    if (node instanceof Mesh && node.material.name === material) part = node;
  });
  return part;
}

// These service vehicles have separate wheel surfaces around a neutral socket.
// Match by physical side, since the source labels +X as its left wheel.
function serviceWheels(root: Object3D, vehicle: Extract<StagingTestVehicle, { motion: "ground" }>, steering: Group,
    surfaces: string[], rearRadius = vehicle.wheelRadius) {
  const corners = ["FL", "FR", "BL", "BR"].map(tag => {
    const hub = root.getObjectByName("Wheel_" + tag);
    if (hub?.parent !== root || !surfaces.every(name => piece(hub, name))) return;
    const steers = tag.startsWith("F");
    const track = steers ? vehicle.frontTrack : vehicle.rearTrack;
    const nominal = new Vector3((tag.endsWith("L") ? 1 : -1) * track / 2, steers ? vehicle.wheelRadius : rearRadius,
      steers ? vehicle.frontAxle : vehicle.rearAxle);
    if (hub.position.distanceTo(nominal) > .001) return;
    return {hub, steers};
  });
  if (!corners.every(corner => corner !== undefined)) return [];
  return corners.map(({hub, steers}) => {
    const pivot = new Group(), spin = new Group();
    pivot.position.copy(hub.position);
    registerWheelHub(pivot);
    const definition = {name: hub.name, steers, left: pivot.position.x < 0, center: pivot.position.toArray()};
    hub.position.set(0,0,0);
    spin.add(hub);
    pivot.add(spin);
    steering.add(pivot);
    return {definition, pivot, spin};
  });
}

// The remaining workshop exports share an uncentered chassis and four neutral
// sockets. Match the whole rig before detaching anything from the driving copy.
export function workshopWheels(root: Object3D, vehicle: Extract<StagingTestVehicle, { motion: "ground" }>, steering: Group) {
  if (vehicle.id === "review-vito-ambulance") return serviceWheels(root, vehicle, steering, ["tire","Plastic","Chrome_Matte"]);
  if (vehicle.id === "review-shvan-92") return serviceWheels(root, vehicle, steering, ["rim","tire"]);
  // Both rear tires share one driven hub. Preserve the smaller rear casing.
  if (vehicle.id === "review-s730-2016") return serviceWheels(root, vehicle, steering, ["tire","rim","black"], .521049);
  if (vehicle.id === "review-valley-32") return serviceWheels(root, vehicle, steering, ["tire", "rim", "hub"]);
  if (vehicle.id === "review-tactical-44") return serviceWheels(root, vehicle, steering, ["rubber", "alloy", "Hub hardware"]);
  const lightbody = vehicle.id === "review-lightbody-85";
  const corners = ["Front", "Rear"].flatMap(axle => ["Right", "Left"].map(side => {
    const tag = axle + "_" + side;
    const hub = root.getObjectByName("Tire_Empty_" + tag);
    if (hub?.parent !== root) return;
    const tire = hub.getObjectByName("Tire_" + tag);
    const brake = hub.getObjectByName("Wheel_" + tag + "_Brake");
    if (tire?.parent !== hub || brake?.parent !== hub || !tire.getObjectByName("Wheel_" + tag) ||
        !piece(tire, lightbody ? "Tire" : "Tire_Truck") || (!lightbody && !piece(brake, "Coat_Black_R0.1_"))) return;
    const disc = piece(brake, lightbody ? "Disc" : "Metal_Steel_Galv_R0.5.000");
    if (!disc) return;
    const steers = axle === "Front";
    const track = steers ? vehicle.frontTrack : vehicle.rearTrack;
    const center = new Vector3((side === "Right" ? -1 : 1) * track / 2, vehicle.wheelRadius,
      steers ? vehicle.frontAxle : vehicle.rearAxle);
    return { hub, tire, disc, steers, center };
  }));
  if (!corners.every(corner => corner !== undefined)) return [];

  // Baja Sprint has a longer nose. Align shell and hubs by the same shift
  // from the authored sockets to the measured chassis coordinates.
  const shift = corners[0].center.clone().sub(corners[0].hub.position);
  if (!corners.every(({ hub, center }) => hub.position.clone().add(shift).distanceTo(center) < .001)) return [];
  root.position.add(shift);
  return corners.map(({ hub, tire, disc, steers, center }) => {
    const pivot = new Group(), spin = new Group();
    pivot.position.copy(center);
    registerWheelHub(pivot);
    steering.add(pivot);
    // Preserve the disc's nested scale and orientation. The caliper only
    // steers, and the two stowed Sprint wheels remain attached to the bed.
    disc.updateWorldMatrix(true, false);
    disc.matrixAutoUpdate = false;
    disc.matrix.copy(hub.matrixWorld).invert().multiply(disc.matrixWorld);
    hub.position.set(0, 0, 0);
    pivot.add(hub);
    hub.add(spin);
    spin.add(tire, disc);
    const definition = { name: hub.name, steers, left: center.x < 0, center: center.toArray() };
    return { definition, pivot, spin };
  });
}
