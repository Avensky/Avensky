// Held candidate source only. No activation or regional runtime claim.
import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterDirectEStreetExit} from '../frontend/src/worldBuilder/generation/sweetwaterDirectEStreetExit.mjs';
const c=buildSweetwaterDirectEStreetExit(adaptSouthBayRoads().roads);
console.log(JSON.stringify({activation:c.activation,ports:{fork:c.fork,source:c.source,mid:c.mid,signal:c.signal},
 cuts:{fork:c.forkIndex,bridgeStart:c.bridgeStart,bridgeEnd:c.bridgeEnd,signalEnd:c.signalEnd},
 pieces:c.parts.map(p=>({id:p.id,structure:p.structure,fillAllowed:p.fillAllowed,rawRows:p.rows.length,packedRows:p.pavement.rows.length,
 maxPlanError:p.pavement.maxPlanError,maxSurfaceError:p.pavement.maxSurfaceError})),
 receipt:c.receipt,seams:c.seams,nodeSeams:c.nodeSeams,opening:[c.open1,c.full1,c.open2,c.full2],exitDecision:c.exitDecision,raw:c.raw,fitted:c.fitted,
 pending:c.pending,missingMovements:c.missingMovements,status:'Held independent I-5 S exit. High feeder/return and actual regional runtime still pending.'},null,2));
