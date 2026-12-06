import { withHighwayLamps } from "../worldBuilder/generation/highwayLamps.ts";
import type { WorldLayout } from "../worldBuilder/document/layoutDocument.ts";
import { railObjects } from "../worldBuilder/fences/railRuns.ts";

const fitted=new WeakMap<WorldLayout,WorldLayout>();
export function fittedLayout(layout:WorldLayout){
  const existing=fitted.get(layout);
  if(existing)return existing;
  const result={...layout,objects:withHighwayLamps(railObjects(layout.objects))};
  fitted.set(layout,result);
  return result;
}
