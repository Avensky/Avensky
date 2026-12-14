import { parseLayout, type LayoutGroup, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { alignFurniture, arcadeWalk, frontageX, infill, parcelStreets, streetsX, streetsZ } from "./exchangeAlignment.ts";
export { parcelStreets, streetsX, streetsZ } from "./exchangeAlignment.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { downtownCircuit } from "./downtownCircuit.ts";
import { colliderBox } from "./excavation.ts";

import { exchangeCrossings, shopStyles, shopTrim, streetFurniture } from "./exchangeStreet.ts";

export type ParcelRecipe = { shops: 2|3|4; below: 1|2; seed: number; diagonal?: boolean; split?: boolean; furnished?: boolean; start: "street"|"garage" };
export const parcelDefault: ParcelRecipe = { shops:3, below:1, split:true, furnished:true, seed:41, start:"street" };

// Local metres from each pivot. Separate runs keep the Crown passage and the
// recesses between neighboring buildings open at street level.
type Site = {
  name:string; size:V3; color:string;
  boxes:[left:number,right:number,near:number,far:number,height:number][];
};
export const sites:Site[] = [
  { name:"Foundry",size:[82.1618,33.0432,45.2503],color:"#a56e55",boxes:[
    [-39,-23,-21,-15,21],[-39,-16,-15,-10,27],[-39,-11,-10,-6,27],
    [-8,22,-21,-6,30],[23,34,-10,-6,15],[-39,35,-6,8,30],[-39,31,8,17,24],[-39,2,17,21,20]] },
  { name:"Crown",size:[66.3234,69.1332,44.1116],color:"#547080",boxes:[
    [-30,7,-20,-11,55],[-27,6,-11,-3,66],[-24,5,-3,4,60],[-21,4,4,10,46],
    [-17,3,10,17,24],[11,32,-19,-8,12],[11,32,-8,13,58],[16,31,13,20,46]] },
  { name:"Mercantile",size:[83.7821,45.6396,52.8688],color:"#916d60",boxes:[
    [10,40,-25,-21,22],[-39,39,-21,-10,33],[-40,36,-10,2,34],[-40,5,2,10,34],
    [6,32,2,10,45],[-24,6,10,25,34],[13,29,10,14,45],[18,25,14,19,45]] },
  { name:"Arcade",size:[66.7897,39.6818,53.3037],color:"#a78465",boxes:[
    [-19,-10,-22,-15,27],[-2,10,-25,-21,31],[-2,24,-21,-15,34],[-22,31,-15,-8,30],
    [-25,-3,-8,6,27],[-29,-3,6,16,21],[-2,32,-8,19,39],[-2,31,19,25,29]] },
  { name:"Flatiron",size:[14.7541,30.5738,117.298],color:"#717f89",boxes:[
    [-6,6,-53,3,30],[-6,6,3,56,18]] },
];
// Each half has a centered base pivot. Subtract it from the original collision
// runs before placing the unit so the shared survey remains in block space.
const halves:{source:number;name:string;size:V3;pivot:[number,number];offset:[number,number];runs:[number,number]}[]=[
  {source:1,name:"CrownWest",size:[42.4517,69.1332,41.2917],pivot:[-11.9358,-1.41],offset:[-1,0],runs:[0,5]},
  {source:1,name:"CrownEast",size:[23.8717,58.1383,42.2675],pivot:[21.2258,.9221],offset:[1,0],runs:[5,8]},
  {source:4,name:"FlatironNorth",size:[14.742,30.5738,63.3937],pivot:[-.0061,-26.9521],offset:[0,-3],runs:[0,1]},
  {source:4,name:"FlatironSouth",size:[14.6422,21.8271,54.6552],pivot:[.0559,31.3214],offset:[0,3],runs:[1,2]},
];
for(const {source,name,size,pivot:[x,z],runs:[start,end]} of halves){
  const {color,boxes}=sites[source];
  sites.push({name,size,color,boxes:boxes.slice(start,end)
    .map(([l,r,a,b,h])=>[l-x,r-x,(source===4 && start===1?4.55:a)-z,(source===4 && start===0?4.16:b)-z,h])});
}
export const sitePiece=(i:number)=>"exchange-"+sites[i].name.toLowerCase();
const byPiece=new Map(sites.map((_,i)=>[sitePiece(i),i]));
export const parcelIndex=(piece:string)=>byPiece.get(piece);

function boxPart(o:LayoutObject,position:V3,size:V3,color:string,solid=false) {
  const norm=(v:V3)=>v.map((n,i)=>+(n/o.size[i]).toFixed(6)) as V3;
  o.parts.push({shape:"box",position:norm(position),size:norm(size),color,solid});
}

function landmark(i:number,x:number,z:number) {
  const {name,size,color,boxes}=sites[i];
  const o=colliderBox("parcel-"+name.toLowerCase(),sitePiece(i),[x,.04,z],[...size],color);
  o.name=name.replace(/(West|East|North|South)$/," $1")+" · Exchange";o.parts=[];
  for(const [l,r,a,b,h] of boxes){
    const cx=(l+r)/2,cz=(a+b)/2;
    boxPart(o,[cx,h/2,cz],[r-l,h,b-a],color,true);
    boxPart(o,[cx,h,cz],[r-l+.18,.45,b-a+.18],"#d2cbbd");
    boxPart(o,[cx,3.85,cz],[r-l+.15,.36,b-a+.15],"#374a55");
  }
  return o;
}

// Rooftop details are derived for the cheap shell only. Keep map bytes,
// model geometry and the editor's solid surfaces independent of this trim.
export function skylineParts(o:LayoutObject) {
  const proxy={...o,parts:[...o.parts]};
  for(const part of o.parts){
    if(part.solid===false || part.shape!=="box")continue;
    const [w,h,d]=part.size.map((n,i)=>n*o.size[i]);
    const [x,y,z]=part.position.map((n,i)=>n*o.size[i]);
    const top=y+h/2;
    if(w<3 || d<3)continue;
    boxPart(proxy,[x,top+.25,z],[w-.85,.09,d-.85],h>35?"#596570":"#817e78");
    if(w<6 || d<5)continue;
    const count=Math.min(5,Math.floor(w/6));
    for(let j=0;j<count;j++){
      const dx=(j-(count-1)/2)*4;
      boxPart(proxy,[x+dx,top+.76,z-.12*d],[2.5,.96,1.8],"#c8c8ba");
      boxPart(proxy,[x+dx,top+1.26,z-.12*d],[1.6,.08,1.32],"#484f51");
    }
  }
  return proxy.parts;
}

export function shop(id:string,x:number,z:number,side:number,width:number,seed:number) {
  let hash=seed>>>0;
  for(const c of id) hash=Math.imul(hash^c.charCodeAt(0),16777619)>>>0;
  const style=shopStyles[(hash>>>24)%4];
  const h=5+3.4*((hash>>>15)%4),depth=20;
  // Closed core, side walls and back are one solid. Recessed glazing, a
  // double door and the canopy all follow the same editable transform.
  const o=colliderBox(id,"parcel-shop",[x,.04,z],[width,h,depth],
    style.wall,side*90);
  o.name=style.name+" · "+id.slice(-3);
  const accent=style.accent;
  const trim=(x:number,y:number,z:number,w:number,h:number,d:number,color:string)=>
    boxPart(o,[x,y,z],[w,h,d],color);
  trim(0,h,0,width+.35,.45,depth+.35,"#dcd3c4");
  trim(0,h+.58,-3,4,.95,4,"#5a6871");
  trim(0,3.32,10.7,width-.6,.28,1.8,accent);
  trim(0,3.92,10.1,width-.6,.84,.32,accent);
  trim(0,1.37,10.05,2.4,2.74,.14,"#213743");
  trim(0,1.38,10.14,.085,2.76,.08,"#ddcfb2");
  for(const sign of [-1,1]){
    trim(sign*(width/4+.55),1.7,10.06,width/2-2.25,2.15,.16,"#35596a");
    trim(sign*(width/4+.55),.55,10.15,width/2-2.05,.15,.38,"#eee1c6");
  }
  for(let y=6.15;y<h-.4;y+=3.4){
    trim(0,y,10.04,width-1.6,1.96,.14,"#41566a");
    for(const k of [-1,0,1])trim(k*width/4,y,10.13,.22,2.1,.1,"#ddcfb2");
  }
  shopTrim(o);
  return o;
}

export function parcelBlocks(recipe:ParcelRecipe) {
  const {shops,seed,diagonal}=recipe;
  if(diagonal!==undefined && typeof diagonal!=="boolean")throw Error("Choose a street layout.");
  if(![2,3,4].includes(shops)||!Number.isInteger(seed)||seed<0||seed>0xffffffff) throw Error("Choose a valid shop count and mix.");
  const blocks:{id:string;name:string;pad:LayoutObject;buildings:LayoutObject[]}[]=[];
  for(let i=0;i<4;i++) for(let row=0;row<2;row++){
    if(i===2 && row) continue;
    const id="exchange-block-"+i+"-"+row;
    const l=streetsX[i]+6,r=streetsX[i+1]-6,a=streetsZ[row]+6,b=streetsZ[i===2?2:row+1]-6;
    const source=i===2?4:row*2+i;
    const shaped=diagonal && i<2;
    const z=(a+b)/2,x=shaped?frontageX(source,z):(l+r)/2;
    const pad=shaped?arcadeWalk(id+"-walk",i,a,b):colliderBox(id+"-walk","sidewalk",[x,-.14,z],[r-l,.18,b-a],"#c1bbae");
    const buildings:LayoutObject[]=[];
    if(i<3 && recipe.split!==false && (source===1 || source===4)){
      halves.forEach(({source:parent,pivot,offset},k)=>{
        if(parent===source)buildings.push(landmark(5+k,x+pivot[0]+offset[0],z+pivot[1]+offset[1]));
      });
    } else if(i<3)buildings.push(landmark(source,x,z));
    else {
      const span=(b-a-8)/shops;
      for(const side of [-1,1]) for(let k=0;k<shops;k++){
        const code=(side<0?"W":"E")+(row+1)+(k+1);
        buildings.push(shop("shop-"+code,x+side*((r-l)/2-15),a+4+(k+.5)*span,side,span-1.2,seed));
      }
    }
    if(shaped)buildings.push(...infill(source,z,seed));
    const name=i===3?"Shop row "+(row+1):sites[source].name+" · Exchange";
    pad.name=name+" · sidewalk";
    blocks.push({id,name,pad,buildings});
  }
  return blocks;
}

export function cityParcels(recipe:ParcelRecipe=parcelDefault) {
  if(recipe.start!=="street" && recipe.start!=="garage") throw Error("Choose a city start.");
  const city=downtownCircuit({below:recipe.below,seed:recipe.seed,start:recipe.start==="garage"?"garage":"grid"});
  const blocks=parcelBlocks(recipe);
  // Open only the center site on Civic straight. Keep both remaining sidewalks.
  const removed=new Set(["lot-civic--206--177-5","sidewalk-civic--206--177"]);
  const objects=city.objects.filter(o=>!removed.has(o.id));
  const groups:LayoutGroup[]=city.groups!.map(g=>({...g,objectIds:g.objectIds.filter(id=>!removed.has(id))}));
  const ground=terrainPatch("parcel-land","Exchange district",[-438,-214].map(z=>[[recipe.diagonal?-280:-230,-.12,z],[130,-.12,z]]),
    "#858576","terrain-grid","firm");
  const links=[ground,...parcelStreets(recipe.diagonal),...exchangeCrossings(recipe.diagonal)];
  for(const side of [-1,1]) {
    links.push(colliderBox("parcel-civic-"+side,"sidewalk",[108*side,-.14,-155.5],[196,.22,43],"#b6b0a4"));
    links.push(colliderBox("parcel-approach-"+side,"sidewalk",[side*8,-.14,-183],[4,.18,110],"#c1bbae"));
  }
  objects.push(...links);
  groups.push({id:"exchange-district",name:"Exchange Avenue",kind:"district",parentId:null,objectIds:links.map(o=>o.id)});
  for(const {id,name,pad,buildings} of blocks){
    const furniture=recipe.furnished===false?[]:streetFurniture(pad,buildings);
    alignFurniture(pad,furniture);
    objects.push(pad,...buildings,...furniture);
    groups.push({id,name,kind:"block",parentId:"exchange-district",objectIds:[pad.id,...furniture.map(o=>o.id)]});
    for(const o of buildings)groups.push({id:"unit-"+o.id,name:o.name,kind:"building",parentId:id,objectIds:[o.id]});
  }
  const spawns=recipe.start==="street"?city.spawns!.map((s,i)=>({...s,position:[2.5,0,-278-i*12] as V3,yaw:180})):city.spawns;
  const result={...city,title:(recipe.diagonal?"Arcade Boulevard · ":"City Parcels · ")+recipe.seed,objects,groups,spawns};
  return parseLayout(JSON.parse(JSON.stringify(result,(_,v)=>typeof v==="number"?+v.toFixed(7):v)));
}
