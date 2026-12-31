import type { GLTFParser } from "three/addons/loaders/GLTFLoader.js";
import { decodeFleetImage } from "./fleetImageCache.ts";

// One set for the two recovery builds and one for all three single cabs.
// Only decoded image pixels are reused. Each parser applies its own sampler,
// UV channel, color space, material and alpha settings.
const recovery = [
  { mimeType: "image/jpeg", size: 2976749, width: 4096, height: 4096, sha256: "6c45de40584eb0ae6c070f9907dd4f4cbb6115d527bca2e3c04e21760ba522f2" },
  { mimeType: "image/jpeg", size: 908968, width: 2048, height: 2048, sha256: "efafe1b33e5ab56468275f73d6ea37bc027a68e62985f45d59c5076de63285e9" },
  { mimeType: "image/jpeg", size: 520430, width: 2048, height: 2048, sha256: "eb4650f41eb357a4dff569780130416d59e04766684c8fd84cae4fb9e846731c" },
  { mimeType: "image/jpeg", size: 722585, width: 2048, height: 2048, sha256: "ce8940054eb4013ea4d74be4fdde92f068a75fe8c8769ebc148a7375524b3211" },
  { mimeType: "image/jpeg", size: 770452, width: 2048, height: 2048, sha256: "67588769f4faed3114c6171282ea318a075b8776a693ff99244f8a56bf12c9bc" },
  { mimeType: "image/jpeg", size: 434876, width: 2048, height: 2048, sha256: "c283b0713b116888ffe2c1575511014f517fd04fa2c4748fc3ddf49a2b0d7313" },
] as const;
const tacoma = [
  { mimeType: "image/jpeg", size: 8299, width: 512, height: 512, sha256: "52281285f7f080c8016d6b23567785b90f41b40c9ea0d76481ddbc7fde341388" },
  { mimeType: "image/jpeg", size: 28027, width: 1024, height: 1024, sha256: "876c409a3762f033107ae2da1981cdcea1cfc1716a90284fb579c2e6b8e188a0" },
  { mimeType: "image/jpeg", size: 34404, width: 512, height: 512, sha256: "462103fc8514ba7aec9e8f535d2f36a8d0fad4620a0617adfafd51660c21940f" },
  { mimeType: "image/jpeg", size: 1050, width: 128, height: 128, sha256: "9ad48b635fc7d11dd5c79aef7e28c422197bb6e3a4a925830499f685c8dd0c8a" },
  { mimeType: "image/jpeg", size: 1050, width: 128, height: 128, sha256: "2e187dbef82cecfdb69c78fc2de41d2cbd89cbc93616c4b20c736786d4f20565" },
  { mimeType: "image/jpeg", size: 7503, width: 256, height: 256, sha256: "8e2c75011c273224e5ed7a773d3f7f4215b9b42c3fee59d89d2121b90e1c49dc" },
  { mimeType: "image/png", size: 342687, width: 1024, height: 1024, sha256: "7d4f92f85377298d2718a7b8b8537b18c498a2588fcf18f0af9119683f47c4e8" },
  { mimeType: "image/png", size: 327303, width: 1024, height: 1024, sha256: "d4121a1fdc336b1726b8e8001337b2a7a400fcc56709bd161f824ff867a423c3" },
  { mimeType: "image/png", size: 389063, width: 512, height: 512, sha256: "ecfbd1e063832ef87daff5a9b805d4da36f574cba6259d7c72804745fe82b180" },
  { mimeType: "image/png", size: 1993, width: 512, height: 512, sha256: "87adbe84acc0f65bf6dfb04e4f3576578e46a54d38f653ca0fe9a5aa4f905451" },
] as const;

type Parser = Pick<GLTFParser, "json" | "textureLoader" | "loadImageSource" | "getDependency">;

export function installTruckImageReuse(parser: Parser) {
  const { images, meshes, materials, bufferViews, buffers } = parser.json;
  if (!images || !bufferViews || buffers?.length !== 1 || buffers[0].uri !== undefined) return;
  const first = images[0]?.bufferView;
  const recoveryBuild = images.length === 6 && first === 22 && meshes?.length === 21 && materials?.length === 26 ||
    images.length === 35 && first === 0 && meshes?.length === 39 && materials?.length === 43;
  const cab = images.length === 10 && first === 0 && (
    meshes?.length === 150 && materials?.length === 24 || meshes?.length === 151 && materials?.length === 31 ||
    meshes?.length === 159 && materials?.length === 36);
  if (!recoveryBuild && !cab) return;
  const pins = recoveryBuild ? recovery : tacoma;
  const load = parser.loadImageSource.bind(parser);
  parser.loadImageSource = async (index, loader) => {
    const image = images[index], pin = pins[index];
    const expected = cab && index >= 6 ? 80 + index : first + index;
    const view = bufferViews[expected];
    if (loader !== parser.textureLoader || !pin || image?.mimeType !== pin.mimeType ||
        image.bufferView !== expected || image.uri !== undefined || image.extensions ||
        view?.buffer !== 0 || view.byteLength !== pin.size || view.extensions) return load(index, loader);
    try {
      const bytes = await parser.getDependency("bufferView", expected);
      if (bytes instanceof ArrayBuffer && bytes.byteLength === pin.size) {
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
        if (Array.from(digest, n => n.toString(16).padStart(2, "0")).join("") === pin.sha256)
          return decodeFleetImage(pin, image.extras, () => load(index, loader));
      }
    } catch { /* On unsupported buffers, keep the existing three.js loader. */ }
    return load(index, loader);
  };
}
