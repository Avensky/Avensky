import { pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";
import { fixtureDamage } from "./fixturePieces.ts";
import { grassStyles } from "./grass.ts";

const stone="#e5d7ba", slate="#304856", copper="#c46c45", gold="#f4b354";
const glass=["#315769","#365563","#396064","#34475d"];
const cladding=[stone,"#b8c7c9","#ae7663","#87989e"];
type Block={id:string;name:string;items:LayoutObject[]};
type Lot={id:string;x:number;z:number;width:number;depth:number;height:number;style:number;block:string};

// Each strip faces a street. Bounds already exclude corner sight lines,
// the open trench, the parking courtyard, driveways and the park.
const strips = [
  ["civic",-206,206,-177,-134,11],["hotels",-271,-228,-102,270,10],
  ["market",-193,193,309,351,10],["theater",234,278,-98,44,4],
  ["arcade",234,278,128,270,4],["station",326,365,-42,210,7],
  ["west",-199,-126,-98,44,4],["west",-199,-126,129,266,4],
  ["square",-91,-38,-104,43,4],["square",38,91,-104,43,4],
  ["museum",-90,90,127,165,5],["gardens",-91,-52,181,250,2],
  ["gardens",52,91,181,250,2],["exchange",170,198,-85,44,4],
  ["exchange",170,198,129,254,4],["lofts",119,145,-101,43,4],
  ["lofts",119,145,129,271,4],
] as const;

// Derive a repeatable variation from the lot, independent of generation
// order. Changing the seed never changes the road or underground alignment.
export function downtownLots(seed:number) {
  const lots:Lot[]=[];
  for(const [block,x0,x1,z0,z1,count] of strips) {
    const horizontal=x1-x0>z1-z0, dx=(x1-x0)/(horizontal?count:1), dz=(z1-z0)/(horizontal?1:count);
    for(let i=0;i<count;i++) {
      const id="lot-"+block+"-"+x0+"-"+z0+"-"+i;
      let hash=seed>>>0;
      for(const c of id) hash=Math.imul(hash^c.charCodeAt(0),16777619)>>>0;
      const style=(hash>>>22)%4;
      const floors=block==="market" || block==="exchange"?2+(hash>>>4)%4:4+(hash>>>5)%12;
      lots.push({id,block,x:x0+(horizontal?i+.5:.5)*dx,z:z0+(horizontal ? .5 : i+.5)*dz,
        width:Math.floor(dx)-6-(hash>>>10)%4,depth:Math.floor(dz)-6-(hash>>>14)%4,
        height:4+floors*3.4,style});
    }
  }
  return lots;
}

function trim(o:LayoutObject,p:V3,s:V3,color:string) {
  // Normalized decorative boxes share the editable building and stay out
  // of the collision graph. Limit precision to keep large maps portable.
  const norm=(v:V3)=>v.map((n,i)=>Math.round(n/o.size[i]*10000)/10000) as V3;
  o.parts.push({shape:"box",position:norm(p),size:norm(s),color,solid:false});
}

export function building(lot:Lot) {
  const {x,z,id,width:w,height:h,depth:d,style}=lot;
  const facade=cladding[style];
  const o=colliderBox(id,"city-building",[x,-.12,z],[w,h,d],glass[style]);
  o.name=["Arcade shops","Glass offices","Brick hotel","Terrace apartments"][style];
  trim(o,[0,4,0],[w+2,.65,d+2],[copper,stone,gold,"#64ada3"][style]);
  for(let y=7.4;y<h-.5;y+=3.4) trim(o,[0,y,0],[w+.4,style===2?1.8:.72,d+.4],facade);
  trim(o,[0,h,0],[w+1,.85,d+1],facade);
  trim(o,[0,h+1.35,0],[w*.53,2.2,d*.45],slate);
  for(const side of [-1,1]) {
    trim(o,[side*(w/2-.6),h/2,0],[1.4,h,d+.6],facade);
    trim(o,[0,1.6,side*d/2],[3,3.4,.34],"#192f39");
    trim(o,[side*w/2,1.6,0],[.34,3.4,3],"#192f39");
  }
  return o;
}

function civicTower() {
  const base=colliderBox("civic-podium","city-podium",[0,3.7,-33],[20,9,56],slate);
  base.name="Civic Center · garage ceiling and podium";
  for(let i=0;i<3;i++) trim(base,[0,i*4,0],[21,.48,57],stone);
  for(const side of [-1,1]) {
    for(let i=-24;i<=24;i+=6) trim(base,[side*10,4.5,i],[.7,9,.58],stone);
    trim(base,[side*6,.72,-28.4],[6,.84,.45],"#58d3ba");
  }
  // A white parking symbol stays with the podium above its street entrance.
  for(const [x,y,w,h] of [[-.9,2.9,.52,3.8],[0,4.55,2.1,.5],[0,2.85,2.1,.5],[1,3.7,.48,2.1]])
    trim(base,[x,y,-28.5],[w,h,.25],"#fffbdf");
  const office=colliderBox("civic-tower","city-tower",[0,12.7,-32],[17,66,36],"#246377");
  office.name="Civic Center · office tower";
  for(let i=0;i<16;i++) trim(office,[0,2+i*4,0],[17.5,.55,36.5],stone);
  for(const side of [-1,1]) trim(office,[side*7.2,33,0],[1.25,66,37],stone);
  trim(office,[0,66,0],[18.6,2,38],gold);
  trim(office,[0,69,0],[12,5,24],slate);
  trim(office,[0,76,0],[.5,12,.5],stone);
  return [base,office];
}

function avenueDetails() {
  const items:LayoutObject[]=[];
  const lamp=pieceById("lamp")!;
  for(const side of [-1,1]) {
    for(let i=0;i<10;i++) {
      const x=-180+i*40;
      if (Math.abs(Math.abs(x)-108)<12 || Math.abs(x-156)<12) continue;
      const light=colliderBox("civic-light-"+side+"-"+i,"lamp",[x,-.12,-122+side*9],
        [...lamp.size],lamp.color,side*90);
      light.parts=structuredClone(lamp.parts);
      light.destruction=fixtureDamage("lamp");
      items.push(light);
    }
    for(const z of [-122,294]) {
      const crossing=colliderBox("crosswalk-"+side+"-"+z,"bay-stripe",[side*108,.042,z],[2.6,.02,9.6],"#eee8da",0,false);
      crossing.parts=[];
      for(let k=0;k<10;k++) crossing.parts.push({shape:"box",position:[0,.5,(k-4.5)/10],
        size:[1,1,.05],solid:false});
      items.push(crossing);
    }
    for(let k=0;k<6;k++) items.push(colliderBox("garden-tree-"+side+"-"+k,"scenic-pine",
      [side*40,-.15,180+k*11],[5,7+k%3,5],"#3b6854",0,false));
    items.push(colliderBox("city-grass-"+side,"scenic-grass-grid-lush",[side*22,-.12,208],
      [36,grassStyles.lawn.height,58],grassStyles.lawn.color,0,false));
  }
  const plaza=colliderBox("city-fountain","fountain",[0,-.12,208],[16,.75,28],stone);
  trim(plaza,[0,.77,0],[15,.09,27],"#399298");
  items.push(plaza);
  return items;
}

export function downtownBlocks(seed:number) {
  const districts:Block[]=[{id:"civic-center",name:"Civic Center",items:civicTower()},
    {id:"city-parks",name:"Street lights and gardens",items:avenueDetails()}];
  const byId=new Map<string,Block>();
  for(const [name,x0,x1,z0,z1] of strips) {
    let block=byId.get(name);
    if (!block) {
      block={id:"block-"+name,name:name[0].toUpperCase()+name.slice(1),items:[]};
      byId.set(name,block);
    }
    block.items.push(colliderBox("sidewalk-"+name+"-"+x0+"-"+z0,"sidewalk",
      [(x0+x1)/2,-.14,(z0+z1)/2],[x1-x0,.22,z1-z0],"#b6b0a4"));
  }
  for(const lot of downtownLots(seed)) byId.get(lot.block)!.items.push(building(lot));
  return [...districts,...byId.values()];
}
