import type { V3 } from "../../document/layoutDocument.ts";
import { distance } from "../linkCurves.ts";
import { groundHeight, type Ground } from "./corridor.ts";
import { shoulderSection } from "./shoulder.ts";
import { wheelTracks } from "./tracks.ts";

type Survey = {
  read: (x: number, z: number) => Ground;
  datum?: string;
  halfWidthM: number;
  shoulderM: number;
  maxStepM: number;
  maxSlope: number;
};

function mix(a: V3, b: V3, t: number): V3 {
  return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];
}

/** Offline cross-sections of an eased profile. Interpolate existing mitered
 * rails before sampling so adding stations never changes a bend's footprint.
 * Positive excess is ground above the proposed surface, in game metres.
 */
export function surveyStrip(profile: Parameters<typeof wheelTracks>[0], survey: Survey) {
  const { halfWidthM, shoulderM, maxStepM, maxSlope } = survey;
  if (![halfWidthM,shoulderM,maxStepM,maxSlope].every(v => Number.isFinite(v) && v > 0))
    throw Error("Invalid strip dimensions");
  const { path } = profile;
  // Include one extra outward observation to constrain both tie-in slopes.
  const reach = halfWidthM + shoulderM + maxStepM;
  const [negative, positive] = wheelTracks(profile, 2*reach);
  const slopes = profile.banks.map(bank => Math.tan(bank*Math.PI/180));
  const stretch = positive.path.reduce((max,p,i) => Math.max(max,distance(p,path[i])/reach),1);
  const pavementSteps = Math.max(1, Math.ceil(halfWidthM*stretch/maxStepM));
  const shoulderSteps = Math.max(1, Math.ceil(shoulderM*stretch/maxStepM));
  const perRow = 1 + 2*(pavementSteps + shoulderSteps + 1);
  let remaining = 100_000, missing = 0, stationM = 0;
  function read([x,,z]: V3) {
    const ground = survey.read(x,z);
    const y = groundHeight(ground);
    if (ground.kind === "measured" && ground.datum !== survey.datum)
      throw Error("Measured elevation requires the design datum");
    if (y === null) missing++;
    return ground;
  }
  const sections = [];
  for (let i=1; i<path.length; i++) {
    const run = distance(path[i-1],path[i]);
    const longest = Math.max(run, ...[negative,positive].map(r => distance(r.path[i-1],r.path[i])));
    const steps = Math.max(1, Math.ceil(longest/maxStepM));
    remaining -= (steps + (i === 1 ? 1 : 0))*perRow;
    if (remaining < 0) throw Error("Strip exceeds survey budget");
    for (let j=i === 1 ? 0 : 1; j<=steps; j++) {
      const t = j/steps, center = mix(path[i-1],path[i],t);
      const outer = mix(positive.path[i-1],positive.path[i],t);
      // Interpolate crossfall directly. Subtracting elevated world-space
      // heights can round an allowed six-degree bank past the limit.
      const slope = slopes[i-1] + t*(slopes[i]-slopes[i-1]);
      const bankDeg = j === steps ? profile.banks[i] : Math.atan(slope)*180/Math.PI;
      const at = (offsetM: number): V3 => {
        const [x,,z] = mix(center,outer,offsetM/reach);
        return [x,center[1]+offsetM*slope,z];
      };
      const pavement = Array.from({length:2*pavementSteps+1}, (_, k) => {
        const offsetM = halfWidthM*((k-pavementSteps)/pavementSteps);
        const design = at(offsetM), ground = read(design);
        const excessM = ground.kind === "unsurveyed" ? null : ground.y-design[1];
        return {offsetM, design, ground, excessM};
      });
      const shoulders = [-1,1].map(side => {
        const edge = side < 0 ? pavement[0] : pavement.at(-1)!;
        const reading = (offsetM: number) => ({
          offsetM, ground: read(at(side*(halfWidthM+offsetM)))
        });
        const readings = [{offsetM:0, ground:edge.ground}];
        for (let k=1; k<=shoulderSteps; k++) readings.push(reading(shoulderM*k/shoulderSteps));
        const beyond = reading(shoulderM + maxStepM/stretch);
        const decision = shoulderSection(center[1],edge.offsetM,bankDeg,readings,maxSlope,beyond);
        // Keep the sampled plan location, never the extended bank height.
        const [x,,z] = at(side*(halfWidthM+readings.at(-1)!.offsetM));
        return {side, readings, beyond, decision, outerXZ:[x,z] as const};
      });
      const cuts = pavement.filter(p => p.excessM !== null && p.excessM > 1e-5);
      sections.push({stationM:stationM+run*t, center, bankDeg, pavement, cuts, shoulders});
    }
    stationM += run;
  }
  return {sections, missing};
}
