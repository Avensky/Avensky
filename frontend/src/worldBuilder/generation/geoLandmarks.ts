import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";

const motifs = {
  depot:["Twin Dome Depot",24], tower:["Pacific Crown",116],
  museum:["Harbor Art Museum",20], plaza:["Mariner’s Square",12],
} as const;
type Motif = keyof typeof motifs;
const stone="#e0d4bc", ivory="#fff0ce", bronze="#b88347", ink="#193446", zinc="#b6cccf";
const sides=[-1,1] as const;

// Footprints are drawn on a 32 × 32 plan. Heights stay in metres as lots
// shrink, so the doors, gallery windows and tower storeys keep human scale.
type Place=(x:number,y:number,z:number,w:number,h:number,d:number,color:string,solid?:boolean,rise?:number)=>void;

function depot(box:Place) {
  const clay="#ad4930", tile="#d86438", stucco="#f5dda9", blue="#24728a";
  box(0,5.2,-1,26,10,25,stucco,true);
  for(const side of sides){
    box(6.8*side,12.25,-1,13.6,.44,26.4,clay,true,-4*side);
    for(let i=0;i<7;i++)box(side*(1+i*2),14.52-(1+i*2)*4/13.6,-1,.17,.15,26.38,tile);
    for(const z of [-11,-6,-1,4,9]){
      box(side*13,5.5,z,.2,5,3,ink);
      box(side*13.05,5.5,z,.27,5,.19,bronze);
      box(side*13,3,z,.6,.35,3.6,stone);
    }
    // Paired belfries. Offset end strips soften each glazed tile course.
    const x=side*10;
    box(x,8.2,10,7,16,7,ivory,true);
    for(const y of [1,10.3,15.8])box(x,y,10,7.48,.44,7.48,bronze);
    box(x,16.34,10,7.94,.6,7.94,clay,true);
    for(const sign of sides){
      box(x+sign*1.14,13.06,13.52,1.31,3.28,.15,ink);
      box(x+sign*1.14,14.8,13.53,1,.38,.14,ink);
      box(x+side*3.5,13.05,10+sign*1.16,.18,3.36,1.4,ink);
      box(x+sign*2.95,5.4,13.53,.56,9.4,.61,stone);
    }
    box(x,5.3,13.52,2.72,5.2,.23,blue);
    box(x,5.3,13.64,.24,5.2,.22,bronze);
    box(x,5.9,13.66,2.78,.24,.22,bronze);
    for(const [i,r] of [3.53,3.72,3.55,3.28,2.86,2.28,1.57,.78].entries()){
      const color=[blue,"#d99026","#398e9b","#23758d"][i%4];
      const y=16.91+i*.58;
      box(x,y,10,r*2,.6,r*1.35,color,true);
      for(const sign of sides)box(x,y,10+sign*r*.83,r*1.36,.6,r*.34,color,true);
    }
    box(x,22.3,10,.19,2.22,.19,bronze);
    box(x,23.45,10,.46,.46,.46,bronze);
  }
  box(0,14.48,-1,.48,.44,26.5,tile);
  // The stepped parapet conceals the pitched roof above an arched fanlight.
  for(const [i,w] of [13.2,10.7,7.7,5,3].entries())box(0,11.67+i*.84,11.92,w,.93,1.24,ivory,true);
  box(0,5.8,11.89,13.2,11.2,1.28,ivory,true);
  box(0,3.2,12.55,8.6,5.98,.16,ink);
  for(let i=0;i<7;i++)box(0,6.46+i*.6,12.55,8.6*Math.sqrt(1-((i+.5)/7)**2),.62,.16,ink);
  for(const x of [-3,-1,1,3])box(x,4.66,12.67,.18,x*x===9?8.86:9.96,.17,bronze);
  box(0,6.16,12.7,8.65,.27,.18,bronze);
  box(0,4.4,13.89,10,.38,2.9,clay,true);
  box(0,14.12,12.57,2.12,2.12,.16,bronze);
  box(0,14.12,12.68,1.74,1.74,.13,ivory);
  box(0,14.48,12.76,.13,.71,.1,ink);
  box(.28,14.12,12.76,.62,.13,.1,ink);
  box(0,12.24,12.57,6,.95,.2,blue);
  for(let i=-3;i<=3;i++)box(i*.77,12.24,12.7,.42,.41,.1,ivory);
  box(0,4,-13.54,10,7.6,.19,ink);
  for(const x of [-10,-7,7,10])box(x,5.23,-13.53,1.89,5.7,.16,blue);
  for(let i=-2;i<=2;i++)box(i*2,4,-13.68,.18,7.6,.18,bronze);
  box(0,9.1,-13.57,25,.33,.32,bronze);
  box(0,4.6,-14.45,12,.36,2.1,clay,true);
}

function tower(box:Place) {
  const ocean="#185670", sky="#4286a1", silver="#c9d5d9", navy="#143954";
  box(0,3.2,0,28,6,26,ink,true);
  box(0,6.53,0,29,.66,27,stone,true);
  box(0,48.8,0,20,84,20,ocean,true);
  for(const s of sides){
    box(s*10.82,43.8,0,1.68,74,15,sky,true);
    box(0,46.8,s*10.82,15,80,1.68,navy,true);
    box(s*10.82,81,0,1.95,.44,15.32,silver);
    box(0,87,s*10.82,15.3,.44,1.94,silver);
    for(let i=-3;i<=3;i++){
      box(i*4,3.2,s*13.05,.66,6,.82,silver);
      box(s*13.96,3.2,i*3.64,.84,6,.64,silver);
    }
    for(const n of [-1,1]){
      box(n*9.23,48.81,s*10,.57,84,.48,silver);
      box(n*7.37,46.8,s*11.65,.47,80,.42,silver);
      box(n*11.66,43.8,s*7.42,.46,74,.5,silver);
    }
  }
  box(0,4.56,14.35,12,.46,3.12,bronze,true);
  for(let i=0;i<25;i++){
    const y=8.2+i*3.4, c=i%5===0?zinc:"#749bad";
    box(0,y,0,20.19,.32,20.19,c);
    if(y<80.7)box(0,y+.03,0,23.5,.22,15.08,c);
    if(y<86.6)box(0,y+.03,0,15.11,.22,23.5,c);
  }
  // A folded blue-glass crown with a high ridge offset to the west.
  box(0,92,0,20,2.4,20,navy,true);
  // Embed the sheared glass slabs in the office core to keep the two
  // uninterrupted roof planes flush from the air and from either facade.
  box(-7,96.46,0,6,18.55,19.45,sky,true,10.8);
  box(3,95.26,0,14,18.55,19.45,ocean,true,-13.16);
  for(const z of [-9.76,9.76]){
    for(let i=-4;i<=4;i++){
      const x=i*2, h=17.9-(x<-4?(-4-x)*1.8:(x+4)*.94);
      box(x,93.2+h/2,z,.14,h,.11,"#72a0ae");
    }
  }
  box(-7,106,0,6.44,.62,20.2,silver,true,11.59);
  box(3,104.8,0,14.35,.62,20.2,silver,true,-13.49);
  box(-4,111.6,0,.4,8.4,.4,bronze);
}

function museum(box:Place) {
  const chalk="#f5f2e8", copper="#bf552d", sea="#306572";
  box(-4,5.2,-3,19,10,20,chalk,true);
  box(7,3.2,1,14,6,23,sea,true);
  box(6.1,10,1,17.6,7.6,24,copper,true);
  box(6,14.16,1,18.2,.78,24.8,chalk,true);
  for(let i=0;i<5;i++){
    const z=i*4.6-8.3;
    box(6,14.88,z,16,4.38,4,sea,true,3.48);
    box(6,17.31,z,16.38,.52,4.48,ivory,true,3.56);
  }
  box(-5,10.65,-3,18,.92,20.92,chalk,true);
  box(-7.6,4.6,7.07,10.6,8.1,.24,ink);
  for(let i=-2;i<=2;i++)box(-7.6+i*2.02,4.6,7.3,.19,8.1,.42,zinc);
  for(let i=0;i<12;i++){
    box(-1+i*1.34,10,13.3,.31,7.71,.89,ivory);
    box(15.19,10,-9.2+i*1.84,.86,7.71,.37,stone);
  }
  box(-5.8,5.55,10.67,17.98,.61,7.68,chalk,true);
  for(const x of [-13,-4])box(x,2.7,13.3,.54,5,.54,ink,true);
  for(let i=0;i<5;i++)box(-13.56,5.14,-11+i*3.65,.18,7.3,1.85,sea);
  for(let i=0;i<6;i++){
    box(1.54+i*2.28,3.14,12.52,.16,5.94,.24,zinc);
    box(14.03,3.14,i*3.72-8.21,.24,5.94,.16,zinc);
  }
  box(-4,5,-13.02,16.5,2.77,.21,ink);
  box(9.43,3.27,-10.53,6.4,5.36,.16,ink);
  for(const x of [9,11,13])box(x,10,-11.04,.53,7.6,.24,bronze);
}

function plaza(box:Place) {
  const water="#3996aa", sail="#fff5d7", verdigris="#28756e", timber="#986044";
  for(const s of sides){
    for(let i=-3;i<=3;i++)box(i*4,.071,s*10,.09,.02,11.9,stone);
    box(0,.075,s*8.46,31.92,.028,.42,bronze);
    for(const z of [-10.9,10.9]){
      const x=s*10.89;
      box(x,.44,z,7,.76,5.1,ivory,true);
      box(x,.88,z,6.64,.15,4.71,"#668245");
      for(let i=-1;i<=1;i++)box(x+i*1.94,1.2,z,1.86,.64+Math.cos(i*4)*.35,3.18,i?"#5d7845":"#92a951");
    }
    box(s*10,.38,0,1,.64,7,timber,true);
    box(s*10.39,.96,0,.22,.72,7,ink,true);
  }
  box(0,.33,0,14,.54,12,stone,true);
  box(0,.62,0,13.12,.13,11.1,water);
  box(0,1.1,0,5.2,1.04,2.66,verdigris,true);
  // Three staggered sails around a bronze mast.
  box(0,6.72,0,.31,10.4,.31,bronze,true);
  for(let i=0;i<3;i++){
    const x=i*1.88-1.88;
    box(x,5.53-i*.51,i*.85-.85,3.9,3.85,.29,i===1?verdigris:sail,true,i===0?3.7:-3.7);
  }
}

export function geoLandmark(kind:Motif,id:string,position:V3,width:number,depth:number,yaw:number):LayoutObject {
  const [name,height]=motifs[kind];
  const o=colliderBox(id,"geo-"+kind,position,[width,height,depth],stone,yaw);
  o.name=name;
  o.parts=[];
  const norm=(x:number,y:number,z:number):V3=>[x/32,y/height,z/32].map(n=>Math.round(n*1e5)/1e5) as V3;
  const box:Place=(x,y,z,w,h,d,color,solid=false,rise=0)=>{
    o.parts.push({shape:"box",position:norm(x,y,z),size:norm(w,h,d),color,solid,...(rise?{rise:rise/height}:{})});
  };
  const lip=kind==="plaza" ? .06 : .2;
  box(0,(lip-2.2)/2,0,32,lip+2.2,32,"#bcb4a4",true);
  ({depot,tower,museum,plaza})[kind](box);
  return o;
}
