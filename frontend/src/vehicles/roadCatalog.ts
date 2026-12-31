import { miataBasePreview } from "./miataBase.ts";
import manifest from "../../scripts/pending-fleet.json" with {type:"json"};

// Display metadata only. The approved manifest, asset URLs and server IDs
// remain identical for installed cars and local garage previews.
const models: Record<string,string> = {
  "review-civic-ek9-spoon": "Marisma R",
  "review-gr-supra-lb-silhouette": "Solana Apex",
  "review-trueno-ae86-project-d": "Mesa 86",
  "review-camry-stock-car-nascar-2015": "Mission 500",
  "review-bmw-m3-e46-gtr-2005": "Palomar R",
  "review-supra-jza80-bomex": "Solana GT",
  "review-supra-jza80-versus": "Solana GT-S",
  "review-corvette-stingray-harlows": "Torrey V8",
};
export const roadCatalog = [...manifest.map(row => {
  const model = models[row.id];
  // Keep the make for catalog filters and portrait selection.
  return model ? { ...row, make: "Avensky", label: model } : row;
}), miataBasePreview()];
