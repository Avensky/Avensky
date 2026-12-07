import { useEffect } from "react";
import { create } from "zustand";
import { artTransaction } from "../state/localArt";
import threeCities from "../../../../avenlab-server/src/assets/models/tricity-buildings.json" with { type: "json" };
import { cityTreeFiles, neighborhoodShade } from "./cityTreeFiles";
import { verifyCityFiles } from "./triCityImport";

export const THREE_CITIES_WORLD = "american_three_cities";
const prefix = "american-cities:model:";
const cityFiles = threeCities.assets.map(({lods}) => ({
  name: lods[0].url.split("/").pop()!, hash: lods[0].sha256,
}));
const catalog = [...cityFiles, ...cityTreeFiles];
export const cityModelCount = cityFiles.length;

const useCityKit = create<{ hashes: Set<string>; ready: boolean; busy: boolean; message: string }>(() => ({
  hashes: new Set(), ready: false, busy: false, message: "",
}));

let restored: Promise<void> | undefined;
function installedHashes() {
  return artTransaction("readonly", store => {
    const keys = store.getAllKeys(IDBKeyRange.bound(prefix, prefix + "\uffff"));
    return () => new Set(catalog.filter(entry => keys.result.includes(prefix + entry.hash)).map(entry => entry.hash));
  });
}

function restore() {
  return restored ??= installedHashes().then(hashes => { useCityKit.setState({hashes, ready: true}); })
    .catch(() => { useCityKit.setState({ready: true, message: "Local storage is unavailable. The map can still be played."}); });
}

export function useInstalledCityModel(hash: string) {
  useEffect(() => { void restore(); }, []);
  return useCityKit(state => state.ready ? state.hashes.has(hash) : undefined);
}

export function readCityModel(hash: string): Promise<Blob | undefined> {
  return artTransaction("readonly", store => {
    const read = store.get(prefix + hash);
    return () => read.result;
  });
}

export function useInstalledTreeHashes() {
  useEffect(() => { void restore(); }, []);
  return useCityKit(state => state.hashes);
}

export function useCityKitStatus() {
  useEffect(() => { void restore(); }, []);
  return useCityKit();
}

export async function installCityModels(files: File[]) {
  if (!files.length) return "Choose city model files to import.";
  if (useCityKit.getState().busy) return "A city model import is already running.";
  useCityKit.setState({busy: true, message: "Reading model files…"});
  try {
    await restore();
    // Verify and write each resource separately. An interrupted import can be
    // resumed without retaining the whole kit in memory or losing completed files.
    await verifyCityFiles(files, catalog, async (hash, blob) => {
      await artTransaction("readwrite", store => {
        store.put(blob, prefix + hash);
        return () => undefined;
      });
      if (hash === neighborhoodShade.hash) {
        const { prepareShadeCard } = await import("./installedTreeArt");
        await prepareShadeCard(blob);
      }
      const model = threeCities.assets.find(a => a.lods[0].sha256 === hash);
      if (model?.category === "buildings") {
        // The original bytes are already in hand. Build the two independent
        // visual levels at installation so an untouched district is recognizable.
        const { prepareInstalledCityShell } = await import("./prepareCityShell");
        await prepareInstalledCityShell(model.id, blob);
      }
    }, (i, count) => {
      useCityKit.setState({message: `Verifying and saving model ${i} of ${count}…`});
    });
    useCityKit.setState({message: ""});
  } catch (error) {
    useCityKit.setState({message: error instanceof DOMException && error.name === "QuotaExceededError"
      ? "There is not enough browser storage for these models. Select fewer GLBs or free some space."
      : error instanceof Error ? error.message : "Could not save city models on this device."});
  } finally {
    try { useCityKit.setState({hashes: await installedHashes()}); }
    catch { /* Preserve the storage error and the last known installed set. */ }
    useCityKit.setState({busy: false});
  }
  return useCityKit.getState().message;
}
