// Full-detail GLB [longitudinal position, floor height] in metres.
// Positive Z is forward. One transverse bottle per cargo tray.
export const cargoFits: Readonly<Record<string, readonly [number, number]>> = {
  ae86: [-1.6438, 0.3378],
  camaro: [-1.9437, 0.6999],
  charger70: [-2.1327, -0.0281],
  skyline34: [-1.84, -0.0171],
  // Nine support samples and an unobstructed 500 × 190 mm footprint.
  // Staging survey 50997408312. The bus aisle stays clear.
  "stage-nissan-gt-r-black-edition": [-1.9158, 0.53692],
  "stage-garbage-truck": [-1.0702, 0.37111],
  "stage-heavy-truck-01": [-5.3083, 0.42312],
  "stage-heavy-truck-02": [-1.6336, 0.24883],
  "stage-heavy-truck-03": [-3.1112, 0.33767],
  "stage-medium-truck": [-3.8014, 0.97047],
  "stage-van": [-1.089, 0.55411],
  "stage-semi-truck-white-trailer": [-1.5184, 1.17797],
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
