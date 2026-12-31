import profiles from "../../../avenlab-server/src/assets/electra-glides.json" with { type: "json" };

export const sheriffElectra = "review-cars3-harley-davidson-flhtp-electra-glide-police-hp";
export const cityElectra = "review-cars3-harley-davidson-flhtp-electra-glide-police-la";
export const electraRiders = {
  dorian: "/models/staging-driving/electra-glide-dorian.glb",
  vesper: "/models/staging-driving/electra-glide-vesper.glb",
};

export const isElectraGlide = (id?: string | null) => id === sheriffElectra || id === cityElectra;

// Publish the garage pair only when both liveries and both occupied fits ship.
export function electraReleaseReady(hasAsset: (url: string) => boolean) {
  return profiles.every(bike => hasAsset(bike.url)) && Object.values(electraRiders).every(hasAsset);
}
