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
    const t = k / bands, radius = .034 + .027 * (1 - t) ** 3 + .006 * (k % 2);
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
  const greens = ["#467a3d", "#517e40", "#5f8843", "#74984e", "#4d7341"];
  for (let f = 0; f < 19; f++) {
    const a = f * Math.PI * (3 - Math.sqrt(5)), c = Math.cos(a), s = Math.sin(a);
    const tier = f % 3, length = .43 - tier * .08, bend = .21 - tier * .077;
    function leaf(t: number, lateral: number, drop = 0): Point {
      return [.051 + c * length * t - s * lateral,
        .835 + Math.sin(t * Math.PI) * (.085 + tier * .022) - t * t * bend - drop,
        s * length * t + c * lateral];
    }
    const steps = coarse ? 5 : 12, color = greens[f % greens.length];
    let left = -1, right = -1;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, span = (.012 + .067 * Math.sin(Math.PI * t) ** .65) * (1 - .2 * tier);
      const axis = coarse ? span : .0048;
      const lo = vertex(leaf(t, -axis), color, t*t), hi = vertex(leaf(t, axis), color, t*t);
      if (j) indices.push(left, right, lo, right, hi, lo);
      left = lo; right = hi;
      if (!coarse && j > 0 && j < steps) {
        for (const side of [-1,1]) {
          const outer = vertex(leaf(Math.min(1, t + .139), side * span, span * .36), color, t*t+.13);
          const heel = vertex(leaf(t - .042, 0), greens[(f + 1) % greens.length], t*t);
          indices.push(side < 0 ? lo : hi, outer, heel);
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
