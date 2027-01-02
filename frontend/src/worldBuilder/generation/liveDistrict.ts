import { editorApplyRequestBytes, LIVE_EDITOR_REQUEST_BYTES } from "../document/editorApplyRequest.ts";
import type { WorldLayout } from "../document/layoutDocument.ts";
import { mapExport, regionalCellLimit } from "../document/mapDocument.ts";
import { lakeMap } from "./lakeAster.ts";
import { livePieceLimit } from "./landscapePlacement.ts";

// Measure the compact UTF-8 frame that requestSocial sends. The transport caps
// the entire message at 1 MiB, even though the document parser accepts 2 MiB.
// Reserve room for saving to an existing world and testing a selected vehicle.
export function checkLiveDistrict(doc:WorldLayout, description?:string) {
  const pieces=doc.objects.length;
  if(pieces>livePieceLimit)
    throw Error(`This district has ${pieces} pieces. Live tests allow 2,048. Use fewer blocks or less scenery.`);
  const map=lakeMap(doc,description);
  const limit=regionalCellLimit(doc,5000);
  if(map.cell.some(size=>size>limit))
    throw Error("Live tests allow a district up to "+limit/1000+" km across. Choose a smaller area.");
  const bytes=editorApplyRequestBytes({
    world_id:Number.MAX_SAFE_INTEGER,test_vehicle:"v".repeat(96),document:JSON.parse(mapExport(map)),
  });
  if(bytes>LIVE_EDITOR_REQUEST_BYTES)
    throw Error("This district exceeds the 1 MiB live request limit. Choose a smaller area or reduce detail.");
  return {pieces,bytes};
}
