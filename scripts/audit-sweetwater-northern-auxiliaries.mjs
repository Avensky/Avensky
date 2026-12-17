// Held source-only evidence. Neither a regional installation nor a
// driver replay: do not infer runtime acceptance from this receipt.
import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterNorthernAuxiliaries} from '../frontend/src/worldBuilder/generation/sweetwaterNorthernAuxiliaries.mjs';
const candidate=buildSweetwaterNorthernAuxiliaries(adaptSouthBayRoads().roads);
const summary=dir=>({
  direction:dir.direction,length:dir.source.length,
  tapersFromNativeBoundary:dir.source.tapers,
  laneGuides:dir.laneGuides.length,
  compoundSeam:{innerEdgeResidual:dir.seam.innerEdgeResidual,outerEdgeResidual:dir.seam.outerEdgeResidual},
  ...dir.receipt,
});
console.log(JSON.stringify({activation:candidate.activation,
  south:summary(candidate.south),north:summary(candidate.north),
  raw:candidate.raw,fitted:candidate.fittedScreen,
  status:'Source-only northern candidate. Regional export, native movement replay and runtime comparisons remain held.',
},null,2));
