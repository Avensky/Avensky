/** CityBus01, source metres above the road, +Z forward. This layout belongs
 * inside the same origin offset as the shell, including on a pitched bus. */
type Point = [number, number, number];
export type BusSpot = {
  /** The seat cushion centre, or the floor between the rider's feet. */
  position: Point;
  eye: Point;
  floor: number;
  standing: boolean;
  /** Palm contact positions relative to the cushion / floor centre. */
  left: Point;
  right: Point;
};
export type BusRider = { id: string; index: number; standing: boolean };
const floor = .344, cushion = .796;
const aisle = .055;
const rows = [1.695, .90, .08, -.736, -1.544];

function seated(x: number, z: number): BusSpot {
  return { position: [x, cushion, z], eye: [x, cushion + .79, z + .095], floor, standing: false,
    left: [.095, .195, .265], right: [-.095, .195, .265] };
}

export const busDriverSpot: BusSpot = {
  position: [.821, 1.098, 4.04], eye: [.821, 1.888, 4.135], floor: .607, standing: false,
  left: [.264, .269, .372], right: [-.264, .269, .372],
};

// Keep the high-visibility seats and a unique section of aisle reserved for
// each network slot. Occupancy and pose changes never reseat another player.
const seats = [
  seated(-.925, rows[0]), seated(1.033, rows[1]), seated(-.433, rows[1]),
  seated(-.925, rows[2]), seated(.542, rows[3]), seated(.542, rows[4]),
];
export const standingSpots: BusSpot[] = [1.92, 1.43, .94, .45, -.04, -.53].map(z => ({
  position: [aisle, floor, z], eye: [aisle, floor + 1.64, z + .095], floor, standing: true,
  left: [.19, .89, .11], right: [-.42, 1.645, .23],
}));

export function busSpot(index: number, standing: boolean): BusSpot {
  return (standing ? standingSpots : seats)[index];
}

// Palm practice reaches seven passengers. Use the remaining window seats
// first, then the inner seats across the aisle from the player windows.
// Slots 0 and 3 need the adjacent cushion clear to step out to the aisle.
export const practiceSpots = [
  seated(1.033, rows[0]), seated(-.925, rows[1]), seated(1.033, rows[4]),
  seated(1.033, rows[2]), seated(1.033, rows[3]), seated(.542, rows[0]), seated(.542, rows[2]),
];

export function practiceSeats(count: number) {
  return practiceSpots.slice(0, Math.max(0, count));
}
