// Source-only regional cut and bank fit receipt; never installs map assets.
import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterRegionalWaterway,screenSweetwaterWaterwayProtectedRoads} from '../frontend/src/worldBuilder/generation/sweetwaterRegionalWaterway.mjs';
const fit=buildSweetwaterRegionalWaterway(),roads=adaptSouthBayRoads().roads;
console.log(JSON.stringify({activation:fit.activation,nativeCut:fit.nativeCut,knots:fit.knots,
  ...fit.receipt,rawCrossings:fit.crossings,fittedCrossings:fit.fittedCrossings,
  protectedRoads:screenSweetwaterWaterwayProtectedRoads(fit,roads),
  status:'Held: dry eastern road tails conflict with the fitted channel; native Bayside trail junctions, terrain ownership, rail and runtime replay are unresolved.',
},null,2));
