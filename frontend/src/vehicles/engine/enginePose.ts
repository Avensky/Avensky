import { Vector3, type Box3 } from "three";

// Approximate display anchors in prepared car coordinates, measured in meters.
// A named hood alone is insufficient. Some exports combine it with badges or bodywork.
const anchors = new Map([
  ["brz", [0.65, 1.47, 1]],
  ["camaro", [0.84, 1.56, 1.09]],
  ["supra", [0.78, 1.26, 0.95]],
]);
export const hasBay = (vehicle: string) => anchors.has(vehicle);
export function enginePose(vehicle: string, bounds: Box3, hasHood: boolean) {
  const anchor = hasHood && anchors.get(vehicle);
  if (!anchor)
    return {
      mount: "stand" as const,
      center: new Vector3(0, bounds.min.y + 0.86, bounds.max.z + 0.83),
      scale: 1,
    };
  const [y, z, scale] = anchor;
  return {
    mount: vehicle === "camaro" ? ("bay" as const) : ("overlay" as const),
    center: new Vector3(0, y, z),
    scale,
  };
}
