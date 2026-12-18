// Local X east, Z south. The four frontages face +Z on the existing 60 × 48 m lots.
// A rear building keeps its original collider. The new customer hall is independent.
export const dealerPlans = [
  { site: "convoy", name: "Brickworks", concept: "Tide · compact coupe", color: "#246f69",
    width: 25.210744, depth: 8, height: 7, rear: "tricities-bookstore", rearDepth: 13.224636,
    detail: "A glazed tuner gallery in front of the existing bookstore shell." },
  { site: "miramar", name: "Sky deck", concept: "Apex · prototype", color: "#c14432",
    width: 24, depth: 18, height: 10, rear: "", rearDepth: 0,
    detail: "A two-storey glass hall with a supported car terrace over the forecourt." },
  { site: "friars", name: "Glass arcade", concept: "Sol · grand tourer", color: "#896538",
    width: 24, depth: 20, height: 11, rear: "", rearDepth: 0,
    detail: "A ribbed glass vault and delivery lounge inspired by the mall entrance." },
  { site: "mile", name: "Expedition hall", concept: "Mesa · expedition SUV", color: "#49634c",
    width: 27.994958, depth: 8, height: 10, rear: "commercial-eco-commercial-02-4x2", rearDepth: 15.37278,
    detail: "A timber sun screen and sloping canopy on the Eco Commercial shell." },
];

export const serviceBay = { x: 14, z: -8, width: 18, depth: 20 };
export const displayPads = [
  { x: -16, z: -1, yaw: 78, y: .24 },
  { x: -18, z: 11, yaw: -12, y: .04 },
  { x: -13.5, z: 11, yaw: -12, y: .04 },
  { x: -9, z: 11, yaw: -12, y: .04 },
];
export const terrace = { x: -18, z: 5.25, width: 8, depth: 4.5, floor: 4.6 };

// Illustrative starting values for one parked demonstrator. Rates mirror
// service_authored_bays. No account, health, inventory or vehicle is mutated.
export function repairSample(elapsed: number) {
  const t = Number.isFinite(elapsed) ? Math.max(0, Math.min(8, elapsed)) : 0;
  return { health: Math.min(100, 40 + 10*t), condition: 52 + 6*t, cooling: 3*t, finished: t >= 8 };
}
