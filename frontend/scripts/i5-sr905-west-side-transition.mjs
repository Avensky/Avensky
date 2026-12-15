// Disposable continuation of the relocated west receiver in authored game metres.
import assert from 'node:assert/strict';
import {area} from './i5-sr905-support-footprint.mjs';
import {split} from './i5-sr905-edge-split.mjs';
import {relocatedWestTie} from './i5-sr905-relocated-west-tie.mjs';

const tolerance = 1e-8;

function interpolate(profile, station) {
  if (station <= profile[0][0]) return profile[0][1];
  for (let i = 1; i < profile.length; i++) {
    const [end, y] = profile[i], [start, previous] = profile[i - 1];
    if (station <= end) return previous + (y - previous) * (station - start) / (end - start);
  }
  return profile.at(-1)[1];
}

function boundaryOffsets(faces, edge, rows) {
  // Retained triangles were already clipped against the strip. Their shared
  // edge vertices include each change of slope of the original west pavement.
  const points = faces.flat().filter(([s,t]) => Math.abs(s - edge) < tolerance &&
    t >= -tolerance && t <= rows.length - 1 + tolerance).sort((a,b) => a[1] - b[1]);
  const west = [];
  for (const [,t,y] of points) {
    if (west.length && Math.abs(t - west.at(-1)[0]) < tolerance) {
      assert.ok(Math.abs(y - west.at(-1)[1]) < tolerance);
    } else west.push([t,y]);
  }
  assert.ok(west.length >= 2);
  const stations = [...west.map(([t]) => t), ...rows.map(([t]) => t)].sort((a,b) => a-b);
  const offsets = [];
  for (const t of stations) {
    if (offsets.length && Math.abs(t - offsets.at(-1)[0]) < tolerance) continue;
    // Before first contact, taper the correction from zero at the freeway cap.
    if (t > tolerance && t < west[0][0] - tolerance) continue;
    const delta = t <= tolerance ? 0 : interpolate(rows,t) - interpolate(west,t);
    offsets.push([t,delta]);
  }
  assert.ok(Math.abs(offsets.at(-1)[1]) < tolerance, 'original west cap must match');
  return offsets;
}

export function westSideTransition(revision) {
  const original = relocatedWestTie(revision);
  const [left,right,nextLeft] = original.surface[0];
  const width = Math.hypot(right[0] - left[0], right[2] - left[2]);
  const across = [(right[0] - left[0])/width, (right[2] - left[2])/width];
  const along = [nextLeft[0] - left[0], nextLeft[2] - left[2]];
  assert.ok(Math.abs(Math.hypot(...along) - 1) < tolerance);
  const stripRows = original.surface.filter((_,i) => i % 2 === 0).map(([a,b]) => [a,b]);
  const [,endRight,endLeft] = original.surface.at(-1);
  stripRows.push([endLeft,endRight]);
  const run = stripRows.length - 1, blendWidth = 8;
  const local = ([x,y,z]) => [(x-left[0])*across[0] + (z-left[2])*across[1],
    (x-left[0])*along[0] + (z-left[2])*along[1], y];
  const faces = original.retainedWest.map(face => face.map(local));
  const offsets = [0,width].map((edge,i) =>
    boundaryOffsets(faces, edge, stripRows.map((row,t) => [t,row[i][1]])));
  const retainedWest = [];

  function emit(poly, side) {
    const vertices = poly.map(([s,t,baseY]) => {
      let y = baseY;
      if (side !== null) {
        const distance = side === 0 ? -s : s-width;
        y += Math.max(0, 1-distance/blendWidth) * interpolate(offsets[side],t);
      }
      return [left[0]+s*across[0]+t*along[0], y, left[2]+s*across[1]+t*along[1]];
    });
    for (let i=1; i+1<poly.length; i++) {
      if (area([poly[0],poly[i],poly[i+1]]) > 1e-9)
        retainedWest.push([vertices[0],vertices[i],vertices[i+1]]);
    }
  }

  for (const face of faces) {
    let pieces = [face];
    for (const s of [-blendWidth,0,width,width+blendWidth])
      pieces = pieces.flatMap(p => split(p,[s,0],[s,1]));
    for (const t of [0,run]) pieces = pieces.flatMap(p => split(p,[0,t],[1,t]));
    for (const poly of pieces) {
      const s = poly.reduce((sum,p) => sum+p[0],0)/poly.length;
      const t = poly.reduce((sum,p) => sum+p[1],0)/poly.length;
      if (t<0 || t>run || s < -blendWidth || s > width+blendWidth || (s>0 && s<width)) {
        emit(poly,null);
        continue;
      }
      const side = s<width/2 ? 0 : 1;
      let bands = [poly];
      for (const [station] of offsets[side].slice(1,-1))
        bands = bands.flatMap(p => split(p,[0,station],[1,station]));
      for (const band of bands) emit(band,side);
    }
  }
  return {fixtureId:'south-bay-i5-sr905-west-side-transition-v1', revision,
    worldId:original.worldId, collisionSha256:original.collisionSha256,
    navigationSha256:original.navigationSha256, sourceAdjacency:original.sourceAdjacency,
    receiverId:original.receiverId, blendWidthM:blendWidth, surface:original.surface,
    retainedWest, status:'blocked-west-grade-and-ramp-overlap'};
}
if (import.meta.main) console.log(JSON.stringify(westSideTransition(process.argv[2]),null,2));
