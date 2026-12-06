import { useEffect, useState } from "react";
import type { Group } from "three";
import { releaseLocalScene } from "../scene/releaseLocalScene";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import type { ModelAsset } from "./modelCatalog";
import { cityModelDigest } from "./triCityImport";
import { GarageGLTFLoader } from "./garageLoader";
import { readCityModel, useInstalledCityModel } from "./triCityArt";

const pool = new Map<string, { users: number; scene: Promise<Group>; abort: AbortController }>();
const retryAfter = new Map<string, number>();

async function parseCityModel(lod: ModelAsset["lods"][number], local: boolean, signal: AbortSignal) {
  let bytes: ArrayBuffer;
  if (local) {
    const blob = await readCityModel(lod.sha256);
    if (!blob) throw Error("Local city model unavailable");
    bytes = await blob.arrayBuffer();
  } else {
    const response = await fetch(assetUrl(lod.url), { signal, credentials: "same-origin" });
    if (!response.ok) throw Error("City model unavailable");
    bytes = await response.arrayBuffer();
    if (await cityModelDigest(bytes) !== lod.sha256) throw Error("City model revision mismatch");
  }
  signal.throwIfAborted();
  return (await new GarageGLTFLoader().parseAsync(bytes, "")).scene;
}

// The camera budget owns references. Concurrent instances share geometry and textures,
// including while parsing. A late result is disposed if all its instances have left.
export function useTriCityScene(asset: ModelAsset, releaseDraws: (scene: Group) => void) {
  const lod = asset.lods[0];
  const hash = lod.sha256;
  const installed = useInstalledCityModel(hash);
  const source = installed ? "local:" + hash : installed === false && stagingAssetsEnabled && assetAvailable(lod.url) ? "staging:" + hash : undefined;
  const [ready, setReady] = useState<{source: string; scene?: Group}>();
  useEffect(() => {
    if (!source || (retryAfter.get(source) ?? 0) > Date.now()) return;
    retryAfter.delete(source);
    let active = true;
    let entry = pool.get(source);
    if (!entry) {
      const abort = new AbortController();
      const scene = parseCityModel(lod, installed === true, abort.signal).catch(error => {
        if (!abort.signal.aborted) retryAfter.set(source, Date.now() + 60_000);
        throw error;
      });
      entry = {users: 0, scene, abort};
      pool.set(source, entry);
    }
    entry.users++;
    void entry.scene.then(scene => {
      if (active) setReady({source, scene});
    }).catch(() => { if (active) setReady({source}); });
    return () => {
      active = false;
      if (--entry.users) return;
      pool.delete(source);
      entry.abort.abort();
      void entry.scene.then(scene => {
        releaseDraws(scene);
        releaseLocalScene(scene);
      }).catch(() => {});
    };
  }, [installed, lod, source, releaseDraws]);
  const settled = ready && ready.source === source;
  return {
    scene: settled ? ready.scene : undefined,
    // Render the native exterior while checking IndexedDB or decoding a known-local
    // model. Loading a second commercial texture set here would double peak usage.
    pendingLocal: installed === undefined || (installed && !settled && !retryAfter.has("local:" + hash)),
  };
}
