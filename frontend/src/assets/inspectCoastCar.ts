import { Group } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { disposeVehicleAsset } from "../game/preview/disposeVehicleAsset";
import { bindCoastWheels } from "../vehicles/tools/coastWheels";

// Exercise the world rig on the exact bytes already verified by the diagnostic.
// Never touch the player's loaded scene, account or selection.
export async function inspectCoastCar(bytes: ArrayBuffer) {
  const { scene } = await new GLTFLoader().parseAsync(bytes, "");
  const steering = new Group();
  try {
    const hubs = bindCoastWheels(scene, steering);
    for (const { definition, pivot, spin } of hubs) {
      const brake = pivot.getObjectByName(definition.name.replace("Wheel", "Caliper"));
      if (brake?.parent !== pivot || spin.getObjectByName(definition.name)?.parent !== spin) {
        throw Error("Unexpected wheel attachment");
      }
      if (definition.steers) pivot.rotation.y = 0.25;
      spin.rotation.x = Math.PI / 2;
      pivot.updateMatrixWorld(true);
      if (!spin.matrixWorld.elements.every(Number.isFinite) || !brake.matrixWorld.elements.every(Number.isFinite)) {
        throw Error("Invalid wheel transform");
      }
    }
  } finally {
    disposeVehicleAsset(scene);
    disposeVehicleAsset(steering);
  }
}
