import { requestSocial } from "./socialClient";

export type ParkingMap = { world_id: number; revision: string };
export type ResidenceId = "logan_home" | "imperial_beach";
type OwnedResidence = { id: ResidenceId; label: string; installed: boolean; reserved: boolean };
type ParkingBay = { id: string; name: string; position: [number, number, number] };
type ParkingStatus = ParkingMap & { available: boolean; bay: ParkingBay | null; residences?: OwnedResidence[]; residence_id?: ResidenceId; return_ready?: boolean; return_reason?: string | null };
export type ParkingAction = "parking_get" | "parking_reserve" | "parking_release" | "parking_return";

export async function requestParking(action: ParkingAction, { world_id, revision }: ParkingMap, residence?: ResidenceId) {
  // Only the server chooses a stall or a return pose from the live car.
  const scope = residence ? { residence_id: residence } : {};
  const result = await requestSocial(action, action === "parking_get" ? { world_id, ...scope } : { world_id, revision, ...scope });
  const parking = result.parking as ParkingStatus | undefined;
  if (!parking || parking.world_id !== world_id || parking.revision !== revision)
    throw Error("The parking layout changed. Reopen Parking after the map loads.");
  if (parking.residence_id !== residence || (parking.residences !== undefined &&
      (!Array.isArray(parking.residences) || parking.residences.length > 2 || parking.residences.some(home =>
        !home || !(home.id === "logan_home" || home.id === "imperial_beach") || typeof home.label !== "string" ||
        typeof home.installed !== "boolean" || typeof home.reserved !== "boolean"))))
    throw Error("The server could not confirm this residence. Reopen Parking.");
  if (!parking.available) throw Error("This world has no available parking area.");
  const { bay } = parking;
  if (bay !== null && (!bay || typeof bay.id !== "string" || typeof bay.name !== "string" ||
      !Array.isArray(bay.position) || bay.position.length !== 3 || !bay.position.every(Number.isFinite)))
    throw Error("Could not read your reservation. Refresh to try again.");
  return parking;
}
