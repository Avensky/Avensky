import type { SurfaceManifest } from "../world/regionalSurface";
import type { MapSnapshot } from "../store/world/worldStore";

// A single pending click, consumed synchronously while the frame is still drawable.
// Only a verified, mounted surface may contribute installation hashes.
export type DriveFrame = (canvas: HTMLCanvasElement, surface?: SurfaceManifest) => void;
export const driveFrame: { next?: DriveFrame } = {};
export const admittedSurfaces = new WeakMap<MapSnapshot, SurfaceManifest>();

export function copyFrame(canvas: HTMLCanvasElement): Promise<Blob> {
  if (!canvas.width || !canvas.height) throw Error("Canvas is empty");
  const target = canvas.ownerDocument.createElement("canvas");
  target.width = Math.min(canvas.width, 1280);
  target.height = Math.max(1, Math.round(canvas.height * target.width / canvas.width));
  const context = target.getContext("2d", { alpha: false });
  if (!context) throw Error("No frame buffer");
  context.drawImage(canvas, 0, 0, target.width, target.height);
  return new Promise((resolve, reject) => target.toBlob(
    blob => blob?.type === "image/jpeg" ? resolve(blob) : reject(Error("No JPEG")),
    "image/jpeg", 0.88,
  ));
}
