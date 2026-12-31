import { useLoader } from "@react-three/fiber";
import type { ReactNode } from "react";
import { Loader, type Group } from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { embeddedTextureImages } from "../assets/embeddedTextureImages.ts";
import { readFleetTransfer, type DrivingTransfer } from "../assets/fleetTransfer.ts";
import { assetUrl } from "../assets/runtimeAssets.ts";

// A separate loader keeps binary transfers out of Drei's shared GLTF cache.
// The same loader and Suspense key serve the local car and remote copies.
class TransferLoader extends Loader<GLTF> {
  private readonly spec: DrivingTransfer;
  constructor(spec: DrivingTransfer) {
    super();
    this.spec = spec;
  }
  load(url: string, ready: (value: GLTF) => void, _progress?: (event: ProgressEvent) => void,
    failed?: (reason: unknown) => void) {
    this.manager.itemStart(url);
    readFleetTransfer(this.spec).then(({ bytes, url: model }) =>
      new GLTFLoader(this.manager).register(embeddedTextureImages)
        .parseAsync(bytes, model.slice(0, model.lastIndexOf("/") + 1))
    ).then(ready, error => {
      this.manager.itemError(url);
      failed?.(error);
    }).finally(() => this.manager.itemEnd(url));
  }
}

const loaders = new Map<string, TransferLoader>();

export function TransferModel({ spec, children }: {
  spec: DrivingTransfer; children: (scene: Group) => ReactNode;
}) {
  const key = assetUrl(spec.pin.url);
  let loader = loaders.get(key);
  if (!loader) {
    loader = new TransferLoader(spec);
    loaders.set(key, loader);
  }
  const { scene } = useLoader(loader, key);
  return children(scene);
}

TransferModel.clear = function clearTransfer(spec: DrivingTransfer) {
  const key = assetUrl(spec.pin.url), loader = loaders.get(key);
  if (loader) useLoader.clear(loader, key);
};
