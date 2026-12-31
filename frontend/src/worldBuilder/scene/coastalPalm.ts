import { BufferGeometry, Color, Float32BufferAttribute } from "three";

type Point = [number, number, number];

/** Both levels share the trunk bend, crown height, phyllotaxis and drooping frond tips. */
export function coastalPalm(coarse: boolean) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], flex: number[] = [];
  const paint = new Color();
  function vertex(p: Point, tint: string, bend = 0) {
    paint.set(tint);
    flex.push(bend);
    colors.push(paint.r, paint.g, paint.b);
    positions.push(...p);
    return positions.length / 3 - 1;
  }
  const trunkSides = coarse ? 6 : 9, bands = coarse ? 8 : 26;
  for (let k = 0; k <= bands; k++) {
    const t = k / bands, radius = .034 + .027 * (1 - t) ** 3 + .006 * (k % 2) + .017 * t ** 12;
    for (let i = 0; i < trunkSides; i++) {
      const a = 2 * Math.PI * i / trunkSides;
      vertex([.051 * t * t + radius * Math.cos(a), .835 * t, radius * Math.sin(a)],
        k % 2 ? "#a38a67" : "#826e53");
      if (k) {
        const j = k * trunkSides + i, q = k * trunkSides + (i + 1) % trunkSides;
        indices.push(j - trunkSides, j, q, j - trunkSides, q, q - trunkSides);
      }
    }
  }
  const greens = ["#547c43", "#608848", "#83a458", "#739a50", "#4d7848"];
  // Older pinnae sweep down at the outside; successive fronds open higher
  // around the central spear. Both LODs retain the same four-tier silhouette.
  for (let f = 0; f < 26; f++) {
    const a = f * Math.PI * (3 - Math.sqrt(5)), c = Math.cos(a), s = Math.sin(a);
    const tier = f % 4, length = .43 - tier * .058, bend = .176 - tier * .078;
    function leaf(t: number, lateral: number, drop = 0): Point {
      return [.051 + c * length * t - s * lateral,
        .835 + Math.sin(t * Math.PI) * (.078 + tier * .011) - t * t * bend + (tier === 3 ? t * .035 : 0) - drop,
        s * length * t + c * lateral];
    }
    const steps = coarse ? 5 : 13, color = greens[f % greens.length];
    let left = -1, right = -1;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, span = (.009 + .105 * Math.sin(Math.PI * t) ** .72) * (1 - .135 * tier);
      const axis = coarse ? span * .85 : .0052;
      const lo = vertex(leaf(t, -axis), color, t*t), hi = vertex(leaf(t, axis), color, t*t);
      if (j) indices.push(left, right, lo, right, hi, lo);
      left = lo; right = hi;
      if (!coarse && j > 0 && j < steps) {
        for (const side of [-1,1]) {
          const tip = vertex(leaf(Math.min(1, t + .14), side * span, span * .46), color, t*t+.13);
          const fold = vertex(leaf(t + .014, side * span * .59, span * .10),
            greens[(f + 1) % greens.length], t*t+.06);
          const heel = vertex(leaf(t - .058, 0), color, t*t);
          if (side < 0) indices.push(lo, tip, fold, lo, fold, heel);
          else indices.push(hi, fold, tip, hi, heel, fold);
        }
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("leafFlex", new Float32BufferAttribute(flex, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
