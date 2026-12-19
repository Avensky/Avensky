import { useSyncExternalStore } from "react";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { house16Bundle, verifyHouse16 } from "./modernHouse16.ts";

// The licensed preview lives only in this tab. No file data or blob URL goes
// into a layout, server request, persistent cache or the release registry.
let preview: string | undefined;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const house16Delivered = () => stagingAssetsEnabled && assetAvailable(house16Bundle.url);
export const house16Available = () => !!preview || house16Delivered();
export const useHouse16Ready = () => useSyncExternalStore(subscribe, house16Available, () => false);
export function house16Url() {
  if (preview) return preview;
  if (!house16Delivered()) throw Error("Open House 16 in Scene kits to load the private preview.");
  return assetUrl(house16Bundle.url);
}
export async function loadHouse16(file: File) {
  const blob = await verifyHouse16(file);
  if (house16Available()) return;
  preview = URL.createObjectURL(blob);
  for (const listener of listeners) listener();
}
