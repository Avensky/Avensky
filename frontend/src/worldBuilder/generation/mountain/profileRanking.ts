import { distance } from "../linkCurves.ts";
import { contourPath, type contourReader, type CurveLimit } from "./corridor.ts";
import type { Control } from "./profile.ts";
import { compareProfileCost } from "./profileCost.ts";

type Option = { id: string; keys: readonly Control[] };
type Cost = Extract<ReturnType<typeof compareProfileCost>, { deltaM2: number }>;
type Ranked = { id: string; cost: Cost };
type Blocked = { id: string; blocked: "controls" | "roll" | "linear" | "eased"; row: number };

function samePin(a: Control, b: Control) {
  return a.bankDeg === b.bankDeg && a.design.every((v,i) => v === b.design[i]);
}

// Compare complete alternatives with fixed end pins. The cheaper linear
// arrival at a row need not stay cheaper once both adjacent curves ease.
// This ranks only the supplied shortlist, never a pruned search frontier.
export function rankProfileCosts(options: readonly Option[], curve: CurveLimit,
    maxRollDegPerM: number, read: ReturnType<typeof contourReader>, maxStepM: number) {
  if (!options.length || options.some(o => !o.id.trim() || o.keys.length < 2) ||
      new Set(options.map(o => o.id)).size !== options.length)
    throw Error("Expected distinct profile IDs and two or more controls");
  if (![maxRollDegPerM,maxStepM].every(v => Number.isFinite(v) && v > 0) ||
      typeof read.reviewSpan !== "function") throw Error("Invalid roll limit or collision survey");

  const pins = options[0].keys;
  const ranked: Ranked[] = [], blocked: Blocked[] = [];
  for (const {id,keys} of options) {
    if (!samePin(pins[0],keys[0]) || !samePin(pins.at(-1)!,keys.at(-1)!))
      throw Error("Profile endpoints must match");
    // Reapply contour feasibility to each full design. The cost comparison
    // below surveys the complete spans, including the collision face cuts.
    const rows = keys.map(({design,bankDeg}) => {
      if (!Number.isFinite(bankDeg) || Math.abs(bankDeg) > 6) throw Error("Invalid bank");
      return [{design,ground:read(design[0],design[2])}];
    });
    const {blockedRow} = contourPath(rows,.16,undefined,curve);
    if (blockedRow !== undefined) {
      blocked.push({id,blocked:"controls",row:blockedRow});
      continue;
    }
    const roll = keys.findIndex((key,i) => i > 0 && Math.abs(key.bankDeg-keys[i-1].bankDeg) >
      maxRollDegPerM * distance(keys[i-1].design,key.design) + 1e-9);
    if (roll !== -1) {
      blocked.push({id,blocked:"roll",row:roll});
      continue;
    }
    const cost = compareProfileCost(keys,curve.halfCurveM,maxRollDegPerM,read,maxStepM);
    if (cost.blocked !== undefined) blocked.push({id,...cost});
    else ranked.push({id,cost});
  }

  // Stable sort retains input order on equal area and length. Both
  // comparisons use exactly the same feasible set.
  const by = (stage: "linear" | "eased") => (a: Ranked,b: Ranked) =>
    a.cost[stage].correctionM2 - b.cost[stage].correctionM2 || a.cost.profile.lengthM - b.cost.profile.lengthM;
  const linearOrder = [...ranked].sort(by("linear")).map(r => r.id);
  return {linearOrder,ranked:ranked.sort(by("eased")),blocked};
}
