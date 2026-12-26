import {carryDishesTake} from "./carry-dishes-motion.mjs";
import {clearTableTake,stackPlatesTake} from "./clear-table-motion.mjs";
import {packLeftoversTake,packKinds} from "./pack-leftovers-motion.mjs";
import {thankCookTake} from "./thank-cook-motion.mjs";
import {lastPieceTake} from "./last-piece-motion.mjs";
import {raiseGlassTake} from "./raise-glass-motion.mjs";
import {mealTalkTake} from "./meal-talk-motion.mjs";
import {passDishTake} from "./pass-dish-motion.mjs";
import {biteTake,biteKinds} from "./bite-motion.mjs";
import { portionTake,portionKinds } from "./portion-motion.mjs";
import { dinnerCallTake } from "./dinner-call-motion.mjs";
import { setPlacesTake } from "./set-places-motion.mjs";
import { cookTogetherTake } from "./cook-together-motion.mjs";
import { tableTakes, refillTake } from "./pour-motion.mjs";
import { fridgeTakes } from "./fridge-motion.mjs";
import { basinTakes } from "./basin-motion.mjs";
import { hz, limits } from "./joint-check.mjs";
import { createMatch, serviceTake } from "./motion.mjs";

export function describe(id,take,partner="Vesper") {
  let detail="";
  if(id==="supper") detail=take.places+" places · "+(take.entry===-1?"far":"near");
  if(id==="sleep"||id==="bedside") detail=take.side===-1?"left":"right";
  if(id==="service") detail=take.count+" · "+take.action;
  if(id==="unloadDishwasher" || id==="loadDishwasher" || id==="rinseCup" || id==="washDishes" || id==="scrapeScraps" || id==="dap" || id==="burnt" || id==="reheat" || id==="hotDish" || id==="ovenCheck" || id==="oven" || id==="plate" || id==="drain" || id==="boil" || id==="flip" || id==="seal" || id==="taste" || id==="season" || id==="batter" || id==="measure" || id==="sandwich" || id==="produce" || fridgeTakes[id] || basinTakes[id] || tableTakes[id]) detail=partner;
  if(id==="refill") detail=take.reply;
  if(id==="mealTalk"||id==="raiseGlass") detail=(take.lead?"Vesper":"Dorian")+" leads · "+take.reply;
  if(id==="carryDishes") detail=(take.side===1?"right":"left")+" sink · "+partner;
  if(id==="clearTable"||id==="stackPlates") detail=(take.side===1?"right":"left")+" tray · "+partner;
  if(id==="thankCook") detail=(take.sender?"Vesper":"Dorian")+" thanks · "+take.reply;
  if(id==="dishPass"||id==="lastPiece") detail=(take.sender?"Vesper":"Dorian")+" offers · "+take.reply;
  if(id==="portion"||id==="bite"||id==="packLeftovers") detail=take.kind+" · "+partner;
  if(id==="dinnerCall") detail=take.places+" places · "+(take.host?"Vesper":"Dorian")+" calls · "+take.reply;
  if(id==="setPlaces") detail=take.places+" places · seat "+(take.slot+1)+" · "+partner;
  if(id==="cookTogether") detail=(take.swapped?"Vesper mixes":"Dorian mixes")+" · "+take.reply;
  if(id==="showdown") detail=take.throws.map(t=>t.moves.join("")).join(" ");
  return {id,take:{...take},partner,label:take.title+(detail?" · "+detail:"")};
}

// Exercise every pair of signs with legal games, independent of UI random state.
function match(order) {
  const deck=Array.from({length:9},(_,i)=>i);
  let k=0;
  return createMatch(()=>{
    const i=deck.indexOf(order[k++]);
    if(i<0)throw Error("Incomplete test sequence");
    const n=deck.length;
    deck.splice(i,1);
    return (i+.5)/n;
  });
}
export function suite(takes,includeRook=false) {
  const jobs=[];
  for(const [id,take] of Object.entries(takes)){
    const add=t=>jobs.push(describe(id,t));
    if(id==="carryDishes"){
      for(const side of [1,-1])for(const hero of ["Dorian","Vesper"])jobs.push(describe(id,carryDishesTake(side),hero));
    } else if(id==="clearTable"||id==="stackPlates"){
      for(const side of [1,-1])for(const hero of ["Dorian","Vesper"])jobs.push(describe(id,(id==="stackPlates"?stackPlatesTake:clearTableTake)(side),hero));
    } else if(id==="thankCook"){
      for(const sender of [0,1])for(const reply of ["accept","decline"])add(thankCookTake(sender,reply));
    } else if(id==="lastPiece"){
      for(const sender of [0,1])for(const reply of ["accept","decline"])add(lastPieceTake(sender,reply));
    } else if(id==="raiseGlass"){
      for(const lead of [0,1])for(const reply of ["accept","decline"])add(raiseGlassTake(lead,reply));
    } else if(id==="mealTalk"){
      for(const lead of [0,1])for(const reply of ["accept","decline"])add(mealTalkTake(lead,reply));
    } else if(id==="dishPass"){
      for(const sender of [0,1])for(const reply of ["accept","decline"])add(passDishTake(sender,reply));
    } else if(id==="bite"){
      for(const kind of biteKinds)for(const hero of ["Dorian","Vesper"])jobs.push(describe(id,biteTake(kind),hero));
    } else if(id==="packLeftovers"){
      for(const kind of packKinds)for(const hero of ["Dorian","Vesper"])jobs.push(describe(id,packLeftoversTake(kind),hero));
    } else if(id==="portion"){
      for(const kind of portionKinds)for(const hero of ["Dorian","Vesper"])jobs.push(describe(id,portionTake(kind),hero));
    } else if(id==="dinnerCall"){
      for(const places of [2,4,6])for(const host of [0,1])for(const reply of ["accept","decline"])add(dinnerCallTake(places,host,reply));
    } else if(id==="setPlaces"){
      for(const places of [2,4,6])for(let slot=0;slot<places;slot++)for(const hero of ["Dorian","Vesper"])jobs.push(describe(id,setPlacesTake(places,slot),hero));
    } else if(id==="cookTogether"){
      for(const swapped of [false,true])for(const reply of ["accept","decline"])add(cookTogetherTake(swapped,reply));
    } else if(id==="supper"){
      for(const places of [2,4,6]) for(const entry of [1,-1])
        add({...take,places,entry,slot:entry===1?1:places-1});
    } else if(id==="bedside"||id==="sleep"){
      for(const side of [1,-1])add({...take,side});
    } else if(id==="refill"){
      for(const reply of ["ask","accept","decline"])add(refillTake(reply));
    } else if(id==="service"){
      for(const drink of ["coffee","water"]) for(const count of [1,2,3,4]){
        for(const action of ["brew","table","pass","toast","offer","accept","decline"]){
          if(count>1||action!=="toast")add(serviceTake(count,action,drink));
        }
      }
    } else if(id==="showdown"){
      add(match([0,4,8,1,2,3]));
      add(match([5,7,6]));
    } else {
      add(take);
      if(id==="unloadDishwasher" || id==="loadDishwasher" || id==="rinseCup" || id==="washDishes" || id==="scrapeScraps" || id==="burnt" || id==="reheat" || id==="hotDish" || id==="ovenCheck" || id==="oven" || id==="plate" || id==="drain" || id==="boil" || id==="flip" || id==="seal" || id==="taste" || id==="season" || id==="batter" || id==="measure" || id==="sandwich" || id==="produce" || fridgeTakes[id] || basinTakes[id] || tableTakes[id])jobs.push(describe(id,take,"Dorian"));
      if(id==="dap"&&includeRook)jobs.push(describe(id,take,"Rook"));
    }
  }
  return jobs;
}

// Mutate the fitted rig only inside one synchronous slice. The visible pose
// is restored before yielding, including after an error or cancellation.
export async function scanTake(job,cast,{cancelled,restore,progress,fast}) {
  const {id,take,partner}=job;
  if(!cast.length) throw Error("No actor loaded");
  const frames=Math.ceil(take.duration*hz);
  const tracks=cast.map(({rig,row,name})=>({
    rig,name:row?name+" · row "+(row+1):name, motion:row?{...take,row}:take,probe:rig.probe(id,take.returnFrom),
  }));
  const sliceMs=fast?200:8;
  let index=0;
  while(index<=frames){
    if(cancelled())return null;
    const until=performance.now()+sliceMs;
    try {
      do {
        const t=Math.min(index/hz,take.duration);
        for(const {rig,motion,probe} of tracks){
          const result=rig.seek(id,t,id==="dap"&&partner==="Vesper",motion);
          probe.sample(result,t,index===frames);
        }
        index++;
      } while(index<=frames && performance.now()<until);
    } finally {
      restore(cast);
    }
    progress(index/(frames+1));
    if(index<=frames) await new Promise(resolve=>setTimeout(resolve,fast?0:6));
  }
  if(cancelled())return null;
  const actors=tracks.map(({name,probe})=>({name,...probe.report()}));
  const level=Math.max(0,...actors.flatMap(a=>a.findings.map(f=>f.level)));
  return {id,label:job.label,duration:take.duration,level,actors};
}

export function summary(rows,expected=rows.length){
  const count=n=>rows.filter(row=>row.level===n).length;
  return {hz,limits,expected,scanned:rows.length,complete:rows.length===expected,
    scenes:new Set(rows.map(r=>r.id)).size,clear:count(0),review:count(1),failed:count(2),errors:count(3),
    actorFrames:rows.reduce((n,r)=>n+r.actors.reduce((x,a)=>x+a.frames,0),0),rows};
}
