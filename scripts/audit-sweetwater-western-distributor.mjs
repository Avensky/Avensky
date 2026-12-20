import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterWesternDistributor} from '../frontend/src/worldBuilder/generation/sweetwaterWesternDistributor.mjs';
const c=buildSweetwaterWesternDistributor(adaptSouthBayRoads().roads);
console.log(JSON.stringify({activation:c.activation,geometryClear:c.geometryClear,graphComplete:c.graphComplete,contactClear:c.contactClear,replaces:c.replaces,parts:c.parts.map(p=>({id:p.id,rows:p.rows.length,packed:p.pavement.rows.length,maxPlanError:p.pavement.maxPlanError,maxSurfaceError:p.pavement.maxSurfaceError})),
 raw:c.raw,fitted:c.fitted,actualEdges:c.actualEdges,routes:c.routes,forkChoices:c.forkChoices,missingMovements:c.missingMovements,receipt:c.receipt,signage:c.signage,pending:c.pending},null,2));
