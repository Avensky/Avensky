// Held trial only; no activation, installed world change or native replay.
import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterWestboundFeeder} from '../frontend/src/worldBuilder/generation/sweetwaterWestboundFeeder.mjs';
const c=buildSweetwaterWestboundFeeder(adaptSouthBayRoads().roads);
console.log(JSON.stringify({activation:c.activation,accepted:c.accepted,reason:c.reason,direction:c.direction,
 parts:c.parts.map(p=>({id:p.id,rows:p.rows.length,packed:p.pavement.rows.length,maxPlanError:p.pavement.maxPlanError,maxSurfaceError:p.pavement.maxSurfaceError})),
 seams:c.seams,raw:c.raw,fitted:c.fitted,receipt:c.receipt,missingMovements:c.missingMovements,signage:c.signage},null,2));
