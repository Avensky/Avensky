// Held rail source / clearance receipt, not a native-world installation.
import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterRegionalRail,SWEETWATER_RAIL} from '../frontend/src/worldBuilder/generation/sweetwaterRegionalRail.mjs';
const c=buildSweetwaterRegionalRail(adaptSouthBayRoads().roads),s=c.source;
console.log(JSON.stringify({
 activation:c.activation,widths:SWEETWATER_RAIL,
 north:{cut:s.north.cut,port:s.north.port},
 south:{index:s.south.index,port:s.south.port,oldSceneryPort:s.south.oldSceneryPort,retainedNativeRows:s.south.retainedRows.length},
 rawRows:s.rows.length,packedRows:c.packed.rows.length,deckObjects:c.deck.length,
 maxPlanError:c.packed.maxPlanError,maxSurfaceError:c.packed.maxSurfaceError,receipt:c.receipt,
 raw:c.raw,fitted:c.fitted,roadWallHits:c.roadWallHits,
 openSpan:{from:c.openSpan.rows[0],to:c.openSpan.rows.at(-1),fillAllowed:c.openSpan.fillAllowed,
  waterArea:c.openSpan.waterArea,trailAreas:c.openSpan.trailAreas,railWallSites:c.openSpan.railWallSites},
 missingMovements:c.missingMovements,
 status:'Held regional rail source fit. No native rail install, actual runtime render, native movement replay or final reference acceptance.'
},null,2));
