// One guide per supported movement, in the same east/up/south frame as
// Free Drive. Arm names denote the leg, so east → south is a westbound left.
import west from "../../../../avenlab-server/src/world/palmWest.json" with {type:"json"};
import station from "../../../../avenlab-server/src/world/palmStation.json" with {type:"json"};
import streets from "../../../../avenlab-server/src/world/palmStreets.json" with {type:"json"};
import walks from "../../../../avenlab-server/src/world/palmWalks.json" with {type:"json"};
import { avenueGrade, avenueLanes, samplePalm } from "../../world/palmAvenue.ts";
import { elevation } from "../../world/palmNorthGarden.ts";
import { saturnStop, saturnQueue, saturnSouth } from "./saturnApproach.ts";
import { palmJunction } from "./approachPlan.ts";
import { keepsPalmMedian } from "./palmAccess.ts";
import { palmEarlyBays, palmPocket } from "./palmMedians.ts";
import { westShift } from "./palmWest.ts";
import { northExits } from "./lotExit.ts";
import { palmSection, palmThrough, streetStandards } from "./streetSection.ts";

type Leg="north"|"south"|"east"|"west";
type Point=[number,number,number];
type Site={name:string;x:number;z:number;half:number;north:number;south:number;station:boolean;outlet?:number[][]};
export type PalmTurn={name:string;from:Leg;to:Leg;lane:number;route:Point[]};

function height(j:Site,x:number,z:number) {
  if(j.station) return elevation(station.deck,x,z);
  if(x>west.sections.at(-1)![0]) return avenueGrade(x,z);
  const [,y,c,n,s,,,fall]=samplePalm(west.sections,x);
  if(z>=n && z<=s)return y-Math.abs(z-c)*fall;
  if(j.outlet) {
    // Cross the level sidewalk, follow the fitted apron, then the road.
    if(z>=n-streetStandards.walk)return y-Math.abs(n-c)*fall;
    if(z>j.outlet.at(-1)![0])return Math.max(...walks.lots.map(lot=>elevation(lot.deck,x,z)));
    const [,u,h,,slope]=samplePalm(j.outlet,z);
    return h-Math.abs(x-u)*slope;
  }
  return elevation(west.deck,x,z);
}

// Palm through lanes, left pockets and special right bays use the same
// dimensions as their markings. Keep each turn on its own approach.
function palmLane(j:Site,dir:number,left:boolean,entering:boolean,lane:number) {
  const stop=j.x+dir*(entering?-1:1)*(j.half+6);
  if(j.station) {
    if(left && entering) return j.z+(dir<0?-.64:j.name==="Harris"?.47:0);
    const [,,,,n,s,w,e]=samplePalm(station.lanes,stop);
    const a=dir<0?n:s,b=dir<0?w:e;
    return j.z+dir*(left?(3*a+b)/4:(a+3*b)/4);
  }
  if(j.name==="Saturn" && stop>j.x) {
    const {wb,eb}=avenueLanes(j.x+18);
    return entering?wb[left?6-lane:0].center:eb[left?lane-1:eb.length-1].center;
  }
  if(j.name==="16th" && entering && dir===1 && !left)
    return j.z+palmSection.half+palmSection.laneWidth/2;
  // Turning west from Ninth, join the surviving through lane before
  // the bus stop instead of steering straight into the berth.
  if(j.name==="9th" && !entering && !left && dir<0) {
    const {outer,through}=palmThrough(samplePalm(west.sections,stop));
    return (outer+through)/2;
  }
  const pocket=left && entering && palmPocket(stop,dir)===1;
  const band=left?(pocket?-.5:lane-.5):2.5;
  return j.z+dir*(palmSection.edge(band)+(dir<0?westShift(stop):0));
}

// Build from the Palm leg to the side leg, reversing only after selecting
// the correct lane on each arm. The arc is tangent to both lane centres.
function guide(j:Site,main:number,side:number,entering:boolean,lane:number,step:number):PalmTurn {
  const left=(main===side)===entering, d=entering?1:-1;
  const arm:Leg=main<0?"west":"east",street:Leg=side<0?"north":"south";
  const offset=j.name==="9th"?3.65:j.half/2;
  const index=entering?(left?3+lane:5):(left?4-lane:0);
  const x0=j.name==="Saturn"?j.x+saturnStop(side<0?saturnQueue:saturnSouth)[index]:j.x-side*d*offset;
  const radius=left?(lane===2?16:12):j.name==="16th" && entering?6.5:8;
  // Start ten metres before the cut-in. Follow the actual crown and
  // taper from the inside through lane into this direction's turn bay.
  const early=left && entering?palmEarlyBays.find(b=>b.name===j.name && b.dir===-main):undefined;
  const approachZ=(x:number)=>samplePalm(west.sections,x)[2]-main*palmSection.edge(.5-palmPocket(x,-main));
  const z0=early?approachZ(x0+main*radius):palmLane(j,-main*d,left,entering,lane);
  // At Harris the station island bends across the centre lane. Start in
  // the full-width pocket beyond its taper, clear of the track crossing.
  const reach=early?early.reach+10:j.station?22:j.outlet?23:32;
  const end=Math.min(43,j[street]-3);
  const lead=reach-main*(x0-j.x)-radius;
  const tail=end-side*(z0-j.z)-radius;
  const name=j.name, from=entering?arm:street, to=entering?street:arm;
  const id=[name,from,to,lane].join("/");
  if(lead<=0 || tail<=0) throw Error("Short turn approach "+id);
  const route:Point[]=[];
  function add(x:number,z:number) {
    const y=height(j,x,z);
    if(!Number.isFinite(y)) throw Error("Missing pavement "+[id,x,z]);
    route.push([x,y,z]);
  }
  // Allow for grade in the requested spacing. Include both tangency points.
  const count=(length:number)=>Math.ceil(length*1.01/step);
  // A cubic taper's peak lateral speed is 1.5 times its mean.
  const scale=early?Math.hypot(1,1.5*palmSection.laneWidth/early.taper+.03):1;
  const a=count(lead*scale),b=count(radius*Math.PI/2),c=count(tail);
  for(let i=0;i<a;i++) {
    const x=x0+main*(radius+lead*(1-i/a));
    add(x,early?approachZ(x):z0);
  }
  for(let i=0;i<=b;i++) {
    const theta=Math.PI/2*i/b;
    add(x0+main*radius*(1-Math.sin(theta)),z0+side*radius*(1-Math.cos(theta)));
  }
  for(let i=1;i<=c;i++)add(x0,z0+side*(radius+tail*i/c));
  if(!entering) route.reverse();
  return {name,from,to,lane,route};
}

export function palmTurns(step=.5):PalmTurn[] {
  if(!(step>=.05 && step<=2)) throw Error("Invalid Palm turn spacing");
  const ninth=west.junctions.find(j=>j.name==="9th")!;
  const sites=[
    ...station.junctions.map(j=>({...j,name:j.southName==="HARRIS AVE"?"Harris":"Hollister",z:station.rail.z,station:true})),
    ...west.junctions.filter(j=>j.x>=ninth.x)
      .map(j=>({...palmJunction(j),station:false})),
  ];
  const result:PalmTurn[]=[];
  for(const j of sites) {
    const arms=(axis:string)=>j.arms.filter(a=>a.axis===axis).map(a=>a.side);
    for(const main of arms("main")) for(const side of arms("side")) for(const entering of [true,false]) {
      // Entering and leaving a side arm use opposite Palm directions.
      // Neither movement can turn left across a continuous divider.
      if(keepsPalmMedian(j.name) && (main===side)===entering)continue;
      // The Harris stop line excludes the westbound left. No U-turns.
      const westLeft=entering && main>0 && side>0;
      if(westLeft && j.name==="Harris")continue;
      result.push(guide(j,main,side,entering,1,step));
      const crossLeft=!entering && main!==side;
      if((westLeft || crossLeft) && j.name==="Saturn")result.push(guide(j,main,side,entering,2,step));
    }
  }
  // These offset connections meet westbound Palm only. Even at 16th,
  // do not use the opposite arm to create a new crossing movement.
  for(const {x,width,name} of northExits) {
    const [,,z,n]=samplePalm(west.sections,x);
    const outlet=streets.roads.find(r=>r.name===name && r.rows.at(-1)![0]<n)?.rows;
    if(!outlet || Math.abs(outlet.at(-1)![1]-x)>.01)throw Error("Missing north approach "+name);
    const j={name:name+" North",x,z,half:width/2,north:Math.min(z-outlet[0][0],z-n+20),south:0,station:false,outlet};
    result.push(guide(j,1,-1,true,1,step),guide(j,-1,-1,false,1,step));
  }
  return result;
}
