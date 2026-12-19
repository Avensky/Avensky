import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";
import { STAGING_PORTAL_ORIGIN } from "../net/deploymentEnvironment.ts";
import { localBoxer, validBoxerRecording } from "./localBoxer.ts";

const path = "/models/vehicle-audio/brz-recordings.bin";
type Status = "loading" | "ready" | "failed";
let status: Status = "loading";
const listeners = new Set<() => void>();
export const stagedBoxerStatus = () => status;
export function subscribeStagedBoxer(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function updateStatus(next: Status) {
  status = next;
  for (const listener of listeners) listener();
}

// Production can promote a staged bundle. Only the signed-in staging origin
// may request the optional bank from the release's same-origin gateway.
export function hasStagedBoxer() {
  return stagingAssetsEnabled && typeof window !== "undefined" &&
    window.location?.origin === STAGING_PORTAL_ORIGIN && assetAvailable(path);
}

async function download(): Promise<ArrayBuffer | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(assetUrl(path), {
      mode: "same-origin", credentials: "same-origin", redirect: "error", signal: controller.signal,
    });
    if (!response.ok) return null;
    const bytes = await response.arrayBuffer();
    return await validBoxerRecording(bytes) ? bytes : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// The release is fixed for the lifetime of this page. Keep verified data in
// memory only. Simultaneous workshop and driving consumers share one request.
// A failed download leaves the next Rev or vehicle entry free to try again.
let shared: Promise<ArrayBuffer | null> | undefined;
export async function boxerRecording() {
  const override = await localBoxer();
  if (override) return override.bytes;
  if (!hasStagedBoxer()) return null;
  if (shared) return shared;
  updateStatus("loading");
  return shared = download().then(bytes => {
    if (!bytes) shared = undefined;
    updateStatus(bytes ? "ready" : "failed");
    return bytes;
  });
}
