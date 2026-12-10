import { groundHeight, type Ground } from "./corridor.ts";

type Reading = { offsetM: number; ground: Ground };

/** Outward offsets from one pavement edge. Optional undisturbed
 * reading beyond the section sets the outgoing slope (otherwise level).
 * Quantities refer to the sampled linear cross-section, in square metres.
 * A wall recommendation blocks sculpting until a separate wall is designed.
 */
export function shoulderSection(centerY: number, signedHalfWidth: number, bankDeg: number,
    readings: readonly Reading[], maxSlope: number, beyond?: Reading) {
  if (![centerY, signedHalfWidth, bankDeg, maxSlope].every(Number.isFinite) ||
      !signedHalfWidth || Math.abs(bankDeg) > 6 || maxSlope <= 0 ||
      readings.length < 2 || readings[0].offsetM !== 0)
    throw Error("Invalid shoulder controls");
  const heights = readings.map(({offsetM, ground}, i) => {
    if (!Number.isFinite(offsetM) || (i && offsetM <= readings[i-1].offsetM))
      throw Error("Offsets must increase outward");
    return groundHeight(ground);
  });
  if (heights.some(y => y === null)) return { kind: "unsurveyed" } as const;
  const width = readings.at(-1)!.offsetM, outerY = heights.at(-1)!;
  let outgoing = 0;
  if (beyond) {
    if (!Number.isFinite(beyond.offsetM) || beyond.offsetM <= width)
      throw Error("Expected a reading beyond the tie-in");
    const y = groundHeight(beyond.ground);
    if (y === null) return { kind: "unsurveyed" } as const;
    outgoing = (y - outerY) / (beyond.offsetM - width);
    if (Math.abs(outgoing) > maxSlope + 1e-9)
      return { kind: "revise-tie-in", outgoing } as const;
  }
  const crossfall = Math.tan(bankDeg * Math.PI / 180);
  const edgeY = centerY + signedHalfWidth * crossfall;
  const initial = Math.sign(signedHalfWidth) * crossfall;
  // Hermite polynomial in normalized distance. Check the derivative's
  // interior extremum even if only the two endpoints were surveyed.
  const a = 2*(edgeY-outerY) + width*(initial + outgoing);
  const b = 3*(outerY-edgeY) - width*(2*initial + outgoing);
  const peak = -b / (3*a);
  const maxGrade = Math.max(Math.abs(initial), Math.abs(outgoing), peak > 0 && peak < 1
    ? Math.abs(initial + (3*a*peak + 2*b)*peak/width) : 0);
  if (maxGrade > maxSlope + 1e-9) {
    if (Math.abs(initial) > maxSlope) return { kind: "revise-bank", maxGrade } as const;
    // Reserve the full shoulder. Ease its slope to zero at the outer
    // boundary (linear roll-off), then measure the remaining vertical face.
    const benchY = edgeY + width * initial / 2;
    if (Math.abs(outerY - benchY) < 1e-9)
      return { kind: "revise-tie-in", outgoing } as const;
    return { kind: "wall-review", side: outerY > benchY ? "cut" : "fill",
      edgeY, outerY, maxGrade, wall: {
        offsetM: width, bottomY: Math.min(benchY, outerY), topY: Math.max(benchY, outerY),
      } } as const;
  }

  let cutM2 = 0, fillM2 = 0, previous = 0;
  const section = readings.map(({offsetM, ground}, i) => {
    const t = offsetM / width;
    const designY = t === 1 ? outerY : edgeY + t*(width*initial + t*(b + t*a));
    const delta = designY - heights[i]!;
    if (i) {
      const dx = offsetM - readings[i-1].offsetM;
      // Split cut and fill at the zero crossing instead of cancelling them.
      if (previous * delta < 0) {
        const factor = dx / (2*Math.abs(delta - previous));
        fillM2 += Math.max(delta, previous)**2 * factor;
        cutM2 += Math.min(delta, previous)**2 * factor;
      } else {
        const area = dx * (previous + delta) / 2;
        fillM2 += Math.max(0, area);
        cutM2 += Math.max(0, -area);
      }
    }
    previous = delta;
    return { offsetM, ground, designY };
  });
  return { kind: "blend", section, cutM2, fillM2, maxGrade, outgoing, beyond } as const;
}
