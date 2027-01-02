import models from "../../scripts/staging-shelby-previews.json" with { type: "json" };
import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";
import { rosterPortraitPath } from "../game/preview/vehiclePortraitFrame.ts";

// These workshop previews register no chassis, job or entitlement.
export const shelbyStock = "review-shelby-gt500-2013";
export const shelbyPatrol = "review-shelby-gt500-patrol-2013";
export const shelbyEleanor = "review-shelby-gt500-eleanor-1967";
export const shelbyPreviews = stagingAssetsEnabled ? models.filter(row =>
  (row.id === shelbyStock || row.id === shelbyPatrol || row.id === shelbyEleanor) &&
  assetAvailable(row.url) && assetAvailable(rosterPortraitPath(row.id))
) : [];
