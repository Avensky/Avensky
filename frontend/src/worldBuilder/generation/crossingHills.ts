import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { colliderBox } from "./excavation.ts";
import { landSurvey } from "./landSurvey.ts";

// Each strip is clear of the roads, the widest quay, the open cuts and the
// turning squares. The terrain rim slips just below the bank to hide the seam.
const belts = [[-760,-491,330],[-350,-95,145],[95,350,145],[490,755,330]] as const;
const round = (n:number) => Math.round(n*100)/100;
const pine = ["#27523f","#3a6143","#36533b","#527048"];

export function crossingHills(half:number, wild:boolean):LayoutObject[] {
  const scenery:LayoutObject[]=[];
  for(const side of [-1,1])for(const [belt,[south,north,inset]] of belts.entries()) {
    const id="crossing-hill-"+(side<0?"w":"e")+belt+"-";
    const end=half-40, length=end-inset, count=Math.ceil(length/500);
    let seed=5821+side*101+belt*773;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const phase=random()*2*Math.PI, shift=random()*2*Math.PI;
    const tint=wild?"#567047":"#768751";
    const high=belt===0 || belt===3;

    // Form one continuous crest before subdividing. The same world-space
    // column terminates one tile and starts its neighbour, including on
    // the west bank where the columns run toward the water.
    const rows=Array.from({length:9},(_,j)=>Array.from({length:count*8+1},(_,i):V3=>{
      const x=round((side<0?-end:inset)+i*length/(count*8));
      const d=Math.abs(x)-inset;
      const near=south+12+11*Math.sin(x*.018+phase);
      const far=north-12-11*Math.cos(x*.029+shift);
      const z=round(near+(far-near)*j/8);
      if(!j || j===8 || i===0 || i===count*8)return [x,-.25,z];
      const crest=4+1.15*Math.sin(d*.012+phase)+.55*Math.cos(d*.026+shift);
      const across=(j-crest)/(j<crest?crest:8-crest);
      const ridge=Math.pow(1-Math.abs(across),.84);
      const rise=Math.min(1,d/116,(length-d)/95);
      const folds=1+.34*Math.sin(d*.014+shift)+.20*Math.cos(.026*x+.034*z+phase)
        +.14*Math.sin(.037*x-.059*z+shift);
      const height=(wild?64:39)*(high?1.36:1)*rise*ridge*folds;
      return [x,round(height),z];
    }));
    const patches=Array.from({length:count},(_,k)=>terrainPatch(id+k,"Coastal ridge",
      rows.map(row=>row.slice(k*8,k*8+9)),tint,"terrain-grid","grass"));
    scenery.push(...patches);

    // Use the exported triangle surface for roots, including across patch
    // boundaries. Keep exposed outcrops on steep faces and groves in pockets.
    const floor=landSurvey(patches), planted:V3[]=[];
    const groves=wild?8:6;
    for(let i=0;i<groves;i++) {
      const d=i===0?60:i===groves-1?length-62:(i+random()*.55)*length/groves;
      const edge=i%2?north:south;
      const center=edge+(edge===south?1:-1)*(55+random()*44);
      for(let n=0;n<(wild?5:4);n++) {
        const x=round(side*(inset+d+random()*66-33)),z=round(center+random()*54-27);
        const y=floor(x,z);
        if(y===undefined || y<1 || planted.some(([u,,v])=>Math.hypot(u-x,v-z)<8))continue;
        const grade=Math.hypot((floor(x+1,z)??y)-y,(floor(x,z+1)??y)-y);
        const rock=grade>1 || random()<.16;
        const h=round(rock?3+random()*6:9+random()*14);
        const w=round(h*(rock?1.45:.30+random()*.16));
        const position:V3=[x,round(y-(rock?h*.39:.34)),z];
        const item=colliderBox(id+"plant-"+i+"-"+n,rock?"scenic-rock":"scenic-pine",
          position,[w,h,w],rock?"#757468":pine[Math.floor(random()*pine.length)],Math.floor(random()*360),false);
        item.name=rock?"Granite outcrop":"Coastal pine";
        planted.push(position);
        scenery.push(item);
      }
    }
  }
  return scenery;
}
