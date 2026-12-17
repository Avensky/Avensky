// Held actual regional source geometry and graph only; no activation.
import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterEStreetNorthIntegration} from '../frontend/src/worldBuilder/generation/sweetwaterEStreetNorthIntegration.mjs';
const c=buildSweetwaterEStreetNorthIntegration(adaptSouthBayRoads().roads),r=c.receipt;
console.log(JSON.stringify({activation:c.activation,parts:c.parts.map(p=>({id:p.id,structure:p.structure,fillAllowed:p.fillAllowed,
 rows:p.rows.length,packed:p.pavement.rows.length,maxPlanError:p.pavement.maxPlanError,maxSurfaceError:p.pavement.maxSurfaceError})),
 edgeSeams:c.edgeSeams,crossings:c.crossings,raw:c.raw,fitted:c.fitted,
 receipt:{triangles:r.triangles,mouthCorrection:r.mouthCorrection,guides:c.guides.length,composedGuides:c.allGuides.length,
  probes:r.contacts.reduce((n,x)=>n+x.probes,0),missing:r.contacts.reduce((n,x)=>n+x.missing,0),
  maxHeightError:Math.max(...r.contacts.map(x=>x.maxHeightError)),
  maxNodeSeam:Math.max(...r.nodeSeams.map(x=>x.gap)),
  residualNodeSeams:r.nodeSeams.filter(x=>x.gap>1e-8),contacts:r.contacts},
 signage:c.signage,missingMovements:c.missingMovements,pending:c.pending,
 status:'Held packed source and directed guide graph only. No installed world, native replay or actual reference-render acceptance.'},null,2));
