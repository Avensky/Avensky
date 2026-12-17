// Held candidate source only; no activation or installed/runtime claims.
import {adaptSouthBayRoads} from '../frontend/src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan} from '../frontend/src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {auditSweetwaterDownstreamBraidSockets} from '../frontend/src/worldBuilder/generation/sweetwaterDownstreamBraidAudit.mjs';
import {buildSweetwaterSouthernSouthbound} from '../frontend/src/worldBuilder/generation/sweetwaterSouthernSouthbound.mjs';
const native=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan(),c=buildSweetwaterSouthernSouthbound(native,plan);
console.log(JSON.stringify({activation:c.activation,ports:{core:c.start,main:c.target,hStart:c.hStart,hTarget:c.hTarget,fork:c.fork},
 cuts:{core:c.coreCut,main:c.mainCut,h:c.hCut,hEnd:c.hEnd,retainedMainEnd:c.retainedMainEnd,highBridgeEnd:c.highBridgeEnd},
 pieces:c.parts.map(p=>({id:p.id,rawRows:p.rows.length,packedRows:p.pavement.rows.length,
  maxPlanError:p.pavement.maxPlanError,maxSurfaceError:p.pavement.maxSurfaceError})),
 receipt:c.receipt,seams:c.seams,opening:[c.openStart,c.openEnd],exitDecision:c.exitDecision,
 raw:c.raw,fitted:c.fitted,retainedHJunction:c.retainedHJunction,braidSockets:auditSweetwaterDownstreamBraidSockets(native,plan,c),pending:c.pending,missingMovements:c.missingMovements,
 status:'Held SB dry datum and H Street branch. E Street braid, regional terrain, native replay and runtime reference match still pending.'},null,2));
