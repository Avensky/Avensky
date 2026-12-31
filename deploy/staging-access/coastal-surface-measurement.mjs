// Test-side measurement only. The authored road mesh has a recorded 0.186 mm
// quantization seam. Native wheel grounding and all height checks still apply.
const radius = .00025, heightTolerance = .0001;
const directions = [[1, 0], [0, 1], [Math.SQRT1_2, Math.SQRT1_2], [Math.SQRT1_2, -Math.SQRT1_2]];

/** Prefer the exact triangle query. A miss may only interpolate between two
 * opposing, nearby points on the same measured surface at consistent heights.
 * One-sided edge support and gaps wider than the 0.5 mm probe diameter fail. */
export function measureCoastalSupport(supportAt, x, z) {
  const exact = supportAt(x, z);
  const measurement = { point: [x, z], support: exact, probes: [] };
  if (exact) return measurement;
  for (const [dx, dz] of directions) {
    const pair = [-1, 1].map(sign => {
      const point = [x + sign * dx * radius, z + sign * dz * radius];
      return { point, support: supportAt(...point) };
    });
    measurement.probes.push(...pair);
    const [a, b] = pair.map(probe => probe.support);
    if (!a || !b || !a.objectId || !a.surfaceId || a.objectId !== b.objectId || a.surfaceId !== b.surfaceId
      || !Number.isFinite(a.y) || !Number.isFinite(b.y) || Math.abs(a.y - b.y) > heightTolerance) continue;
    measurement.support = { ...a, y: (a.y + b.y) / 2 };
    return measurement;
  }
  return measurement;
}
