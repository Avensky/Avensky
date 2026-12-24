// Disposable continuation of the relocated west receiver in authored game metres.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {area, intersectionArea, triangles} from './i5-sr905-support-footprint.mjs';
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

function distanceToRamp(s, t, ramp) {
  let nearest = Infinity;
  for (const face of ramp) {
    let positive = false, negative = false;
    for (const [i,a] of face.entries()) {
      const b = face[(i+1)%3], ds = b[0]-a[0], dt = b[1]-a[1];
      const cross = ds*(t-a[1])-dt*(s-a[0]);
      positive ||= cross>0;
      negative ||= cross<0;
      const fraction = Math.max(0,Math.min(1,((s-a[0])*ds+(t-a[1])*dt)/(ds*ds+dt*dt)));
      nearest = Math.min(nearest,Math.hypot(s-a[0]-fraction*ds,t-a[1]-fraction*dt));
    }
    if (!positive || !negative) return 0;
  }
  return nearest < tolerance ? 0 : nearest;
}

export function westSideTransition(revision, {protectRamp = false} = {}) {
  const original = relocatedWestTie(revision);
  const [left,right,nextLeft] = original.surface[0];
  const width = Math.hypot(right[0] - left[0], right[2] - left[2]);
  const across = [(right[0] - left[0])/width, (right[2] - left[2])/width];
  const along = [nextLeft[0] - left[0], nextLeft[2] - left[2]];
  assert.ok(Math.abs(Math.hypot(...along) - 1) < tolerance);
  const stripRows = original.surface.filter((_,i) => i % 2 === 0).map(([a,b]) => [a.slice(),b.slice()]);
  const [,endRight,endLeft] = original.surface.at(-1);
  stripRows.push([endLeft.slice(),endRight.slice()]);
  const run = stripRows.length - 1, blendWidth = 8;
  const local = ([x,y,z]) => [(x-left[0])*across[0] + (z-left[2])*across[1],
    (x-left[0])*along[0] + (z-left[2])*along[1], y];
  const faces = original.retainedWest.map(face => face.map(local));
  let ramp = [];
  let cuts = [];
  if (protectRamp) {
    const bytes = execFileSync('git',['show',revision+':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],
      {maxBuffer:32*1024*1024});
    const object = JSON.parse(bytes).authored_layout.objects.find(o=>o.id === 'bi-i5-905-ramp-0');
    ramp = triangles(object).map(face => face.map(([x,z]) => local([x,0,z]).slice(0,2)));
    // Each line cuts every lateral band so adjacent faces agree at the ramp boundary.
    const bounds = [[-blendWidth,0],[width+blendWidth,0],[width+blendWidth,run],[-blendWidth,run]];
    cuts = ramp.filter(face=>intersectionArea(bounds,face)>1e-9).flatMap(face=>
      face.map((a,i)=>[a,face[(i+1)%3]]));
    // Try a 9.5% entry over the first two metres, then return the height
    // adjustment to zero at the west cap. Both cap elevations stay fixed.
    const lifts = stripRows[2].map((p,i)=>stripRows[0][i][1]+2*0.095-p[1]);
    for (let t=1; t<run; t++) for (let side=0; side<2; side++) {
      const p = stripRows[t][side];
      p[1] = t<=2 ? stripRows[0][side][1]+t*0.095 : p[1]+lifts[side]*(run-t)/(run-2);
    }
  }
  const offsets = [0,width].map((edge,i) =>
    boundaryOffsets(faces, edge, stripRows.map((row,t) => [t,row[i][1]])));
  const retainedWest = [];

  function emit(poly, side) {
    const vertices = poly.map(([s,t,baseY]) => {
      let y = baseY;
      if (side !== null) {
        const distance = side === 0 ? -s : s-width;
        let weight = Math.max(0, 1-distance/blendWidth);
        if (protectRamp) {
          const clear = distanceToRamp(s,t,ramp);
          weight *= clear===0 ? 0 : clear/(clear+Math.max(0,distance));
        }
        y += weight * interpolate(offsets[side],t);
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
      for (const [a,b] of cuts) bands = bands.flatMap(p => split(p,a,b));
      for (const band of bands) emit(band,side);
    }
  }
  const surface = stripRows.slice(1).flatMap(([c,d],i) => {
    const [a,b] = stripRows[i];
    return [[a,b,c],[b,d,c]];
  });
  return {fixtureId:protectRamp ? 'south-bay-i5-sr905-ramp-protected-west-v1' : 'south-bay-i5-sr905-west-side-transition-v1', revision,
    worldId:original.worldId, collisionSha256:original.collisionSha256,
    navigationSha256:original.navigationSha256, sourceAdjacency:original.sourceAdjacency,
    receiverId:original.receiverId, blendWidthM:blendWidth, surface,
    retainedWest, status:protectRamp ? 'blocked-west-approach-grade' : 'blocked-west-grade-and-ramp-overlap'};
}
if (import.meta.main) console.log(JSON.stringify(westSideTransition(process.argv[2],{protectRamp:process.argv.includes('--protect-ramp')}),null,2));
