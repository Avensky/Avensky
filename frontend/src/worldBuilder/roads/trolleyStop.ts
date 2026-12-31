import { stationParking, validateStationFill, type StationSurface } from "./stationParking.ts";
import { streetStandards } from "./streetSection.ts";
import { forecourtBenches, trolleyBenches } from "./trolleyBenches.ts";

// Origin is the track centre at the street crossing. Yaw is a rotation
// about +Y in radians. At zero, the tracks head north along -Z.
export type TrolleyRecipe = {
  preset:"palm-avenue-v1";
  name:string;
  origin:[number,number,number];
  yaw:number;
  parking:"full"|"compact"|"none";
  occupancy:number|null;
  seed:number;
};

export const palmAvenuePreset:TrolleyRecipe={
  preset:"palm-avenue-v1",name:"Palm Avenue",origin:[7410.74,12.4,14661.51],
  yaw:0,parking:"full",occupancy:null,seed:662042,
};

type Axis={x:number;y:number;z:number;spacing:number};
type Entrance={x:number;half:number;north:number};
const lip=12+streetStandards.walk;
export const palmDriveway={x:47.26,half:5.6,north:44};

// The regional road builder owns the adjacent roadway, gates and signals.
// It calls the same fit at the surveyed crossing and adds those separately.
export function fitTrolleyStop(axis:Axis,entrance:Entrance,recipe:TrolleyRecipe) {
  const {x,y,z,spacing}=axis;
  const rail={...axis,
    opposite:[x-spacing/2-6.6,x-spacing/2-1.6,z-115,z-24,y+.4],
    platform:[x+spacing/2+1.6,x+spacing/2+6.6,z-115,z-24,y+.4]};
  const parking=recipe.parking==="none"?null:stationParking(rail,entrance,{
    parking:recipe.parking,occupancy:recipe.occupancy,seed:recipe.seed,
  });
  const north=z-(parking?parking.tip+18:126);
  const platforms=[rail.platform,rail.opposite];
  const ramps=platforms.map(([l,r,a,b,h])=>[
    [l,h,a,r,h,a],[l,h,b,r,h,b],[l,y,z-lip,r,y,z-lip],
  ]);
  return {rail,platforms,ramps,parking,north};
}

function settings(input:Partial<TrolleyRecipe>):TrolleyRecipe {
  if(!input || typeof input!=="object" || Array.isArray(input) ||
    Object.keys(input).some(k=>!Object.hasOwn(palmAvenuePreset,k)))
    throw Error("Expected a trolley stop recipe.");
  const {preset,name,origin,yaw,parking,occupancy,seed}={...palmAvenuePreset,...input};
  if(preset!=="palm-avenue-v1") throw Error("Unknown trolley stop preset.");
  if(typeof name!=="string" || !name.trim() || name.length>48) throw Error("Choose a station name of up to 48 characters.");
  if(!Array.isArray(origin) || origin.length!==3 ||
    ![...origin].every(n=>Number.isFinite(n) && Math.abs(n)<=100000) || !Number.isFinite(yaw))
    throw Error("Invalid trolley origin or yaw.");
  if(!["full","compact","none"].includes(parking)) throw Error("Choose full, compact or no parking.");
  if(parking==="none") validateStationFill({occupancy,seed});
  return {preset,name:name.trim(),origin:[...origin],yaw:yaw%(2*Math.PI),parking,occupancy,seed};
}

// Produce a portable station block. Transform whole faces and boundaries,
// never an axis-aligned enclosing box that would erase nearby streets.
export function buildTrolleyStop(input:Partial<TrolleyRecipe>={}) {
  const recipe=settings(input),{origin,yaw}=recipe;
  const [ox,oy,oz]=origin,c=Math.cos(yaw),s=Math.sin(yaw);
  const pair=([x,z]:number[])=>[ox+x*c+z*s,oz-x*s+z*c];
  const point=([x,y,z]:number[])=>[ox+x*c+z*s,oy+y,oz-x*s+z*c];
  const rect=([l,r,a,b,h=0]:number[])=>[[l,h,a],[l,h,b],[r,h,b],[r,h,a]].map(point);
  const rotate=<T extends {x:number;z:number;yaw:number}>(p:T)=>{
    const [x,z]=pair([p.x,p.z]);
    return {...p,x,z,yaw:p.yaw+yaw};
  };
  const place=<T extends {x:number;y:number;z:number;yaw:number}>(p:T)=>({...rotate(p),y:p.y+oy});
  const axis={x:0,y:0,z:0,spacing:4.6};
  const {platforms,ramps,parking,north}=fitTrolleyStop(axis,palmDriveway,recipe);
  const tracks=[-1,1].map(side=>[north,-12].map(z=>point([side*axis.spacing/2,0,z])));
  const surface:StationSurface={
    deck:[],soil:[],walks:[],bank:[],cut:[],
    quad(target,a,b,c,d) {
      for(const [q,r] of [[b,c],[c,d]]) {
        const normal=(q[2]-a[2])*(r[0]-a[0])-(q[0]-a[0])*(r[2]-a[2]);
        if(!(Math.abs(normal)>.0001)) throw Error("Degenerate stop face.");
        target.push((normal>0?[a,q,r]:[a,r,q]).map(point));
      }
    },
  };
  const {deck,soil,walks,bank,cut,quad}=surface;
  for(const run of ramps) for(let i=1;i<run.length;i++) {
    const a=run[i-1],b=run[i];
    quad(walks,a.slice(0,3),a.slice(3),b.slice(3),b.slice(0,3));
  }
  // A station supplies its own flush walking connection across both
  // tracks. The complete Palm road already owns that crossing strip.
  const west=platforms[1][0],east=platforms[0][1];
  quad(walks,[west,0,-lip],[west,0,-12],[east,0,-12],[east,0,-lip]);
  quad(soil,[-15,-.04,north],[-15,-.04,-lip],[10,-.04,-lip],[10,-.04,north]);
  bank.push([-25,20,north-10,-2,-.45]);
  cut.push([-15,10,north,-12]);

  function installLot(p:NonNullable<typeof parking>) {
    p.install(surface);
    const {x,half,north}=palmDriveway,l=x-half,r=x+half;
    const {rise,walk}=streetStandards;
    // Match the three-metre landing at the promenade ramp toe.
    for(const [a,b,h,k] of [[east,east+3,0,0],[east+3,east+6,0,rise],[east+6,l-walk,rise,rise]])
      quad(walks,[a,h,-lip],[a,h,-12],[b,k,-12],[b,k,-lip]);
    for(const [a,b] of [[l-walk,l],[r,r+walk]]) {
      quad(walks,[a,rise,-12],[a,rise,3-north],[b,rise,3-north],[b,rise,-12]);
      quad(walks,[a,rise,3-north],[a,0,-north],[b,0,-north],[b,rise,3-north]);
    }
    quad(soil,[10,-.38,-20],[10,-.38,-12],[l-8,-.38,-12],[l-8,-.38,-20]);
    bank.push([east-10,l+10,-30,-2,-.7]);
    cut.push([east,l,-20,-12]);
    quad(deck,[l,0,-north],[l,0,-12],[r,0,-12],[r,0,-north]);
    quad(soil,[l-8,-.38,-north],[l-8,-.38,-12],[r+8,-.38,-12],[r+8,-.38,-north]);
    bank.push([l-13,r+13,-north-13,1,-.7]);
    cut.push([l-2,r+2,-north,-12]);
    const {rows,edge,arc,links,spine,cars,vacant,beds,pavilions,plaza}=p.lot;
    return {
      rows:rows.map(rotate),edge:edge.map(pair),arc:arc.map(pair),
      links:links.map(z=>[plaza.west+6,spine].map(x=>point([x,0,z]))),
      spine:[-86,-p.tip+1].map(z=>point([spine,0,z])),
      plaza:rect([plaza.west,plaza.east,plaza.north,plaza.south,plaza.level]),
      cars:cars.map(place),vacant:vacant.map(place),beds:beds.map(place),pavilions:pavilions.map(place),
    };
  }
  const lot=parking?installLot(parking):null;
  const access=parking?parking.approach.map(([z,x,y])=>point([x,y,z])).reverse():null;
  // Identity follows the site even if the label or parking mix changes.
  const prefix=origin.every((n,i)=>n===palmAvenuePreset.origin[i])?"palm":
    "stop-"+origin.map(n=>Math.round(n*1000)).join("-");
  const props=lot?forecourtBenches(lot.pavilions[0],prefix):[];
  const benches=trolleyBenches(origin,yaw,lot?.pavilions??[],prefix);
  return {recipe,tracks,platforms:platforms.map(rect),deck,soil,walks,bank:bank.map(rect),cut:cut.map(rect),
    lot,access,props,benches};
}
