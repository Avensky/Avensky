/** A staging tester may supply the exact release export while its shared upload is pending. */
export type HairExport = { id: string; label: string; sha256: string; size: number; url: string };
const objects = new Map<string, string>();
const listeners = new Set<() => void>();
const cacheName = "avensky-fitted-hair";
const slot = (style: HairExport) => "/__wardrobe-preview/" + style.sha256;

export const localHairUrl = (style: HairExport) => objects.get(style.sha256);
export function subscribeHairFiles(update: () => void) {
  listeners.add(update);
  return () => { listeners.delete(update); };
}

async function verifyFile(style: HairExport, file: Blob) {
  if (file.size !== style.size) throw Error("Choose the fitted file for " + style.label + ".");
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  if (hex !== style.sha256) throw Error("This file differs from the released fit for " + style.label + ".");
}

function remember(style: HairExport, blob: Blob) {
  if (!objects.has(style.sha256)) {
    objects.set(style.sha256, URL.createObjectURL(blob));
    listeners.forEach(update => update());
  }
}

export async function importHairFile(style: HairExport, file: Blob) {
  await verifyFile(style, file);
  remember(style, file);
  try {
    const cache = await globalThis.caches?.open(cacheName);
    await cache?.put(slot(style), new Response(file));
  } catch { /* The preview still works in memory when device storage is full. */ }
}

export async function restoreHairFile(style: HairExport) {
  if (localHairUrl(style)) return true;
  try {
    const cache = await globalThis.caches?.open(cacheName);
    const saved = await cache?.match(slot(style));
    if (saved) {
      const blob = await saved.blob();
      await verifyFile(style, blob);
      remember(style, blob);
      return true;
    }
  } catch { /* Fall through to the published asset. */ }
  return false;
}

export async function sharedHairAvailable(style: HairExport, url: string, signal: AbortSignal) {
  try {
    const response = await fetch(url, { method: "HEAD", signal, credentials: "same-origin", cache: "no-store" });
    return response.ok && Number(response.headers.get("content-length")) === style.size
      && !response.headers.get("content-type")?.includes("text/html");
  } catch { return false; }
}
