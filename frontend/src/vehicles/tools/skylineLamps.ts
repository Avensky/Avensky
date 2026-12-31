// The original R34 bake followed open chrome surrounds, leaving the bulbs
// unlit. Fit luminous faces between the inserts and glass in source mm.
// Retain the separate fog lights and all rear chambers in the same draw.
export function fitSkylineLamps(mm: Int16Array, role: Uint8Array, index: Uint16Array) {
  const xyz = [...mm], codes = [...role], faces: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], r = role[a];
    if (r === 1 || ((r === 6 || r === 7) && mm[3 * a + 2] > 1800)) continue;
    faces.push(a, index[i + 1], index[i + 2]);
  }

  // Keep the running and brake surfaces beneath the corrected lens and
  // clear of the reflector bowl. Leave the high stop and amber centers fixed.
  for (let i = 0; i < codes.length; i++) {
    if (codes[i] === 4 && xyz[3 * i + 1] > 70 && Math.abs(xyz[3 * i]) > 380) xyz[3 * i + 2] -= 4;
  }

  for (const side of [1, -1]) {
    const amber = side > 0 ? 6 : 7;
    function fan(start: number) {
      for (let i = start + 2; i < codes.length; i++) {
        if (side > 0) faces.push(start, i - 1, i);
        else faces.push(start, i, i - 1);
      }
    }

    // The inboard high beam, outboard passing beam and corner indicator
    // follow the changing slope of the cover above their own reflector.
    for (const [x, y, z, radius, rake, code] of [
      [472, -42, 2099, 41, .33, 1],
      [604, -34, 2024, 44, .40, 1],
      [709, -25, 1972, 22, .65, amber],
    ]) {
      const start = codes.length;
      for (let i = 0; i < 24; i++) {
        const angle = i * Math.PI / 12;
        const dx = Math.round(radius * Math.cos(angle)), dy = Math.round(radius * Math.sin(angle));
        xyz.push(side * (x + dx), y + dy, Math.round(z - rake * dx - .30 * dy));
        codes.push(code);
      }
      fan(start);
    }

    // Each front fender also has an independent, unlit repeater lens.
    const start = codes.length;
    for (const [x, y, z] of [
      [839, 15, 840], [838, 19, 835], [837, 30, 835], [837, 34, 840],
      [837, 34, 880], [837, 30, 885], [838, 19, 885], [839, 15, 880],
    ]) {
      xyz.push(side * x, y, z);
      codes.push(amber);
    }
    fan(start);
  }
  return { mm: new Int16Array(xyz), role: new Uint8Array(codes), index: new Uint16Array(faces) };
}
