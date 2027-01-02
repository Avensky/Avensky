import { workshopPreviews } from "../../vehicles/workshopPreviews";
import truckPreviews from "../../../scripts/staging-truck-previews.json" with { type: "json" };
import {localFleetFile} from "../heroes/normalizedFleet";
import { municipalPreview } from "../../vehicles/municipalPreview";
import { preparePreviewGlazing } from "../../vehicles/tools/previewGlazing";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { embeddedTextureImages } from "../../assets/embeddedTextureImages";
import { assetUrl } from "../../assets/runtimeAssets";
import { disposeVehicleAsset } from "./disposeVehicleAsset";

// A trial may be an entire ship. These scenes belong only to the turntable,
// independently of any cached copy used by the world or an account vehicle.
let loader: GLTFLoader | undefined;
let previousDecode: Promise<void> = Promise.resolve();

export async function loadTrialPreview(path: string, signal: AbortSignal, verifyDigest?: string) {
  signal.throwIfAborted();
  const preview = workshopPreviews.find(row => row.url === path) ?? truckPreviews.find(row => row.url === path);
  if (preview && verifyDigest && verifyDigest !== preview.sha256) throw Error("Release checksum mismatch");
  verifyDigest ??= preview?.sha256;
  const file=verifyDigest ? undefined : localFleetFile(path);
  const url=file?"":assetUrl(path);
  const response=file??await fetch(url,{signal});
  if(!file && "ok" in response && !response.ok) throw Error("Vehicle preview request failed");
  const bytes=await response.arrayBuffer();
  signal.throwIfAborted();
  if (preview && bytes.byteLength !== preview.size) throw Error("Release size mismatch");
  if (verifyDigest) {
    const hash=await crypto.subtle.digest("SHA-256",bytes);
    if(Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("")!==verifyDigest)throw Error("Release checksum mismatch");
  }
  signal.throwIfAborted();

  // A decoder already running cannot be interrupted. Never start a second
  // one beside it, and skip obsolete downloads before allocating geometry.
  const decode = previousDecode.then(async () => {
    signal.throwIfAborted();
    loader ??= new GLTFLoader()
      .setDRACOLoader(new DRACOLoader().setDecoderPath("/draco/").setWorkerLimit(2))
      .setMeshoptDecoder(MeshoptDecoder)
      .register(embeddedTextureImages);
    const { scene } = await loader.parseAsync(bytes, url.slice(0, url.lastIndexOf("/") + 1));
    if (signal.aborted) {
      disposeVehicleAsset(scene);
      signal.throwIfAborted();
    }
    const service = preview && municipalPreview(preview.id);
    if (service) preparePreviewGlazing(scene, service.glazing);
    return scene;
  });
  previousDecode = decode.then(() => {}, () => {});
  return decode;
}
