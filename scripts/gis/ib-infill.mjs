// Build a review queue from installed frontages. No speculative parcel
// becomes a live obstacle. Run from repository root after the pilot checks.
import {readFileSync} from "node:fs";
const read=name=>JSON.parse(readFileSync("avenlab-server/src/world/"+name+".json","utf8"));
const pilot=read("ibWorkshops"),{access}=read("ibShoreWalks"),{junctions}=read("palmWest");
const {patches,unitsPerMetre}=read("ibGround"),grid=patches[0];
const occupied=pilot.flatMap(s=>s.boxes.filter(b=>b.solid).map(({center:[x,,z],size:[w,,d]})=>[x,z,w,d]));
const streets=["Elm","Donax","Dahlia","Daisy","Date","Evergreen","Elder","Elkwood","Ebony"];
const candidates=[];
for(const [x,z] of access){
  // Elm has six crossings, other avenues have three. Use location, not row order.
  const band=Math.round((z-14730)/80);
  const name=["Dahlia","Donax","Daisy","Date","Elm","Evergreen","Elder","Elkwood","Ebony"][band];
  if(!streets.includes(name)||Math.abs(z-14730-band*80)>9)throw Error("Review new frontage");
  // The eastern Elm school/public frontages need parcel-level checks.
  if(x>3500)continue;
  for(const direction of [-1,1]){
    const center=z+direction*25;
    // Preserve the long powered cross-block test corridors.
    if((x===3200||x===3420)&&center+11>14772&&center-11<15078)continue;
    if(x<3395&&Math.abs(center-14940)<16)continue;
    // Keep the denser seaward strips small. Reserve the largest
    // templates for the single-family blocks between Third and Fourth.
    const sizes=[["compact home",11,12],["family home",17,16],["large home",24,21]];
    for(const [type,w,d] of sizes.slice(0,x<3100?1:x<3300?2:3).reverse()){
      if(occupied.some(([u,v,a,b])=>Math.abs(u-x)<(a+w)/2+2&&Math.abs(v-center)<(b+d)/2+2))continue;
      const levels=[];
      for(let i=-Math.ceil(w/10);i<=Math.ceil(w/10);i++)for(let j=-Math.ceil(d/10);j<=Math.ceil(d/10);j++){
        const value=grid.rows[Math.round((center-grid.z)/5)+j]?.[Math.round((x-grid.x)/5)+i];
        if(!(value>0))throw Error("Outside dry coverage");
        levels.push(value/unitsPerMetre);
      }
      const relief=Math.max(...levels)-Math.min(...levels);
      if(relief>.7)continue;
      occupied.push([x,center,w,d]);
      candidates.push({name,type,x,z:+center.toFixed(2),width:w,depth:d,relief:+relief.toFixed(3),front:direction===1?"north":"south"});
      break;
    }
  }
}
const node=name=>{
  const j=junctions.find(j=>j.name===name);
  if(!j)throw Error("Missing Palm approach "+name);
  return [j.x,j.z];
};
// Search intervals, never inferred turn-ins. Keep the 9th fork, bus berths,
// sidewalks and turning pockets clear. Layout choices stay with the designer.
const commercial=[
  {address:"890 Palm",kind:"drive-through",range:[node("8th"),node("9th")]},
  {address:"950 Palm",kind:"repair",range:[node("9th"),node("Emory")]},
  {address:"1085 Palm",kind:"fuel",range:[node("10th"),node("11th")]},
  {address:"1135 Palm",kind:"drive-through",range:[node("11th"),node("12th")]}
];
const civic=[{kind:"library",area:"City Hall and Veterans Park vicinity",keep:"preserve park and schools"}];
// These are review requirements, not permission to place buildings.
const homeFit={
  "compact home":{vehicle:[5.3,2.2,2],bay:[6.6,3.6,2.6]},
  "family home":{vehicle:[7,2.6,2.9],bay:[9,4.4,3.5]},
  "large home":{vehicle:[12,3,4.1],bay:[15,6,4.8]}
};
for(const p of candidates){
  const {vehicle,bay}=homeFit[p.type];
  if(bay.some((v,i)=>v<=vehicle[i])||p.depth<bay[0]+2||p.width<bay[1]+5)throw Error("Invalid home fit");
  p.vehicleLWH=vehicle;
  p.clearBayLWH=bay;
  p.roofPadReview=p.type==="large home"&&Math.min(p.width,p.depth)>=20;
}
for(const p of commercial.filter(p=>p.kind==="drive-through")){
  p.design={layout:null,entry:null,order:[],pickup:null,escape:null,exit:null,
    checks:["queue wholly on parcel","continuous accessible walk","no bus or bike conflict",
      "pickup and bypass swept paths","delivery access","forward exit"]};
}
const plan={status:"review-only",gates:["pilot street drives and fixed collision","parcel and use match",
  "measured asset and entrance fit","shared instances and collider transforms","drive in and out",
  "doorway and interior walk","roof and rotor clearance where applicable","staging review"],
  candidates,commercial,civic};
if(!candidates.length||new Set(candidates.map(p=>p.x+":"+p.z)).size!==candidates.length)throw Error("Invalid housing queue");
console.log(JSON.stringify(plan,null,2));
