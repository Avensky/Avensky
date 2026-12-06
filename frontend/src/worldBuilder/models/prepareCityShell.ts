import { modelAsset } from "./modelCatalog";
import { GarageGLTFLoader } from "./garageLoader";
import { releaseLocalScene } from "../scene/releaseLocalScene";
import { rememberCityShell } from "./cityShellArt";

export async function prepareInstalledCityShell(id: string, blob: Blob) {
  const asset = modelAsset(id);
  if (!asset) return;
  try {
    const { scene } = await new GarageGLTFLoader().parseAsync(await blob.arrayBuffer(), "");
    try { await rememberCityShell(asset, scene); }
    finally { releaseLocalScene(scene); }
  } catch { /* Keep the verified original playable on devices without an offscreen context. */ }
}
