import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { colliderBox } from "./excavation.ts";
import { grassStyles } from "./grass.ts";

// Keep architectural details in their parent's coordinate system. Moving
// one concourse module also moves its glazing, canopy and supporting ribs.
function detail(o:LayoutObject, center:V3, size:V3, color:string, rise=0, solid=false) {
  o.parts.push({shape:"box",color,solid,
    position:center.map((v,i)=>v/o.size[i]) as V3,
    size:size.map((v,i)=>v/o.size[i]) as V3,
    ...(rise?{rise:rise/o.size[1]}:{})});
}
const ivory="#e1e5dc", steel="#50606a", amber="#f5af49", blue="#36657a";

// Static regional airliners at the gates. Each moves as one prop. The
// fuselage, wings and wheels occupy the apron, clear of the racing line.
function parkedAircraft() {
  const pad=colliderBox("gate-apron","apron",[106,-.25,-20],[150,.22,92],"#8e9291");
  detail(pad,[0,.24,31],[149,.026,.36],amber);
  const items=[pad];
  for(let i=0;i<3;i++) {
    const x=56+50*i, paint=["#236a87","#d3593d","#16867e"][i];
    detail(pad,[x-106,.24,1],[.35,.026,60],amber);
    const jet=colliderBox("airliner-"+i,"parked-airliner",[x,1.65,-33],[34,3.9,32],ivory);
    jet.parts[0].size[0]=4/34;
    jet.name="Gate "+(i+1)+" · regional airliner";
    detail(jet,[0,1.9,-16.8],[3.5,2.9,2.2],ivory);
    detail(jet,[0,1.5,-18.2],[2.6,1.9,1.5],ivory);
    detail(jet,[0,2.8,-17.92],[2.9,.72,.15],steel);
    detail(jet,[0,1.95,16.6],[2.8,2.5,3],ivory);
    detail(jet,[0,5.43,14.9],[.65,4.3,4.6],paint);
    detail(jet,[0,3.7,14],[12,.42,3],ivory);
    detail(jet,[0,-.8,-12],[.55,1.8,.65],steel,0,true);
    for(const side of [-1,1]) {
      detail(jet,[side*2,1,0],[.1,.48,32],paint);
      for(let j=0;j<13;j++) detail(jet,[side*2,2.5,j*1.85-12],[.1,.61,1],steel);
      detail(jet,[side*5.5,1.5,0],[8,.65,6],ivory,.5*side,true);
      detail(jet,[side*13,2.18,2],[7,.43,3.7],ivory,.86*side,true);
      detail(jet,[side*16.5,3.25,2],[.23,1.6,3],paint);
      detail(jet,[side*6,.18,-2.1],[2.2,2.1,4.3],paint);
      detail(jet,[side*6,.18,-4.3],[1.8,1.7,.16],steel);
      detail(jet,[side*3,-.23,1],[.7,3,1.2],steel,0,true);
    }
    items.push(jet);
  }
  return items;
}

export function airfieldTerminalPieces() {
  const items:LayoutObject[]=[];
  for(let i=0;i<8;i++) {
    const x=43+18*i;
    const bay=colliderBox("concourse-"+i,"terminal-hall",[x,-.15,-82],[18,13,32],blue);
    bay.name="Terminal · hall "+(i+1);
    for(const z of [-16.1,16.1]) {
      for(const y of [1,6,12]) detail(bay,[0,y,z],[18,y===1?2:.55,.3],ivory);
      for(let j=-8;j<=8;j+=4) detail(bay,[j,7,z],[.25,10,.42],steel);
      detail(bay,[0,5.8,z*1.1],[18,.4,4],amber);
      detail(bay,[0,3,z*1.18],[.5,6,.5],steel,0,true);
    }
    for(const side of [-1,1]) {
      detail(bay,[side*4.5,14,0],[9,.55,42],ivory,side*1.8,true);
      detail(bay,[side*4.5,13.6,-20.8],[9,.42,.45],steel,side*1.8);
    }
    if (i===0 || i===7) for(let j=0;j<7;j++) {
      detail(bay,[i===0?-9.05:9.05,6,-13+j*4.3],[.28,12,.3],ivory);
    }
    items.push(bay);
  }
  const tower=colliderBox("airfield-tower","control-tower",[195,-.15,-42],[10,44,10],ivory);
  tower.name="Tower · observation deck";
  for(const side of [-1,1]) detail(tower,[side*4.3,20,-5.1],[.9,40,.4],steel);
  for(const [y,w,h,color] of [[35,13,3,steel],[37,18,1,ivory],[40,16,5,blue],[43,19,1.25,ivory],
    [44,13,1,amber],[46,6,3,steel],[52,.6,10,ivory],[57,.9,.9,"#f25338"]] as const)
    detail(tower,[0,y,0],[w,h,w],color);
  items.push(tower);
  for(let i=0;i<3;i++) {
    const hangar=colliderBox("airfield-hangar-"+i,"hangar",[-189+56*i,-.15,100],[46,13,44],"#a8b1b4");
    hangar.name="Hangar "+(i+1);
    for(const side of [-1,1]) {
      // Project the eaves past the wall so the inclined end face never
      // shares a plane with the facade when viewed from the bridge.
      detail(hangar,[side*11.85,15,0],[23.7,4.2,46],ivory,-4*side,true);
      detail(hangar,[side*23.1,8.5,0],[.25,2.8,43],blue);
      for(let j=-20;j<=20;j+=5) detail(hangar,[side*23.25,5.5,j],[.32,11,.42],ivory);
      detail(hangar,[0,5.5,side*22.1],[39,11,.3],steel);
      detail(hangar,[0,11.5,side*22.25],[44,1,.4],amber);
      for(let j=-18;j<=18;j+=6) detail(hangar,[j,5.5,side*22.4],[.35,11,.3],ivory);
    }
    items.push(hangar);
  }
  // A closed apron beyond the west barrier. It stays out of the lane graph.
  const apron=colliderBox("airfield-runway","runway",[-306,-.3,34],[47,.24,387],"#535b61");
  for(const x of [-21,21]) detail(apron,[x,.26,0],[.35,.03,385],ivory);
  for(let z=-150;z<=150;z+=25) detail(apron,[0,.26,z],[.85,.03,13],ivory);
  for(const side of [-1,1]) for(let i=-5;i<=5;i++) if(i)
    detail(apron,[i*3.5,.26,side*175],[2,.03,19],ivory);
  items.push(apron);
  for(const side of [-1,1]) items.push(colliderBox("grid-post-"+side,"gate-post",
    [12,0,-122+side*6.9],[1.3,7,1.2],steel));
  const beam=colliderBox("airfield-gantry","gate-beam",[12,6.4,-122],[1.5,1.6,15],steel);
  for(let i=-4;i<=4;i++) detail(beam,[-.8,.8,i*1.45],[.15,.8,1.05],Math.abs(i)>2?amber:"#70dac1");
  return [...items,beam,...parkedAircraft()];
}

// Keep the marina hull and waterline shared with the private Transit fit.
export function mooredYacht(id:string,x:number,z:number,water:number,paint:string,yaw=0) {
  const yacht=colliderBox(id,"moored-boat",[x,water-.45,z],[5,2.4,15],ivory,yaw);
  detail(yacht,[0,1.25,0],[5.2,.55,15.1],paint);
  detail(yacht,[0,3,-1],[4,1.6,7],blue);
  detail(yacht,[0,4,-1],[4.5,.5,8],ivory);
  detail(yacht,[0,4.75,-1],[.21,5.5,.21],steel);
  return yacht;
}

function waterfront() {
  const items:LayoutObject[]=[];
  function sea(id:string,x:number,z:number,width:number,depth:number) {
    items.push(colliderBox("airfield-"+id,"coastal-water-visual",[x,-1.59,z],[width,.04,depth],"#287681",0,false));
  }
  sea("bay",377,-6,230,492);
  sea("inlet",-19,154,36,172);
  sea("harbor",0,359,500,238);
  sea("outer",371,359,242,238);
  sea("breakwater",-313,359,126,238);
  for(let i=0;i<4;i++) {
    const z=-50+i*43;
    const dock=colliderBox("airfield-pier-arm-"+i,"pier",[291,-2,z],[58,1.6,4],"#b39168");
    for(let j=-3;j<=3;j++) detail(dock,[j*8,1.9,0],[.8,1,.8],steel);
    items.push(dock);
    for(let j=0;j<3;j++) {
      items.push(mooredYacht("marina-"+i+"-"+j,272+17*j,z+11,-1.55,j===1?"#a44039":blue));
    }
  }
  return items;
}

function landscape() {
  const items:LayoutObject[]=[];
  // Split ground around the inlet so neither the water nor the viaduct
  // has a street-level collision sheet running through it.
  function land(id:string,x0:number,x1:number,z0:number,z1:number) {
    items.push(terrainPatch("airfield-"+id,id,[z0,z1].map(z=>[[x0,-.12,z],[x1,-.12,z]]),
      "#81995e","terrain-grid","grass"));
  }
  land("west",-376,-37,-252,240);
  land("east",-1,262,-252,240);
  land("garden",-37,-1,-252,68);
  for(const [id,x,z,w,d] of [["marina",261,-6,2,492],["basin",-19,68,36,1],["left",-37,154,1,172],
    ["right",-1,154,1,172],["quay",-206.5,239,339,2],["jetty",130.5,239,263,2]] as const)
    items.push(colliderBox("quay-"+id,"retaining-wall",[x,-4,z],[w,4.55,d],"#c2bbad"));
  for(let i=0;i<15;i++) {
    const style=i<6?grassStyles.lawn:i<11?grassStyles.meadow:grassStyles.summer;
    const [x,z]=i<6?[227,-56+27*i]:i<11?[-110+(i-6)*58,-144]:[-270,15+(i-11)*49];
    const patch=colliderBox("airfield-grass-"+i,"scenic-grass-grid-lush",[x,-.12,z],[26,style.height,26],style.color,0,false);
    patch.name=style.label+" · verge "+(i+1);
    items.push(patch);
  }
  for(let i=0;i<22;i++) {
    const h=9+(i*23)%49;
    const block=colliderBox("skyline-"+i,"office",[-311+i*25,-.15,-209-15*Math.sin(i*2)],[21,h,26],"#738a96");
    for(let y=4;y<h-1;y+=4) detail(block,[0,y,0],[21.2,1.8,26.2],i%3?blue:steel);
    detail(block,[0,h,0],[22,.8,27],ivory);
    items.push(block);
  }
  // The far bank closes the horizon across the bay. The two grids
  // share their boundary and descend to the same waterline.
  for(let strip=0;strip<2;strip++) {
    const rows=Array.from({length:21},(_,i)=>{
      const j=strip*20+i,z=-252+18.25*j;
      const h=69+20*Math.cos(j*.58)+16*Math.sin(j*1.91);
      return [[492,-3,z],[516,9,z],[558,h*.6,z],[620,h,z],[692,14,z]] as V3[];
    });
    items.push(terrainPatch("far-bank-"+strip,"Headland",rows,"#698370","terrain-grid","grass"));
  }
  return items;
}

export function airfieldScenery() {
  return [
    {id:"airfield-terminal",name:"Terminal and runway",items:airfieldTerminalPieces()},
    {id:"airfield-water",name:"Marina and channel",items:waterfront()},
    {id:"airfield-shore",name:"Shore, grass and skyline",items:landscape()},
  ];
}
