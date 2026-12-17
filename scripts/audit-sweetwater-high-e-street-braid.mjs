// Held source evidence only; not a regional runtime or collider receipt.
import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterHighEStreetBraid} from '../frontend/src/worldBuilder/generation/sweetwaterHighEStreetBraid.mjs';
const c=buildSweetwaterHighEStreetBraid(adaptSouthBayRoads().roads);
console.log(JSON.stringify({activation:c.activation,ports:{fork:c.fork,source:c.source,mid:c.mid,target:c.target,merge:c.merge},
 cuts:{opening:c.openIndex,highFork:c.fi,directMerge:c.di,signalCut:c.signalCut},spans:c.prior.spans,
 pieces:c.parts.map(p=>({id:p.id,structure:p.structure,fillAllowed:p.fillAllowed,rawRows:p.rows.length,packedRows:p.pavement.rows.length,
 maxPlanError:p.pavement.maxPlanError,maxSurfaceError:p.pavement.maxSurfaceError})),
 receipt:c.receipt,seams:c.seams,exitDecision:c.exitDecision,raw:c.raw,fitted:c.fitted,
 pending:c.pending,missingMovements:c.missingMovements,status:'Held full downstream source braid; no installed map, authoritative native replay or reference-render acceptance.'},null,2));
