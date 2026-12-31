import { hasAssetUrl, resolveAssetUrl, unpackAssetPaths } from "./assetPaths.ts";

declare const __STAGING_ASSET_RELEASE__: Parameters<typeof unpackAssetPaths>[0];
const release = unpackAssetPaths(typeof __STAGING_ASSET_RELEASE__ === "undefined" ? null : __STAGING_ASSET_RELEASE__);

export const assetUrl = (url: string) => resolveAssetUrl(url, release);
export const assetAvailable = (url: string) => hasAssetUrl(url, release);
export const stagingAssetsEnabled = release !== null;
export const assetReleaseId = release?.id;
