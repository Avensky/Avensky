import { restoreRoadBuild } from "../../net/rideSetup";
import { DEFAULT_WINDOW_TONE, type WindowTone } from "../preview/windowTones";
import { setCabinLayout } from "./cabinLayout";
import { useBrzCabinStudio } from "./vehicleStudioStore";

// The appearance editor owns paint. Only installed equipment changes here.
// Use the same per-copy stores as the workshop and Drive Out.
export function restoreFactoryEquipment(vehicle:string, saveTint:(tone:WindowTone)=>void) {
  setCabinLayout(vehicle, "seat");
  saveTint(DEFAULT_WINDOW_TONE);
  restoreRoadBuild(vehicle);
  if (vehicle==="brz") useBrzCabinStudio.getState().resetColors();
}
