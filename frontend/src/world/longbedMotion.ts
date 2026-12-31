import type { LongbedTrip } from "../game/hub/longbed";

// Truck frame, +Z forward. The cab wall is at Z=-.25. The deck rolls
// through a fixed bearing until its tapered lip reaches the road.
export const bed = {
  length: 6.56, halfWidth: 1.29, center: -3.99,
  roller: -4.85, height: .97, loweredTail: -10.22,
  start: -1.50, parked: 13.38, tireRadius: .387,
};
const extended = Math.hypot(bed.roller-bed.loweredTail,bed.height-.018);
const angle = Math.atan2(bed.height-.018,bed.roller-bed.loweredTail);
const travel = extended-(bed.roller-bed.center+bed.length/2);
const ramp = (t:number) => Math.max(0,Math.min(1,t));
function smooth(t:number) {
  const u = ramp(t);
  return u*u*(3-2*u);
}

// Native axle centres measured relative to the driving model, excluding spares.
export function carrierFit(vehicle:string) {
  switch (vehicle) {
    case "brz": return {front:1.313,rear:-1.299,tow:2.03,eye:.31,radius:.33};
    case "review-tacoma-baja": return {front:1.63444,rear:-1.63444,tow:2.63,eye:.59,radius:.47};
    case "review-tacoma-baja-sprint": return {front:1.711148,rear:-1.557732,tow:2.63,eye:.53,radius:.3954};
    default: return {front:1.777136,rear:-1.491744,tow:2.58,eye:.51,radius:.3954};
  }
}

export function longbedMotion(trip:LongbedTrip, elapsedMs=trip.elapsed_ms) {
  const t = ramp(elapsedMs/trip.duration_ms);
  const approach = ramp(1-t/.265), leave = ramp((t-.93)/.07);
  const cabZ = bed.parked-(bed.parked-bed.start)*approach**1.7+.69*leave*leave;
  const lower = smooth((t-.265)/.17)-smooth((t-.792)/.138);
  const pitch = angle*lower;
  const cos = Math.cos(pitch), sin = Math.sin(pitch);
  const offset = bed.center-bed.roller-travel*lower;
  const centerZ = cabZ+bed.roller+offset*cos, centerY = bed.height+offset*sin;
  const tipZ = centerZ-bed.length/2*cos;
  const unload = ramp((t-.435)/.31);
  const carZ = centerZ*(1-smooth(unload));
  const fit = carrierFit(trip.vehicle);
  // Fit a rigid wheelbase to both planes while the rear tires are on
  // pavement and the front axle is still on the steel deck.
  const height = (z:number) => z<tipZ ? 0 : centerY+(z-centerZ)*sin/cos;
  let rise = 0, y = 0;
  for (let i=0;i<4;i++) {
    const c = Math.sqrt(1-rise*rise);
    const rear = height(carZ+c*fit.rear);
    rise = (height(carZ+c*fit.front)-rear)/(fit.front-fit.rear);
    y = rear-fit.rear*rise;
  }
  const run = Math.sqrt(1-rise*rise);
  const speed = -centerZ*6*unload*(1-unload)/(.31*trip.duration_ms*.001*cos);
  const winchZ = centerZ+3.04*cos-.32*sin, winchY = centerY+3.04*sin+.32*cos;
  const hookZ = carZ+fit.tow*run-fit.eye*rise, hookY = y+fit.tow*rise+fit.eye*run;
  const reel = smooth((t-.745)/.047);
  return {
    cabZ, centerZ, centerY, pitch, tipZ, lower, winchZ, winchY,
    hookZ:hookZ+(winchZ-hookZ)*reel, hookY:hookY+(winchY-hookY)*reel,
    carZ, carY:y, carPitch:Math.asin(rise), wheelSpeed:speed/fit.radius,
  };
}

export type LongbedFrame = ReturnType<typeof longbedMotion>;
