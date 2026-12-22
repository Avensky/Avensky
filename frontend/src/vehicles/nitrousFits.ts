// Full-detail GLB [longitudinal position, floor height] in metres.
// Positive Z is forward. One transverse bottle per cargo tray.
export const cargoFits: Readonly<Record<string, readonly [number, number]>> = {
  ae86: [-1.6438, 0.3378],
  camaro: [-1.9437, 0.6999],
  charger70: [-2.1327, -0.0281],
  skyline34: [-1.84, -0.0171],
  "stage-supra-1998": [-1.41, .489],
  supra: [-1.6442, 0.5437],
  landcruiser: [-2.1226, -0.1054],
  fortuner: [-2.0171, -0.2166],
  cx30: [-1.6246, -0.1563],
  interceptor: [-1.6, -.358],
  timecar: [1.475, -.31838],
  enforcer: [1.4, -.46503],
  sierra: [-2.0627, -0.2236],
};

// Stand above the Interceptor's sloped lower body panel below its rear deck.
export const interceptorRise = .18;

export function hasCargoFit(model: string) {
  return Object.hasOwn(cargoFits, model);
}

export function hasNitrousFit(model: string) {
  return model === "brz" || model === "mini" || hasCargoFit(model);
}

export function bottleInstalled(model: string, layout?: string, trunk?: string) {
  if (hasCargoFit(model)) return layout === "bottle";
  return (model === "brz" && trunk === "blue-bottle") ||
    ((model === "brz" || model === "mini") && (layout === "bottle" || layout === "pair"));
}
