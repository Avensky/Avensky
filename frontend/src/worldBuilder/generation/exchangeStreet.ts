import { pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";
import { arcadeAngle, arcadeX } from "./exchangeAlignment.ts";
import { fixtureDamage } from "./fixturePieces.ts";

// The first two metres at the curb are for furniture. Leave the inside of
// each sidewalk open for doors and keep the ends free for crossing traffic.
export function streetFurniture(pad:LayoutObject,buildings:LayoutObject[]) {
  const items:LayoutObject[]=[];
  const [cx,y,cz]=pad.position,[w,h,d]=pad.size;
  const base=pad.terrain?y:y+h;
  for(const side of [-1,1]){
    const edge=cx+side*w/2, x=edge-side*1.35;
    const id=pad.id+(side<0?"-w-":"-e-");
    function prop(key:string,piece:string,z:number,yaw=0,at=x){
      const p=pieceById(piece)!;
      const o=colliderBox(id+key,piece,[at,base,z],[...p.size],p.color,yaw,p.solid!==false);
      o.name=p.label;
      o.parts=structuredClone(p.parts);
      if(piece==="lamp")o.destruction=fixtureDamage("lamp");
      items.push(o);
    }
    const row=buildings.filter(b=>b.piece==="parcel-shop" && b.yaw===90*side);
    const count=row.length || (d>100?6:3);
    const step=(d-8)/count;
    for(let k=0;k<count;k++){
      const z=cz-d/2+4+step*(k+.5);
      const offset=Math.min(6,step*.29);
      // Keep the central Flatiron passage open all the way to both curbs.
      const treeZ=d>100 && k===3 ? z : z-offset;
      const garden=colliderBox(id+"bed-"+k,"street-planter",[x,base,treeZ],[1.42,.36,3.2],"#8d8071");
      garden.name="Stone planter";
      garden.parts.push({shape:"box",position:[0,1.03,0],size:[.86,.18,.94],color:"#69864d",solid:false});
      items.push(garden);
      const tree=colliderBox(id+"tree-"+k,"street-tree",[x,base+.38,treeZ],
        [2.6,5.5+(k%3)*.65,2.6],["#61864a","#527940","#77954b"][(k+(side+1))%3],k*51,false);
      tree.name="Street tree";
      items.push(tree);
      if(k%2===0)prop("light-"+k,"lamp",z+offset,side<0?180:0,edge-side*1.27);
      else if(row.length){
        prop("table-"+k,"harbor-table",z+offset);
        for(const dir of [-1,1])prop("seat-"+k+"-"+dir,"harbor-chair",z+offset+.82*dir,dir<0?0:180);
      }else{
        const b=colliderBox(id+"bench-"+k,"street-bench",[x,base,z+offset],[2.1,.87,.64],"#374246",side*90);
        b.name="Slatted bench";
        b.parts=[{shape:"box",position:[0,.27,0],size:[.9,.54,.83],solid:true,color:"#3f4848"}];
        for(let i=0;i<3;i++){
          b.parts.push({shape:"box",position:[0,.56,.32*i-.32],size:[1,.07,.28],color:"#b68250",solid:false});
          b.parts.push({shape:"box",position:[0,.7+i*.13,-.43],size:[1,.1,.1],color:"#a16b43",solid:false});
        }
        items.push(b);
      }
    }
    prop("bin","harbor-bin",cz-d/2+1.35,0,edge-side*7);
    if(row.length)prop("papers","harbor-news",cz+d/2-1.35,side*90,edge-side*7);
  }
  return items;
}

// Put paint on the approach, outside the junction. No extra wheel surface.
export function exchangeCrossings(diagonal=false){
  const result:LayoutObject[]=[];
  for(const x of [-98,0,42,110]) for(const z of [-340,-320]){
    const o=colliderBox("exchange-zebra-"+x+"-"+z,"bay-stripe",[x,.028,z],[10.8,.02,2.7],"#ede8d5",0,false);
    if(diagonal && x===-98){
      o.position[2]=z+(z<-330?-2:2);
      o.position[0]=arcadeX(o.position[2]);
      o.yaw=-arcadeAngle;
    }
    o.name="Market crossing";
    o.parts=Array.from({length:10},(_,i)=>({shape:"box",position:[(i-4.5)/10,.5,0],size:[.054,1,1],solid:false}));
    result.push(o);
  }
  return result;
}

export const shopStyles=[
  {name:"Bakery",sign:"GOLDEN CRUST",accent:"#ae4936",wall:"#aa785e"},
  {name:"Records",sign:"SIDE B RECORDS",accent:"#216460",wall:"#a6b5b0"},
  {name:"Café",sign:"CAFÉ ÁMBAR",accent:"#a26021",wall:"#dbbf95"},
  {name:"Bookshop",sign:"FOLIO BOOKS",accent:"#3f5374",wall:"#88929e"},
];

// Dimensions here are relative to the authored shop. Resizing a unit also
// moves its display panels, hardware and cornice with the source structure.
export function shopTrim(o:LayoutObject) {
  const [w,h,d]=o.size;
  const trim=(position:V3,size:V3,color:string)=>{
    o.parts.push({shape:"box",solid:false,color,
      position:position.map((v,i)=>+(v/o.size[i]).toFixed(6)) as V3,
      size:size.map((v,i)=>+(v/o.size[i]).toFixed(6)) as V3});
  };
  trim([0,4.43,d/2+.2],[w-.3,.13,.55],"#eadbbf");
  for(const s of [-1,1]){
    trim([s*(w/2-.25),1.65,10.12],[.32,3.3,.32],"#d9c6aa");
    trim([s*.19,1.22,10.22],[.055,.62,.1],"#e2b571");
    trim([s*1.21,1.41,10.15],[.1,2.82,.19],"#d8cbb6");
    trim([s*(w/4+.55),2.42,10.18],[w/2-2.25,.06,.08],"#d4c5ac");
  }
  const n=2*Math.floor(w/1.8)+1;
  for(let i=0;i<n;i+=2)
    trim([((i+.5)/n-.5)*(w-.6),3.29,11.615],[(w-.6)/n,.33,.042],"#f1e6cf");
  trim([0,h-.44,-10.08],[w-.4,.21,.24],"#decdb5");
}

// The canopy uses the same accent as the sign but projects farther from the wall.
export function shopFascia(o:LayoutObject) {
  return o.parts.find(p=>p.position[2]<.52 && shopStyles.some(s=>s.accent===p.color));
}
