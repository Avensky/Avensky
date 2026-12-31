import type { MenuAction } from "../../controls/inputRouting";
import { sendWorldCameraCommand } from "../scene/worldViewCamera";

export const WORLD_VIEW_ZOOM_ID = "world-view-zoom";

/** Controller arrows adjust the focused range; other controls keep the shared focus routing. */
export function adjustWorldViewZoom(action: MenuAction) {
  if ((action !== "left" && action !== "right") || typeof document === "undefined") return false;
  const input = document.activeElement;
  if (!(input instanceof HTMLInputElement) || input.id !== WORLD_VIEW_ZOOM_ID || input.disabled || input.closest("[inert],[hidden]")) return false;
  const next = Math.max(0, Math.min(100, Number(input.value) + (action === "right" ? 2.5 : -2.5)));
  input.value = String(next);
  sendWorldCameraCommand({ type: "zoom-to", zoom: next / 100 });
  return true;
}
