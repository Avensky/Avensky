import { MathUtils, Vector3, type Object3D } from "three";

/** Bind the stand in a rigged Electra Glide. A build without the stand returns undefined. */
export function bindKickstand(root: Object3D) {
  const node = root.getObjectByName("SIDE_STAND");
  if (!node || node.parent?.name !== "FRAME") return;
  const { axis, angleRad, parkRollRad, parkPitchRad, parkHeightM } = node.userData;
  if (!Array.isArray(axis) || axis.length !== 3 || !axis.every(Number.isFinite)) return;
  if (![angleRad, parkRollRad, parkPitchRad, parkHeightM].every(Number.isFinite)) return;
  if (angleRad <= 0 || angleRad >= Math.PI || parkRollRad >= 0 || parkRollRad < -0.5) return;
  const direction = new Vector3(axis[0], axis[1], axis[2]);
  if (Math.abs(direction.length() - 1) > 0.0001) return;
  return {
    /** Level pavement at zero road speed with straight bars, neutral travel and zero wheel phase. */
    parked: { rollRad: parkRollRad as number, pitchRad: parkPitchRad as number, heightM: parkHeightM as number },
    setProgress(progress: number) {
      if (!Number.isFinite(progress)) return;
      node.quaternion.setFromAxisAngle(direction, angleRad * MathUtils.clamp(progress, 0, 1));
    },
  };
}
