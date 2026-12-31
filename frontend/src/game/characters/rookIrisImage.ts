import { assetUrl } from "../../assets/runtimeAssets";

// Immutable v1 model. The Rook_Iris material references this embedded PNG in
// bufferView 5. Recalibrate and verify the digest before changing model revisions.
export const ROOK_IRIS_MODEL = "/models/characters/male/rook/rook-dorian.v1.glb";
const modelBytes = 18_382_468;
const offset = 10_145_772;
const length = 641_203;
const range = `bytes=${offset}-${offset + length - 1}`;
const digest = "59fdd4d8f839ecba5164e7f98c4a479e6983e1825d5bf6062bda090ab5b015f5";

export async function loadRookIrisImage(): Promise<Blob> {
  const response = await fetch(assetUrl(ROOK_IRIS_MODEL), { credentials: "same-origin", headers: { Range: range } });
  const partial = response.status === 206;
  const valid = partial
    ? response.headers.get("Content-Range") === `bytes ${offset}-${offset + length - 1}/${modelBytes}`
    : response.status === 200 && Number(response.headers.get("Content-Length")) === modelBytes;
  if (!valid) {
    await response.body?.cancel();
    throw new Error("Rook iris range unavailable");
  }
  const body = await response.blob();
  if (body.size !== (partial ? length : modelBytes)) throw new Error("Incomplete Rook eye source");
  // A static host may ignore Range and return the complete GLB.
  const png = partial ? body.slice(0, length, "image/png") : body.slice(offset, offset + length, "image/png");
  if (globalThis.crypto?.subtle) {
    const hash = await crypto.subtle.digest("SHA-256", await png.arrayBuffer());
    const actual = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
    if (actual !== digest) throw new Error("Rook iris image does not match its model revision");
  }
  return png;
}
