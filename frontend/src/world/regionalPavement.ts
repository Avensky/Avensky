import { BufferGeometry, Float32BufferAttribute } from "three";

type Layer = { layer: number; geometry: BufferGeometry };
type Span = { lo: number; hi: number; left: number; right: number };
type Band = Span & { spans: Span[]; overlap?: boolean };
type Rows = Map<number, Band[]>;

const height = (s: Span, u: number) => s.left + (s.right - s.left) * (u - s.lo) / (s.hi - s.lo);
const center = (s: Span) => (s.lo + s.hi) / 2;
const width = (s: Span) => s.hi - s.lo;

// Slice only the asphalt triangles. Keep gaps and stacked decks separate, even
// when a lower road runs directly beneath a bridge. Units are world metres.
function sections(roads: Layer[], east: boolean): Rows {
  const cuts = new Map<number, Span[]>();
  for (const { geometry } of roads) {
    const p = geometry.getAttribute("position"), index = geometry.getIndex();
    if (!index) continue;
    const along = (i: number) => east ? p.getX(i) : p.getZ(i);
    const across = (i: number) => east ? p.getZ(i) : p.getX(i);
    for (let i = 0; i < index.count; i += 3) {
      let a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
      if (along(a) > along(b)) [a, b] = [b, a];
      if (along(b) > along(c)) [b, c] = [c, b];
      if (along(a) > along(b)) [a, b] = [b, a];
      const start = along(a), end = along(c);
      if (!Number.isSafeInteger(Math.ceil(start)) || !Number.isSafeInteger(Math.ceil(end)) || end - start > 512 || start === end) continue;
      for (let row = Math.ceil(start); row < end; row++) {
        const j = row < along(b) ? a : b, k = j === a ? b : c;
        const f = (row - start) / (end - start), g = (row - along(j)) / (along(k) - along(j));
        const u = across(a) + (across(c) - across(a)) * f;
        const v = across(j) + (across(k) - across(j)) * g;
        const y = p.getY(a) + (p.getY(c) - p.getY(a)) * f;
        const h = p.getY(j) + (p.getY(k) - p.getY(j)) * g;
        if (Math.abs(u - v) < .0001 || Math.abs(y - h) > .5 * Math.abs(u - v)) continue;
        let line = cuts.get(row);
        if (!line) { line = []; cuts.set(row, line); }
        line.push(u < v ? { lo: u, hi: v, left: y, right: h } : { lo: v, hi: u, left: h, right: y });
      }
    }
  }
  const rows: Rows = new Map();
  for (const [row, spans] of cuts) {
    const bands: Band[] = [];
    for (const s of spans.sort((a, b) => a.lo - b.lo)) {
      const band = bands.find(b => s.lo <= b.hi + .025 && Math.abs(b.right - s.left) < .12);
      if (!band) {
        bands.push({ ...s, spans: [s] });
        continue;
      }
      // Triangles in a road strip share edges. A real overlap can be two
      // approaches meeting, so the outside width is no longer a lane count.
      if (Math.min(band.hi, s.hi) - s.lo > .15) band.overlap = true;
      if (s.hi > band.hi) {
        band.hi = s.hi;
        band.right = s.right;
        band.spans.push(s);
      }
    }
    rows.set(row, bands);
  }
  return rows;
}

function elevation(b: Band, u: number) {
  const s = b.spans.find(piece => piece.hi >= u) ?? b.spans[b.spans.length - 1];
  return height(s, Math.max(s.lo, Math.min(s.hi, u)));
}

// Suppress small grade disagreements on the rendered dirt only. Keep a narrow
// apron for triangles crossing the road edge. Never lower a hill onto another
// level, raise ground into an underpass, or move the driving surface.
function seatGround(ground: BufferGeometry, rows: Rows) {
  const p = ground.getAttribute("position");
  let changed = false;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (!Number.isSafeInteger(Math.ceil(z))) continue;
    let next = y;
    for (let r = Math.ceil(z - 1.2); r <= z + 1.2; r++) {
      const bands = rows.get(r);
      if (!bands) continue;
      for (const b of bands) {
        if (x < b.lo - 1.2 || x > b.hi + 1.2) continue;
        const road = elevation(b, x);
        if (Math.abs(y - road) < .85) next = Math.min(next, road - .06);
      }
    }
    if (next < y) { p.setY(i, next); changed = true; }
  }
  if (changed) {
    p.needsUpdate = true;
    ground.computeVertexNormals();
    ground.computeBoundingSphere();
  }
}

function sameLevelOverlap(a: Band, b: Band) {
  const lo = Math.max(a.lo, b.lo), hi = Math.min(a.hi, b.hi);
  if (lo > hi) return false;
  const u = (lo + hi) / 2;
  return Math.abs(elevation(a, u) - elevation(b, u)) < .85;
}

// Correct each local width for the angle of travel. A constant-width bend
// gets a wider cross section as it turns across the sample grid.
function roadWidth(a: Band, b: Band, distance: number) {
  return (width(a) + width(b)) / (2 * Math.hypot(1, (center(b) - center(a)) / distance));
}

function paintRuns(rows: Rows, east: boolean, white: number[], yellow: number[], markings: Rows) {
  function nearby(row: number, a: Band, reach: number) {
    return rows.get(row)?.find(b => Math.abs(center(a) - center(b)) <= reach &&
      Math.abs(width(a) - width(b)) <= 1.4 && Math.abs(a.left - b.left) < reach * .38);
  }
  // A sector can contain several parallel ramps and stacked decks. Respect
  // painted lane groups independently and pad along the same road to cover
  // gaps in dashed lines. Never let one marked approach hide a whole sector.
  const covered = new WeakSet<Band>();
  for (const [r, paint] of markings) for (const a of rows.get(r) ?? []) {
    if (!paint.some(mark => sameLevelOverlap(a, mark))) continue;
    covered.add(a);
    for (const direction of [-1, 1]) {
      let last = a;
      for (let i = 1; i <= 6; i++) {
        const adjacent = nearby(r + direction * i, last, 1.7);
        if (!adjacent) break;
        covered.add(adjacent);
        last = adjacent;
      }
    }
  }
  // Separate graded approaches can coincide without touching in the mesh.
  // Ignore a second deck overhead, but keep the conflict area of a junction
  // clear on both approaches. Leave authored paint unchanged.
  for (const bands of rows.values()) for (const a of bands) {
    if (a.overlap || bands.some(b => a !== b && sameLevelOverlap(a, b))) covered.add(a);
  }

  const laneWidths = new WeakMap<Band, number>();
  for (const [r, bands] of [...rows].sort(([a], [b]) => a - b)) for (const a of bands) {
    if (covered.has(a)) continue;
    const b = nearby(r + 1, a, 1.7);
    if (!b || covered.has(b)) continue;
    // Prefer cross sections perpendicular to travel. Do not draw through a
    // widening junction, across a short end cap or over a disconnected span.
    const prior = nearby(r - 3, a, 4), after = nearby(r + 4, b, 4);
    if (!prior && !after) continue;
    const slope = (center(after ?? b) - center(prior ?? a)) / (1 + (prior ? 3 : 0) + (after ? 3 : 0));
    if (east ? Math.abs(slope) >= 1 : Math.abs(slope) > 1) continue;
    const factor = Math.hypot(1, slope), w = (width(a) + width(b)) / (2 * factor);
    if (w < 3.3 || w > 34 || Math.abs(width(a) - width(b)) > .65) continue;
    // Count the continuous run on both sides. Demand more length for a
    // wide freeway so a broad plaza or the end of a road is not striped.
    const extent = Math.ceil(width(a) * (w > 26 ? 1.8 : 1.02));
    let run = 1;
    for (const direction of [-1, 1]) {
      let last = direction === -1 ? a : b;
      for (let i = 1; run < extent; i++) {
        const row = (direction === -1 ? r : r + 1) + direction * i;
        const adjacent = nearby(row, last, 1.7);
        if (!adjacent || Math.abs(width(adjacent) - width(a)) > 2) break;
        run++;
        last = adjacent;
      }
    }
    if (run < extent) continue;
    const stripe = (out: number[], fraction: number, offset: number) => {
      const point = (s: Band, row: number, side: number) => {
        const u = s.lo + fraction * width(s) + (offset + side * .075) * factor;
        const y = elevation(s, u) + .025;
        return east ? [row, y, u] : [u, y, row];
      };
      const l = point(a, r, -1), h = point(a, r, 1);
      const nextL = point(b, r + 1, -1), nextH = point(b, r + 1, 1);
      if (east) out.push(...l, ...h, ...nextL, ...h, ...nextH, ...nextL);
      else out.push(...l, ...nextL, ...h, ...h, ...nextL, ...nextH);
    };
    stripe(white, 0, .26);
    stripe(white, 1, -.26);
    // Keep the shoulders on a taper, but don't fan out guessed dividers
    // across it. Carry one width through small mesh fluctuations so a few
    // centimetres of drift cannot change the lane count mid-dash.
    const approach = prior ? roadWidth(prior, a, 3) : w;
    const departure = after ? roadWidth(b, after, 3) : w;
    if (Math.max(w, approach, departure) - Math.min(w, approach, departure) > .18) continue;
    const previous = laneWidths.get(a) ?? w;
    const phase = ((r % 10) + 10) % 10;
    const continuingDash = phase > 0 && phase < 3;
    const stable = continuingDash || Math.abs(previous - w) <= .4 ? previous : w;
    laneWidths.set(b, stable);
    if (stable >= 5.8 && stable <= 10.5) {
      stripe(yellow, .5, -.13);
      stripe(yellow, .5, .13);
    } else if (stable > 10.5 && phase < 3) {
      const lanes = Math.max(2, Math.round((stable - 1.6) / 3.6));
      for (let lane = 1; lane < lanes; lane++) stripe(white, lane / lanes, 0);
    }
  }
}

// Called once per decoded sector, never on a driving frame. Both renderers
// consume the same palette (1 ground, 2 asphalt, 3 white, 4 yellow).
export function finishPavement(layers: Layer[]) {
  const roads = layers.filter(l => l.layer === 2);
  if (!roads.length) return layers;
  const north = sections(roads, false);
  for (const { layer, geometry } of layers) if (layer === 1) seatGround(geometry, north);
  const paint = layers.filter(l => l.layer === 3 || l.layer === 4);
  // Decoded paint is indexed. Already composed estimates are triangle lists.
  if (paint.some(l => !l.geometry.getIndex())) return layers;
  const white: number[] = [], yellow: number[] = [];
  paintRuns(north, false, white, yellow, sections(paint, false));
  paintRuns(sections(roads, true), true, white, yellow, sections(paint, true));
  for (const [i, vertices] of [white, yellow].entries()) {
    if (!vertices.length) continue;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    layers.push({ layer: i + 3, geometry });
  }
  return layers;
}
