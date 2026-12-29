// Approximate district centres in the admitted Logan frame. Keep the
// observed pavement separate from the suggested order of the landmarks.
// A scanline contains no lane direction, elevation or junction connectivity.
export const loopDistricts = [
  { x: 2964, z: 1644, name: "Barrio Logan", dx: 25, dy: -5 },
  { x: 5500, z: 7205, name: "I-5 South", reverse: "I-5 North", dx: 22, dy: 0 },
  { x: 5650, z: 14645, name: "Palm Ave West", reverse: "Palm Ave East", dx: 23, dy: -6 },
  { x: 4040, z: 14645, name: "Imperial Beach", dx: -22, dy: 4 },
  { x: 2540, z: 10490, name: "Coronado Cays", dx: -22, dy: 6 },
  { x: 1590, z: 8000, name: "Silver Strand", dx: -22, dy: -6 },
  { x: -850, z: 2250, name: "Orange / Fourth", reverse: "Pomona / Third", dx: -22, dy: 0 },
  { x: 1006, z: 2775, name: "Coronado Bridge", dx: 0, dy: 24 },
];

