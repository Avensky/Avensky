import patrol from "../../scripts/staging-patrol-previews.json" with { type: "json" };
import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";
import { rosterPortraitPath } from "../game/preview/vehiclePortraitFrame.ts";
import { shelbyPreviews } from "./shelbyPreviews.ts";

// Preview-only models share the release and integrity checks. They grant no driving or law access.
export const viperPatrol = "review-viper-gts-patrol-2013";
export const chargerPatrol = "review-charger-patrol";
export const workshopPreviews = [
  ...shelbyPreviews,
  ...patrol.filter(row => (row.id === viperPatrol || row.id === chargerPatrol) && stagingAssetsEnabled &&
    assetAvailable(row.url) && assetAvailable(rosterPortraitPath(row.id))),
];
