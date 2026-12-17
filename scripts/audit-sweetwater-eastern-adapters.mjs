// Held source-only receipt: no candidate regional install or native drive.
import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterEasternAdapters} from '../frontend/src/worldBuilder/generation/sweetwaterEasternAdapters.mjs';
const candidate=buildSweetwaterEasternAdapters(adaptSouthBayRoads().roads);
console.log(JSON.stringify({
 activation:candidate.activation,
 pairs:candidate.pairs.map(p=>({
   direction:p.direction,nativeRoad:p.native.id,nativeCut:p.cut,nativeStation:p.port.station,
   nativePortWidths:[p.port.left,p.port.right],retainedRows:p.retainedRows.length,
   seam:p.seam,retainedLaneGuides:p.retainedGuides.length,
   tails:p.tails.map(t=>({road:t.road.id,localCut:t.localCut,localStation:t.localPort.station,
     nativeGroupWidths:[t.group.left,t.group.right],coreLaneGuides:t.coreGuides.length,
     adapterLaneGuides:t.guides.length,...t.receipt})),
 })),
 raw:candidate.raw,fitted:candidate.fitted,
 fillProfileSections:candidate.fill.strips.map(s=>({id:s.id,count:s.sections.length})),
 supersededRoads:candidate.supersededRoads,missingMovements:candidate.missingMovements,
 status:'Source-only dry-tail candidate; I-805 reattachments, terrain ownership, regional export, native movement replay and runtime comparison remain held.',
},null,2));
