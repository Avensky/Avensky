import type { ReactNode } from "react";
import { canonicalVehicleId } from "./vehicleIdentity";
import { vehiclePresentationName } from "./vehiclePresentation";

type PresentationState = "ready" | "failed";

/** Place this inside the successful model Suspense subtree. A fleet fallback
 * must never advertise that the local detailed vehicle is ready to reveal. */
export function VehiclePresentation({ entityId, vehicleId, state = "ready", allowEmpty = false, children }: {
  entityId: string; vehicleId: string; state?: PresentationState; allowEmpty?: boolean; children?: ReactNode;
}) {
  return <group name={vehiclePresentationName(entityId)} userData={{ vehicleId: canonicalVehicleId(vehicleId), presentation: state, allowEmpty }}>{children}</group>;
}
