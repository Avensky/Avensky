// Held regional source geometry only. No installed runtime claim.
import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterEastboundEntry} from '../frontend/src/worldBuilder/generation/sweetwaterEastboundEntry.mjs';
import {validateTerrain} from '../frontend/src/worldBuilder/document/terrainGrid.ts';
const c=buildSweetwaterEastboundEntry(adaptSouthBayRoads().roads),e=c.entry;
console.log(JSON.stringify({
 activation:c.activation,geometryReviewPending:c.geometryReviewPending,
 entry:{id:e.id,from:e.from,originalTo:e.originalTo,cut:e.cut,retainedRows:e.retainedRows.length,
   waypoints:e.waypoints,replacementLength:e.replacementLength,originalTailLength:e.originalTailLength},
 mergeIndex:c.mergeIndex,shoulderLength:c.shoulderLength,taperLength:c.taperLength,seams:c.seams,
 parts:c.parts.map(p=>({id:p.id,rawRows:p.rows.length,packedRows:p.pavement.rows.length,
   triangles:validateTerrain(p.pavement.object.terrain),maxPlanError:p.pavement.maxPlanError,maxSurfaceError:p.pavement.maxSurfaceError})),
 receipt:c.receipt,guideCount:c.allGuides.length,
 openReservations:c.fill.openSpans.map(s=>({road:s.roadId,range:s.range,rows:s.rows.length})),
 deferredOpenReservations:c.deferredOpenSpans.map(s=>({road:s.roadId,range:s.range,rows:s.rows.length})),
 raw:c.raw,fitted:c.fitted,missingMovements:c.missingMovements,
 status:'Held expanded regional right-loop alternative. No runtime render, native replay, or final reference-footprint acceptance.',
},null,2));
