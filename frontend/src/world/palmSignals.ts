import { BufferGeometry, Float32BufferAttribute } from "three";
import { rampStripe } from "./palmFreeDrive.ts";

type Point = [number, number, number];
const white = 3, concrete = 7, steel = 8, housing = 15, amber = 16, green = 18, lens = 20;

// The crossing sits on the southbound approach before the two westbound
// turns. Keep the short grade fit independent of the lower I-5 carriageway.
function paint(x: number, z: number): Point {
  const y = z < 14640 ? rampStripe(z, 0)[1] - .04
    : z <= 14645 ? 10.66 + (z - 14640) * .022 : 10.77 + (z - 14645) * .024;
  return [x, y + .032, z];
}

// One batch per existing regional material. These are visual fixtures only.
// The admitted surface stream owns the returned geometries and their lifetime.
export function palmSignals(): { layer: number; geometry: BufferGeometry }[] {
  const faces = new Map<number, number[]>();
  function triangle(layer: number, a: Point, b: Point, c: Point) {
    let vertices = faces.get(layer);
    if (!vertices) faces.set(layer, vertices = []);
    vertices.push(...a, ...b, ...c);
  }
  function quad(layer: number, a: Point, b: Point, c: Point, d: Point) {
    triangle(layer, a, b, c);
    triangle(layer, a, c, d);
  }
  function stripe(layer: number, x0: number, x1: number, z0: number, z1: number) {
    quad(layer, paint(x0,z0), paint(x0,z1), paint(x1,z1), paint(x1,z0));
  }

  // The driver faces +Z, so a right turn bends towards decreasing world X.
  for (const offset of [-1.825, 1.825]) {
    const x = rampStripe(14634, offset)[0], corner = x - .35;
    stripe(white, x+.18, x+.56, 14631, 14634);
    function arc(i: number, r: number) {
      const t = i * Math.PI / 12;
      return paint(corner + r * Math.cos(t), 14634 + r * Math.sin(t));
    }
    for (let i=0; i<6; i++) quad(white, arc(i,.53), arc(i+1,.53), arc(i+1,.91), arc(i,.91));
    triangle(white, paint(corner,14634.04), paint(x-1.38,14634.72), paint(corner,14635.4));
  }
  stripe(white, 6925.5, 6933.3, 14640.76, 14641.24);
  for (let i=0; i<10; i++) {
    const x = 6924.45 + i;
    stripe(white, x, x+.52, 14642, 14645);
  }
  for (let i=0; i<7; i++) {
    const x = 6924.2 + i*1.42;
    stripe(green, x, x+.86, 14648, 14650);
  }

  function box(layer: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    const a=x-w/2, b=x+w/2, n=z-d/2, s=z+d/2, t=y+h;
    quad(layer,[a,t,n],[a,t,s],[b,t,s],[b,t,n]);
    quad(layer,[a,y,s],[a,y,n],[b,y,n],[b,y,s]);
    quad(layer,[a,y,s],[b,y,s],[b,t,s],[a,t,s]);
    quad(layer,[b,y,n],[a,y,n],[a,t,n],[b,t,n]);
    quad(layer,[a,y,n],[a,y,s],[a,t,s],[a,t,n]);
    quad(layer,[b,y,s],[b,y,n],[b,t,n],[b,t,s]);
  }

  // A single cantilever lands beyond the south edge of Palm. Both heads
  // face north and show a static turn aspect, with no traffic controller.
  const base = 6935.25, z = 14668.08;
  box(concrete, base, 10.9, z, .58, .42, .58);
  box(steel, base, 11.32, z, .22, 6.74, .22);
  box(steel, (base+6926.95)/2, 17.86, z, base-6926.95, .16, .18);
  for (const x of [6927.5, 6931.15]) {
    box(steel, x, 17.56, z, .09, .30, .1);
    box(amber, x, 16.18, z, .65, 1.42, .08);
    box(housing, x, 16.22, z-.1, .57, 1.34, .2);
    for (const y of [17.31, 16.89, 16.47]) {
      box(housing, x, y+.16, z-.29, .39, .035, .2);
      const edge = (i: number): Point => [
        x + .164*Math.cos(i*Math.PI/6), y + .164*Math.sin(i*Math.PI/6), z-.205,
      ];
      for (let i=0; i<12; i++) triangle(lens, [x,y,z-.205], edge(i+1), edge(i));
    }
    const f = z-.213;
    quad(green,[x+.12,16.44,f],[x-.015,16.44,f],[x-.015,16.5,f],[x+.12,16.5,f]);
    triangle(green,[x-.015,16.36,f],[x-.137,16.47,f],[x-.015,16.58,f]);
  }
  return [...faces].map(([layer, vertices]) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return { layer, geometry };
  });
}
