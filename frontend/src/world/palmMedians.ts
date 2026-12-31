import { plantingSites } from "../worldBuilder/roads/intersectionMedian.ts";
import medians from "../../../avenlab-server/src/world/palmMedians.json" with {type:"json"};
import { avenueBrush } from "./palmAvenue.ts";
import { gardenBrush } from "./palmGarden.ts";

type P=number[];
type Site=[number,number,number];
const edge=(r:P,t:number,h=0):Site=>[r[0],r[1]+(r[3]-r[1])*t+h,r[2]+(r[4]-r[2])*t];
const curb=7, mulch=13, gravel=10;

export function palmMedians() {
  const g=avenueBrush(),plant=gardenBrush(7526,true);
  for(const [index,bed] of medians.beds.entries()) {
    const concrete=medians.concrete[index];
    const margin=(r:P)=>Math.min(.5,.24/(r[4]-r[2]));
    for(let k=1;k<bed.length;k++) {
      const a=bed[k-1],b=bed[k],u=margin(a),v=margin(b);
      const tip=concrete[k-1];
      // Caps and edge bands sit on the raised surface. Keep the native
      // diagonal through each panel with the soil just below the curb.
      // The turn-lane separator is a single continuous cap. On the wider
      // bed only the concrete shoulders stand above the planting surface.
      const rise=tip?.018:0;
      g.quad(tip?curb:mulch,edge(a,0,rise),edge(a,1,rise),edge(b,1,rise),edge(b,0,rise));
      for(const d of [0,1]) {
        const dir=d?-1:1;
        g.quad(curb,edge(a,d,-.18),edge(a,d,.018),edge(b,d,.018),edge(b,d,-.18));
        if(tip)continue;
        g.quad(curb,edge(a,d,.018),edge(a,d+dir*u,.018),edge(b,d+dir*v,.018),edge(b,d,.018));
        g.quad(gravel,edge(a,d+dir*u,.01),edge(a,d+dir*u*1.6,.01),
          edge(b,d+dir*v*1.6,.01),edge(b,d+dir*v,.01));
      }
    }
    for(const row of [bed[0],bed.at(-1)!])
      g.quad(curb,edge(row,0,.018),edge(row,1,.018),edge(row,1,-.18),edge(row,0,-.18));
    // No trunks in a pocket taper or near a pedestrian crossing. Use
    // existing registered plants so their real mesh and distant LOD agree.
    for(const {row,index,t,tree} of plantingSites(bed,concrete)) {
      const root=edge(row,t);
      if(tree) plant.palm(root,6.7+plant.random()*2.1);
      else if(index%4===1) plant.agave(root,.58+plant.random()*.18);
      else plant.bush(root,.47+plant.random()*.17,index%5<2);
    }
  }
  return [...g.finish(),...plant.finish()];
}
