import { palmDivider } from "./palmMedians.ts";
import { palmSection } from "./streetSection.ts";

// Imperial Beach, Palm Avenue Complete Multimodal Corridor Project,
// May 2026 environmental review, existing aerial at Delaware (p. 3294).
// Fit the movements to the installed deck and its existing median taper.
export const palmFork = {
  opening: [4274,4328], full:4368, taper:4381, gantry:4357,
  arrows: [4337,4361], receiving:4268,
} as const;

// From the north curb toward the median, westbound traffic travels in -X.
// The inside lane becomes left-only. Only the second left uses median space.
export function forkApproach([x,,c,north]:number[]) {
  // Parking widens the north curb farther east. It is outside the bike lane.
  const bike=x<4400?north+palmSection.shoulder:c-palmSection.traffic;
  const through=c-palmSection.edge(2), split=c-palmSection.edge(1);
  const yellow=palmDivider(x,c,-1)-.12;
  const approach=x>=palmFork.opening[1],signed=x<palmFork.taper;
  const full=approach && x<=palmFork.full;
  const turn=full ? (split+yellow)/2 : c-palmSection.edge(0);
  const lane=(left:number,right:number,move:"strand"|"beach"|"palm")=>
    ({center:(left+right)/2,width:right-left,move});
  const straight=signed?"strand":"palm";
  const lanes=[lane(bike,through,straight),lane(through,split,straight)];
  if(approach) lanes.push(lane(split,turn,signed?"beach":"palm"));
  if(full) lanes.push(lane(turn,yellow,"beach"));
  return {bike,through,split,turn,yellow,lanes};
}
