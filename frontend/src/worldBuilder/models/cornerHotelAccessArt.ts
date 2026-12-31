import { useCallback, useSyncExternalStore } from "react";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { cornerHotelAccessAssets, cornerHotelDescriptor, cornerHotelDeliveryAvailable,
  decodeCornerHotelCollision, verifyCornerHotelBytes } from "./cornerHotelAccess";

const listeners = new Set<() => void>();
let ready = false;
let loading: AbortController | undefined;
let retry: ReturnType<typeof setTimeout> | undefined;
export const cornerHotelAccessDelivered = () => cornerHotelDeliveryAvailable(stagingAssetsEnabled, assetAvailable);
export const cornerHotelAccessAvailable = () => ready && cornerHotelAccessDelivered();
async function prepareCollision() {
  if (ready || loading || !cornerHotelAccessDelivered()) return;
  const controller = new AbortController();
  loading = controller;
  try {
    const expected = cornerHotelDescriptor.collision!;
    const response = await fetch(assetUrl(expected.url), { signal: controller.signal, credentials: "same-origin" });
    if (!response.ok) throw Error("Corner Hotel collision is unavailable");
    const bytes = await response.arrayBuffer();
    await verifyCornerHotelBytes(bytes, expected);
    const colliders = decodeCornerHotelCollision(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
    controller.signal.throwIfAborted();
    for (const asset of cornerHotelAccessAssets) asset.colliders = colliders.get(asset.id)!;
    ready = true;
    for (const notify of listeners) notify();
  } catch {
    if (!controller.signal.aborted && listeners.size) retry = setTimeout(() => void prepareCollision(), 5000);
  } finally {
    if (loading === controller) loading = undefined;
  }
}
function subscribe(notify: () => void) {
  listeners.add(notify); void prepareCollision();
  return () => {
    listeners.delete(notify);
    if (listeners.size) return;
    clearTimeout(retry); loading?.abort(); loading = undefined;
  };
}
/** Collision stays resident; visual LOD changes never change physical contact. */
export function useCornerHotelAccessReady(requested = true) {
  const watch = useCallback((notify: () => void) => requested ? subscribe(notify) : () => {}, [requested]);
  return useSyncExternalStore(watch, cornerHotelAccessAvailable, () => false);
}
