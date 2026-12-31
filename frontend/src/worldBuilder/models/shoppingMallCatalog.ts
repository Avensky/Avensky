import metadata from "../../../../avenlab-server/src/assets/models/shopping-mall.json" with { type: "json" };
import type { ModelAsset } from "./modelCatalog.ts";
import type { Bounds, Vec3 } from "../roadKit/roadKitCore.ts";

export const SHOPPING_MALL_ID = "shopping-mall-galleria";
export const MALL_MAX_COLLISION_BYTES = 64 * 1024 * 1024;
const PREFIX = "/models/world/shopping-mall/";
const HASH = /^[a-f0-9]{64}$/;
export type MallObject = { url: string; sha256: string; size: number };
export type MallChunk = MallObject & { id: string; bounds: Bounds; role?: "shell" | "interior" };
export type MallAsset = ModelAsset & { chunks: MallChunk[]; textures: MallObject[] };
export type MallDescriptor = {
  format: "avensky-shopping-mall-catalog";
  version: 1;
  ready: boolean;
  collision: MallObject | null;
  assets: MallAsset[];
};

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error("Shopping mall: " + message);
}
function vector(value: unknown): value is Vec3 {
  return Array.isArray(value) && value.length === 3 && value.every(n => typeof n === "number" && Number.isFinite(n));
}
function bounds(value: Bounds) {
  return value && vector(value.min) && vector(value.max) && value.min.every((n, i) => n <= value.max[i]);
}
function object(value: MallObject, extension: string, max: number) {
  check(value && typeof value.url === "string" && value.url.startsWith(PREFIX)
    && /^[a-z0-9._-]+$/.test(value.url.slice(PREFIX.length)) && value.url.endsWith(extension), "invalid private object path");
  check(HASH.test(value.sha256) && Number.isSafeInteger(value.size) && value.size > 0 && value.size <= max,
    "invalid private object revision");
}

// Public metadata contains identities and bounds only. Vendor triangles remain in
// the hash-verified private .bin object shared by the editor and authoritative server.
export function readMallDescriptor(value: unknown): MallDescriptor {
  check(value && typeof value === "object", "missing descriptor");
  const descriptor = value as MallDescriptor;
  check(descriptor.format === "avensky-shopping-mall-catalog" && descriptor.version === 1
    && typeof descriptor.ready === "boolean" && Array.isArray(descriptor.assets), "invalid descriptor");
  if (!descriptor.assets.length) {
    check(!descriptor.ready && descriptor.collision === null, "empty catalog cannot be active");
    return descriptor;
  }
  check(descriptor.assets.length === 1 && descriptor.collision !== null, "expected one mall prefab");
  object(descriptor.collision, ".bin", MALL_MAX_COLLISION_BYTES);
  const asset = descriptor.assets[0];
  check(asset.id === SHOPPING_MALL_ID && vector(asset.size) && asset.size.every(n => n > 0 && n <= 512)
    && vector(asset.origin) && asset.origin.every(n => n === 0) && asset.source_scale === 1 && bounds(asset.bounds),
  "invalid canonical mall dimensions");
  check(!asset.colliders || asset.colliders.length === 0, "public descriptor must not contain vendor triangles");
  check(Array.isArray(asset.chunks) && asset.chunks.length > 0 && asset.chunks.length <= 128, "invalid visual chunks");
  const ids = new Set<string>(), urls = new Set<string>();
  for (const chunk of asset.chunks) {
    object(chunk, ".glb", 128 * 1024 * 1024);
    check(typeof chunk.id === "string" && /^[a-z0-9-]+$/.test(chunk.id) && !ids.has(chunk.id)
      && !urls.has(chunk.url) && bounds(chunk.bounds) && (chunk.role === undefined || chunk.role === "shell" || chunk.role === "interior"),
    "invalid visual chunk");
    ids.add(chunk.id); urls.add(chunk.url);
  }
  check(Array.isArray(asset.textures) && asset.textures.length <= 512, "invalid texture catalog");
  for (const texture of asset.textures) {
    object(texture, ".jpg", 16 * 1024 * 1024);
    check(texture.url === PREFIX + "texture-" + texture.sha256 + ".jpg" && !urls.has(texture.url), "invalid shared texture identity");
    urls.add(texture.url);
  }
  const shells = asset.chunks.filter(c => c.role === "shell"), mainShell = shells.find(c => c.id === "shell");
  check(shells.length >= 1 && shells.length <= 3 && mainShell && Array.isArray(asset.lods) && asset.lods.length === 1
    && asset.lods[0].lod === 0 && asset.lods[0].url === mainShell.url && asset.lods[0].sha256 === mainShell.sha256,
  "the mandatory shell must bind the prefab revision");
  return descriptor;
}

export const shoppingMallDescriptor = readMallDescriptor(metadata);
export const shoppingMallAssets: MallAsset[] = shoppingMallDescriptor.assets.map(asset => ({...asset, colliders: []}));

export function decodeMallCollision(value: unknown, descriptor: MallDescriptor): ModelAsset["colliders"] {
  check(value && typeof value === "object", "missing private collision");
  const catalog = value as {format: string; version: number; assets: ModelAsset[]};
  check(catalog.format === "avensky-shopping-mall-collision" && catalog.version === 1
    && Array.isArray(catalog.assets) && catalog.assets.length === 1 && descriptor.assets.length === 1,
  "invalid private collision catalog");
  const asset = catalog.assets[0], expected = descriptor.assets[0];
  check(asset.id === SHOPPING_MALL_ID && asset.id === expected.id && vector(asset.size)
    && asset.size.every((n, i) => Math.abs(n - expected.size[i]) < 0.0001)
    && asset.lods?.length === 1 && asset.lods[0].sha256 === expected.lods[0].sha256,
  "private collision revision mismatch");
  check(Array.isArray(asset.colliders) && asset.colliders.length > 0 && asset.colliders.length <= 512,
    "invalid collision shape count");
  let triangles = 0, vertices = 0;
  const roles = new Set<string>();
  for (const mesh of asset.colliders) {
    check(["floor", "walls", "roof"].includes(mesh.role) && Array.isArray(mesh.vertices) && mesh.vertices.length >= 3
      && Array.isArray(mesh.indices) && mesh.indices.length > 0, "invalid structural mesh");
    roles.add(mesh.role);
    vertices += mesh.vertices.length; triangles += mesh.indices.length;
    check(vertices <= 2_000_000 && triangles <= 2_000_000, "collision geometry budget exceeded");
    check(mesh.vertices.every(v => vector(v) && v.every((n, i) => n >= expected.bounds.min[i] - 1 && n <= expected.bounds.max[i] + 1)),
      "collision vertex outside mall bounds");
    check(mesh.indices.every(t => Array.isArray(t) && t.length === 3
      && t.every(i => Number.isInteger(i) && i >= 0 && i < mesh.vertices.length)
      && t[0] !== t[1] && t[0] !== t[2] && t[1] !== t[2]), "invalid collision triangle");
  }
  check(["floor", "walls", "roof"].every(role => roles.has(role)), "missing structural role");
  return asset.colliders;
}

export async function verifyMallBytes(bytes: ArrayBuffer, expected: MallObject) {
  check(bytes.byteLength === expected.size, "private object byte count mismatch");
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2, "0")).join("");
  check(digest === expected.sha256, "private object digest mismatch");
}

// Distances are measured in canonical mall metres, after undoing the placement's
// world transform. Rendering decisions never remove authoritative collision.
export function mallChunkDistanceSquared(point: readonly number[], box: Bounds) {
  return box.min.reduce((sum, min, i) => sum + Math.max(min - point[i], 0, point[i] - box.max[i]) ** 2, 0);
}
export function mallActiveChunks(chunks: readonly MallChunk[], point: readonly number[], distance: number, previous: ReadonlySet<string>) {
  return chunks.filter(chunk => chunk.role === "shell"
    || mallChunkDistanceSquared(point, chunk.bounds) <= (distance + (previous.has(chunk.id) ? 20 : 0)) ** 2).map(chunk => chunk.id);
}

export function mallTexturePath(url: string, textures: readonly MallObject[]) {
  const path = url.startsWith(PREFIX) ? url : PREFIX + url;
  check(textures.some(texture => texture.url === path), "unregistered external texture");
  return path;
}

export function usesShoppingMall(objects: readonly {model?: {asset: string}}[] | undefined) {
  return objects?.some(item => item.model?.asset === SHOPPING_MALL_ID) ?? false;
}
export function assertShoppingMallReady(objects: readonly {model?: {asset: string}}[], ready: boolean) {
  check(!usesShoppingMall(objects) || ready, "the mall is not ready to place or test yet");
}
