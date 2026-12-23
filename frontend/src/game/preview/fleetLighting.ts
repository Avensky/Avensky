// Calibrated against the fixed garage view. Preserve the owner's window
// tone, authored upholstery and the inspection lights for individual parts.
const cabins = new Map<string, number>([
  ["review-wrangler-adventure-rubicon", .68],
  ["review-wrangler-rubicon-4xe-2024", 4.4],
  ["review-wrangler-unlimited-rubicon-2013", 3.4],
  ["review-tacoma-trd-pro-2024", 4.2],
  ["review-trueno-ae86-1985", 3.2],
  ["review-granvia-hybrid", 3.6],
  ["review-fortuner-sigma4", 3.5],
  ["review-gr-supra-a91-cf", 3.1],
  ["review-gr-supra-lb-silhouette", 3.1],
  ["review-gr86-zn8-pandem-v1", 3.1],
  ["review-supra-jza80-varis", 3.1],
  ["review-bmw-m3-e46-m2-motoring", 3.1],
  ["review-sprinter-2006", 3.5],
]);

export function cabinPower(id: string) {
  return cabins.get(id) ?? 1.7;
}

const bright = new Set(["review-land-cruiser-lc300-vxr", "review-tacoma-baja",
  "review-sierra-2500-hd-double-cab"]);
const dark = new Set(["review-model-3-standard-source", "review-wrangler-rubicon-4xe-2024"]);

export function wheelExposure(id: string) {
  if (bright.has(id)) return "bright";
  if (dark.has(id)) return "dark";
  return "standard";
}

// Outer limits as a fraction of tire radius, including the blend margin.
// The Baja has a deeper sidewall than the large-diameter street alloys.
export function rimExtent(id: string) {
  if (id === "review-tacoma-baja") return .66;
  return bright.has(id) ? .80 : .64;
}
