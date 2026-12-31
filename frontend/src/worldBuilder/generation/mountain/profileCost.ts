import type { V3 } from "../../document/layoutDocument.ts";
import { distance } from "../linkCurves.ts";
import { contourPath, type contourReader, groundHeight } from "./corridor.ts";
import { easeProfile, type Control } from "./profile.ts";

// Resurvey both profiles on the same collision terrain. Do not mix source
// measurements at the pins with terrain heights at newly eased stations.
export function compareProfileCost(keys: readonly Control[], halfCurveM: number,
    maxRollDegPerM: number, read: ReturnType<typeof contourReader>, maxStepM: number) {
  if (typeof read.reviewSpan !== "function") throw Error("Profile cost requires collision span evidence");
  const profile = easeProfile(keys, halfCurveM, maxRollDegPerM);
  const score = (path: readonly V3[]) => {
    const rows = path.map(design => [{design, ground: read(design[0],design[2])}]);
    const result = contourPath(rows,.16,{read,maxStepM});
    if (result.blockedRow !== undefined) return {blockedRow:result.blockedRow} as const;
    // Signed area = fill - cut. contourPath integrates fill + cut with
    // exact zero crossings between successive collision observations.
    const {observations,correctionM2} = result;
    let signed = 0;
    for (let i = 1; i < observations.length; i++) {
      const a = observations[i-1], b = observations[i];
      const left = a.design[1] - groundHeight(a.ground)!;
      const right = b.design[1] - groundHeight(b.ground)!;
      signed += distance(a.design,b.design) * (left + right) / 2;
    }
    return {correctionM2, cutM2:Math.max(0,(correctionM2-signed)/2),
      fillM2:Math.max(0,(correctionM2+signed)/2), observations} as const;
  };
  const linear = score(keys.map(k => k.design));
  if (linear.blockedRow !== undefined) return {blocked:"linear",row:linear.blockedRow} as const;
  const eased = score(profile.path);
  if (eased.blockedRow !== undefined) return {blocked:"eased",row:eased.blockedRow} as const;
  return {linear,eased,deltaM2:eased.correctionM2-linear.correctionM2,profile} as const;
}
