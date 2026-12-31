import { DEFAULT_GARAGE_LAYOUT, type GarageRoomLayout } from "./garageServiceLayout.ts";

// Keep the drafting desk and locker sightlines. The right wall carries the
// main bench and trolley, with the spare wheels and cabinet against the back.
const faceBay = -Math.PI / 2;

export const HARBOR_WORKSHOP_LAYOUT: GarageRoomLayout = {
  ...DEFAULT_GARAGE_LAYOUT,
  shelf: { x: 8.18, z: -1.45, yaw: faceBay },
  toolbox: { x: 8, z: 1.66, yaw: faceBay },
  jack: { x: 7.64, z: 4.01, yaw: 0 },
  crane: { x: 7.24, z: 5.58, yaw: faceBay },
  extras: {
    "shop-186-1": { x: 6.60, z: 2.55, yaw: -2.6 }, // Work light
    "shop-211-1": { x: -4.99, z: 6.70, yaw: 0 }, // Fire extinguisher
    "shop-1102-1": { x: -1.95, z: -5.76, yaw: 0 }, // Five-tier shelving
    "shop-1105-1": { x: -5.92, z: 4.78, yaw: -faceBay }, // Worn workbench
    "shop-1107-1": { x: 8.06, z: .15, yaw: faceBay }, // Workbench with tools
    "shop-1111-1": { x: 8.16, z: 2.87, yaw: faceBay }, // Complete wheel
    "shop-1111-2": { x: .22, z: -5.86, yaw: .08 }, // Complete wheel at the back wall
    "shop-1112-1": { x: -.73, z: -5.89, yaw: -.1 }, // Rusty rim
    "shop-1113-1": { x: 1.69, z: -5.59, yaw: 0 }, // Spare tire
    "shop-1125-1": { x: 8.20, z: 4.52, yaw: -.4 }, // Jack stand
  },
};

export const HARBOR_WORKSHOP_LIFTS_LAYOUT: GarageRoomLayout = {
  ...HARBOR_WORKSHOP_LAYOUT,
  extras: {
    ...HARBOR_WORKSHOP_LAYOUT.extras,
    "shop-1113-1": { x: 2.10, z: -5.62, yaw: 0 }, // Spare tire beside the rear lift
    "shop-1201-1": { x: .25, z: -3.10, yaw: 0 }, // AE86 on the rear lift
    "shop-1202-1": { x: 4.55, z: -.70, yaw: 0 }, // Camaro behind the clear shutter approach
  },
};
