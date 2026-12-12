// Usage: node scripts/study-mountain-roads.mjs [ridge multiplier] [max grade] [output directory]
import {mkdirSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {liveEditorBudget} from "./regional-test-budget.mjs";
import {mountainStudy,mountainSites} from "../frontend/src/worldBuilder/generation/mountainStudy.ts";
import {buildDrivingMap} from "../frontend/src/navigation/lanes/drivingLanes.ts";
import {emptyLayout,parseLayout} from "../frontend/src/worldBuilder/document/layoutDocument.ts";
import map from "../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};

const boost=Number(process.argv[2]??1.18),limit=Number(process.argv[3]??.12),out=process.argv[4];
for(const site of Object.keys(mountainSites)){
  const {stats,roads,land,waters,path}=mountainStudy(site,boost,limit);
  const objects=[...roads,...land,...waters];
  const layout=parseLayout({...emptyLayout(map.authored_layout.map_id),objects});
  const graph=buildDrivingMap(roads);
  const report={...stats,objects:objects.length,deadEnds:graph.lanes.filter(l=>!l.next.length).length,
    availableSlots:liveEditorBudget.objects-map.authored_layout.objects.length};
  console.log(JSON.stringify(report,(_,n)=>typeof n==="number"?+n.toFixed(4):n));
  if(out){
    // Deliberately wrap the partial layout so it cannot replace a complete world on import.
    mkdirSync(out,{recursive:true});
    writeFileSync(join(out,site+".study.json"),JSON.stringify({boost,limit,report,path,layout,graph})+"\n");
  }
}
