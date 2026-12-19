import { makePieceObject,pieceById,type LayoutObject,type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { sportsPark } from "./sportsPark.ts";
import { parkKit } from "./parkKits.ts";
import { colliderBox } from "./excavation.ts";

export const districtKits=[
  {id:"park-community",name:"Community park · 2.27 ha",use:"180 × 126 m. Four entrances, a perimeter circuit, play courts, a skate plaza, picnic groves and an open event lawn."},
  {id:"park-athletics",name:"Sports park · skate, hoops and tennis",use:"124 × 52 m. Line up the north walkway with an existing park entrance."},
  {id:"park-campus",name:"Community park with sports annex",use:"180 × 178 m. The 2.27 ha park joins the sports grounds across its south gate."},
  {id:"works-terminal",name:"Quayside cargo terminal",use:"144 × 164 m. Face the long crane boom toward the quay. The center aisle separates two stacked freight rows."},
  {id:"works-energy",name:"Refinery and power district",use:"220 × 190 m. Production, tank storage, cooling towers, transformers and a clear east–west service lane."},
  {id:"works-yard",name:"Warehouse and site office",use:"88 × 66 m. A ladder on the south face of the office leads onto a service deck."},
  {id:"street-market",name:"Neighborhood retail frontage",use:"50 × 10 m. Place the long edge beside a curb. Includes a shelter, cycle parking, meters and utility fixtures."},
  {id:"street-roof",name:"Hospital roof and helipad",use:"48 × 40 m. Set Y to an accessible roof. Visual landing markings with a clear pad and a separate mechanical strip."},
] as const;
type DistrictId=typeof districtKits[number]["id"];
export function districtKit(id:DistrictId){
  if(id==="park-athletics")return sportsPark();
  const objects:LayoutObject[]=[];
  function add(piece:string|number,x:number,z:number,yaw=0,y=0,size?:V3){
    const def=pieceById(typeof piece==="number"?"stage-prop-"+piece:piece)!;
    const o=makePieceObject(def,"site-"+objects.length,def.label,[x,y,z],yaw);
    if(size)o.size=size;
    objects.push(o);
  }
  function pad(label:string,x:number,z:number,w:number,d:number,color:string,h=.018,grass=false){
    const o=terrainPatch("site-"+objects.length,label,[-1,1].map(s=>[[x-w/2,h,z+s*d/2],[x+w/2,h,z+s*d/2]]),
      color,"terrain-grid",grass?"grass":"firm");
    objects.push(o);
  }
  const walk=(x:number,z:number,w:number,d:number)=>pad("Garden walk",x,z,w,d,"#d6bfa0",.044);
  if(id==="park-community"||id==="park-campus"){
    pad("Community meadow",0,0,180,126,"#779651",0,true);
    // Keep the playground at human scale. Its paths extend to the loop.
    objects.push(...parkKit("park-play"));
    for(const side of [-1,1]){
      walk(0,side*55,168,4);walk(side*82,0,4,106);
      walk(side*54,0,52,3);walk(0,side*36.5,3,33);
      walk(side*87,0,6,3);walk(0,side*60,3,6);
      for(let i=-5;i<=5;i++){
        if(!i)continue;
        add(i%2===0?"coastal-feather-palm":"street-tree",15*i,side*59,i*31,0,[6.2,i%2===0?15:10,6.2]);
        add("plant-bed",15*i,side*60,0,0,[11,.56,4]);
        if(i%2===0)add(166,15*i,side*52,side>0?0:180);
      }
      for(let i=-3;i<=3;i++)if(i){
        add("coastal-feather-palm",side*86,i*14,31*i,0,[7,Math.abs(i)===2?22:14,7]);
        add("plant-bed",side*87,i*14,0,0,[4,.67,11]);
      }
      for(const t of [-1,1]){
        add("plant-hedge-row",side*56,t*49,90,0,[1,1.1,32]);
        add(219,side*77,t*4,90);add(81,side*73,t*4);
        for(let j=0;j<5;j++)add("street-tree",side*(12+j*14),t*45,j*73,0,[9,10+j%3,9]);
        add("plant-bed",side*57,t*46.5,0,0,[31,.65,3.2]);
      }
    }
    if(id==="park-campus"){
      pad("Performance lawn",-54,-21,39,27,"#87995c",.028);
      add("city-concert-stage",-54,-25,0,.03);
      objects.push(...sportsPark(89));
    }else{
      pad("Skate court",-54,-21,39,27,"#ada694",.028);
      add(38,-54,-24,0,.03);add(24,-54,-13,0,.03);
    }
    walk(-54,-4.5,3,6);
    pad("Picnic terrace",54,-21,37,27,"#c3ad8e",.028);
    walk(54,-4.5,3,6);
    add(63,54,-21,0,.03,[8,7,8]);
    for(const x of [43,65])for(const z of [-28,-15]){
      add(156,x,z,0,.03);for(const s of [-1,1])add(166,x,z+s*1.6,s>0?0:180,.03);
    }
    pad("Garden court",-54,24,29,29,"#c7bca5",.028);
    walk(-54,5.5,3,8);add(55,-54,24,0,.03);
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;add(166,-54+10*Math.sin(a),24+10*Math.cos(a),i*45,.03);
    }
    for(const x of [-25,25])for(const z of [-34,34])if(x<0||z<0)add("plant-bed",x,z,0,0,[19,.68,8]);
    // Keep the east lawn clear for pickup games. Give small children a separate play area.
    pad("Toddler play garden",24,32,20,16,"#c98e5e",.034);
    walk(34,17.75,3,32.5);
    add("city-toddler-kids-playground",21,32,0,.04);
    add("city-playground-roundabout",29,35,0,.04);
    add("city-airplane-swing",29,28,90,.04);
    add(166,16,32,90,.04);
    add(112,74,-40);add(112,70,-40);add(22,-75,38);add(23,-75,34);
  }else if(id==="works-energy"){
    pad("Plant apron",0,0,220,190,"#8c9192");
    pad("Service lane",0,0,220,14,"#4e565a",.035);
    for(const s of [-1,1]){
      pad("Edge stripe",0,s*6.65,220,.15,"#edc462",.049);
      for(let i=-5;i<=5;i++)add("works-063",i*19,88*s,0,.02);
      for(const x of [33,61,89])add("works-086",x,s*24,0,.02);
    }
    add("works-032",-84,-56,0,.02);add("works-033",-42,-58,0,.02);
    add("works-034",-84,-23,0,.02);add("works-036",-48,-24,0,.02);
    add("works-087",-10,-29,0,.02);add("works-069",11,-56,0,.02);
    for(const x of [46,78])add("works-046",x,-61,0,.02);
    add("works-029",-76,49,0,.02);add("works-018",-29,48,0,.02);
    add("works-073",16,58,0,.02);add("works-096",61,51,0,.02);
    add("works-065",90,53,0,.02);add("works-098",96,76,0,.02);
    add("works-120",6,22,0,.02);add(11,59,72,0,.02);
  }else if(id==="works-terminal"){
    pad("Quay apron",0,0,144,164,"#8b9091");
    add("works-045",-49,-13,0,.02);add("works-076",54,-51,0,.02);
    for(const s of [-1,1]){
      pad("Freight lane",s*8,0,.18,164,"#ffc04c",.037);
      for(let j=0;j<8;j++)for(let k=0;k<3;k++){
        const height=1+((j+2*k+(s>0?1:0))%3);
        for(let level=0;level<height;level++)add("works-043",s*(14+4*k),j*8-28,0,.02+level*2.606);
      }
    }
    add("works-125",0,54,0,.02);add("works-120",47,29,0,.02);
    add("works-044",51,5,90,.02);add(11,41,60,180,.02);add(202,41,52,0,.02);
  }else if(id==="works-yard"){
    pad("Loading yard",0,0,88,66,"#979993");
    add("works-120",-28,-16,0,.02);add("works-121",-9,-16,0,.02);
    add(11,20,-16,0,.02,[10,4,5]);
    objects.push(colliderBox("landing","works-deck",[20,3.82,-16],[10.5,.2,5.5],"#667987"));
    add("works-access-ladder",20,-13.13,0,.02,[.88,4,.24]);
    for(let i=0;i<5;i++)add("works-043",-34+i*6,20,0,.02);
    add(14,24,7,0,.02);add(112,32,-19,0,.02);add(217,11,-13,0,.02);
    add(202,-18,-4,90,.02);add(95,-24,-4,0,.02);add(198,-32,-4,0,.02);
    add("works-047",35,6,0,.02,[5,26,27]);add(36,12,17,0,.02);
  }else if(id==="street-market"){
    pad("Shopping promenade",0,0,50,10,"#c6bcaa");
    for(const [node,x,z] of [[139,-20,3],[219,-12,3],[86,-6,4],[97,3,4],[98,12,4],[152,22,4],
      [116,-22,-3],[117,-20,-3],[128,-13,-3],[121,-8,-3],[215,-4,-3],[166,5,-3],[82,8,-3],[213,21,-3],[29,16,-3]])
      add(node,x,z,0,.02);
  }else{
    pad("Rooftop landing deck",0,0,48,40,"#606c71");
    for(const x of [-10,0])pad("Helipad H",x,0,1.6,13,"#ffffff",.04);
    pad("Helipad bar",-5,0,8.4,1.7,"#ffffff",.04);
    for(let i=0;i<40;i++){
      const a=i*Math.PI/20;
      objects.push(colliderBox("pad-"+i,"lane-paint",[-5+15*Math.sin(a),.04,15*Math.cos(a)],[2.38,.024,.38],"#ffcf27",i*9,false));
    }
    add(21,20,-17,0,.02);add(182,18,-8,0,.02);add(67,18,2,0,.02);add(167,18,12,0,.02);
  }
  return objects;
}
