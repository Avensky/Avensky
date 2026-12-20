// Raw held source only. Do not treat this as packed/native acceptance.
import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {ribbonPort} from '../frontend/src/worldBuilder/generation/sweetwaterRegionalPorts.mjs';
import {fitSweetwaterEStreetNorthSource} from '../frontend/src/worldBuilder/generation/sweetwaterEStreetNorthMerge.mjs';
const native=adaptSouthBayRoads().roads,tail=native.find(r=>r.id==='e-street-to-i5-north');
const c=fitSweetwaterEStreetNorthSource(ribbonPort(tail,40));
console.log(JSON.stringify({activation:c.activation,source:c.source,first:c.first,second:c.second,target:c.target,
 cuts:{core:c.coreCut,merge:c.mergeIndex,dropStart:c.dropStart,dropEnd:c.dropEnd},fits:c.fits,seams:c.seams,
 rawReferenceClear:c.rawReferenceClear,crossingOrder:c.crossingOrder,hits:c.hits,pending:c.pending},null,2));
