import type { regionalDimensions } from "./roadProfiles.ts";
import sections from "./regionalSections.json" with {type:"json"};

type Section = ReturnType<typeof regionalDimensions> & {starts:number[];begin:number;end:number};
const byRoad = new Map<string,Section>(Object.entries(sections));

// Persist station by chunk so a streamed-in curve starts at the same dash
// phase even if every preceding chunk is culled or edited out of the view.
export function regionalSection(id:string) {
  const cut=id.lastIndexOf("-");
  const section=byRoad.get(id.slice(0,cut));
  if(!section)return;
  const station=section.starts[Number(id.slice(cut+1))];
  if(station===undefined)return;
  return {...section,station};
}

export function laneCenters(section:Section) {
  return Array.from({length:section.lanes/2},(_,i)=>section.median/2+(i+.5)*section.laneWidth);
}
