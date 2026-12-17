// Held source evidence. No installed road, sign, collider or runtime claim.
import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterHighReturn} from '../frontend/src/worldBuilder/generation/sweetwaterHighReturn.mjs';
const c=buildSweetwaterHighReturn(adaptSouthBayRoads().roads);
console.log(JSON.stringify({activation:c.activation,ports:{high:c.source,mid:c.mid,return:c.target,merge:c.merge,hFork:c.fork,hStart:c.hStart},
 cuts:{western:c.west.localCut,high:c.highCut,priorHighBridgeEnd:c.direct.sb.highBridgeEnd,merge:c.mi,hFork:c.fi},
 pieces:c.parts.map(p=>({id:p.id,structure:p.structure,fillAllowed:p.fillAllowed,rawRows:p.rows.length,packedRows:p.pavement.rows.length,
 maxPlanError:p.pavement.maxPlanError,maxSurfaceError:p.pavement.maxSurfaceError})),
 retainedHighSpans:c.prefix.spans,receipt:c.receipt,seams:c.seams,exitDecision:c.exitDecision,raw:c.raw,fitted:c.fitted,
 pending:c.pending,missingMovements:c.missingMovements,status:'Held downstream high return and H fork. High E Street fork/shared receiver and actual regional runtime still pending.'},null,2));
