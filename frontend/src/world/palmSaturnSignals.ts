import medians from "../../../avenlab-server/src/world/palmMedians.json" with {type:"json"};
import { saturnQueue, saturnSouth, saturnStop, saturnThroat } from "../worldBuilder/roads/saturnApproach.ts";
import type { CaliforniaApproach } from "../worldBuilder/roads/californiaApproach.ts";
import { avenueLanes, samplePalm } from "./palmAvenue.ts";
import { westSection } from "./palmWestSurface.ts";

// Far-side sockets sit on the raised walk or median. Aim at the queue on
// the near side, not the two receiving lanes beyond the crosswalk.
export function saturnApproaches(x:number):CaliforniaApproach[] {
  const w=x-16.9,e=x+21.2;
  const bed=medians.beds.find(rows=>rows[0][0]<=w && rows.at(-1)![0]>=w)!;
  const [,y1,z1,y2,z2]=samplePalm(bed,w);
  const {wb,eb}=avenueLanes(x+18);
  const north=westSection(w)[3]-.85,south=avenueLanes(e).s+.85;
  const arms:CaliforniaApproach[]=[
    {heading:"west",street:"SATURN BLVD",curb:[w,2.116,north],median:[w,(y1+y2)/2,(z1+z2)/2],
      left:[north-wb[5].center,north-wb[4].center],through:[3,2,1].map(i=>north-wb[i].center),right:true},
    {heading:"east",street:"SATURN BLVD",curb:[e,1.783,south],
      left:[eb[0].center-south],through:[eb[1].center-south,eb[2].center-south],right:false},
  ];
  for(const near of [saturnSouth,saturnQueue]) {
    const northbound=near===saturnSouth,far=northbound?saturnQueue:saturnSouth;
    const z=far.stop-far.dir,offset=saturnThroat(z,far)+.75;
    const [lamp,repeat]=northbound?[2.0162,1.9593]:[2.0013,2.0530];
    const centers=saturnStop(near).map(u=>u*far.dir-offset);
    arms.push({heading:northbound?"north":"south",street:"PALM AVE",
      curb:[x+far.dir*offset,lamp,z],repeater:[x-far.dir*offset,repeat,z],
      left:[centers[3],centers[2]],through:[centers[1]],right:true});
  }
  return arms;
}
