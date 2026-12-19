import metadata from "../../../../avenlab-server/src/assets/models/corner-hotel-access.json" with { type: "json" };
import loft from "../../../../avenlab-server/src/assets/models/loft-interior-13.json" with { type: "json" };
import type { ModelAsset } from "./modelCatalog.ts";

export const CORNER_HOTEL_ACCESS = "corner-hotel-access";
export const CORNER_HOTEL_ASSET_IDS = ["corner-hotel-loft-host", "corner-hotel-common-access", "corner-hotel-loft13-two-exits"] as const;
export const CORNER_HOTEL_MAX_COLLISION_BYTES = 8 * 1024 * 1024;
const PREFIX = "/models/interiors/corner-hotel-pilot/", HASH = /^[a-f0-9]{64}$/;
type PrivateObject = { url: string; sha256: string; size: number };
export type CornerHotelDescriptor = {
  format: "avensky-corner-hotel-access-catalog"; version: 1; ready: boolean;
  collision: PrivateObject | null; assets: ModelAsset[];
};
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error("Corner Hotel: " + message);
}
const vector = (value: unknown): value is number[] => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
export const isCornerHotelAccessAsset = (id: string) => CORNER_HOTEL_ASSET_IDS.some(asset => asset === id);

/** Public metadata holds no purchased collision triangles. */
export function readCornerHotelDescriptor(value: unknown): CornerHotelDescriptor {
  const descriptor = value as CornerHotelDescriptor;
  check(descriptor?.format === "avensky-corner-hotel-access-catalog" && descriptor.version === 1
    && typeof descriptor.ready === "boolean" && Array.isArray(descriptor.assets)
    && descriptor.assets.length === 3, "invalid descriptor");
  const object = descriptor.collision;
  check(object && object.url === PREFIX + "corner-hotel-collision.v1.bin" && HASH.test(object.sha256)
    && Number.isSafeInteger(object.size) && object.size > 0 && object.size <= CORNER_HOTEL_MAX_COLLISION_BYTES,
  "invalid private collision identity");
  const seen = new Set<string>();
  for (const asset of descriptor.assets) {
    check(isCornerHotelAccessAsset(asset.id) && !seen.has(asset.id), "invalid model identity"); seen.add(asset.id);
    check(vector(asset.size) && asset.size.every(n => n > 0 && n <= 512) && vector(asset.origin)
      && asset.origin.every(n => n === 0) && asset.source_scale === 1 && asset.render_roles === "mesh-extras"
      && vector(asset.bounds?.min) && vector(asset.bounds?.max)
      && asset.bounds.min.every((n, i) => n <= asset.bounds.max[i]), "invalid model dimensions or surface roles");
    check(asset.lods?.length === 1 && asset.lods[0].lod === 0 && HASH.test(asset.lods[0].sha256)
      && asset.lods[0].url === PREFIX + asset.id + ".glb", "invalid model revision");
    check(Array.isArray(asset.colliders) && asset.colliders.length === 0, "public metadata must not contain vendor triangles");
  }
  return descriptor;
}
export const cornerHotelDescriptor = readCornerHotelDescriptor(metadata);
export const cornerHotelAccessAssets: ModelAsset[] = cornerHotelDescriptor.assets.map(asset => ({ ...asset, colliders: [] }));
/** The replaced original shell is not a dependency of the converted building. */
export const cornerHotelRequiredModels: ModelAsset[] = [...cornerHotelAccessAssets,
  ...(loft.assets as unknown as ModelAsset[]).filter(asset => asset.id !== "loft13-shell")];
export function cornerHotelDeliveryAvailable(enabled: boolean, available: (url: string) => boolean,
  descriptor: CornerHotelDescriptor = cornerHotelDescriptor) {
  return enabled && descriptor.ready && descriptor.collision !== null && available(descriptor.collision.url)
    && cornerHotelRequiredModels.every(asset => available(asset.lods[0].url));
}
export function usesCornerHotelAccess(objects: readonly { model?: { asset: string } }[] | undefined) {
  return objects?.some(item => item.model && isCornerHotelAccessAsset(item.model.asset)) ?? false;
}
export function assertCornerHotelAccessReady(objects: readonly { model?: { asset: string } }[], ready: boolean) {
  check(!usesCornerHotelAccess(objects) || ready, "the model pack is not ready to place or test yet");
}
export async function verifyCornerHotelBytes(bytes: ArrayBuffer, expected: PrivateObject) {
  check(bytes.byteLength === expected.size, "private collision byte count mismatch");
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2, "0")).join("");
  check(hash === expected.sha256, "private collision digest mismatch");
}
/** Decode all three revisions before replacing any metadata-only collision. */
export function decodeCornerHotelCollision(value: unknown, descriptor = cornerHotelDescriptor) {
  const catalog = value as { format: string; version: number; assets: ModelAsset[] };
  check(catalog?.format === "avensky-corner-hotel-access-collision" && catalog.version === 1
    && Array.isArray(catalog.assets) && catalog.assets.length === 3, "invalid private collision catalog");
  const result = new Map<string, ModelAsset["colliders"]>();
  let vertices = 0, triangles = 0;
  for (const asset of catalog.assets) {
    const expected = descriptor.assets.find(entry => entry.id === asset.id);
    check(expected && !result.has(asset.id) && vector(asset.size)
      && asset.size.every((n, i) => Math.abs(n - expected.size[i]) < .0001)
      && asset.lods?.length === 1 && asset.lods[0].sha256 === expected.lods[0].sha256,
    "private collision revision mismatch");
    check(Array.isArray(asset.colliders) && asset.colliders.length > 0 && asset.colliders.length <= 512, "invalid collision shape count");
    for (const mesh of asset.colliders) {
      check(["floor", "walls", "roof"].includes(mesh.role) && Array.isArray(mesh.vertices) && mesh.vertices.length >= 3
        && Array.isArray(mesh.indices) && mesh.indices.length > 0, "invalid structural mesh");
      vertices += mesh.vertices.length; triangles += mesh.indices.length;
      check(vertices <= 200_000 && triangles <= 200_000, "collision geometry budget exceeded");
      check(mesh.vertices.every(v => vector(v) && v.every((n, i) => n >= expected.bounds.min[i] - 1 && n <= expected.bounds.max[i] + 1)),
        "collision vertex outside model bounds");
      check(mesh.indices.every(t => Array.isArray(t) && t.length === 3 && new Set(t).size === 3
        && t.every(i => Number.isInteger(i) && i >= 0 && i < mesh.vertices.length)), "invalid collision triangle");
    }
    result.set(asset.id, asset.colliders);
  }
  return result;
}
