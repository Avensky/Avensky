import { DEFAULT_GARAGE_LAYOUT, type GarageRoomLayout } from "./garageServiceLayout.ts";

// The drafting desk and lockers keep their existing sightlines. The tools face
// into the room from the service wall, with a small crew corner at the back.
const faceBay = -Math.PI / 2;

export const HARBOR_WORKSHOP_LAYOUT: GarageRoomLayout = {
  ...DEFAULT_GARAGE_LAYOUT,
  shelf: { x: 8.12, z: -2.02, yaw: faceBay },
  toolbox: { x: 8.02, z: 2.96, yaw: faceBay },
  jack: { x: 7.68, z: 1.94, yaw: 0 },
  crane: { x: 7.24, z: 5.58, yaw: faceBay },
  extras: {
    "shop-181-1": { x: 1.25, z: -5.71, yaw: 0 }, // Potted plant
    "shop-186-1": { x: 6.60, z: 2.55, yaw: -2.6 }, // Work light
    "shop-207-1": { x: 8.29, z: .62, yaw: faceBay }, // Tool board
    "shop-211-1": { x: 8.22, z: 6.64, yaw: faceBay }, // Fire extinguisher
    "shop-215-1": { x: .10, z: -5.58, yaw: 0 }, // Vending machine
    "shop-217-1": { x: 7.51, z: .26, yaw: faceBay }, // Workbench
    "shop-225-1": { x: -1.82, z: -5.68, yaw: 0 }, // Bench
  },
};
