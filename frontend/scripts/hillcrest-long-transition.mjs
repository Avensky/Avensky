// Disposable pavement overlay. Coordinates are game metres in binational_practice.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { terrainPatch, validateTerrain } from '../src/worldBuilder/document/terrainGrid.ts';
import { faces, height, overlapHeights, supportSampler } from './i5-sr905-receiver-fit.mjs';
import { area, intersection } from './i5-sr905-support-footprint.mjs';
import { stock, sweptBoxes, uncoveredArea } from './i5-sr905-return-clearance.mjs';
import { hillcrestInputs, inclinedDeck, revision } from './hillcrest-ramp-pitch-fit.mjs';
import { exitChord } from './i5-sr905-shared-landing.mjs';
import { hillcrestTangent } from './hillcrest-ramp-tangent.mjs';

const subtract = (a,b) => a.map((v,i) => v-b[i]);
const mix = (a,b,t) => a.map((v,i) => v+t*(b[i]-v));
const cross = (a,b) => a[0]*b[1]-a[1]*b[0];
const distance = (a,b) => Math.hypot(...subtract(a,b));

function miter(a,b,c,d) {
  const u = subtract(b,a), v = subtract(d,c);
  assert.ok(Math.abs(cross(u,v)) > 1e-8);
  return mix(a,b,cross(subtract(c,a),v)/cross(u,v));
}

function elevation(t,start,end,startSlope,endSlope,length) {
  const u = 1-t;
  return u*u*(1+2*t)*start + t*t*(3-2*t)*end +
    length*t*u*(u*startSlope-t*endSlope);
}

// Ease the grade over the first and last quarter of the run. Integrating
// those linear grade changes sets the middle grade from the required rise.
function outletElevation(t,start,end,startSlope,endSlope,length) {
  const blend = 0.25;
  const middle = ((end-start)/length - blend*(startSlope+endSlope)/2) / (1-blend);
  if (t < blend) return start + length*t*(startSlope + (middle-startSlope)*t/(2*blend));
  const remaining = 1-t;
  if (remaining < blend) return end - length*remaining*(endSlope + (middle-endSlope)*remaining/(2*blend));
  return start + length*(blend*(startSlope+middle)/2 + (t-blend)*middle);
}

// Keep each named support on a connector so a stacked or missing surface
// cannot disappear behind an average. Offsets below are GPS minus pavement.
function navigationOffsets(ramp, onward, firstDeck, secondDeck) {
  function measure(start,end,decks) {
    const chord = exitChord(start,end,decks);
    let lowest = null, highest = null;
    for (const span of chord.intervals) {
      for (const {supportId,startOffsetM,endOffsetM} of span.profiles) {
        for (const [stationM,offset] of [[span.startM,startOffsetM],[span.endM,endOffsetM]]) {
          const sample = {stationM,supportId,gpsMinusPavementM:-offset};
          if (!lowest || sample.gpsMinusPavementM < lowest.gpsMinusPavementM) lowest = sample;
          if (!highest || sample.gpsMinusPavementM > highest.gpsMinusPavementM) highest = sample;
        }
      }
    }
    return {lengthM:chord.lengthM,uncoveredM:chord.uncoveredM,lowest,highest};
  }
  return {
    lane4878:measure(ramp.start,ramp.end,[firstDeck]),
    endpointChord4878To4880:measure(ramp.end,onward.start,[firstDeck,secondDeck]),
    lane4880:measure(onward.start,onward.end,[secondDeck]),
  };
}

export function longTransition({fitOutlet = false} = {}) {
  const {deck,onwardDeck,downstreamDeck,feederRoad,ramp,onward} = hillcrestInputs();
  const first = inclinedDeck(deck), last = inclinedDeck(onwardDeck);
  const overlap = faces(feederRoad).map(face => ({face, polygon:intersection(first.plan,face.plan)}))
    .filter(patch => area(patch.polygon) > 1e-9);
  assert.ok(overlap.length);
  const plane = overlap.reduce((a,b) => area(a.polygon)>area(b.polygon) ? a : b).face;
  // Leave the entire I-5 footprint at feeder height before beginning the climb.
  const begin = Math.max(...overlap.flatMap(p => p.polygon.map(point => first.along(...point)))) / first.width + .5;
  assert.ok(begin > 0 && begin < 1);
  function boxTop(obj) {
    const surface = inclinedDeck(obj);
    const row = indices => indices.map(i => {
      const [x,z] = surface.plan[i];
      return [x,surface.centerY + surface.grade*surface.along(x,z),z];
    });
    return terrainPatch(obj.id,obj.name,[row([3,0]),row([2,1])],obj.color,'terrain-grid','firm');
  }
  const next = boxTop(downstreamDeck);
  const receiver = inclinedDeck(downstreamDeck);
  const receiverHeight = p => receiver.centerY + receiver.grade * receiver.along(...p);
  // Finish the blend before any contact with the downstream deck.
  const outletVertices = faces(next).flatMap(face => {
    const poly = intersection(last.plan,face.plan);
    return area(poly)>1e-9 ? poly : [];
  });
  const finish = Math.min(...outletVertices.map(p => last.along(...p))) / last.width + .5;
  assert.ok(finish > 0 && finish < 1);
  // Positive-Y winding under terrainIndices: first column on local +Z.
  const edges = [[3,2],[0,1]].map(([lo,hi]) => {
    const entry = first.plan[lo], tie = mix(entry,first.plan[hi],begin);
    const joint = miter(entry, first.plan[hi], last.plan[lo], last.plan[hi]);
    const end = last.plan[hi], exit = mix(last.plan[lo],end,finish), leg1 = distance(tie,joint), leg2 = distance(joint,exit);
    const startY = height(plane,tie), endY = last.centerY + last.grade*last.along(...exit);
    const slope = (height(plane,joint)-startY)/leg1;
    const outletSlope = (receiverHeight(exit) - receiverHeight(joint)) / leg2;
    function point(leg,t) {
      const [x,z] = leg===0 ? mix(tie,joint,t) : mix(joint,exit,t);
      const fraction = (leg===0 ? t*leg1 : leg1+t*leg2)/(leg1+leg2);
      const y = fitOutlet
        ? outletElevation(fraction,startY,receiverHeight(exit),slope,outletSlope,leg1+leg2)
        : elevation(fraction,startY,endY,slope,last.grade,leg1+leg2);
      return [x,y,z];
    }
    return {entry:[entry[0],height(plane,entry),entry[1]], point, leg1, leg2,
      meanOutletGrade:(receiverHeight(exit)-startY)/(leg1+leg2),
      end:[end[0],fitOutlet ? receiverHeight(end) : last.centerY+last.grade*last.along(...end),end[1]]};
  });
  const patches = [deck,onwardDeck].map((obj,leg) => {
    const length = Math.max(...edges.map(e => leg===0 ? e.leg1 : e.leg2));
    const count = Math.ceil(length/2);
    const rows = Array.from({length:count+1}, (_,i) => edges.map(edge => edge.point(leg,i/count)));
    if (leg===0) rows.unshift(edges.map(edge => edge.entry));
    else rows.push(edges.map(edge => edge.end));
    const patch = terrainPatch(obj.id,obj.name,rows,obj.color,'terrain-grid','firm');
    // Keep the shared edge coincident after independently normalizing both pieces.
    patch.terrain.points = rows.flat().map(p => p.map((v,i) => (v-patch.position[i])/patch.size[i]));
    validateTerrain(patch.terrain);
    return patch;
  });
  const [entry,exit] = patches;
  const diff = overlapHeights(entry,feederRoad);
  const tangent = hillcrestTangent();
  const sample = supportSampler(entry);
  const wheelResiduals = tangent.tangentPath.wheelEntries.map(({axle,lateralM,x,z,feederY}) => {
    const y = sample([x,z]);
    assert.ok(Number.isFinite(y));
    return {axle,lateralM,x,z,residualM:y-feederY};
  });
  const support = [feederRoad,...patches].flatMap(obj => faces(obj).map(f => f.plan));
  const sweep = sweptBoxes(tangent.frontAxlePathXZ,stock.find(v => v.id==='brz'));
  const maxUncoveredM2 = Math.max(...sweep.boxes.map(box => uncoveredArea(box.polygon,support)));
  const vertices = obj => obj.terrain.points.map(p => p.map((v,i) => obj.position[i]+v*obj.size[i]));
  const left = vertices(entry), right = vertices(exit);
  const jointErrorM = Math.max(...right.slice(0,2).map((v,i) => distance(v,left.at(i-2))));
  let peakEdgeGrade = 0;
  for (const points of [left,right]) for (let i=2;i<points.length;i++) {
    const [dx,dy,dz] = subtract(points[i],points[i-2]);
    peakEdgeGrade = Math.max(peakEdgeGrade,Math.abs(dy)/Math.hypot(dx,dz));
  }
  function outlet(obj) {
    const diff = overlapHeights(obj,next);
    assert.ok(diff.overlapM2 > 0);
    return {areaM2:diff.overlapM2, maxGapM:Math.max(Math.abs(diff.lowest.deltaM), Math.abs(diff.highest.deltaM))};
  }
  return {fixtureId:fitOutlet ? 'hillcrest-fitted-outlet-v1' : 'hillcrest-two-piece-elevation-v1', revision, lanes:fitOutlet ? [3716,4878,4880,4882] : [3716,4878,4880],
    overlaySha256:createHash('sha256').update(JSON.stringify(patches)).digest('hex'),
    ...(fitOutlet && {minPossiblePeakEdgeGrade:Math.max(...edges.map(edge => Math.abs(edge.meanOutletGrade)))}),
    ...(fitOutlet && {navigationOffsets:{
      authored:navigationOffsets(ramp,onward,boxTop(deck),boxTop(onwardDeck)),
      fitted:navigationOffsets(ramp,onward,entry,exit),
    }}),
    wheelResiduals, overlapM2:diff.overlapM2,
    maxOverlapErrorM:Math.max(Math.abs(diff.lowest.deltaM),Math.abs(diff.highest.deltaM)),
    maxUncoveredM2, jointErrorM, peakEdgeGrade, outletControl:outlet(boxTop(onwardDeck)), outletCandidate:outlet(exit), patches};
}

if (import.meta.main) console.log(JSON.stringify(longTransition({fitOutlet:process.argv.includes('--fit-outlet')}),null,2));
