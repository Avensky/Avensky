// Keep the original red glass, turn signals and sealed beams. The old bake
// ends with a plate-sized rectangle drawn twice and omits the backup pair.
export function fitCharger70Rear(mm: Int16Array, role: Uint8Array, index: Uint16Array) {
  const plate = role.indexOf(10);
  if (plate < 0 || role.includes(11) || !role.subarray(plate).every(code => code === 10)) {
    return { mm, role, index };
  }
  const xyz = [...mm.subarray(0, 3 * plate)], codes = [...role.subarray(0, plate)];
  const faces = [...index.filter(i => i < plate)];
  function closeFan(center: number) {
    for (let i = center + 1; i < codes.length; i++) {
      faces.push(center, i, i + 1 === codes.length ? center + 1 : i + 1);
    }
  }

  // Single downward-facing lens under the bumper lip, in source mm.
  const bulb = codes.length;
  xyz.push(0, -9, -2604);
  codes.push(10);
  for (const [x, y, z] of [
    [-19, -6, -2610], [19, -6, -2610], [24, -8, -2606], [24, -8, -2601],
    [19, -7, -2597], [-19, -7, -2597], [-24, -8, -2601], [-24, -8, -2606],
  ]) {
    xyz.push(x, y, z);
    codes.push(10);
  }
  closeFan(bulb);

  // The custom body has a smooth lower valance. Fit the stock round lamps
  // to its measured pitch and outward sweep, clear of both bumper guards.
  for (const side of [-1, 1]) {
    const center = codes.length;
    xyz.push(side * 375, -170, -2535);
    codes.push(11);
    for (let i = 0; i < 24; i++) {
      const angle = i * Math.PI / 12;
      const dx = Math.round(42 * Math.cos(angle)), dy = Math.round(-37.5 * Math.sin(angle));
      xyz.push(side * 375 + dx, -170 + dy, Math.round(-2534 + .04 * side * dx - .51 * dy));
      codes.push(11);
    }
    closeFan(center);
  }
  return { mm: new Int16Array(xyz), role: new Uint8Array(codes), index: new Uint16Array(faces) };
}
