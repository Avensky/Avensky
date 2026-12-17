import { useEffect, useState } from "react";
import { cityScenePool } from "./cityScenePool";
import { rememberCityShell } from "./cityShellArt";
import type { Group } from "three";
import { releaseLocalScene } from "../scene/releaseLocalScene";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import type { ModelAsset } from "./modelCatalog";
import { cityModelDigest } from "./triCityImport";
import { GarageGLTFLoader } from "./garageLoader";
import { readCityModel, useInstalledCityModel } from "./triCityArt";

const watchScene = cityScenePool<Group>();
const captures = new WeakMap<Group, Promise<void>>();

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
    if (!source) return;
    return watchScene(source, async signal => {
      const scene = await parseCityModel(lod, installed === true, signal);
      if (!signal.aborted) captures.set(scene, rememberCityShell(asset, scene));
      return scene;
    }, scene => {
      // A slow image encoder can finish after the driver has left the block.
      void Promise.resolve(captures.get(scene)).finally(() => {
        releaseDraws(scene); releaseLocalScene(scene);
      });
    }, scene => setReady({source, scene}));
  }, [installed, lod, source, asset, releaseDraws]);
  const settled = ready && ready.source === source;
  return {
    scene: settled ? ready.scene : undefined,
    // Render the native exterior while checking IndexedDB or decoding a known-local
    // model. Loading a second commercial texture set here would double peak usage.
    pendingLocal: installed === undefined || (installed && !settled),
  };
}
