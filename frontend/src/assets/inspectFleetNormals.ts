import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Texture } from "three";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { disposeVehicleAsset } from "../game/preview/disposeVehicleAsset.ts";
import { roadCatalog } from "../vehicles/roadCatalog.ts";
import { embeddedTextureImages } from "./embeddedTextureImages.ts";
import { verifyStagingRevision } from "./fleetDeliveryCheck.ts";
import { assetUrl } from "./runtimeAssets.ts";

const slots: [string, number, number[]][] = [
  ["review-supra-jza80-bomex", 0, [0]],
  ["review-supra-jza80-varis", 18, [18]],
  ["review-gr-supra-lb-silhouette", 1, [1]],
  ["review-gr86-zn8-pandem-v1", 1, [1]],
  ["review-gr-supra-a91-cf", 0, [0, 1]],
  ["review-gr86-zn8-xeno-rz", 1, [1]],
  ["review-gr86-zn8-xeno-wide", 1, [1]],
  ["review-corvette-stingray-harlows", 0, [0, 2]],
];

// One real model at a time. Retain the first decoded image to simulate two
// co-resident vehicles without retaining a scene, its materials or GPU buffers.
export async function inspectFleetNormals(commit: string, garage: string, update: (status: string) => void) {
  await verifyStagingRevision(commit, garage);
  const decoder = new DRACOLoader().setDecoderPath("/draco/").setWorkerLimit(2);
  const loader = new GLTFLoader().setDRACOLoader(decoder).setMeshoptDecoder(MeshoptDecoder)
    .register(embeddedTextureImages);
  let shared: HTMLImageElement | undefined;
  const owners = new WeakMap<Texture, string>();
  let count = 0, uses = 0;
  try {
    for (const [id, index, bindings] of slots) {
      const row = roadCatalog.find(x => x.id === id);
      if (!row) throw Error("Catalog entry unavailable");
      update(count + " of " + slots.length + " vehicles verified · Reading next model…");
      const url = assetUrl(row.url);
      const response = await fetch(url, { mode: "same-origin", credentials: "same-origin",
        redirect: "error", signal: AbortSignal.timeout(90000) });
      if (response.status !== 200 || response.headers.get("content-length") !== String(row.size))
        throw Error("Unexpected vehicle response");
      const bytes = await response.arrayBuffer();
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      if (bytes.byteLength !== row.size || Array.from(hash, b => b.toString(16).padStart(2,"0")).join("") !== row.sha256)
        throw Error("Vehicle digest mismatch");
      const { scene, parser } = await loader.parseAsync(bytes, url.slice(0, url.lastIndexOf("/") + 1));
      try {
        for (const slot of bindings) {
          if (parser.json.textures[slot].source !== index ||
              !parser.json.materials.some((m: { normalTexture?: { index: number } }) => m.normalTexture?.index === slot))
            throw Error("Unexpected normal binding");
          const texture: Texture = await parser.getDependency("texture", slot);
          const decoded = texture?.image;
          if (!(decoded instanceof HTMLImageElement) || !decoded.complete ||
              decoded.naturalWidth !== 512 || decoded.naturalHeight !== 512) throw Error("Normal decode failed");
          if (shared && shared !== decoded) throw Error("Repeated image decode");
          shared = decoded;
          if (owners.has(texture) && owners.get(texture) !== id) throw Error("Mutable texture reused");
          owners.set(texture, id);
          uses++;
        }
        count++;
      } finally {
        disposeVehicleAsset(scene);
      }
    }
    await verifyStagingRevision(commit, garage);
    if (uses !== 10 || count !== 8) throw Error("Incomplete normal check");
    update(count + "/" + slots.length + " vehicle digests verified · " + uses +
      " normal bindings with separate vehicle settings · 1 shared 512 × 512 image");
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    const safe = ["Repeated image decode", "Mutable texture reused", "Unexpected normal binding",
      "Normal decode failed", "Vehicle digest mismatch", "Unexpected vehicle response", "Staging revision mismatch"];
    throw Error(count + " of " + slots.length + " verified · " + (safe.includes(reason) ? reason : "Check could not finish"));
  } finally {
    decoder.dispose();
  }
}
