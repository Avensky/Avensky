import {readFileSync} from 'node:fs';
import {buildSweetwaterOwnership,planSweetwaterRoadSwap,auditSweetwaterOwnership} from '../frontend/src/worldBuilder/generation/sweetwaterOwnership.mjs';
import {southBayExitGuides} from '../frontend/src/worldBuilder/scene/southBayExitGuides.ts';
const load=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)));
const candidate=buildSweetwaterOwnership(),layout=load('../avenlab-server/src/assets/blocks/binational_practice_colliders.json').authored_layout,
 catalog=load('../frontend/src/worldBuilder/roads/southBayRoadSections.json'),receipt=auditSweetwaterOwnership(candidate,planSweetwaterRoadSwap(candidate,layout,catalog));
// Read only the existing guide planner. Its uncovered public forks are not
// new sign placements, and the final graph must replace the stale labels.
receipt.installedSignage={regressions:southBayExitGuides.regressions,uncoveredPublicForks:southBayExitGuides.otherRegionalForks,
 sweetwaterRetainedExit:southBayExitGuides.otherRegionalForks.find(f=>f.targets.includes(candidate.graph.west.retainedPublicExit.roadId)),
 candidateSignsPlaced:false};
if(process.argv.includes('--full'))console.log(JSON.stringify(receipt,null,2));
else console.log(JSON.stringify({activation:receipt.activation,roads:receipt.roads.length,surfaces:receipt.candidateSurfaces.pieces,
  triangles:receipt.candidateSurfaces.triangles,geometry:{raw:receipt.geometry.raw,packed:receipt.geometry.packed},budget:receipt.swap.budget,
  staleCatalog:receipt.swap.mismatches,legacyReview:receipt.swap.legacyReview.length,contact:{...receipt.contact,owners:undefined,belowRadius:receipt.contact.belowRadius.length},
  installedSignage:receipt.installedSignage,pending:receipt.pending},null,2));
