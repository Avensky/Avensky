import profiles from "../../../avenlab-server/src/assets/electra-glides.json" with { type: "json" };

export const sheriffElectra = "review-cars3-harley-davidson-flhtp-electra-glide-police-hp";
export const cityElectra = "review-cars3-harley-davidson-flhtp-electra-glide-police-la";
export const touringElectra = "review-electra-glide-touring";
export const electraRiders = {
  dorian: "/models/staging-driving/electra-glide-dorian.glb",
  vesper: "/models/staging-driving/electra-glide-vesper.glb",
};

export const isPoliceElectra = (id?: string | null) => id === sheriffElectra || id === cityElectra;
export const isElectraGlide = (id?: string | null) => isPoliceElectra(id) || id === touringElectra;

// Publish the garage pair only when both liveries and both occupied fits ship.
export function electraReleaseReady(hasAsset: (url: string) => boolean) {
  return profiles.filter(bike => isPoliceElectra(bike.id)).every(bike => hasAsset(bike.url)) && Object.values(electraRiders).every(hasAsset);
}

// Civilian touring and Law are independent; both require the shared rider fits.
export function touringElectraReady(hasAsset: (url: string) => boolean) {
  return hasAsset("/models/staging-driving/electra-glide-touring.glb") && Object.values(electraRiders).every(hasAsset);
}
