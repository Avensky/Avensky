import { palmDivider } from "./palmMedians.ts";
import { palmNinth, palmSection, palmThrough } from "./streetSection.ts";

// Imperial Beach, Palm Avenue Complete Multimodal Corridor Project,
// May 2026 environmental review, existing aerial at Delaware (p. 3294).
// Fit the movements to the installed deck and its existing median taper.
export const palmFork = {
  opening: [4274,4328], full:4368, taper:4381, gantry:4357,
  arrows: [4337,4361], receiving:4268,
  right:{crossover:4390, full:4368, arrow:4344, exit:4330, rejoin:4260},
} as const;

// Keep stable indices for the two through guides, then the two Beach
// turns. The bus bay and Delaware slip are separate curb movements.
export function forkApproach(row:number[]) {
  const [x,,c,north]=row;
  const {outer,through,split}=palmThrough(row);
  const yellow=palmDivider(x,c,-1)-.12;
  const approach=x>=palmFork.opening[1] && x<=palmNinth.full;
  const full=approach && x<=palmFork.full;
  const turn=full ? (split+yellow)/2 : c-palmSection.edge(0);
  const lane=<M extends string>(left:number,right:number,move:M)=>
    ({center:(left+right)/2,width:right-left,move});
  const straight=x<=palmNinth.full?"strand":"palm";
  const lanes=[
    lane(outer,through,straight),lane(through,split,straight),
    ...approach?[lane(split,turn,"beach")]:[],
    ...full?[lane(turn,yellow,"beach")]:[],
  ];
  const curb=x<=palmNinth.crossing && x>=palmNinth.shift
    ? lane(c-palmSection.traffic,outer,x>palmNinth.merge?"merge":"stop")
    : x<=palmFork.right.full && x>=palmFork.right.exit ? lane(north,outer,"right") : undefined;
  return {outer,through,split,turn,yellow,lanes,curb};
}
