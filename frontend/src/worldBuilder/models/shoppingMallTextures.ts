import { Mesh, Texture, type Group } from "three";
import { disposeVehicleAsset } from "../../game/preview/disposeVehicleAsset.ts";

type SharedImage = {source: Texture["source"]; owners: Set<Group>};
const images = new Map<string, SharedImage>();
const releases = new WeakMap<Group, () => void>();
function close(image: unknown) {
  if (image && typeof image === "object" && "close" in image && typeof image.close === "function") image.close();
}

// Each parser keeps its material/sampler settings. Sharing Three's Source makes
// matching sampler/color-space combinations reuse the same GPU image allocation.
// Scene references own the bitmap, so unloading one room cannot close another's.
export function retainMallTextures(scene: Group, identity: (texture: Texture) => string | undefined) {
  const textures = new Set<Texture>();
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material])
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
  });
  const assignments = Array.from(textures, texture => {
    const key = identity(texture);
    if (!key) throw Error("Mall texture is missing its registered source");
    return {texture, key};
  });
  const originalImages = new Set<unknown>(), retained = new Set<string>();
  for (const {texture, key} of assignments) {
    originalImages.add(texture.source.data);
    let image = images.get(key);
    if (!image) {
      image = {source: texture.source, owners: new Set()};
      images.set(key, image);
    }
    image.owners.add(scene); retained.add(key);
    texture.source = image.source;
  }
  const sharedData = new Set(Array.from(images.values(), image => image.source.data));
  for (const image of originalImages) if (!sharedData.has(image)) close(image);
  releases.set(scene, () => {
    for (const key of retained) {
      const image = images.get(key);
      if (!image) continue;
      image.owners.delete(scene);
      if (!image.owners.size) { images.delete(key); close(image.source.data); }
    }
  });
}

export function releaseMallScene(scene: Group) {
  disposeVehicleAsset(scene);
  releases.get(scene)?.();
  releases.delete(scene);
}
