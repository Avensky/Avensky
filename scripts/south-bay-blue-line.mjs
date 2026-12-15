// Provisional Blue Line right of way in the compressed binational_practice world.
// These are game metres, not surveyed track or structure elevations. No track,
// service, collider, or road-navigation edge is created by the reservation.
export const southBayBlueLine = {
  id: 'blue-line-h-street-to-sweetwater',
  // [X, railhead Y, Z], south to north, on the east side of I-5.
  centerline: [[630,2,1420],[575,2,1340],[520,2,1240],[465,2,1160],
    [419,2,1070],[400,2,1010],[375,2,917],[358,2,840]],
  width: 10, // Combined two-track reservation, including side clearance.
  clearHeight: 6,
  deckAllowance: 0.8, // Allowance below the game's drivable top face.
};

// Clip a convex polygon to an affine half plane, retaining its interpolated Y.
function clip(poly, distance) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = distance(a), db = distance(b);
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db);
      out.push(a.map((v, k) => v + t * (b[k] - v)));
    }
  }
  return out;
}

export const isExit9Deck = object => /^south-bay-ramp-i5-sr54-1-(?:after-e-merge-)?\d+-\d+$/.test(object.id);

function corridorSlices() {
  const { centerline, width } = southBayBlueLine;
  const slopes = centerline.slice(1).map((b, i) => (b[0] - centerline[i][0]) / (b[2] - centerline[i][2]));
  // Both adjacent segments use one boundary at each vertex. The wider of the
  // two projections conservatively contains the requested perpendicular width.
  const widths = centerline.map((_, i) => width / 2 * Math.hypot(1,
    Math.max(Math.abs(slopes[Math.max(0, i-1)]), Math.abs(slopes[Math.min(i,slopes.length-1)]))));
  return centerline.slice(1).map((b,i) => {
    const a = centerline[i], fraction = z => (z-a[2])/(b[2]-a[2]);
    const center = z => a[0] + (b[0]-a[0])*fraction(z);
    const side = z => widths[i] + (widths[i+1]-widths[i])*fraction(z);
    const rail = z => a[1] + (b[1]-a[1])*fraction(z);
    return {rail, center, side, clipToStrip(poly) {
      for (const boundary of [p => a[2]-p[2], p => p[2]-b[2],
        p => p[0]-center(p[2])+side(p[2]), p => center(p[2])+side(p[2])-p[0]]) {
        poly = clip(poly, boundary);
        if (poly.length < 3) return [];
      }
      return poly;
    }};
  });
}

function toWorld(object, point) {
  const [x,y,z] = point.map((v,k) => v*object.size[k]);
  const yaw = object.yaw*Math.PI/180, c = Math.cos(yaw), s = Math.sin(yaw);
  return [object.position[0]+x*c+z*s, object.position[1]+y, object.position[2]-x*s+z*c];
}

function* deckTriangles(object) {
  const grid = object.terrain;
  if (!grid || grid.columns !== 2) throw Error('Unexpected road mesh at '+object.id);
  const pts = grid.points.map(p => toWorld(object,p));
  for (let i=0; i+3<pts.length; i+=2) {
    yield [pts[i],pts[i+2],pts[i+1]];
    yield [pts[i+1],pts[i+2],pts[i+3]];
  }
}

// At polygon vertices the difference of the two affine height fields reaches
// its extrema. Cover the whole two-track width, including triangle boundaries.
export function checkSouthBayBlueLine(objects, sections) {
  const slices = corridorSlices();
  const owned = sections ? new Set(sections) : undefined;
  const decks = objects.filter(o => owned ? owned.has(o.id) : isExit9Deck(o));
  const spans = [];
  let minimum = Infinity;
  for (const deck of decks) for (const tri of deckTriangles(deck)) for (const slice of slices) {
    const intersection = slice.clipToStrip(tri);
    if (!intersection.length) continue;
    const offsets = intersection.map(([x,,z]) => (x-slice.center(z))/slice.side(z));
    spans.push([Math.min(...offsets), Math.max(...offsets)]);
    for (const [,y,z] of intersection) minimum = Math.min(minimum, y-southBayBlueLine.deckAllowance-slice.rail(z));
  }
  let covered = -1;
  for (const [start,end] of spans.sort((a,b) => a[0]-b[0])) {
    if (start > covered + 1e-6) break;
    covered = Math.max(covered,end);
  }
  if (covered < 1-1e-6) throw Error('Exit 9 is missing across the Blue Line reservation');
  if (minimum < southBayBlueLine.clearHeight) throw Error('Insufficient Exit 9 clearance above Blue Line: '+minimum);
  for (const obj of objects.filter(o=>o.piece==='bridge-support' && o.solid)) {
    const footprint = [[-.5,0,-.5],[.5,0,-.5],[.5,0,.5],[-.5,0,.5]].map(p=>toWorld(obj,p));
    for (const slice of slices) {
      const overlap = slice.clipToStrip(footprint);
      if (!overlap.length) continue;
      const heights = overlap.map(p=>slice.rail(p[2]));
      if (obj.position[1]+obj.size[1] >= Math.min(...heights) &&
        obj.position[1] <= Math.max(...heights)+southBayBlueLine.clearHeight) {
        throw Error('Bridge support in Blue Line reservation: '+obj.id);
      }
    }
  }
  return {reservation: southBayBlueLine.id, width: southBayBlueLine.width,
    minimumClearHeight: minimum, requiredClearHeight: southBayBlueLine.clearHeight};
}
