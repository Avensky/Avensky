import { Vector3, type Object3D } from "three";
import { cockpitWardrobe } from "../characters/cockpitWardrobe";

// The shared cloth solver sets the lap ceiling one radius and 3.5 cm below
// its reference. In a kayak that leaves 24 cm above the seat for bent knees.
const lapReference = new Vector3(0, .501, .09);
const lapRadius = .225;

export function prepareKayakWardrobe(root: Object3D, seat: Object3D) {
  const cloth = cockpitWardrobe(root);
  return {
    update() {
      // Leave some natural separation between the outer skirt and lining.
      // Sleeve constraints follow the current elbow/wrist pose on every stroke.
      cloth.sample(seat, lapReference, lapRadius, .91);
    },
    stop() { cloth.stop(); },
  };
}
