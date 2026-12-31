import { approachPlan } from "../worldBuilder/roads/approachPlan.ts";
import { laneCenters, type CaliforniaApproach, type Face } from "../worldBuilder/roads/californiaApproach.ts";
import { hollisterNorth, turnsAt, type TurnSite } from "../worldBuilder/roads/centerTurnLane.ts";
import { streetStandards, type DirectedLanes } from "../worldBuilder/roads/streetSection.ts";
import { streetEdgeProfile, type fitStreetSide } from "../worldBuilder/roads/sideStreetFit.ts";
import streets from "../../../avenlab-server/src/world/palmStreets.json" with {type:"json"};
import { samplePalm, type avenueBrush } from "./palmAvenue.ts";
import { californiaSignals } from "./californiaSignals.ts";

type Brush=ReturnType<typeof avenueBrush>;
type Site=[number,number,number];
type Fit=(row:number[],d:number)=>ReturnType<typeof fitStreetSide>;
const setback=streetStandards.radius+1;
const crossStreet="CORONADO AVE";

// Each arm has its own stop, shoulder and cycle treatment. Saturn ends
// in a T, so its shared center and outside lane both turn.
function sideLanes(name:string,z:number,d:number,tee:boolean) {
  const road=streets.roads.find(r=>r.name===name && z>=r.rows[0][0] && z<=r.rows.at(-1)![0])!;
  const row=samplePalm(road.rows,z),f=streetEdgeProfile(road,false,d)(row);
  const lanes=laneCenters(road.lanes===3?1:road.lanes/2,row[1]+d*f.yellow,row[1]+d*(f.separate?f.travel:f.outside));
  if(tee) {
    lanes[0].face="right";
    if(road.lanes===3)lanes.unshift({center:row[1],face:"left"});
  }
  return lanes;
}

// Use the far curb but project heads from the inbound paint. The two
// stops at a staggered crossing need not be equidistant from its center.
export function avenueLighting(rows:number[][],through:DirectedLanes,fit:Fit,site:TurnSite | {x:number;half:number}) {
  const {x}=site,tee="half" in site;
  const signal=tee || site.signal;
  const north=tee?x:site.north,northHalf=tee?site.half:site.northHalf;
  const southHalf=tee?0:site.southHalf;
  const street=tee?"SATURN BLVD":site.name.toUpperCase();
  const {west,east}=tee?{west:x-northHalf-4.8,east:x+northHalf+4.8}:turnsAt(site);
  const [,z,,width]=samplePalm(rows,x);
  function curb(s:number,d:number):Site {
    const [,c,h,w,fall]=samplePalm(rows,s);
    return [s,h-w*fall+streetStandards.rise-.04,c+d*(w+.8)];
  }
  const arms:CaliforniaApproach[]=[];
  const lamps:Site[]=[];
  for(const d of [1,-1]) {
    const far=d>0?east:west;
    const pole=curb(far+d*(signal?1:setback),d);
    if(!signal) {
      lamps.push(pole);
      continue;
    }
    const row=samplePalm(rows,d>0?west:east),f=fit(row,d);
    const centers=laneCenters(d>0?through.forward:through.backward,row[1]+d*f.yellow,
      row[1]+d*(f.separate?f.travel:f.outside));
    if(!tee)centers.unshift({center:row[1],face:"left"});
    arms.push({heading:d>0?"east":"west",street,curb:pole,lanes:centers});
  }
  if(signal) {
    for(const d of tee?[-1]:[-1,1]) {
      // A stagger can put a pole in the opposite opening. Clear its return.
      const center=d<0?north:x,half=d<0?northHalf:southHalf;
      const outer=d<0?Math.min(center-half-1,x-southHalf-setback):Math.max(center+half+1,north+northHalf+setback);
      const name=tee?"Saturn":site.name+(d<0?" access":"");
      const side=sideLanes(name,z+d*(width+5),d,tee);
      arms.push({heading:d<0?"south":"north",street:crossStreet,curb:curb(outer,-d),lanes:side});
    }
  }
  const controls=approachPlan({north:1,south:tee?0:1,california:arms},through,signal?"signal":"minor-stop",true);
  return {controls,draw(g:Brush) {
    // A T without a protected left has no opposing side arm to wait for.
    for(const mast of controls.masts??[])californiaSignals(g,x,mast,{twoPhase:tee});
    for(const [i,p] of lamps.entries())g.lamp(...p,0,i===0?-1:1);
  }};
}

// The ramp is inbound only. The I-5 South slip lane has already diverged
// before the westbound stop. Fit the bases on the narrow ramp refuges and
// beyond Hollister's parking and curb returns, clear of bike crossings.
export function terminalLighting(g:Brush,x:number,z:number,width:number,counts:DirectedLanes,
    ramp:{centers:number[][];movements:string[]},ground:(x:number,z:number)=>number|undefined) {
  function base(dx:number,dz:number):Site {
    const y=ground(x+dx,z+dz);
    if(y===undefined)throw Error("Hollister signal base outside the fitted bank");
    return [x+dx,y-.04,z+dz];
  }
  const arms:CaliforniaApproach[]=[];
  for(const d of [1,-1]) {
    // The Coronado grid is digitized westbound, opposite to row order.
    const count=d<0?counts.forward:counts.backward;
    const centers=laneCenters(count,z+d*width/2,z+d*width*(count+.5));
    centers.unshift({center:z,face:"left"});
    const edge=width*(count+.5);
    arms.push({heading:d>0?"east":"west",street:"HOLLISTER ST",lanes:centers,
      curb:d>0?base(15,edge+8.31):base(-7.27,-edge-8.24)});
  }
  const {inside,split,outside}=hollisterNorth;
  arms.push({heading:"north",street:crossStreet,curb:base(outside+3.2,-14),
    lanes:[{center:x+(inside+split)/2,face:"left"},{center:x+(split+outside)/2,face:"right"}]});
  const exit=ramp.centers.map(([center],i):{center:number;face:Face}=>{
    const face=ramp.movements[i];
    if(face!=="left" && face!=="through" && face!=="right")throw Error("Unknown ramp movement");
    return {center,face};
  });
  arms.push({heading:"south",street:crossStreet,curb:base(-9,14.4),lanes:exit});
  const controls=approachPlan({north:1,south:1,california:arms},counts,"signal",true);
  for(const mast of controls.masts!)
    californiaSignals(g,x,mast,{referenceGreen:face=>mast.heading==="south" && face==="right"});
}
