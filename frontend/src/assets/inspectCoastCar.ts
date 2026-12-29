import { Group } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { disposeVehicleAsset } from "../game/preview/disposeVehicleAsset";
import { assembleCoast } from "../vehicles/tools/coastBody";
import { bindCoastWheels } from "../vehicles/tools/coastWheels";

// Exercise the world rig on the exact bytes already verified by the diagnostic.
// Never touch the player's loaded scene, account or selection.
export async function inspectCoastCar(bytes: ArrayBuffer) {
  const { scene } = await new GLTFLoader().parseAsync(bytes, "");
  const steering = new Group();
  try {
    const hubs = bindCoastWheels(scene, steering);
    checkWheels(hubs);
  } finally {
    disposeVehicleAsset(scene);
    disposeVehicleAsset(steering);
  }
}

function checkWheels(hubs: ReturnType<typeof bindCoastWheels>) {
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
}

// Use the same loader and panel selection code as the playable BRZ.
export async function inspectCoastUpgrade(core: ArrayBuffer, panels: ArrayBuffer) {
  const loader = new GLTFLoader();
  const base = await loader.parseAsync(core, "");
  let modules: Group | undefined;
  let rig: ReturnType<typeof assembleCoast> | undefined;
  try {
    modules = (await loader.parseAsync(panels, "")).scene;
    rig = assembleCoast(base.scene, modules);
    checkWheels(rig.wheels);
    const combinations = new Set<string>();
    for (const variant of [1, 4, 8, 2]) {
      rig.choose(variant, 0);
      const active: string[] = [];
      rig.root.traverseVisible(node => {
        if (node.userData.coastMask) active.push(node.uuid);
      });
      combinations.add(active.join(","));
      for (const d of rig.doors) {
        const rest = d.pivot.position.clone();
        for (const angle of [.25, 5, 45, 60, 5, .25, 0]) {
          d.move(angle * Math.PI / 180);
          d.pivot.updateWorldMatrix(true, true);
          if (!d.pivot.visible || !d.pivot.matrixWorld.elements.every(Number.isFinite) ||
            (angle && d.pivot.rotation.y * d.side >= 0)) throw Error("Invalid door travel");
        }
        if (!d.pivot.position.equals(rest) || d.pivot.rotation.y !== 0) throw Error("Door drifted at rest");
      }
    }
    if (combinations.size !== 4) throw Error("Missing body options");
  } finally {
    rig?.dispose();
    if (modules) disposeVehicleAsset(modules);
    disposeVehicleAsset(base.scene);
  }
}
