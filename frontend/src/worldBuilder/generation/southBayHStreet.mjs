// Native H Street vertical alignment. World units are metres. The sealed
// district remains immutable; render, collision, and the lane guide use these rows.
const DECK_Y = 6.70;
const CUT_Y = 0.75;
const CROSSING_ROADS = new Set(['street-1','street-2','i5-south-4','i5-north-2']);

// A constant-grade section with parabolic vertical curves at both ends.
function verticalEase(station, start, end, curve) {
  const s = Math.max(0, Math.min(end - start, station - start));
  const run = end - start, denominator = run - curve;
  if (s < curve) return s * s / (2 * curve * denominator);
  if (s > run - curve) return 1 - (run - s) ** 2 / (2 * curve * denominator);
  return (s - curve / 2) / denominator;
}

function elevation(road, row) {
  const s = row[5];
  if (road.kind === 'street') {
    const d = road.id === 'street-1' ? s : road.length - s;
    const w = verticalEase(d, 12, 50, 4);
    return row[1] + w * (DECK_Y - row[1]);
  }
  // Pin the shared terminal pavement beyond the full-width overlap of each
  // H Street slip, including the portions outside the marked lane centers.
  const northbound = road.id === 'i5-north-2';
  const start = road.rows[1][1], end = road.rows.at(-2)[1];
  const down = verticalEase(s, 75, northbound ? 160 : 185, northbound ? 6 : 5);
  const up = verticalEase(s, northbound ? 243 : 266, northbound ? 344 : 382, northbound ? 6 : 5);
  // Preserve the original terminal landings, including their physical end caps.
  if (s <= (northbound ? 75 : 66) || s >= (northbound ? 360 : 390)) return row[1];
  return Math.min(row[1], start + down * (CUT_Y - start) + up * (end - CUT_Y));
}

export function applyHStreetCrossing(source) {
  if (source.hStreetProfile) return source;
  const modified = new Map();
  const hStreetProfile = [];
  const roads = source.roads.map(road => {
    if (!CROSSING_ROADS.has(road.id)) return road;
    const rows = road.rows.map(row => {
      const y = elevation(road, row);
      if (y === row[1]) return row;
      const copy = [...row]; copy[1] = y; return copy;
    });
    const revised = {...road, rows, points: road.points.map(([x,,z], i) => [x,rows[i+1][1],z])};
    const changedRows = rows.flatMap((row, i) => Math.abs(row[1] - road.rows[i][1]) > 1e-8 ? [i] : []);
    const maximumHeightChange = Math.max(...changedRows.map(i => Math.abs(rows[i][1] - road.rows[i][1])));
    hStreetProfile.push({roadId:road.id, changedRows, maximumHeightChange});
    modified.set(road.id, revised);
    return revised;
  });
  const edges = source.edges.map(edge => {
    const road = modified.get(edge.roadId);
    if (!road) return edge;
    const forwards = edge.from === road.from;
    return {...edge, points: edge.points.map(([x,,z], i) =>
      [x,road.rows[forwards ? i+1 : road.rows.length-2-i][1],z])};
  });
  const nodes = source.nodes.map(node => node.id === 'h-i5'
    ? {...node, position: [node.position[0], DECK_Y, node.position[2]]} : node);
  const aprons = source.aprons.map(apron => apron.node === 'h-i5'
    ? {...apron, rows: apron.rows.map(row => row.map(([x,,z]) => [x, DECK_Y - .008, z]))} : apron);
  const supports = source.supports.filter(support =>
    support.roadId !== 'i5-south-4' && support.roadId !== 'i5-north-2');
  // Two end bents outside both I-5 shoulders. The span needs no median pier.
  for (const roadId of ['street-1','street-2']) {
    const road = modified.get(roadId);
    const fromCenter = row => Math.abs((roadId === 'street-1' ? road.length - row[5] : row[5]) - 30);
    const row = road.rows.reduce((best, next) => fromCenter(next) < fromCenter(best) ? next : best);
    const top = row[1] - .46, bottom = -3.08;
    supports.push({id:'pier-h-over-i5-' + roadId, roadId, position:[row[0], bottom, row[2]],
      size:[12.4, top-bottom, 1.55], yaw: Math.atan2(-row[4],row[3])*180/Math.PI,
      foundationInset:.08});
  }
  return {...source, roads, edges, nodes, aprons, supports, hStreetProfile};
}
