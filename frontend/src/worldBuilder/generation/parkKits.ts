import { makePieceObject, pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { colliderBox } from "./excavation.ts";

export const parkKits=[
  {id:"park-play",name:"Neighborhood playground",use:"56 × 40 m on level land. Cross paths meet at a fountain between two play areas."},
  {id:"park-fair",name:"Circus lawn",use:"56 × 40 m on level land. Walk through the striped pavilion to the fountain and playground."},
  {id:"park-lake",name:"Lake drive",use:"Reserve 210 × 170 m of clear level land. Two-way loop, climbing overlook and separate waterside walk."},
] as const;
export type ParkId=typeof parkKits[number]["id"];

export function parkKit(id:ParkId) {
  const objects:LayoutObject[]=[];
  function add(piece:string,x:number,z:number,yaw=0,y=0,size?:V3) {
    const def=pieceById(piece)!;
    const item=makePieceObject(def,"park-"+objects.length,def.label,[x,y,z],yaw);
    if(size)item.size=size;
    objects.push(item);
    return item;
  }
  function patch(name:string,rows:V3[][],color:string,grass=false){
    const item=terrainPatch("park-"+objects.length,name,rows,color,"terrain-grid",grass?"grass":"firm");
    objects.push(item);
    return item;
  }
  if(id==="park-lake"){
    // Sample both lanes, the trail and verges in one periodic frame.
    // The lake stays level as the east bluff climbs above it.
    const count=128;
    const rows=(f:(a:number)=>V3[])=>Array.from({length:count+1},(_,i)=>f(i%count*2*Math.PI/count));
    const point=(a:number,r:number,y:number):V3=>[(74+r)*Math.cos(a),y,(55+r)*Math.sin(a)];
    const grade=(a:number)=>1.1+2.7*(1+Math.cos(a))+.65*Math.sin(2*a);
    const shore=(a:number)=>-21+2.7*Math.sin(3*a)+1.6*Math.cos(5*a);
    patch("Lake shore",rows(a=>[point(a,shore(a)-6,.04),point(a,shore(a),.52),point(a,-14,.86),
      point(a,-11,.86),point(a,-6,grade(a)-.12),point(a,6,grade(a)-.12),
      point(a,12,grade(a)+1.45),point(a,23,.01)]),"#829958",true);
    // Submerged edges extend into the bank. The surface stays above a
    // flat editor floor, even in a project with the default ground enabled.
    for(let i=-10;i<10;i++){
      const w=65*Math.sqrt(1-(Math.min(Math.abs(i),Math.abs(i+1))/10)**2);
      const water=colliderBox("lake-"+i,"excavated-water",[0,.04,(i+.5)*4.4],[2*w,.36,4.4],"#42899b",0,false);
      water.name="Lake water";
      objects.push(water);
    }
    const ribbon=(name:string,inset:number,width:number,color:string,y:(a:number)=>number)=>
      patch(name,rows(a=>[point(a,inset-width/2,y(a)),point(a,inset+width/2,y(a))]),color);
    ribbon("Bluff loop",0,8.4,"#444a4c",grade).terrain!.traffic="two-way";
    for(const r of [-3.94,-.13,.13,3.94]){
      ribbon("Lake drive stripe",r,.119,Math.abs(r)>1?"#fff4d7":"#e9ba45",a=>grade(a)+.022).solid=false;
    }
    ribbon("Shore promenade",-12.5,2.8,"#ccbb98",()=>.89);
    for(let i=0;i<48;i++){
      const a=i*Math.PI/24;
      const [x,y,z]=point(a,12,grade(a)+1.45);
      add(i%3?"street-tree":"coastal-feather-palm",x,z,i*137,y,[7,9+i%5,7]);
      const [u,,v]=point(a,shore(a)+1,.6);
      add(i%3?"plant-SwampGrass02":"plant-Gardenp13_1",u,v,i*111,.56,[1.65,.96,1.65]);
      if(i%6===0){
        const [bx,,bz]=point(a,-15,.8);
        add("stage-prop-166",bx,bz,270-i*7.5,.77);
      }
    }
    return objects;
  }
  function rect(name:string,x:number,z:number,w:number,d:number,y:number,color:string,grass=false){
    patch(name,[-1,1].map(s=>[[x-w/2,y,z+s*d/2],[x+w/2,y,z+s*d/2]]),color,grass);
  }
  rect("Park lawn",0,0,56,40,.012,"#839856",true);
  rect("Fountain court",0,0,11,11,.065,"#dbc6a2");
  add("stage-prop-10",0,0,0,.065);
  for(const s of [-1,1]){
    rect("Garden walk",s*16.75,0,22.5,3,.065,"#dbc6a2");
    rect("Garden walk",0,s*12.75,3,14.5,.065,"#dbc6a2");
    for(const t of [-1,1]){
      add("stage-prop-166",s*4,t*3.25,-s*90,.065);
      add("coastal-feather-palm",s*6.7,t*6.5,49*s+75*t,.01,[5.8,9+s+t,5.8]);
      add("plant-hedge-row",s*14,t*18,90,.01,[.86,1.15,21]);
      add("plant-bed",s*14,t*15.6,0,.01,[21,.61,3.4]);
      add("street-tree",s*24,t*10,s*61+t*44,.01,[8,11,8]);
      const variant=1+(s>0?2:0)+(t>0?1:0);
      add("plant-Garden9_"+variant,s*25,t*5.3,s*t*37,.012);
      add("plant-Garden110_"+variant,s*25,t*14.3,s*t*58,.012);
      add("plant-Gardenp06_1",s*22,t*4.8,25*s,.01,[3.4,2.15,3.2]);
      add("plant-Gardenp12_1",s*7,t*4,40*t,.01);
      add("plant-Gardenp13_1",s*4.5,t*7,s*90,.01);
    }
    rect("Play surface",s*15,-7.9,13,10.8,.055,s<0?"#ca8860":"#569697");
    add("stage-prop-166",s*12,2.6,0,.02);
    add("plant-bed",s*14,10,0,.01,[14,.52,5.5]);
    add("street-tree",s*14,9,31*s,.01,[8,9,8]);
  }
  add("park-monkey-bars",15,-10,0,.055);
  add("park-slide",14,-5,0,.055);
  if(id==="park-fair")add("park-big-top",-15,-7.9,0,.055);
  else {
    add("park-monkey-bars",-12,-7.9,90,.055);
    add("park-slide",-17,-7.9,-90,.055);
  }
  return objects;
}
