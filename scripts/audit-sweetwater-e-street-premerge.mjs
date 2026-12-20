// Source fit and clearance receipt only; no native activation.
import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterEStreetPremerge} from '../frontend/src/worldBuilder/generation/sweetwaterEStreetPremerge.mjs';
const c=buildSweetwaterEStreetPremerge(adaptSouthBayRoads().roads);
console.log(JSON.stringify({activation:c.activation,signal:c.signal,nbPort:c.nbPort,retainedNBRows:c.retainedNBRows.length,
 nativeMainPort:c.mainPort,prospectiveOuterPort:c.exitPort,pendingNode:c.pendingNode,
 localCut:c.cut,localEnd:c.end,parts:c.parts.map(p=>({id:p.id,structure:p.structure??null,rawRows:p.rows.length,packedRows:p.pavement.rows.length,maxPlanError:p.pavement.maxPlanError,maxSurfaceError:p.pavement.maxSurfaceError})),
 receipt:c.receipt,seams:c.seams,open:{from:c.open.from,to:c.open.to,continuation:c.open.continuation,wallAreas:c.open.wallAreas,fillAllowed:c.open.fillAllowed},
 raw:c.raw,fitted:c.fitted,missingMovements:c.missingMovements,pending:c.pending,
 status:'Held real-port E Street premerge alternative. No full regional install, native transition replay or runtime reference match.'},null,2));
