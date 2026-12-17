// Disposable plan geometry on lanes 3716 → 4878 → 4880.
import { hillcrestInputs, inclinedDeck, revision } from './hillcrest-ramp-pitch-fit.mjs';
import { tangentArc } from './i5-sr905-return-arc.mjs';
import { stock, sweptBoxes, uncoveredArea } from './i5-sr905-return-clearance.mjs';
import { barycentric, faces, supportSampler } from './i5-sr905-receiver-fit.mjs';

const xy = p => [p.x, p.z];
function along(a, b, distance) {
  const dx = b.x-a.x, dz = b.z-a.z, length = Math.hypot(dx,dz);
  return {x:a.x+distance*dx/length, z:a.z+distance*dz/length};
}

export function hillcrestTangent() {
  const {feeder, ramp, onward, feederRoad, deck, onwardDeck} = hillcrestInputs();
  const vehicle = stock.find(v => v.id === 'brz');
  // This trial radius puts both tangencies on the finite directed lanes.
  const arc = tangentArc(feeder, ramp, 18.68);
  const entry = along(feeder.end, feeder.start, 10);
  const exit = along(onward.start, onward.end, 5);
  const suffix = [ramp.end, onward.start, exit];
  const sourcePath = [entry, feeder.end, ramp.start, ...suffix].map(xy);
  const arcPath = [entry, ...arc.points, ...suffix].map(xy);
  const feederHeight = supportSampler(feederRoad);
  const rampSurface = inclinedDeck(deck);
  const [a,b,c,d] = rampSurface.plan;
  const rampFaces = [[a,b,c], [a,c,d]].map(plan => ({plan}));
  const support = faces(feederRoad).map(face => face.plan);
  for (const road of [deck, onwardDeck]) {
    const [a,b,c,d] = inclinedDeck(road).plan;
    support.push([a,b,c], [a,c,d]);
  }
  // Stock dimensions at the input revision in vehicle_setup.rs (BRZ).
  const wheelbase = vehicle.frontZ - vehicle.rearZ;
  const wheels = [['front',0,1.68], ['rear',-wheelbase,1.78]].flatMap(([axle,offset,track]) =>
    [-track/2, track/2].map(lateralM => ({axle, offset, lateralM})));

  function screen(path, inspectWheels = false) {
    const sweep = sweptBoxes(path, vehicle);
    let largestUncoveredM2 = 0, stationM = null;
    const wheelEntries = new Map();
    for (const box of sweep.boxes) {
      if (inspectWheels) for (const wheel of wheels) {
        if (wheelEntries.has(wheel)) continue;
        const c = Math.cos(box.yaw), s = Math.sin(box.yaw);
        const x = box.front[0] + wheel.offset*c - wheel.lateralM*s;
        const z = box.front[1] + wheel.offset*s + wheel.lateralM*c;
        const y = feederHeight([x,z]);
        if (y === undefined || !rampFaces.some(f => barycentric(f,[x,z]).every(w => w >= -1e-10))) continue;
        const rampY = rampSurface.centerY + rampSurface.grade*rampSurface.along(x,z);
        wheelEntries.set(wheel, {axle:wheel.axle, lateralM:wheel.lateralM, stationM:box.stationM,
          x, z, feederY:y, rampY, rampMinusFeederM:rampY-y});
      }
      const area = uncoveredArea(box.polygon, support);
      if (area > largestUncoveredM2) {
        largestUncoveredM2 = area;
        stationM = box.stationM;
      }
    }
    return {peakSteerDeg:sweep.peakSteerRad*180/Math.PI, withinLock:sweep.withinLock,
      largestUncoveredM2, stationM, sweptPadM:sweep.padM,
      ...(inspectWheels ? {wheelEntries:[...wheelEntries.values()]} : {})};
  }
  return {id:'hillcrest-3716-4878-4880-tangent-v1', revision, lanes:[3716,4878,4880],
    supports:[feederRoad.id, deck.id, onwardDeck.id], lockDeg:vehicle.lockRad*180/Math.PI,
    radiusM:arc.radiusM, turnDeg:arc.turnDeg, beforeFeederEndM:arc.beforeSocketM,
    rampStationM:arc.toStation, frontAxlePathXZ:arcPath, sourcePath:screen(sourcePath), tangentPath:screen(arcPath, true)};
}

if (import.meta.main) console.log(JSON.stringify(hillcrestTangent(), null, 2));
