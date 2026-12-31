import {
  BufferGeometry, Color, DataTexture, Float32BufferAttribute, LinearFilter,
  LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace,
} from "three";

type Point = [number, number, number];
const pearl = "#edf3ef", glass = "#113b4d", blue = "#10304c", teal = "#079d9a", teak = "#cc9b6c";

// Each cabin is an eight-pixel cell on a continuous strip. Dark mullions
// separate the panes. Mipmaps blend the lights as the ship recedes into fog.
function cabinLights() {
  const pixels = new Uint8Array(256 * 64 * 4);
  let seed = 137;
  for (let i = 0; i < 256; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const tint = seed % 10;
    const rgb = tint < 4 ? [14, 36, 49] : tint < 6 ? [146, 196, 209] : [255, 201, 127];
    for (let y = 1; y < 7; y++) for (let x = 1; x < 7; x++) {
      const index = (Math.floor(i / 32) * 8 + y) * 256 + i % 32 * 8 + x;
      pixels.set(rgb, index * 4);
    }
  }
  const map = new DataTexture(pixels, 256, 64);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// The port outline runs from the stern to the bow. Mirror it for the
// starboard side, preserving clockwise XZ winding for the upward deck faces.
function outline(port: Point[], center = 0): Point[] {
  return [...port, ...port.slice().reverse().map(([x, y, z]): Point => [2 * center - x, y, z])];
}

function deck(y: number, width: number, stern: number, bow: number, center = 0) {
  const r = Math.min(width * .32, (bow - stern) * .23);
  const x = center - width / 2;
  return outline([
    [x + r, y, stern], [x + .28 * r, y, stern + r * .28], [x, y, stern + r],
    [x, y, bow - r], [x + .28 * r, y, bow - r * .28], [x + r, y, bow],
  ], center);
}

/** A stationary passenger liner, authored in metres with +Z forward and
 * mean water six metres above the keel. All details share one indexed draw. */
export function buildLiner() {
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = [];
  const tint = new Color();
  function face(points: Point[], color: string, row = -1, start = 0, end = 0) {
    const first = positions.length / 3;
    tint.set(color);
    points.forEach((p, i) => {
      positions.push(...p);
      colors.push(tint.r, tint.g, tint.b);
      // The corner texel is black for every non-emissive surface.
      if (row < 0) uv.push(0, 0);
      else uv.push(i === 1 || i === 2 ? end : start, ((row % 8) + Number(i >= 2)) / 8);
      if (i >= 2) indices.push(first, first + i - 1, first + i);
    });
  }
  function band(lower: Point[], upper: Point[], color: string, row = -1) {
    let u = 0;
    for (let i = 0; i < lower.length; i++) {
      const j = (i + 1) % lower.length;
      const a = lower[i], b = lower[j];
      const next = u + Math.hypot(b[0] - a[0], b[2] - a[2]) / 96;
      face([a, b, upper[j], upper[i]], color, row, u, next);
      u = next;
    }
  }
  function tier(base: Point[], top: Point[], wall: string, roof = wall, row = -1) {
    band(base, top, wall, row);
    face(top, roof);
    face(base.slice().reverse(), wall);
  }
  function block(y: number, height: number, width: number, stern: number, bow: number, color: string, x = 0) {
    tier(deck(y, width, stern, bow, x), deck(y + height, width, stern, bow, x), color);
  }

  // Flared bow, rising sheer line, round transom and a narrow boot stripe.
  function hull(y: number, scale: number, rake: number) {
    return outline([
      [-10 * scale, y, -98 - 2 * rake], [-14 * scale, y, -96 - 2 * rake],
      [-16 * scale, y, -88], [-16 * scale, y, 57], [-15.5 * scale, y + .2 * rake, 68],
      [-13 * scale, y + .7 * rake, 79], [-8 * scale, y + 1.5 * rake, 90 + 2 * rake],
      [-.45, y + 2.6 * rake, 95 + 7 * rake],
    ]);
  }
  const keel = hull(0, .68, 0), stripe = hull(6.6, .98, .34), freeboard = hull(7.4, 1, .4);
  face(keel.slice().reverse(), blue);
  band(keel, stripe, "#83392f");
  band(stripe, freeboard, teal);
  band(freeboard, hull(11, 1, .6), blue);
  band(hull(11, 1, .6), hull(11.8, 1, .65), glass, 1);
  band(hull(11.8, 1, .65), hull(15.8, 1, .86), blue);
  band(hull(15.8, 1, .86), hull(16.2, 1, .9), "#f6b755");
  band(hull(16.2, 1, .9), hull(18, 1, 1), pearl);
  face(hull(18, 1, 1), teak);

  // Recessed promenade and paired banks of enclosed rescue boats.
  tier(deck(17.9, 26, -91, 76), deck(22, 26, -90, 76), glass, pearl, 3);
  for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
    const z = -66 + i * 15, x = side * 14.9;
    tier(deck(18.5, 2.2, z - 5, z + 5, x), deck(19.9, 3.6, z - 6, z + 6, x), "#ff6e14");
    tier(deck(19.9, 3.4, z - 5.7, z + 5.7, x), deck(20.7, 2.4, z - 4, z + 4, x), pearl);
  }

  // Stepped balcony ribbons and a projecting forward observation lounge.
  for (let i = 0; i < 5; i++) {
    const y = 22 + i * 3.15, stern = -93 + i * 5.8, bow = 77 - i * 2.7;
    const width = 31.4 - i * .65;
    tier(deck(y, width, stern, bow), deck(y + .92, width, stern, bow), pearl, teak);
    band(deck(y + .92, width - 2.5, stern + 1, bow - 1),
      deck(y + 3.15, width - 2.5, stern + 1, bow - 1), glass, i);
  }
  tier(deck(37.75, 27, -67, 65), deck(38.45, 27, -67, 65), pearl, teak);
  tier(deck(38.4, 26, 46, 62), deck(41.7, 33, 45, 67), glass, pearl, 7);
  block(41.7, .75, 34, 44, 68, pearl);
  block(38.4, 1.6, 19, -59, -24, pearl);
  block(38.45, .4, 10, -15, 17, pearl);
  block(38.85, .08, 8.2, -14, 16, "#23b6c3");
  for (const side of [-1, 1]) {
    block(38.45, 1.2, 1.3, -26, 41, pearl, side * 12.4);
    block(39.65, .25, 1.3, -26, 41, teal, side * 12.4);
  }

  // Raked funnel, twin radomes and slender mast define the distant silhouette.
  band(deck(40, 12, -45, -30), deck(47, 10, -47, -33), teal);
  band(deck(47, 10, -47, -33), deck(48, 10, -47.5, -33.5), pearl);
  band(deck(48, 10, -47.5, -33.5), deck(51, 10, -49, -35), teal);
  tier(deck(51, 10, -49, -35), deck(53, 9.5, -50, -36), blue);
  for (const x of [-7, 7]) {
    block(38.4, 3, 3.8, 25, 29, pearl, x);
    const latitude = (angle: number) => {
      const radius = 3.1 * Math.cos(angle);
      return Array.from({ length: 12 }, (_, i): Point => [
        x + radius * Math.sin(i * Math.PI / 6), 43.8 + 3.1 * Math.sin(angle), 27 + radius * Math.cos(i * Math.PI / 6),
      ]);
    };
    for (let i = -3; i < 4; i++) band(latitude(i * .38), latitude((i + 1) * .38), pearl);
    face(latitude(1.52), pearl);
  }
  tier(deck(42, 3, 51, 55), deck(56, .45, 50, 50.6), pearl);
  for (const y of [48, 52]) block(y, .35, 8, 50.7, 52.3, pearl);

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return { geometry, windows: cabinLights() };
}
