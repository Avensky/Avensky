import propOnly from "../../../avenlab-server/src/assets/prop-only-road.json" with {type:"json"};
import manifest from "../../scripts/pending-fleet.json" with {type:"json"};

// Display metadata only. The approved manifest, asset URLs and server IDs
// remain identical for installed cars and local garage previews.
const models: Record<string,string> = {
  "review-trueno-ae86-project-d": "Mesa 86",
  "review-camry-stock-car-nascar-2015": "Mission 500",
  "review-bmw-m3-e46-gtr-2005": "Palomar R",
  "review-supra-jza80-bomex": "Solana GT",
  "review-supra-jza80-versus": "Solana GT-S",
  "review-corvette-stingray-harlows": "Torrey V8",
};
// Do not compact portrait IDs. The atlas still uses the original source order.
export const roadCatalog = manifest.filter(row => !propOnly.includes(row.id)).map(row => {
  const model = models[row.id];
  return model ? {...row, make:"Avensky", label:"Avensky " + model} : row;
});
