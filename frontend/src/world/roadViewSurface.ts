import type { BufferGeometry } from "three";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../assets/runtimeAssets";
import {
  checkedBytes, decodeSector, matchesRoom, privateSurfaceEnabled, sectorsNear, selectSurfacePin, validManifest, type SurfaceManifest,
} from "./regionalSurface";
import { finishPavement } from "./regionalPavement";

export type Layer = { layer: number; geometry: BufferGeometry };

export async function readSurface(digest: string, signal: AbortSignal) {
  const path = `/models/regional-surface/${digest}.bin`;
  if (!assetAvailable(path)) throw new Error("The private road surface is absent from this release.");
  return checkedBytes(assetUrl(path), digest, signal);
}

export async function openRoadViewSurface(
  receipt: Record<string, unknown>, world: number, revision: string, signal: AbortSignal,
) {
  signal.throwIfAborted();
  const pin: string | undefined = import.meta.env.VITE_PRIVATE_REGIONAL_SURFACE_SHA256;
  if (!pin || !privateSurfaceEnabled(String(receipt.map), true, stagingAssetsEnabled, pin)) {
    throw new Error("This release has no private road surface for the admitted map.");
  }
  const selected = selectSurfacePin(pin, receipt, world, revision);
  if (!selected) throw new Error("Unverified regional installation");
  const bytes = await readSurface(selected, signal);
  signal.throwIfAborted();
  const manifest: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!validManifest(manifest) || !matchesRoom(manifest, receipt, world, revision)) {
    throw new Error("The road surface does not match the installed world.");
  }
  return {
    ...streamRoadSectors(manifest, signal),
    matches(next: Record<string, unknown>) {
      return !signal.aborted && selectSurfacePin(pin, next, world, revision) === selected
        && matchesRoom(manifest, next, world, revision);
    },
  };
}

// Only admitted manifests reach this point. Keep one bounded request queue for
// the road view and 3D world, with optional paint immediately after its surface.
export function streamRoadSectors(
  manifest: SurfaceManifest, signal: AbortSignal,
  display?: (key: string, layers: Layer[]) => void,
) {
  const sectors = manifest.sectors;
  const sectorBounds = Object.values(sectors);
  const paintBySector = new Map(Object.entries(manifest.road_paint ?? {})
    .map(([key, digest]) => [sectors[key][0], digest]));
  const paintFiles = new Set(paintBySector.values());
  const raw = new Map<string, Layer[]>();
  const loaded = new Map<string, Layer[]>();
  const pending = new Map<string, AbortController>();
  const retryAt = new Map<string, number>();
  const dispose = (layers: Layer[]) => layers.forEach(({ geometry }) => geometry.dispose());
  const generated = new WeakSet<Layer>();
  const clear = (key: string) => {
    const old = loaded.get(key);
    if (!old) return;
    display?.(key, []);
    dispose(old.filter(part => generated.has(part)));
    loaded.delete(key);
  };
  let wanted = new Set<string>();
  function compose(key: string) {
    const base = raw.get(key);
    if (!base) return;
    const paintKey = paintBySector.get(key);
    const paint = paintKey ? raw.get(paintKey) : undefined;
    const old = loaded.get(key);
    // A late asphalt overlay may reseat dirt. Refresh that geometry's identity
    // so the overhead camera cannot reuse its earlier raster coordinates.
    const original = [...base, ...(paint ?? [])];
    const layers = finishPavement(original.map(part =>
      old && part.layer === 1 && paint?.some(p => p.layer === 2)
        ? { layer: 1, geometry: part.geometry.clone() } : part));
    for (const part of layers) if (!original.includes(part)) generated.add(part);
    loaded.set(key, layers);
    display?.(key, layers);
    // The new draw retains the original meshes. Release only replaced estimates.
    if (old) dispose(old.filter(part => generated.has(part) && !layers.includes(part)));
  }

  signal.addEventListener("abort", () => {
    for (const request of pending.values()) request.abort();
    for (const key of loaded.keys()) clear(key);
    for (const layers of raw.values()) dispose(layers);
    raw.clear();
    pending.clear();
    retryAt.clear();
    wanted.clear();
  }, { once: true });

  async function load(digest: string, request: AbortController) {
    try {
      const data = await readSurface(digest, request.signal);
      if (request.signal.aborted || !wanted.has(digest)) return;
      const paint = paintFiles.has(digest);
      const layers = decodeSector(data, paint);
      // Share the WebGL palette: ground, asphalt, white markings, yellow markings.
      if (paint) for (const part of layers) part.layer++;
      raw.set(digest, layers);
      if (paint) {
        for (const [surface, marking] of paintBySector) if (marking === digest) compose(surface);
      } else compose(digest);
      retryAt.delete(digest);
    } catch {
      const failed = raw.get(digest);
      if (failed) {
        raw.delete(digest);
        dispose(failed);
      }
      if (!request.signal.aborted && wanted.has(digest)) retryAt.set(digest, performance.now() + 5000);
    } finally {
      pending.delete(digest);
    }
  }

  return {
    update(x: number, z: number) {
      if (signal.aborted || !Number.isFinite(x) || !Number.isFinite(z)) return;
      wanted = new Set<string>();
      for (const digest of sectorsNear(manifest, x, z)) {
        wanted.add(digest);
        const paint = paintBySector.get(digest);
        if (paint) wanted.add(paint);
      }
      for (const [digest, layers] of raw) {
        if (wanted.has(digest)) continue;
        clear(digest);
        dispose(layers);
        raw.delete(digest);
      }
      for (const [digest, request] of pending) if (!wanted.has(digest)) request.abort();
      for (const digest of retryAt.keys()) if (!wanted.has(digest)) retryAt.delete(digest);
      const now = performance.now();
      for (const digest of wanted) {
        if (pending.size >= 4) break;
        if (raw.has(digest) || pending.has(digest) || (retryAt.get(digest) ?? 0) > now) continue;
        const request = new AbortController();
        pending.set(digest, request);
        void load(digest, request);
      }
    },
    layers(): Iterable<Layer[]> { return loaded.values(); },
    ready(x: number, z: number) {
      if (signal.aborted || !Number.isFinite(x) || !Number.isFinite(z)) return false;
      // Sector bounds cover the authored mesh and can extend beyond its 160 m cell.
      return sectorBounds.some(([digest, min, max]) =>
        x >= min[0] && x <= max[0] && z >= min[1] && z <= max[1] && !!loaded.get(digest)?.length);
    },
  };
}
