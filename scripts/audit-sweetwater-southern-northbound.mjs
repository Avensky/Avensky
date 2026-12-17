// Source geometry and graph evidence; this does not activate the candidate.
import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterSouthernNorthbound} from '../frontend/src/worldBuilder/generation/sweetwaterSouthernNorthbound.mjs';
const c=buildSweetwaterSouthernNorthbound(adaptSouthBayRoads().roads);
console.log(JSON.stringify({activation:c.activation,ports:{start:c.start,hStart:c.hStart,hJoin:c.hJoin,merge:c.merge,
 fork:c.fork,straightCore:c.target},cuts:{main:c.mainCut,retainedStart:c.retainedStart,h:c.hCut,core:c.coreCut},
 pieces:c.parts.map(p=>({id:p.id,rawRows:p.rows.length,packedRows:p.pavement.rows.length,
  maxPlanError:p.pavement.maxPlanError,maxSurfaceError:p.pavement.maxSurfaceError})),
 receipt:c.receipt,seams:c.seams,opening:c.opening,drop:c.drop,exitDecision:c.exitDecision,
 raw:c.raw,fitted:c.fitted,pending:c.pending,missingMovements:c.missingMovements,
 status:'Held candidate NB source and lane transitions. Opposite braid, regional terrain, native replay and runtime reference match remain blocked.'},null,2));
