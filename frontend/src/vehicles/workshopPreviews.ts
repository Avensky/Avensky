import municipal from "../../scripts/staging-municipal-previews.json" with { type: "json" };
import { municipalPreview } from "./municipalPreview.ts";
import offroad from "../../scripts/staging-offroad-previews.json" with { type: "json" };
import motorcycles from "../../scripts/staging-motorcycle-previews.json" with { type: "json" };
import patrol from "../../scripts/staging-patrol-previews.json" with { type: "json" };
import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";
import { rosterPortraitPath } from "../game/preview/vehiclePortraitFrame.ts";
import { shelbyPreviews } from "./shelbyPreviews.ts";

// Preview-only models share the release and integrity checks. They grant no driving or law access.
export const viperPatrol = "review-viper-gts-patrol-2013";
export const chargerPatrol = "review-charger-patrol";
const gsxR = "review-suzuki-gsxr-750";
const hummerH1 = "review-hummer-h1";
const previewIds = new Set([viperPatrol, chargerPatrol, gsxR, hummerH1]);
export const workshopPreviews = [
  ...shelbyPreviews,
  ...[...patrol, ...motorcycles, ...offroad, ...municipal].filter(row => (previewIds.has(row.id) || municipalPreview(row.id)) && stagingAssetsEnabled &&
    assetAvailable(row.url) && assetAvailable(rosterPortraitPath(row.id))),
];
