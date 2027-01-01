// Node 24. No installation, private geometry or game session is needed to export.
import { readFileSync } from "node:fs";
import { gradedIslandRoute } from "./src/worldBuilder/roads/coronadoIslandGrade.ts";

export function islandAuditRows() {
  return ["toBridge","fromBridge"].flatMap(direction => {
    const {mapped,points,stations} = gradedIslandRoute(direction);
    function profile(m) {
      let end = stations.findIndex((station,i)=>i>0 && station>=m);
      if (end<0) end = stations.length-1;
      const a=points[end-1], b=points[end], length=stations[end]-stations[end-1];
      const t=Math.max(0,Math.min(1,(m-stations[end-1])/length));
      return [...a.map((v,i)=>v+(b[i]-v)*t), (b[2]-a[2])/length, (a[0]-b[0])/length];
    }
    return mapped.stops.map(({id,distanceM},i) => {
      // Stay inside this approach, even between two close intersections.
      // For the departure only, sample the first section in travel order.
      const before=i>0, span=Math.min(24,before?distanceM-mapped.stops[i-1].distanceM:mapped.stops[1].distanceM);
      const probes=[0,.25,.5,.75,1].map(t=>profile(distanceM+(before?t-1:t)*span));
      return {direction,id,probes};
    });
  });
}

// Whitelist the exact expected public direction/stop pairs. A missing row,
// duplicate, unknown field or invalid count makes the hosted audit fail.
export function verifiedIslandRows(log) {
  const expected=new Set(islandAuditRows().map(row=>row.direction+" "+row.id));
  const results=[];
  for (const line of log.split(/\r?\n/)) {
    if (!line.startsWith("Island approach ")) continue;
    const row=/^Island approach (toBridge|fromBridge) ([a-z0-9-]+) road=([0-5]) ground=([0-5]) unmatched=([0-5]) unavailable=([0-5])$/.exec(line);
    if (!row || !expected.delete(row[1]+" "+row[2]) || row.slice(3).reduce((sum,count)=>sum+Number(count),0)!==5)
      throw Error("Invalid island approach result");
    results.push(line);
  }
  if (expected.size) throw Error("Missing island approach result");
  return results;
}

if (import.meta.main) {
  const path=process.argv[2];
  if (path) console.log(verifiedIslandRows(readFileSync(path,"utf8")).join("\n"));
  else console.log(JSON.stringify(islandAuditRows()));
}
