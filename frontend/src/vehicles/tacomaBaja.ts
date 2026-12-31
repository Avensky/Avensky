import pins from "../../scripts/staging-baja-detail.json" with { type: "json" };
import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";
import { roadMetadata, stagingTestVehicle, type StagingTestVehicle } from "./stagingTestVehicles.ts";
import { isTacomaConversion, tacomaTrophy } from "./fleetFamilies.ts";
import type { Object3D } from "three";

export const trophyFit = {
  dimensions: [2.37441, 2.44378, 5.455],
  center: [.00103, 1.22210, .08197],
  wheelRadius: .47, frontTrack: 1.98, frontAxle: 1.79235709, rearAxle: -1.47652316,
};

// Use the same installed rig in the picker, the physical bay and at the shutter.
// The normalized Baja fallback can be browsed but has no trophy suspension.
export function installedConversion(id: string) {
  if (!isTacomaConversion(id) || !stagingAssetsEnabled) return;
  const craft = stagingTestVehicle(id);
  if (craft && assetAvailable(craft.url) && (id !== tacomaTrophy || bajaDetail(craft))) return craft;
}

// The garage and driver can fall back independently. Use the scene that
// actually arrived for framing and rigging, including when offline.
export function isTrophyTruck(id: string, root: Object3D) {
  return id === "review-tacoma-baja" && !!root.getObjectByName("TT27_Sprung");
}

export function bajaDetail(vehicle: Pick<StagingTestVehicle, "id" | "url">) {
  if (vehicle.id !== "review-tacoma-baja" || !stagingAssetsEnabled ||
      vehicle.url !== "/models/staging-evaluation/vehicles/normalized/tacoma-baja.glb" ||
      !assetAvailable(vehicle.url)) return;
  const original = roadMetadata.get(vehicle.id);
  const candidate = pins[0];
  if (original?.url === vehicle.url && original.size === 85197124 &&
      original.sha256 === "5e8be0027075230587de22ecb5b297b8a2d2409f9b8e471f3ad17a7f2af5e293" &&
      candidate?.url === "/models/staging-detail/tacoma-baja-27.glb" &&
      candidate.size === 18499136 &&
      candidate.sha256 === "478d8614354d62679440960d55dd4f4778b8dc62888458d06a97c58250649e0b" &&
      assetAvailable(candidate.url)) return candidate;
}
