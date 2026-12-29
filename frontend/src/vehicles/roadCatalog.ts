import propOnly from "../../../avenlab-server/src/assets/prop-only-road.json" with {type:"json"};
import manifest from "../../scripts/pending-fleet.json" with {type:"json"};

// Display metadata only. The approved manifest, asset URLs and server IDs
// remain identical for installed cars and local garage previews.
const models: Record<string,string> = {
  "review-corvette-grand-sport-1962": "Torrey 62",
  "review-trueno-ae86-1985": "Mesa 85",
  "review-wrangler-unlimited-rubicon-2013": "Borrego Expedition",
  "review-bmw-m3-e46-m2-motoring": "Palomar S",
  "review-corvette-stingray-c8-2019": "Torrey GT",
  "review-trueno-ae86-pandem-v1": "Mesa 86 Wide",
  "review-supra-jza80-varis": "Solana RS",
  "review-gr-supra-lb-silhouette": "Solana Silhouette",
  "review-gr86-zn8-pandem-v1": "Mesa Apex",
  "review-gr-supra-a91-cf": "Solana Carbon",
  "review-camry-xv70-hybrid": "Mission Hybrid",
  "review-gr86-zn8-xeno-rz": "Mesa Circuit",
  "review-granvia-hybrid": "Harbor Touring",
  "review-gr86-zn8-xeno-wide": "Mesa Circuit Wide",
  "review-land-cruiser-lc300-vxr": "Laguna V8",
  "review-fortuner-sigma4": "Laguna Trail",
  "review-kawasaki-ninja-cyberpunk": "Comet Neon",
  "review-sierra-2500-hd-double-cab": "Palisade HD",
  "review-civic-ek9-spoon": "Grove Type S",
  "review-wrangler-adventure-rubicon": "Borrego Adventure",
  "review-wrangler-rubicon-4xe-2024": "Borrego Hybrid",
  "review-wrangler-sport-s-1941-2025": "Borrego 41",
  "review-kawasaki-ninja-zx-6r": "Comet 600",
  "review-miata-mx5-mx5": "Sunset Roadster",
  "review-sprinter-2006": "Bayside Cargo",
  "review-wrx-sti-sti": "Cuyamaca R",
  "review-model-3-realistic-graphics": "Ion Touring",
  "review-model-3-standard-source": "Ion S",
  "review-tacoma-baja": "Baja Trophy",
  "review-tacoma-trd-pro-2024": "Otay Trail",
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
  const aliases = row.make+" "+row.label+(row.id==="review-wrx-sti-sti"?" rally":"");
  return {...row,aliases,make:"Avensky",label:"Avensky "+(model??"Road prototype")};
});
