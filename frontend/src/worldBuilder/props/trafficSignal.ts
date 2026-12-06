// Opposing heads share an approach. Each 28 s turn ends with amber and
// a two-second all-red clearance before the perpendicular approach opens.
export function signalApproach(yawDegrees: number): 0 | 1 {
  return Math.abs(Math.floor(yawDegrees / 90 + .5) % 2) as 0 | 1;
}
export function signalIndication(approach: 0 | 1, seconds: number): "red" | "amber" | "green" {
  const turn = 28;
  const cycle = turn * 2;
  const elapsed = ((seconds + approach * turn) % cycle + cycle) % cycle;
  if (elapsed < 22) return "green";
  if (elapsed < turn - 2) return "amber";
  return "red";
}

// Centers measured on the normalized Downtown_SignalHead. Its lanterns
// open towards local −X, below the original visors and clear of the reflectors.
export const signalLenses = [
  { indication: "red", y: .775, color: "#ff3025" },
  { indication: "amber", y: .514, color: "#ffb52b" },
  { indication: "green", y: .253, color: "#39ed89" },
] as const;
