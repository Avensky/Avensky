// No runtime or native replay is inferred from the held source receipt.
import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterEastboundExit} from '../frontend/src/worldBuilder/generation/sweetwaterEastboundExit.mjs';
import {validateTerrain} from '../frontend/src/worldBuilder/document/terrainGrid.ts';
const c=buildSweetwaterEastboundExit(adaptSouthBayRoads().roads);
console.log(JSON.stringify({
 activation:c.activation,commonSeamSourceIndex:c.seamIndex,dispatchIndex:c.dispatch,
 coreCuts:c.incoming.map(t=>({road:t.road.id,cut:t.cut,sourceStation:t.road.rows[t.cut][5]})),
 nativePort:{road:c.native.id,cut:c.nativeCut,retainedRows:c.retainedRows.length},
 exitPort:{id:c.exit.id,cut:c.exit.cut,retainedRows:c.exit.retainedRows.length,to:c.exit.to},
 openingLength:c.openingLength,shoulderLength:c.shoulderLength,seams:c.seams,
 parts:c.parts.map(s=>({id:s.id,rawRows:s.rows.length,packedRows:s.pavement.rows.length,triangles:validateTerrain(s.pavement.object.terrain),
   maxPlanError:s.pavement.maxPlanError,maxSurfaceError:s.pavement.maxSurfaceError})),
 receipt:c.receipt,guideWindows:c.guideWindows,guideCount:c.allGuides.length,transitions:c.transitions,
 openReservation:{...c.reservation,rows:c.reservation.rows.length},fillParts:c.fill.strips.map(s=>s.roadId),
 exteriorEdgeGuides:c.exteriorEdges.map(e=>({part:e.part,side:e.side,points:e.points.length})),
 raw:c.raw,fitted:c.fitted,missingMovements:c.missingMovements,
 status:'Source-only common eastbound and NB exit candidate. Still missing NB east/west entry reconnections, structure/terrain ownership, regional export, native driving and actual overhead/oblique regional images.',
},null,2));
