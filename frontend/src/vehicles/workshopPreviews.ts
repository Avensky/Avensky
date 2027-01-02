import offroad from "../../scripts/staging-offroad-previews.json" with { type: "json" };
import motorcycles from "../../scripts/staging-motorcycle-previews.json" with { type: "json" };
import patrol from "../../scripts/staging-patrol-previews.json" with { type: "json" };
import sports from "../../scripts/staging-sports-previews.json" with { type: "json" };
import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";
import { rosterPortraitPath } from "../game/preview/vehiclePortraitFrame.ts";
import { shelbyPreviews } from "./shelbyPreviews.ts";

// Preview-only models share the release and integrity checks. They grant no driving or law access.
export const viperPatrol = "review-viper-gts-patrol-2013";
export const chargerPatrol = "review-charger-patrol";
const gsxR = "review-suzuki-gsxr-750";
const hummerH1 = "review-hummer-h1";
const fordGT = "review-ford-gt-2005";
const previewIds = new Set([viperPatrol, chargerPatrol, gsxR, hummerH1, fordGT]);
export const workshopPreviews = [
  ...shelbyPreviews,
  ...[...patrol, ...motorcycles, ...offroad, ...sports].filter(row => previewIds.has(row.id) && stagingAssetsEnabled &&
    assetAvailable(row.url) && assetAvailable(rosterPortraitPath(row.id))),
];
