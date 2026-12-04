import { emptyLayout,parseLayout,type LayoutObject,type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { COASTAL_MAP_ID } from "./coastalMap.ts";
import { colliderBox } from "./excavation.ts";
import { guardrailRun } from "./harborPieces.ts";
import { guidePost } from "./fixturePieces.ts";
import { passParking,garageLength } from "./passParking.ts";
import { fitPiece,measuredPiece,roadSocket } from "./transport.ts";

export type PassRecipe={seed:number;biome:"forest"|"hills"|"desert";levels:1|2;flicker:boolean};
const start=-215;
/** Shared measured crossing. The exit socket can accept another road or a
 * complete return leg, without constructing the original valley or garage. */
export function summitSpine(flicker:boolean,city=false,portalScale=1) {
  const route:LayoutObject[]=[],rails:LayoutObject[]=[],lights:LayoutObject[]=[];
  let socket={point:[0,0,start] as V3,width:12,yaw:0};
  function connect(name:string,asset:string,reverse=false) {
    const piece=measuredPiece(name,"wb-bridgeset-"+asset,[0,0,0]);
    if (asset==="roadtunnelentrance") piece.size[2]*=portalScale;
    const item=fitPiece(piece,socket,reverse);
    route.push(item);
    socket=roadSocket(item,!reverse);
    if (reverse) socket.yaw+=180;
    return socket.point[2];
  }
  const bank=connect("viaduct","bridge03");
  const bottom=connect("descent","roadtunnelentrance");
  connect("bore","roadtunnel-30m");
  const boreFloor=socket.point[1];
  connect("evacuation","roadtunnel-15m-tunnelexit");
  const exit=connect("ascent","roadtunnelentrance",true);
  const end=city ? connect("city-crossing","underpath03") : exit;
  const crossing=(exit+end)/2;
  for (const side of [-1,1]) {
    rails.push(...guardrailRun("river-rail-"+(side+1),side*5.91,start,side*5.91,bank,0));
    if (city) route.push(colliderBox("cross-street-"+(side+1),"road",[side*41,-.3,crossing],[12,.3,30],"#434d52",90));
  }
  for (const side of [-1,1]) {
    route.push(colliderBox("viaduct-beam-"+(side+1),"bridge-girder",[side*4,-.65,(start+bank)/2],[.7,.62,bank-start],"#485861"));
  }
  for (const z of [-165,-95,-25]) for (const x of [-4,4])
    route.push(colliderBox("viaduct-support-"+x+"-"+z,"bridge-pier",[x,-13.25,z],[1.8,13,3],"#777c7d"));
  for(let j=0;j<30;j++) route.push(colliderBox("median-"+j,"bay-stripe",[0,.006,start+j*8+4],[.12,.02,3],"#e4d297",0,false));
  // Two rows below the measured soffit, clear of the center piers.
  // Add 12 m bays at both ends of the longer covered section. Keep
  // the same post spacing through the evacuation opening.
  const extraPairs=Math.round(45*(portalScale-1)/24);
  for (const side of [-1,1]) for (let j=0;j<11+4*extraPairs;j++) {
    const id="bore-light-"+(side+1)+"-"+j, z=bottom-40+(j-2*extraPairs)*12;
    lights.push(colliderBox(id,flicker && j%4===1?"pass-flicker":"pass-light",
      [side*3.35,-1.89,z],[2.5,.09,.28],"#fff0c6",0,false));
    // Set posts just inside the 5.68 m rails. Leave the evacuation door clear.
    if (j%2===0) lights.push(guidePost(id,[side*5.3,boreFloor,z]));
  }
  return {start,bank,exit,end,crossing,route,rails,lights};
}

export function mountainPass({seed,biome,levels,flicker}:PassRecipe) {
  if (!Number.isInteger(seed)||seed<0||seed>0xffffffff) throw Error("Use an unsigned 32-bit seed");
  let state=seed;
  const rng=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const {bank,exit,end,crossing,route,rails,lights}=summitSpine(flicker,true);
  const parking=passParking(start,levels);
  const terrain:LayoutObject[]=[],props:LayoutObject[]=[];
  const sand=biome==="desert", high=biome!=="hills", phase=rng()*Math.PI*2;
  const green=sand?"#ae7d58":high?"#577343":"#779553";
  // Stitched rows split at the abutments. Leave the channel hollow with
  // no global ground plane at either portal or the lower crossing.
  const near=start-garageLength;
  const stations=[near,start,bank,bank+60,exit-60,exit,crossing-6,crossing+6,end];
  const bed=(z:number)=>-13*Math.min(1,Math.max(0,Math.min(z-start,bank-z)/34));
  const crest=(z:number)=>z<bank+60||z>exit-60?0:Math.sin(Math.PI*(z-bank-60)/(exit-bank-120))*(high?48:14);
  const rows=(a:number,b:number)=>{
    const n=Math.ceil((b-a)/9);
    return Array.from({length:n+1},(_,i)=>a+(b-a)*i/n);
  };
  for (const side of [-1,1]) {
    for (let k=0;k<stations.length-1;k++) {
      const from=stations[k], to=stations[k+1];
      const grid=rows(from,to).map(z=>{
        const edge=k===0?19:11;
        const section:V3[]=[];
        for(let j=0;j<=20;j++) {
          const x=edge+j*(250-edge)/20, t=Math.max(0,(x-45)/205);
          const valley=Math.min(1,Math.max(0,(Math.abs(z-crossing)-6)/32));
          const folds=Math.sin(.021*z+phase+side*1.9+4*t)+.52*Math.cos(.05*z-7*t+side)+.26*Math.sin(.11*z+10*t);
          const ridge=t*(high?115:39)*(1+.36*folds);
          const shelf=Math.min(1,Math.max(0,(x-45-13*Math.sin(z*.045+side*2))/42));
          const y=(1-shelf)*bed(z)+crest(z)*Math.max(0,1-(x-11)/80)+ridge*valley-.32*(1-valley);
          section.push([side*x,y,z]);
        }
        return side<0?section.reverse():section;
      });
      if (k>=2 && k!==3) {
        const shoulder=grid.map(row=>{
          const [,y,z]=row[side<0?row.length-1:0];
          const strip:V3[]=[[side*6,y,z],[side*11,y,z]];
          return side<0?strip.reverse():strip;
        });
        terrain.push(terrainPatch("shoulder-"+(side+1)+"-"+k,"Retaining bank",shoulder,green,"terrain-grid",sand ? "dirt" : "grass"));
      }
      terrain.push(terrainPatch("slope-"+(side+1)+"-"+k,"Valley slope",grid,green,"terrain-grid",sand ? "dirt" : "grass"));
      for(let i=0;i<grid.length-1;i++) {
        const density=biome==="forest"?12:biome==="hills"?4:2;
        for(let n=0;n<density;n++) {
          const j=Math.floor(rng()*20),u=rng(),v=rng();
          const a=grid[i][j],b=grid[i+1][j],c=grid[i][j+1],d=grid[i+1][j+1];
          const p=a.map((x,l)=>u+v<=1?x*(1-u-v)+b[l]*u+c[l]*v:
            d[l]*(u+v-1)+b[l]*(1-v)+c[l]*(1-u)) as V3;
          if(p[1]<-3 || Math.abs(p[0])<32 || (Math.abs(p[2]-crossing)<13 && Math.abs(p[0])<68)) continue;
          const rock=sand || rng()<.14, h=rock?2+rng()*9:6+rng()*13, w=rock?h*1.45:h*.4;
          p[1]-=rock?h*.35:.28;
          props.push(colliderBox("pass-prop-"+props.length,rock?"scenic-rock":"scenic-pine",p,[w,h,w],
            rock?(sand?"#975f42":"#72776d"):["#224d39","#355934","#43673c"][n%3],rng()*360,false));
        }
      }
    }
  }
  const strip=(id:string,zs:number[],half:number,y:(z:number)=>number,color:string)=>
    terrain.push(terrainPatch(id,id,zs.map(z=>[[-half,y(z),z],[half,y(z),z]]),color));
  strip("riverbed",rows(start,bank),11,bed,"#5a635d");
  strip("mountain-cover",rows(bank+60,exit-60),11,crest,green);
  strip("parking-base",[near,start],19,()=>-.32,"#686b61");
  const water=colliderBox("pass-river","coastal-water-visual",[0,-4.1,(start+bank)/2],[186,.1,bank-start-20],"#356b78",0,false);
  // Leave room under the live editor's 2048-piece limit for user additions.
  // Sample across both banks, preserving the IDs and positions of retained trees.
  const scatterCount=Math.min(props.length,1400);
  const scatter=Array.from({length:scatterCount},(_,i)=>props[Math.floor(i*props.length/scatterCount)]);
  const districts:[string,string,LayoutObject[]][]=[
    ["garage","Parking decks",parking],["pass","Mountain road",route.concat(rails,lights)],
    ["valley","Valley ground",terrain.concat(water)],["forest",sand?"Outcrops":"Woodland",scatter]];
  return parseLayout({...emptyLayout(COASTAL_MAP_ID),title:"Summit Crossing · "+seed,ground:false,repeat:false,
    objects:districts.flatMap(d=>d[2]),groups:districts.map(([id,name,items])=>({id,name,kind:"district",parentId:null,objectIds:items.map(o=>o.id)})),
    spawns:(["red","blue"] as const).map((team,i)=>({id:"spawn-"+team+"-1",team,position:[1.8,0,start-17-i*12],yaw:0}))});
}
