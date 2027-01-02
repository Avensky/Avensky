import { a91Portrait, grSupraInstalled } from "../../vehicles/grSupraInstalled.ts";

// Keep cards light. Reading the frame or a URL must never import Three.js.
export const VEHICLE_PORTRAIT = {
  width: 512, height: 300,
  widthFill: .88, heightFill: .84,
  yawDegrees: 48, elevationDegrees: 12,
} as const;

// Selection IDs include distinct builds and hero aliases such as mechanic.
export const rosterPortraitPath = (id: string) =>
  id === "supra" && grSupraInstalled ? a91Portrait : `/textures/vehicles/portraits/${id}.webp`;
