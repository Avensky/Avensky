import type {LayoutObject, V3} from '../document/layoutDocument.ts';

// The panels sharing the two mouths of the short I-5 / SR-905 connector.
// Keep the through lanes on both sides. Cutting the west approach back to
// the freeway edge would remove pavement from the inside SR-905 lane.
const panels = [
  ['bi-i5-0-1', 'end'],
  ['bi-i5-1-0', 'start'],
  ['bi-sr905-west-0', 'end'],
  ['bi-sr905-0', 'start'],
  ['bi-i5-905-ramp-0', 'both'],
] as const;

/** Fit one local plane to the five overlapping pavement ribbons. Preserve the
 * two surveyed connector centre elevations, every X/Z and all further rows.
 * Apply after the source coordinates have been rounded, before lane sampling. */
export function fitI5SR905Landing(objects: LayoutObject[]) {
  const pieces = panels.map(([id, side]) => {
    const road = objects.find(o => o.id === id), grid = road?.terrain;
    if (!road?.solid || road.yaw !== 0 || grid?.columns !== 2 ||
        grid.traffic !== 'two-way' || grid.surface !== 'firm' ||
        (side === 'both' ? grid.points.length !== 4 : grid.points.length < 6))
      throw Error('Review the I-5 / SR-905 landing at ' + id);
    const points = grid.points.map(p => p.map((v,i) => road.position[i]+v*road.size[i]) as V3);
    return {road, grid, points, panel: side === 'end' ? points.slice(-4) : points.slice(0,4)};
  });
  const [a,b,c,d] = pieces.at(-1)!.panel;
  const mid = (p: V3, q: V3) => p.map((v,i) => (v+q[i])/2) as V3;
  const [x,y,z] = mid(a,b), [endX,endY,endZ] = mid(c,d);
  const dx = endX-x, dz = endZ-z, length = Math.hypot(dx,dz);
  if (length < 1) throw Error('Collapsed I-5 / SR-905 connector');
  const ux = dx/length, uz = dz/length, grade = (endY-y)/length;
  const axisY = ([px,,pz]: V3) => y + grade*((px-x)*ux + (pz-z)*uz);
  const across = ([px,,pz]: V3) => (px-x)*uz - (pz-z)*ux;

  // Only the cross slope is free. Minimize the squared vertical corrections
  // across all panel corners with the two connector centres held fixed.
  let numerator = 0, denominator = 0;
  for (const {panel} of pieces) for (const p of panel) {
    const offset = across(p);
    numerator += offset*(p[1]-axisY(p));
    denominator += offset*offset;
  }
  const crossSlope = numerator/denominator;
  if (!(Math.hypot(grade,crossSlope) < .04)) throw Error('Review I-5 / SR-905 landing grade');

  for (const {road,grid,points,panel} of pieces) {
    for (const p of panel) p[1] = axisY(p)+crossSlope*across(p);
    // Outward rounding keeps normalized heights inside the terrain grid.
    const heights = points.map(p => p[1]);
    const low = Math.floor(Math.min(...heights)*1e5), high = Math.ceil(Math.max(...heights)*1e5);
    road.position[1] = low/1e5;
    road.size[1] = Math.max(.02,(high-low)/1e5);
    for (const [i,p] of grid.points.entries())
      p[1] = +((heights[i]-road.position[1])/road.size[1]).toFixed(7);
  }
}
