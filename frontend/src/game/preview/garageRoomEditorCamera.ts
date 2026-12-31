import { isShopId, shopModel } from "./garageShop";
import { Vector3, type PerspectiveCamera } from "three";
import { usePersonalGarage } from "../../store/social/personalGarage";
import type { GarageEntryShot } from "./LiveGarage";
import { garagePose, garagePropFootprint, type GarageObjectId } from "./garageServiceLayout";

// Read the actual interpolated lens for floor picking, even during a change of shot.
let displayed: PerspectiveCamera | undefined;
export const garageEditorDisplayedCamera = () => displayed;

export function garageRoomEditorCamera(id: GarageObjectId | null): GarageEntryShot {
  const target = new Vector3(), inward = new Vector3(), eye = new Vector3();
  const aim = (camera: PerspectiveCamera) => {
    displayed = camera;
    camera.position.copy(eye);
    camera.lookAt(target);
  };
  return {
    subject: "ready",
    orbit: aim,
    get framingRevision() { return usePersonalGarage.getState().revision; },
    frame(camera, width, height) {
      const tall = width < height;
      const pose = id && garagePose(usePersonalGarage.getState().layout, id);
      const size = id && isShopId(id) ? shopModel(id).size : undefined;
      if (id && pose) {
        const footprint = garagePropFootprint(id, pose);
        target.set(footprint.x, size ? Math.max(.08, size[1] / 2) : id === "jack" ? .28 : .82, footprint.z);
        inward.set(.75 - target.x, 0, 1.2 - target.z);
        if (inward.lengthSq() < .01) inward.set(0, 0, 1);
        const range = size ? Math.max(1.25, Math.max(...size) * (tall ? 2.65 : 1.7)) : 4.5;
        eye.copy(target).addScaledVector(inward.normalize(), range).setY(size ? Math.min(4.5, target.y + range * .45) : 2.35);
        camera.fov = tall ? (size ? 88 : 62) : 56;
      } else {
        // Overview owns a neutral room shot rather than implicitly selecting a
        // furnishing. Keep it independent of draft positions while arranging.
        eye.set(-2.5, 4.3, 8.1);
        target.set(-1.2, .8, -.2);
        camera.fov = tall ? 104 : 94;
      }
      // On phones, leave the upper right to the floor plan and the bottom to the tools.
      const portraitShop = tall && size;
      camera.setViewOffset(width, height, width * (portraitShop ? .25 : tall ? 0 : .14),
        height * (portraitShop ? .27 : tall ? .21 : 0), width, height);
      aim(camera);
    },
  };
}
