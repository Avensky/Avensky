import type { ReactNode } from "react";
import type { Mesh, Object3D } from "three";
import { canonicalVehicleId } from "./vehicleIdentity";

type PresentationState = "ready" | "failed";

/** Place this inside the successful model Suspense subtree. A fleet fallback
 * must never advertise that the local detailed vehicle is ready to reveal. */
export function VehiclePresentation({ entityId, vehicleId, state = "ready", allowEmpty = false, children }: {
  entityId: string; vehicleId: string; state?: PresentationState; allowEmpty?: boolean; children?: ReactNode;
}) {
  return <group name={`vehicle-presentation-${entityId}`} userData={{ vehicleId: canonicalVehicleId(vehicleId), presentation: state, allowEmpty }}>{children}</group>;
}

export function vehiclePresentation(scene: Object3D, entityId: string | null | undefined, vehicleId: string | undefined) {
  if (!entityId || !vehicleId) return "loading";
  const vehicle = scene.getObjectByName(`vehicle-presentation-${entityId}`);
  if (!vehicle || vehicle.userData.vehicleId !== canonicalVehicleId(vehicleId)) return "loading";
  // Suspense can retain an earlier primary subtree in the scene but hide it
  // while showing its fallback. Such a model has not produced the new frame.
  for (let parent: Object3D | null = vehicle; parent; parent = parent.parent)
    if (!parent.visible) return "loading";
  if (vehicle.userData.presentation === "failed") return "failed";
  if (vehicle.userData.allowEmpty) return "ready"; // The explicit Hidden debug view.
  let visibleMesh = false;
  vehicle.traverseVisible(object => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (materials.some(material => material.visible && material.opacity > 0)) visibleMesh = true;
  });
  return visibleMesh ? "ready" : "loading";
}
