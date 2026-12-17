// Reproducible source-only gate receipt. Does not regenerate or install the
// map. This script intentionally reports held gates rather than declaring a
// passing runtime acceptance from a candidate road plan.
import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {auditSweetwaterRegionalPorts,portRibbonOverlap} from '../frontend/src/worldBuilder/generation/sweetwaterRegionalPorts.mjs';
const audit=auditSweetwaterRegionalPorts(adaptSouthBayRoads().roads);
const metric=n=>Number.isFinite(n)?Math.round(n*1000)/1000:null;
const summarize=x=>x?{nativeRow:x.port.index,length:metric(x.length),
 radius:metric(1/x.maxCurvature),grade:metric(x.maxGrade),minForward:metric(x.minForward),
 riverClearance:metric(x.river?.minimum),riverCrossing:x.river?.crossesRiver??null,reason:x.reason??null}:null;
const pair=audit.coordinatedNorth.selected;
const summary={
 activation:audit.activation,
 ports:audit.candidates.map(c=>({reference:c.road,end:c.end,native:c.native,
   independentFit:summarize(c.selected),nearest:summarize(c.nearest),bestAttempt:summarize(c.bestRejected)})),
 independentConflicts:audit.transitionConflicts,
 northPair:{trials:audit.coordinatedNorth.tried,south:summarize(pair?.south),north:summarize(pair?.north),
   overlap:pair?portRibbonOverlap(pair.south.rows,pair.north.rows):null,
   retainedRoadConflicts:audit.coordinatedNorth.retainedConflicts,referenceRoadConflicts:audit.coordinatedNorth.coreConflicts},
 compoundPorts:audit.compoundPorts.map(c=>({core:c.core,end:c.end,branch:c.branch,
   combinedLanes:c.lanes,portStationOffset:metric(c.along),travelEdgeGap:metric(c.travelEdgeGap)})),
 maxRiverAxisOffset:metric(Math.max(...audit.riverOffsets.map(x=>x.distance))),
 maxRailAxisOffset:metric(Math.max(...audit.railOffsets.map(x=>Math.abs(x.offset)))),
 missingMovementRoads:audit.missingMovementRoads,
};
console.log(JSON.stringify(summary,null,2));
