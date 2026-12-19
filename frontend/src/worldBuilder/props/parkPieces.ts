import type { LayoutPart, Piece, V3 } from "../document/layoutDocument.ts";

// Keep small playground pieces independent of the 74 m source collection.
// Dimensions are in metres here. The editor scales a normalized part list.
function fixture(id:string,label:string,size:V3,build:(add:(at:V3,span:V3,color:string,rise?:number)=>void)=>void):Piece {
  const parts:LayoutPart[]=[];
  const normalize=(p:V3)=>p.map((n,i)=>n/size[i]) as V3;
  build((at,span,color,rise)=>parts.push({shape:"box",position:normalize(at),size:normalize(span),color,
    ...(rise ? {rise:rise/size[1]} : {})}));
  return {id,label,category:"props",size,collection:"Neighborhood parks",color:"#197e82",solid:true,parts,
    description:"Editable playground and fairground equipment"};
}

const blue="#168e99",gold="#fbb339",red="#d54c32",white="#fff0c2";
export const parkPieces=[
  fixture("park-monkey-bars","Monkey bars",[4.4,2.27,1.36],add=>{
    for(const z of [-.6,.6]){
      add([0,2.18,z],[4.4,.16,.15],blue);
      for(const x of [-2.1,2.1])add([x,1.1,z],[.15,2.2,.15],red);
    }
    for(let i=-5;i<=5;i++)add([i*.37,2.18,0],[.09,.09,1.2],gold);
    for(const x of [-2.1,2.1])for(let i=1;i<=5;i++)add([x,.35*i,0],[.09,.09,1.2],gold);
  }),
  fixture("park-slide","Lookout slide",[6,3.6,2.2],add=>{
    for(const z of [-.8,.8]){
      for(const x of [-1.52,-.24])add([x,1.45,z],[.15,2.9,.15],blue);
      add([-.88,2.4,z],[1.28,.16,.12],red);
      add([1.27,1.05,z*.75],[3.05,.22,.14],red,-1.5);
    }
    add([-.88,1.58,0],[1.5,.15,1.75],gold);
    add([1.27,.87,0],[3.05,.15,1.2],gold,-1.5);
    for(const s of [-1,1])add([-.88+s*.52,3.13,0],[1.04,.14,2.2],red,-s*.66);
    for(let i=0;i<6;i++)add([-2.87+i*.226,.13+i*.25,0],[.25,.25,1.15],blue);
  }),
  fixture("park-big-top","Circus pavilion",[12,7,10],add=>{
    for(const side of [-1,1]){
      for(let j=0;j<12;j++){
        const z=(j-5.5)*10/12, color=j%2?red:white;
        add([side*3,4.65,z],[6,.17,10/12],color,-side*3.4);
        add([side*5.9,2.65,z],[.16,.65,10/12],color);
      }
      for(const z of [-4.8,0,4.8])add([side*5.78,1.48,z],[.17,2.96,.17],blue);
      add([0,6.55,side*4],[.075,.9,.075],blue);
      add([.48,6.81,side*4],[.96,.35,.05],gold);
    }
  }),
];
