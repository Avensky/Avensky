// Full-detail GLB scene coordinates in metres, measured below the rear glass
// or inside the pickup bed. One transverse bottle per cargo tray.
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
  sierra: [-2.0627, -0.2236],
};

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
