export const ASSET_ROUTE = "/__staging-assets";

// The installed staging gateway already serves byte ranges for binary assets.
export const radioAssetPath = (file: string) => `/models/radio/${file}.bin`;

const assetExtension = /\.(?:glb|png|jpe?g|webp|avif|ktx2|bin)$/i;

export function isStreamedAsset(path: string) {
  return /^\/(?:models|textures)\//.test(path) && assetExtension.test(path);
}

export function isAssetPath(path: string) {
  return isStreamedAsset(path) && path.split("/").slice(1).every(part =>
    part !== "." && part !== ".." && !/[\\%?#]/.test(part) && !Array.from(part).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127) && part.length > 0,
  );
}

type AssetRelease = { id: string; paths: Record<string, unknown> };

/** Check optional model candidates before mounting a loader. */
export function hasAssetUrl(url: string, release: AssetRelease | null): boolean {
  if (!release) return true;
  const path = url.split(/[?#]/, 1)[0];
  return !isStreamedAsset(path) || (isAssetPath(path) && Object.hasOwn(release.paths, path));
}

export function resolveAssetUrl(
  url: string,
  release: AssetRelease | null,
): string {
  if (!release) return url;
  const path = url.split(/[?#]/, 1)[0];
  if (!isStreamedAsset(path)) return url;
  if (!hasAssetUrl(path, release)) {
    throw new Error(`Staging asset is missing from release ${release.id}: ${path}`);
  }
  // The release ID already versions caches. Discard legacy per-model query stamps.
  return ASSET_ROUTE + "/" + release.id + path.split("/").map(encodeURIComponent).join("/");
}

// The page and portrait worker both embed the staging index. Store each
// directory once, then restore exact lookup keys without widening access.
export type PackedAssetRelease = { id: string; directories: Record<string, string[]> };

export function packAssetPaths(id: string, paths: string[]): PackedAssetRelease {
  const directories: Record<string, string[]> = Object.create(null);
  for (const path of paths) {
    const offset = path.lastIndexOf("/") + 1;
    (directories[path.slice(0, offset)] ??= []).push(path.slice(offset));
  }
  return { id, directories };
}

export function unpackAssetPaths(release: PackedAssetRelease | AssetRelease | null): AssetRelease | null {
  if (!release || "paths" in release) return release;
  const paths: Record<string, true> = Object.create(null);
  for (const [directory, names] of Object.entries(release.directories)) {
    for (const name of names) paths[directory + name] = true;
  }
  return { id: release.id, paths };
}
