import { readFileSync, writeFileSync } from "node:fs";
import { buildCoronadoStreetNetwork, makeGradeGuides, streetGrid } from "./src/worldBuilder/roads/coronadoStreetNetwork.ts";
import { caysCrossings, crossingGuides } from "./src/worldBuilder/roads/caysCrossings.ts";
import { buildCaysRepairAlignment } from "./src/worldBuilder/roads/caysRepairAlignment.ts";
import { buildCaysNorthPavement } from "./src/worldBuilder/roads/caysNorthPavement.ts";
import { buildReviewedSections } from "./src/worldBuilder/roads/coronadoStreetSections.ts";

const args=process.argv.slice(2);
const usage="node build-coronado-streets.mjs output.json [--navd88-at-zero METRES [--inventoried-sections | --sections reviewed.json]]";
if (args.length===1 && args[0]==="--help") {
  console.log(usage);
} else {
  if(![1,3,4,5].includes(args.length) || args[0].startsWith("--") || (args.length>1 &&
      (args[1]!=="--navd88-at-zero" || !args[2].trim() || !Number.isFinite(Number(args[2])))) ||
      (args.length===4 && args[3]!=="--inventoried-sections") || (args.length===5 && args[3]!=="--sections"))throw Error(usage);
  const network=buildCoronadoStreetNetwork();
  const output={...network, caysBaySurvey:buildCaysRepairAlignment(streetGrid)};
  if(network.caysPassage)output.caysCrossings=caysCrossings;
  if(args.length>1) {
    output.navd88AtZero=Number(args[2]);
    output.gradeGuides=makeGradeGuides(network.roads,output.navd88AtZero);
    if(network.caysPassage)output.caysCrossingGuides=crossingGuides(output.navd88AtZero);
  }
  if(args.length>=4) {
    const sections=args.length===4 ? network.sectionCandidates : JSON.parse(readFileSync(args[4],"utf8"));
    if(!Array.isArray(sections))throw Error("Expected an array of reviewed street sections");
    output.pavement=buildReviewedSections(network.roads,sections,output.navd88AtZero);
    if(args[3]==="--inventoried-sections" && network.caysPassage)
      output.caysPavement=buildCaysNorthPavement(network.caysPassage,output.navd88AtZero);
  }
  writeFileSync(args[0],JSON.stringify(output));
  console.log(network.roads.length,"street segments;",network.nodes.length,"source nodes;",network.turns.length,"reviewed connections");
}
