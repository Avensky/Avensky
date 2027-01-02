import { ibRoadReady, ibShoreBlocks } from "./ibShoreRoads.ts";
import { eighthBlocks } from "./ibEighth.ts";
import { ibEighthInstallations, ibShoreInstallations } from "./regionalSurface.ts";
import type { BufferGeometry } from "three";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../assets/runtimeAssets";
import {
  strandFurnitureInstallations, caysBayInstallations, caysCrossingInstallations, palmExit4Installations, palmStationInstallations, palmRainbowInstallations, bajaTrailInstallations, bindPalmInstallation, palmWestInstallations, palmCrossings, palmInstallations, checkedBytes, matchesRoom, privateSurfaceEnabled, sectorsNear, selectSurfacePin, usesCoastalFrame, validManifest, type SurfaceManifest,
} from "./regionalSurface";
import { signalParts } from "./californiaSignals.ts";
import { installedApproach } from "./strandFixtures.ts";
import { coastalScene } from "./coastalScene.ts";
import { palmStation } from "./palmStation.ts";
import { onPalmStation } from "./palmStationSurface.ts";
import { interchangeInfill } from "./palmSurface.ts";
import { onPalmDeck, palmCrossing } from "./palmCrossing.ts";
import { onPalmWest, palmWest } from "./palmWest.ts";
import { palmMain, nearPalmMain } from "./palmMain.ts";
import { onPalmMain } from "./palmMainSurface.ts";
import { streetBlockWindow, streetBlockSize, streetBlockReach, type StreetBlock } from "../worldBuilder/roads/streetBlockStream.ts";
import { caysBaySurface, nearCaysBay, onCaysBay } from "./caysBaySurface.ts";
import { installedStreetGroundBlocks } from "./streetGround.ts";
import { exit4Blocks } from "./palmExit4.ts";
import { exit4KeyAt, nearExit4 } from "./palmExit4Surface.ts";
import { palmStreetBlocks } from "./palmStreets.ts";
import { bajaTrail, onBajaTrail } from "./bajaTrail.ts";
import { palmMedians } from "./palmMedians.ts";
import { onPalmApproach, palmSidewalk } from "./palmSidewalk.ts";
import { palmRainbow, onPalmRainbow } from "./palmRainbow.ts";
import { nearPalmStreetBlocks, palmStreetKeyAt } from "./palmWestSurface.ts";
import { roadProcessor } from "./regionalRoadProcessor";

export type Layer = { layer: number; geometry: BufferGeometry };

export async function readSurface(digest: string, signal: AbortSignal) {
  const path = `/models/regional-surface/${digest}.bin`;
  if (!assetAvailable(path)) throw new Error("The private road surface is absent from this release.");
  return checkedBytes(assetUrl(path), digest, signal);
}

export async function openRoadViewSurface(
  receipt: Record<string, unknown>, world: number, revision: string, signal: AbortSignal,
  display?: (key: string, layers: Layer[]) => void,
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
  const decoded: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!validManifest(decoded) || !matchesRoom(decoded, receipt, world, revision)) {
    throw new Error("The road surface does not match the installed world.");
  }
  const manifest = bindPalmInstallation(decoded, receipt);
  return {
    manifest,
    ...streamRoadSectors(manifest, signal, display),
    matches(next: Record<string, unknown>) {
      return !signal.aborted && selectSurfacePin(pin, next, world, revision) === selected
        && matchesRoom(manifest, next, world, revision) && bindPalmInstallation(manifest, next) === manifest;
    },
  };
}

// Only admitted manifests reach this point. Keep one bounded request queue for
// the road view and 3D world, with optional paint immediately after its surface.
export function streamRoadSectors(
  manifest: SurfaceManifest, signal: AbortSignal,
  display?: (key: string, layers: Layer[]) => void,
  lamps?: Parameters<typeof coastalScene>[5],
) {
  const furniture = strandFurnitureInstallations.has(manifest);
  const caysBay = caysBayInstallations.has(manifest);
  const caysExtended = caysCrossingInstallations.has(manifest);
  const exit4 = palmExit4Installations.has(manifest);
  const station = palmStationInstallations.has(manifest);
  const west = palmWestInstallations.has(manifest);
  const rainbow = palmRainbowInstallations.has(manifest);
  const trail = bajaTrailInstallations.has(manifest);
  const crossing = palmCrossings.has(manifest);
  const sectors = manifest.sectors;
  const sectorBounds = Object.values(sectors);
  const paintBySector = new Map(Object.entries(manifest.road_paint ?? {})
    .map(([key, digest]) => [sectors[key][0], digest]));
  const paintFiles = new Set(paintBySector.values());
  const raw = new Map<string, ArrayBuffer>();
  const prepare = roadProcessor(signal);
  const loaded = new Map<string, Layer[]>();
  const pending = new Map<string, AbortController>();
  const retryAt = new Map<string, number>();
  const dispose = (layers: Layer[]) => layers.forEach(({ geometry }) => geometry.dispose());
  const scene = usesCoastalFrame(manifest) ? coastalScene(signal, loaded, display, undefined, exit4 ? interchangeInfill : undefined, lamps, furniture) : undefined;
  const clear = (key: string) => {
    const old = loaded.get(key);
    if (!old) return;
    display?.(key, []);
    dispose(old);
    loaded.delete(key);
    scene?.invalidate();
  };
  function streetStream(blocks:ReadonlyMap<string,StreetBlock<Layer[]>>) {
    return streetBlockWindow(blocks,!!display,(key,layers)=>{
      const old=loaded.get(key);
      loaded.set(key,layers);
      display?.(key,layers);
      scene?.invalidate();
      if(old)dispose(old);
    },clear);
  }
  type Window=ReturnType<typeof streetStream>|undefined;
  let streets:Window,ramp:Window;
  const groundBlocks = installedStreetGroundBlocks(manifest);
  let eighth = ibEighthInstallations.has(manifest) ? streetStream(eighthBlocks()) : undefined;
  const hasShore = ibShoreInstallations.has(manifest);
  let shore:Window;
  let ground = groundBlocks ? streetStream(groundBlocks) : undefined;
  let wanted = new Set<string>();
  async function compose(key: string) {
    const base = raw.get(key);
    if (!base) return;
    const paintKey = paintBySector.get(key);
    const paint = paintKey ? raw.get(paintKey) : undefined;
    const layers = await prepare(base, paint, usesCoastalFrame(manifest), palmInstallations.has(manifest), crossing, west, rainbow, station, exit4, caysBay, caysExtended);
    // A later, complete overlay can win the race against the base. An evicted
    // sector can also be requested again with a fresh copy of its base bytes.
    if (signal.aborted || !wanted.has(key) || raw.get(key) !== base
      || (paintKey && raw.get(paintKey) !== paint)) {
      dispose(layers);
      return;
    }
    const old = loaded.get(key);
    loaded.set(key, layers);
    scene?.invalidate();
    display?.(key, layers);
    if (old) dispose(old);
  }

  signal.addEventListener("abort", () => {
    for (const request of pending.values()) request.abort();
    for (const key of loaded.keys()) clear(key);
    streets=ramp=ground=eighth=shore=undefined;
    raw.clear();
    pending.clear();
    retryAt.clear();
    wanted.clear();
  }, { once: true });

  async function load(digest: string, request: AbortController) {
    try {
      const data = await readSurface(digest, request.signal);
      if (request.signal.aborted || !wanted.has(digest)) return;
      raw.set(digest, data);
      if (paintFiles.has(digest)) {
        for (const [surface, marking] of paintBySector) if (marking === digest) await compose(surface);
      } else await compose(digest);
      retryAt.delete(digest);
    } catch {
      raw.delete(digest);
      if (!request.signal.aborted && wanted.has(digest)) retryAt.set(digest, performance.now() + 5000);
    } finally {
      pending.delete(digest);
    }
  }

  return {
    update(x: number, z: number) {
      if (signal.aborted || !Number.isFinite(x) || !Number.isFinite(z)) return;
      function stream(key:string, local:boolean, build:()=>Layer[]) {
        if (!local) clear(key);
        else if (!loaded.has(key)) {
          const layers=build();
          loaded.set(key,layers);
          display?.(key,layers);
          scene?.invalidate();
        }
      }
      // Dirt follows its own block owners and never marks a road ready.
      ground?.update(x,z);
      eighth?.update(x,z);
      if (hasShore) {
        const margin=streetBlockSize+streetBlockReach+32;
        const near=x>=2908-margin && x<=4550+margin && z>=14642-margin && z<=15470+margin;
        if(near && !shore)shore=streetStream(ibShoreBlocks());
        shore?.update(x,z);
        if(!near && shore && !shore.active.size)shore=undefined;
      }
      if (caysBay) stream("cays-bay-repair",nearCaysBay(x,z,450,caysExtended),()=>caysBaySurface(caysExtended));
      if (crossing) {
        stream("palm-crossing",x>=6230 && x<=7640 && z>=13860 && z<=15290,()=>palmCrossing(exit4));
        stream("palm-main",nearPalmMain(x,z),palmMain);
      }
      if (station) stream("palm-station",x>=6820 && x<=7980 && z>=14100 && z<=15200,palmStation);
      if (rainbow) {
        stream("palm-walks",x>=3780 && x<=7640 && z>=14150 && z<=15170,palmSidewalk);
        stream("palm-medians",x>=3780 && x<=7190 && z>=14150 && z<=15170,palmMedians);
        stream("palm-rainbow",x>=2480 && x<=4710 && z>=13250 && z<=15170,()=>furniture && lamps ?
          palmRainbow(signalParts(),installedApproach,hasShore) : palmRainbow(undefined,undefined,hasShore));
      }
      if (west) {
        stream("palm-west",x>=3780 && x<=6970 && z>=14150 && z<=15170,palmWest);
        // Create recipes only on approach. The window evicts all visual
        // resources on departure, including a teleport to another city.
        const near=nearPalmStreetBlocks(x,z);
        if(!streets && near)streets=streetStream(palmStreetBlocks(trail).blocks);
        streets?.update(x,z);
        if(!near && streets && !streets.active.size)streets=undefined;
        if(exit4) {
          const close=nearExit4(x,z,streetBlockSize+streetBlockReach+32);
          if(!ramp && close)ramp=streetStream(exit4Blocks());
          ramp?.update(x,z);
          if(!close && ramp && !ramp.active.size)ramp=undefined;
        }
        if (trail) stream("baja-trail",x>=5440 && x<=6560 && z>=14200 && z<=15800,bajaTrail);
      }
      wanted = new Set<string>();
      for (const digest of sectorsNear(manifest, x, z)) {
        wanted.add(digest);
        const paint = paintBySector.get(digest);
        if (paint) wanted.add(paint);
      }
      for (const digest of raw.keys()) {
        if (wanted.has(digest)) continue;
        clear(digest);
        raw.delete(digest);
      }
      for (const [digest, request] of pending) if (!wanted.has(digest)) request.abort();
      for (const digest of retryAt.keys()) if (!wanted.has(digest)) retryAt.delete(digest);
      const now = performance.now();
      scene?.tick(x, z, now);
      for (const digest of wanted) {
        if (pending.size >= 4) break;
        if (raw.has(digest) || pending.has(digest) || (retryAt.get(digest) ?? 0) > now) continue;
        const request = new AbortController();
        pending.set(digest, request);
        void load(digest, request);
      }
    },
    *layers(): Iterable<Layer[]> {
      const surroundings = scene?.current();
      if (surroundings?.length) yield surroundings;
      yield* loaded.values();
    },
    ready(x: number, z: number) {
      if (signal.aborted || !Number.isFinite(x) || !Number.isFinite(z)) return false;
      if (ibRoadReady(loaded,shore?.active,x,z) || ibRoadReady(loaded,eighth?.active,x,z)) return true;
      if (caysBay && loaded.has("cays-bay-repair") && onCaysBay(x,z,caysExtended)) return true;
      if (crossing && loaded.has("palm-crossing") && onPalmDeck(x,z)) return true;
      if (station && loaded.has("palm-station") && onPalmStation(x,z)) return true;
      if (west && loaded.has("palm-west") && onPalmWest(x,z)) return true;
      if (west) {
        const owner=palmStreetKeyAt(x,z) ?? (exit4 ? exit4KeyAt(x,z) : null);
        if(owner)return !!loaded.get(owner)?.length;
      }
      if (rainbow && loaded.has("palm-walks") && onPalmApproach(x,z)) return true;
      if (rainbow && loaded.has("palm-rainbow") && onPalmRainbow(x,z)) return true;
      if (trail && loaded.has("baja-trail") && onBajaTrail(x,z)) return true;
      if (crossing && loaded.has("palm-main") && onPalmMain(x,z)) return true;
      // Sector bounds cover the authored mesh and can extend beyond its 160 m cell.
      return sectorBounds.some(([digest, min, max]) =>
        x >= min[0] && x <= max[0] && z >= min[1] && z <= max[1] && !!loaded.get(digest)?.length);
    },
  };
}
