export const CITY_DRIVING_TAKES = [
  { id: "drive-check-left", name: "Left shoulder check", duration: 3.2 },
  { id: "drive-check-right", name: "Right shoulder check", duration: 3.2 },
  { id: "drive-passenger", name: "Greet the passenger", duration: 3.65 },
  { id: "drive-yield", name: "Wave a pedestrian through", duration: 4.5 },
  { id: "drive-hill-start", name: "Hill start", duration: 5.2 },
  { id: "drive-stop", name: "Stop and check the intersection", duration: 5.5 },
] as const;
const cityIds = new Set<string>(CITY_DRIVING_TAKES.map(take => take.id));
export const needsDrivingSet = (id: string) => id === "drive-race-start" || cityIds.has(id);

export const COCKPIT_TAKES = [
  { id: "068", name: "Take the wheel", duration: 4.25 },
  { id: "069", name: "Roll out and brake", duration: 6.5 },
  { id: "070", name: "Reverse park", duration: 6.2 },
  { id: "076", name: "Smooth overtake", duration: 5.8 },
  { id: "077", name: "Race face", duration: 5.1 },
  { id: "086", name: "Check the mirrors", duration: 3.8 },
  { id: "101", name: "Window wave", duration: 5.7 },
  { id: "102", name: "Driver thumbs-up", duration: 5.6 },
  { id: "drive-handbrake", name: "Parking brake", duration: 4.4 },
  { id: "drive-shift-up", name: "Shift up", duration: 4.0 },
  { id: "drive-shift-down", name: "Shift down", duration: 4.0 },
  { id: "drive-clutch", name: "Clutch and shift", duration: 4.6 },
  { id: "drive-brake", name: "Press the brake", duration: 3.4 },
  { id: "drive-gas", name: "Floor the gas", duration: 3.4 },
  { id: "drive-race-start", name: "Race start · Stare-down, throttle and brake", duration: 7.8 },
  { id: "drive-drift", name: "Shift, handbrake and throttle", duration: 6.4 },
  { id: "drive-honk", name: "Honk", duration: 3.8 },
  { id: "drive-ignition", name: "Turn ignition key", duration: 4.2 },
  { id: "drive-signals", name: "Signal before pulling out", duration: 4.2 },
  { id: "drive-wipers", name: "Switch on the wipers", duration: 4.0 },
  { id: "drive-cruise", name: "Set cruise control", duration: 4.0 },
  ...CITY_DRIVING_TAKES,
  { id: "199", name: "Steering test · Left", duration: 3.65 },
  { id: "200", name: "Steering test · Right", duration: 3.65 },
] as const;
export type CockpitTake = typeof COCKPIT_TAKES[number];

export function cockpitTakesForWheel(hasSteering: boolean, hasDrivingSet: boolean) {
  return COCKPIT_TAKES.filter(({ id }) =>
    (hasSteering || (id !== "199" && id !== "200")) && (hasDrivingSet || !needsDrivingSet(id)));
}
