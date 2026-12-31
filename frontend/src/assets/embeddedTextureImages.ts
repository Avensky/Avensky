import { omitUnusedMiataCoordinates } from "./miataCoordinates.ts";
import { TextureLoader, type Object3D } from "three";
import type { GLTFParser } from "three/addons/loaders/GLTFLoader.js";

import { installFleetImageReuse } from "./fleetSharedImages.ts";
import { installFleetNormalReuse } from "./fleetNormalImage.ts";
import { applyFleetTextureDetail } from "./fleetTextureDetail.ts";
import { orderFleetMaterials } from "./model3MaterialOrder.ts";
import { assetReleaseId } from "./runtimeAssets.ts";
import { prepareRoadTextureSources } from "./roadTextureSources.ts";

type ImageParser = Pick<GLTFParser, "json" | "textureLoader" | "loadImageSource" | "associations" | "getDependency"> & {
  options: Pick<GLTFParser["options"], "manager" | "path">;
};

/** Keep embedded GLB images in the document's img-src path. ImageBitmapLoader
 * fetches the temporary blob URL, which the retained sign-in document blocks. */
export function embeddedTextureImages(parser: ImageParser) {
  return imagePlugin(parser, true);
}

/** Control path for the signed-in image comparison. Keep the existing normal reuse. */
export function baselineTextureImages(parser: ImageParser) {
  return imagePlugin(parser, false);
}

function imagePlugin(parser: ImageParser, share: boolean) {
  const road = prepareRoadTextureSources(parser);
  return {
    name: "AvenskyEmbeddedTextureImages",
    afterRoot(result?: { scene: Object3D }) {
      road?.apply();
      applyFleetTextureDetail(parser, assetReleaseId);
      // Both inspection passes render the same shift boot. Only the optimized
      // pass drops the unused secondary attributes.
      if (result?.scene) omitUnusedMiataCoordinates(parser, result.scene, assetReleaseId, share);
      return null;
    },
    beforeRoot() {
      if (typeof document !== "undefined" && "isImageBitmapLoader" in parser.textureLoader &&
          parser.json.images?.some((image: { bufferView?: number }) => image.bufferView !== undefined)) {
        const images = new TextureLoader(parser.options.manager);
        const load = parser.loadImageSource.bind(parser);
        parser.loadImageSource = (index, loader) => load(index,
          loader === parser.textureLoader && parser.json.images[index].bufferView !== undefined ? images : loader);
      }
      installFleetNormalReuse(parser);
      if (share) installFleetImageReuse(parser);
      orderFleetMaterials(parser, assetReleaseId);
      if (road) {
        const load = parser.loadImageSource.bind(parser);
        parser.loadImageSource = (index, loader) => {
          const decoding = load(index, loader);
          road.start(index, decoding);
          return decoding;
        };
      }
      return null;
    },
  };
}

