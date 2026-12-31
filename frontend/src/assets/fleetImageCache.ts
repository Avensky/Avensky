import { Texture } from "three";

// Entries are bounded by the static, verified image catalog. Never retain a GLB,
// parser, material or mutable Texture/Source across vehicles.
type Pin = { width: number; height: number; sha256: string; mimeType?: "image/jpeg" | "image/png" };
type Decoded = { image: WeakRef<HTMLImageElement>; src: string };
const cached = new Map<string, Decoded>();
const pending = new Map<string, Promise<void>>();
const shared = new WeakSet<HTMLImageElement>();

export function sharedFleetImage(image: HTMLImageElement) {
  return shared.has(image);
}

function complete(image: HTMLImageElement, pin: Pin) {
  return image.complete && image.naturalWidth === pin.width && image.naturalHeight === pin.height &&
    image.src.startsWith("blob:");
}

export async function decodeFleetImage(pin: Pin, extras: object | undefined, load: () => Promise<Texture>) {
  const key = pin.sha256;
  // Only matching digests wait for each other. A failed first decode must
  // release its waiters so a second parser can decode its own bytes.
  while (pending.has(key)) await pending.get(key);
  const entry = cached.get(key), image = entry?.image.deref();
  if (image && image.src === entry?.src && complete(image, pin)) {
    const texture = new Texture(image);
    texture.userData = { ...extras, mimeType: pin.mimeType ?? "image/png" };
    texture.needsUpdate = true;
    return texture;
  }
  const decoding = load();
  pending.set(key, decoding.then(texture => {
    const original = texture.image;
    if (original instanceof HTMLImageElement && complete(original, pin)) {
      shared.add(original);
      cached.set(key, { image: new WeakRef(original), src: original.src });
    }
  }, () => {}).finally(() => { pending.delete(key); }));
  return decoding;
}
