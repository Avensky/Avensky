import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";
import manifest from "../../scripts/pending-fleet.json" with { type: "json" };

export const a91Id = "review-gr-supra-a91-cf";
export const a91Model = manifest.find(row => row.id === a91Id)!.url;
export const a91Portrait = `/textures/vehicles/portraits/${a91Id}.webp`;

// Swap the presentation as a unit. The established title, saved workshop
// appearance and network ID stay "supra", even for an owner with both titles.
export const grSupraInstalled = stagingAssetsEnabled &&
  assetAvailable(a91Model) && assetAvailable(a91Portrait);
