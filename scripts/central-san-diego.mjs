// Add to the installed regional source after coast, tunnel and trolley fitting.
// Coordinates use the existing compressed frame. Street nodes are at pavement
// height, including four joins to unmodified Horton and University decks.
import catalog from "../avenlab-server/src/assets/models/tricity-buildings.json" with { type: "json" };
import scenery from "../frontend/src/worldBuilder/props/stagingScenery.json" with { type: "json" };
import { newModel } from "../frontend/src/worldBuilder/models/modelCatalog.ts";
import { floorOverlap } from "../frontend/src/worldBuilder/generation/excavationProfile.ts";
import { railDamage } from "../frontend/src/worldBuilder/generation/harborPieces.ts";
import { centralParkingPlan, courts, courtDimensions, stallPitch } from "../frontend/src/navigation/lanes/centralParking.ts";
import { barrioLogan, deck } from "./barrio-logan.mjs";

const Z = -17.92845;
const node = {
  west:[-17.71884,5.74465,Z], center:[30.43956,7.64345,Z], east:[78.59796,8.89728,Z],
  bella:[-17.71884,4.55,-68], mercato:[30.43956,5.75,-68], lookout:[-106,3.5,-68],
  dock:[-106,3.87,-107],union:[-17.71884,4.19,-107],
  bridge:[155,4.6,Z], grant:[225,4.45,Z], church:[318,4.3,Z], library:[411,6.7,Z],
  westRow:[225,3.58,33], plaza:[318,3.78,33], eastRow:[411,4.75,33],
  court:[225,deck,85], post:[318,deck,85], palms:[411,4.25,85],
  westGate:[30.43956,6.25,-157], eastGate:[225,8.42,-157],
  organ:[30.43956,11.45,-255], museum:[124.09974,12.05,-255], grove:[225,13.28,-255],
  gardens:[30.43956,18.2,-352], zoo:[124.09974,19.2,-352], safari:[225,19.45,-352],
  hill:[124.09974,26.15574,-445.06035],
};
const pairs = [
  ["italy-west","west","bella","Little Italy · India Street"],
  ["italy-east","center","mercato","Little Italy · Columbia Street"],
  ["italy-plaza","bella","mercato","Little Italy · Market Square"],
  ["airport-view","lookout","bella","Little Italy · Lindbergh overlook"],
  ["wharf","lookout","dock","Little Italy · wharf bend"],
  ["fish-market","dock","union","Little Italy · market row"],
  ["union","union","bella","Little Italy · Union Street"],
  ["village","east","bridge","East Village · Park approach"],
  ["passage","bridge","grant","East Village · I-5 underpass"],
  ["heights","grant","church","Logan Heights · Imperial Avenue"],
  ["library","church","library","Logan Heights · Library row"],
  ["grant","grant","westRow","Logan Heights · western gardens"],
  ["grant-south","westRow","court","Logan Heights · palm bend"],
  ["plaza","westRow","plaza","Logan Heights · plaza"],
  ["arcade","plaza","eastRow","Logan Heights · café row"],
  ["central","church","plaza","Logan Heights · north terrace"],
  ["post","plaza","post","Logan Heights · post office approach"],
  ["east","library","eastRow","Logan Heights · canyon road"],
  ["east-south","eastRow","palms","Logan Heights · court turn"],
  ["logan-west","court","post","Logan Heights · Logan Court"],
  ["logan-east","post","palms","Logan Heights · eastern bungalows"],
  ["west-link","mercato","westGate","Balboa · western underpass"],
  ["east-link","grant","eastGate","East Village · park road"],
  ["promenade","westGate","eastGate","Balboa · south promenade"],
  ["prado","westGate","organ","Balboa · El Prado"],
  ["east-park","eastGate","grove","Balboa · canyon rim"],
  ["garden","organ","gardens","Balboa · Palm Canyon"],
  ["grove","grove","safari","Animal park · acacia walk"],
  ["museum","organ","museum","Balboa · museum terrace"],
  ["arcades","museum","grove","Balboa · fountain terrace"],
  ["zoo","museum","zoo","Animal park · entrance drive"],
  ["botanic","gardens","zoo","Balboa · botanical road"],
  ["safari","zoo","safari","Animal park · canopy drive"],
  ["hillcrest","zoo","hill","Hillcrest · University approach"],
];
const box = (position=[0,.5,0],size=[1,1,1]) => ({shape:"box",position,size,solid:true});
const width=12;
export function cityStreets(){
  return pairs.map(([id,from,to,name])=>{
    const [x,y,z]=node[from],[ex,ey,ez]=node[to];
    const distance=Math.hypot(ex-x,ez-z), delta=ey-y, top=(y+ey)/2;
    const span=distance+floorOverlap((width-2)*Math.cos(Math.PI/6));
    const depth=Math.max(.6,Math.abs(delta)*.5+.2);
    // Center slope with level end caps, so that turning traffic has all four
    // tires on the same plane. Recoverable by excavationRun for live GPS.
    const flat=delta===0, axis=flat?2:0, blend=flat?0:6.4;
    const run=distance-2*blend;
    const size=flat?[width,depth,span]:[span,depth,width];
    const part=(along,up,cross,length,height,breadth)=>{
      const p=box([0,up/depth,0],[1,height/depth,1]);
      p.position[axis]=along/span; p.position[2-axis]=cross/width;
      p.size[axis]=length/span; p.size[2-axis]=breadth/width;
      return p;
    };
    const slab=part(0,.25,0,flat?span:run,.5,width),parts=[slab];
    if(!flat){
      slab.rise=delta/depth;
      for(const side of [-1,1]){
        if(id==="village" && side===-1){
          // The existing northbound Horton lane owns the inside of this
          // turn. Fill the north half and the exposed east edge only.
          parts.push(part(-distance/2+3.1,.25-delta/2,-3,6.6,.5,6));
          parts.push(part(-distance/2+5.7,.25-delta/2,3,1.4,.5,6));
        }else if(id==="hillcrest" && side===1){
          // University slopes east through the junction. Ease into its
          // existing southern lip instead of laying a flat slab over it.
          for(let k=0;k<8;k++){
            const u=(k-3.5)*1.5;
            const dy=u*(u<0?.01461:.02148);
            const strip=part(run/2+1,.25+delta/2+dy/2,u,2,.5,1.5);
            strip.rise=dy/depth;
            parts.push(strip);
          }
        }else parts.push(part(side*(span+run)/4,.25+side*delta/2,0,(span-run)/2,.5,width));
      }
    }
    // Use the center marking as the grade template for both edge lines.
    const length=distance-14;
    const paint=part(0,.516,0,length,.018,.17);
    if(!flat)paint.rise=slab.rise*length/run;
    parts.push({...paint,solid:false,color:"#e9b949"});
    return {id:"bin-city-"+id,name,piece:"excavated-road",position:[(x+ex)/2,top-.5,(z+ez)/2],
      size,yaw:(flat?90:0)-Math.atan2(ez-z,ex-x)*180/Math.PI,color:"#414950",solid:true,locked:false,parts};
  });
}

// Keep both footings and each slope exact. Batch adjacent parallel walks
// into compact districts, like the existing multipart Horton returns.
function walks(roads) {
  const groups=new Map();
  for(const road of roads){
    const flat=!road.parts[0].rise, yaw=road.yaw-(flat?90:0);
    const a=yaw*Math.PI/180,c=Math.round(Math.cos(a)),s=Math.round(Math.sin(a));
    const [x,y,z]=road.position, h=road.size[1],run=road.parts[0].size[flat?2:0]*road.size[flat?2:0];
    const grade=(road.parts[0].rise??0)*h/run;
    const radius=flat?(run-floorOverlap(10*Math.cos(Math.PI/6)))/2-6.4:run/2;
    const key=[Math.floor((x+115)/225),Math.floor((z+460)/225),c?"ew":"ns"].join("-");
    if(!groups.has(key))groups.set(key,[]);
    const crossing=courts.find(lot=>road.id==="bin-city-"+lot.road && lot.key!=="court");
    for(const side of [-1,1]){
      let cuts=[[-radius,radius]];
      if(road.id==="bin-city-logan-west" && side===1)
        cuts=[[-radius,246.9-x],[253.1-x,radius]];
      if(crossing && crossing.dx*s+crossing.dz*c===side){
        const t=(crossing.x-x)*c-(crossing.z-z)*s;
        cuts=[[-radius,t-4],[t+4,radius]];
      }
      for(const [a,b] of cuts) {
        if(b-a<.1)throw Error("Driveway reaches intersection on "+road.id);
        const t=(a+b)/2, depth=y+.59+t*grade+2.5;
        // Normalize all axes to east or south, reversing grade with travel.
        const X=x+c*t+s*side*7, Z=z-s*t+c*side*7;
        groups.get(key).push({u:c?X:Z,v:c?Z:-X,len:b-a,depth,rise:(c||-s)*grade*(b-a)});
      }
    }
  }
  return [...groups].map(([key,strips])=>{
    const ew=key.endsWith("-ew");
    const lo=Math.min(...strips.map(p=>p.u-p.len/2)),hi=Math.max(...strips.map(p=>p.u+p.len/2));
    const left=Math.min(...strips.map(p=>p.v-1)),right=Math.max(...strips.map(p=>p.v+1));
    const u=(lo+hi)/2,v=(left+right)/2,w=hi-lo,d=right-left;
    const h=Math.max(...strips.map(p=>p.depth+Math.abs(p.rise)/2));
    const parts=strips.map(p=>{
      const part=box([(p.u-u)/w,p.depth/(2*h),(p.v-v)/d],[p.len/w,p.depth/h,2/d]);
      if(p.rise)part.rise=p.rise/h;
      return part;
    });
    return {id:"sd-core-walk-"+key,name:"Central San Diego · sidewalks",piece:"sidewalk",
      position:[ew?u:-v,-2.5,ew?v:u],size:[w,h,d],yaw:ew?0:-90,
      color:"#bda991",locked:false,solid:true,parts};
  });
}

function parking() {
  const out=[];
  for(const lot of courts){
    const {key,name,x,y,z,dx,dz,grade}=lot;
    const {start,aisle,depth}=courtDimensions(key);
    const yaw=Math.atan2(dx,dz)*180/Math.PI;
    const length=lot.pairs*stallPitch+6, width=aisle+2*depth+.4;
    const at=(t,h)=>[x+dx*t,h,z+dz*t];
    out.push({id:"sd-lot-"+key,name:name+" · parking court",piece:"garage-apron",
      position:at(start+length/2,-2.5),size:[width,y+2.5,length],yaw,
      color:"#596065",locked:false,solid:true,parts:[box()]});
    // Match the existing street edge across the entire eight-metre opening.
    // The far edge of the transition is level with the parking aisle.
    out.push({id:"sd-entry-"+key,name:name+" · driveway",piece:"terrain-grid",
      position:at((6+start)/2,y-.5),size:[8,1,start-6],yaw,
      color:"#707478",locked:false,solid:true,parts:[],
      terrain:{columns:3,surface:"firm",points:[
        [-.5,.5-4*grade,-.5],[0,.5,-.5],[.5,.5+4*grade,-.5],[-.5,.5,.5],[0,.5,.5],[.5,.5,.5]]}});
  }
  for(const bay of centralParkingPlan()){
    const {id,name,yaw,width,depth,grade,center:{x,y,z}}=bay;
    // One painted end per stall. The renderer repeats the missing edges.
    const end=box([0,(.018+grade*depth*.49)/.1,.49],[.94,.09,.015]);
    end.solid=false;
    out.push({id,name,piece:"parking-bay",position:[x,y+.003,z],size:[width,.1,depth],yaw,
      color:bay.shared?"#fff7d9":"#70dfef",locked:false,solid:false,parts:[end]});
  }
  return out;
}

// The old Horton T is now a four-way junction. Keep the same sidewalk ID
// and both returns, with a clear 12.8 m opening onto Columbia Street.
export function openColumbiaStreet(objects){
  const walk=objects.find(o=>o.id==="bin-horton-back-cross-0-0-1");
  if(!walk || walk.piece!=="sidewalk" || Math.abs(walk.size[0]-14.6304)>.001)
    throw Error("Recheck the Columbia Street curb");
  const fraction=(14.6304-12.8)/(2*14.6304);
  walk.parts=[-1,1].map(sign=>box([sign*(1-fraction)/2,.5,0],[fraction,1,1]));
}

export function centralDistricts(){
  const roads=cityStreets(),out=[...barrioLogan(),...roads,...walks(roads),...parking()];
  const assets=new Map(catalog.assets.map(a=>[a.id.slice("tricities-".length),a]));
  const details=new Map(scenery.map(a=>[a.id,a]));
  let site;
  function add(id,name,piece,x,y,z,size,color,yaw=0,parts=[box()]){
    const o={id:"sd-core-"+id,name,piece,position:[x,y,z],size,yaw,color,solid:true,locked:false,parts};
    out.push(o);return o;
  }
  function terrace(id,name,x0,x1,z0,z1,y,color="#d5bc96"){
    site={id,name,y,x0,x1,z0,z1};
    add(id,name,"parcel-foundation",(x0+x1)/2,-2.5,(z0+z1)/2,[x1-x0,y+2.5,z1-z0],color);
  }
  function house(key,asset,x,z,yaw=0,scale=1){
    const a=assets.get(asset);
    if(!a)throw Error(asset);
    const o=add(site.id+"-"+key,site.name+" · "+a.label,"prefab-"+a.id,x,site.y,z,
      a.size.map(n=>n*scale),"#c5a47f",yaw,[]);
    o.model=newModel(a);
  }
  function prop(key,asset,x,z,yaw=0,scale=1){
    const a=details.get(typeof asset==="number"?"stage-prop-"+asset:"stage-tree-"+asset);
    if(!a)throw Error("Missing scenery "+asset);
    return add(site.id+"-"+key,site.name+" · "+a.label,a.id,x,site.y,z,
      a.size.map(n=>n*scale),a.kind==="tree"?"#508058":"#96765a",yaw,structuredClone(a.parts));
  }
  function palms(points){
    points.forEach(([x,z],i)=>add(site.id+"-palm-"+i,site.name+" · palm","coastal-feather-palm",x,site.y,z,
      [5.3,8+(i*7%5),5.3],"#477047",i*137%360,[box([0,.3,0],[.057,.6,.057])]));
  }
  function grove(points,scale=.56){
    points.forEach(([x,z],i)=>prop("tree-"+i,["sycamore","oak-2","acacia-3","pine-1"][i%4],
      x,z,i*53%360,scale*(.88+.07*(i%4))));
  }
  function row(list,x,z,step,yaw,scale=1){
    list.forEach((id,i)=>house("unit-"+i,id,x+i*step,z,yaw,scale));
  }
  // Frame the bay with varied parapet heights. Preserve the west side as
  // a low overlook of the existing yacht basin and the SAN flight path.
  terrace("lookout","Lindbergh overlook",-114,-32,-60,-41,3.93);
  palms([[-109,-44],[-92,-44],[-76,-44],[-59,-44],[-42,-44]]);
  for(let i=0;i<4;i++)prop("seat-"+i,166,-102+i*17,-51,180);
  prop("rack",219,-37,-55);
  terrace("italy","Little Italy · Piazza",-9.72,22.44,-60,-25.93,6.04,"#d8ae87");
  house("cafe","cafe",5,-50,0,.93);
  prop("water",10,5,-35);prop("bench",166,-2,-34,90);prop("rack",219,15,-39);
  palms([[-6,-56],[-6,-29],[18,-29],[19,-54]]);
  terrace("market","Little Italy · shops",-98,-26,-99,-76,4.12);
  row(["suburbs-market-row","suburbs-garden-row","suburbs-willow-court","comedy"],-88,-89,17.6,0,.88);
  palms([[-89,-79],[-70,-79],[-52,-79],[-34,-79]]);
  terrace("skyline","Downtown · skyline",38.44,113,-77,-25.93,7.06);
  house("hotel","retailtower",53,-50,0,1.07);
  house("point","tower",81,-53,0,1.13);
  house("offices","office",104,-48,0,.84);
  palms([[43,-30],[57,-30],[70,-30],[86,-30],[108,-30]]);
  terrace("east-village","East Village · Park Boulevard",87,146,-9.92,38,6.49,"#c7b69a");
  house("tower","tower",107,11,-90,1.13);
  house("office","corneroffice",133,14,0,.76);
  palms([[91,1],[91,21],[121,33],[140,33]]);
  terrace("east-south","East Village · Trolley Square",119,151,74,128,4.15);
  house("arcade","arcade",135,91,180,.88);
  house("shop","bookstore",135,116,0);
  palms([[122,80],[122,107],[148,113]]);
  // Logan Heights. Different frontages on the four blocks, independent
  // of the garage assignment and of the twelve replaceable municipal mounts.
  const cottage=["ridge-bungalow","ridge-courtyard-house","ridge-duplex","ridge-bungalow"];
  const rowhouses=["suburbs-maple-house","suburbs-juniper-house","suburbs-willow-court","suburbs-linden-house"];
  terrace("heights-nw","Logan Heights · orange grove",233,310,-9.92,25,4.12,"#bdaf84");
  row(cottage,244,9,18,180);palms([[237,-6],[260,-6],[282,-6],[305,-6]]);
  grove([[241,21],[260,21],[282,21],[303,21]],.38);
  terrace("heights-ne","Logan Heights · library square",326,403,-9.92,25,5.45);
  house("library","ridge-library",345,4,0);house("apartments","suburbs-park-apartments",384,5,0);
  prop("fountain",10,365,14);prop("seat",166,373,18,180);
  palms([[331,19],[351,19],[388,19],[399,19]]);
  terrace("heights-sw","Logan Heights · garden walk",233,310,41,77,3.42,"#aebb86");
  row(rowhouses,244,58,18,0);
  grove([[238,46],[258,47],[276,46],[303,46]],.43);
  palms([[240,72],[260,72],[283,72],[305,72]]);
  terrace("heights-se","Logan Heights · mercado",326,403,41,77,4.28);
  row(["suburbs-market-row","suburbs-garden-row","shop-03b-3x2-level-1","comedy"],337,56,18,0,.88);
  palms([[332,71],[351,71],[375,71],[396,71]]);
  prop("rack",219,388,69);prop("table",156,361,68);
  terrace("heights-south","Logan Heights · marigold row",326,408,93,123,3.71,"#b0ae74");
  row([...cottage].reverse(),336,107,20,180);
  grove([[333,119],[354,119],[375,119],[399,119]],.46);
  palms([[345,96],[366,96],[388,96]]);
  // A continuous planted park with paired galleries, a central water court,
  // a low arcade and a terraced entrance to the animal park.
  terrace("balboa","Balboa Park · Prado",38.44,217,-247,-165,9.1,"#8ea46b");
  house("west","ridge-library",77,-205,90,1.18);
  house("east","ridge-library",176,-205,-90,1.18);
  prop("fountain",10,126,-205,0,1.55);
  for(const [i,x] of [111,141].entries())for(let j=0;j<3;j++)prop("bench-"+i+"-"+j,166,x,-214+j*9,i?-90:90);
  palms([97,109,121,133,145,157].flatMap(x=>[[x,-237],[x,-173]]));
  grove([52,69,85,167,186,203].flatMap(x=>[[x,-232],[x,-181]]).concat([[51,-209],[202,-209]]),.72);
  terrace("garden","Balboa Park · botanical grove",38.44,116.09,-344,-263,15.1,"#829961");
  grove([50,68,87,104].flatMap((x,i)=>[-332,-314,-289,-274].map((z,k)=>[x+Math.sin(k*i)*3,z+(i%2)*4])),.68);
  prop("picnic",156,71,-300);prop("grill",90,81,-300);
  terrace("animal","San Diego Animal Park · gate",132.1,217,-344,-263,16.72,"#b1ab74");
  house("entry","ridge-library",171,-324,0,1.18);
  prop("rack",219,143,-323);prop("shade",166,198,-318,180);
  grove([[143,-336],[198,-336],[207,-320],[140,-302],[156,-300],[182,-301],[203,-299],[146,-277],[164,-278],[186,-275],[207,-278]],.69);
  palms([[153,-313],[187,-313]]);
  terrace("hillcrest","Hillcrest · University",76,116.1,-435,-375,24.65);
  house("west","suburbs-elm-apartments",94,-419,180,1.06);
  house("terrace","cafe",95,-391,90,.9);
  palms([[81,-432],[97,-432],[111,-432],[110,-406],[110,-384]]);
  terrace("hillcrest-east","Hillcrest · canyon walk",132.1,205,-436,-397,25.89);
  row(["suburbs-willow-court","shop-03b-3x2-level-1","suburbs-juniper-house","suburbs-market-row"],143,-418,17,180,.88);
  grove([[140,-404],[158,-404],[175,-404],[197,-404]],.43);
  // The two decks are open to the grade where their outer walk passes
  // through terrace height. Short colored path segments meet that walk.
  // Batch each terrace's flat path segments without changing collision.
  const paths=new Map();
  function path(id,x,y,z,w,d){
    const park=id.startsWith("prado")?"balboa":id.startsWith("zoo")?"animal":"garden";
    if(!paths.has(park)){
      const {position:[cx,,cz],size:[width,,depth]}=out.find(o=>o.id==="sd-core-"+park);
      paths.set(park,add("path-"+park,"Garden paths","sidewalk",cx,y-.09,cz,[width,.11,depth],"#d5b481",0,[]));
    }
    const group=paths.get(park),[cx,,cz]=group.position,[width,,depth]=group.size;
    group.parts.push(box([(x-cx)/width,.5,(z-cz)/depth],[w/width,1,d/depth]));
  }
  function arch(id,x,y,z,width,height,color,band) {
    const members=[];
    for(const side of [-1,1]){
      members.push(box([side*.45,.5,0],[.09,1,1]));
      members.push({...box([side*.45,.11,0],[.10,.22,1]),color:"#987350"});
    }
    members.push({...box([0,.87,0],[1,.18,1]),color:band});
    members.push({...box([0,.98,0],[1,.04,1]),color:"#e9c283"});
    add(id,"Garden gateway","arcade-entry",x,y,z,[width,height,1.14],color,0,members);
  }
  // Low ornamental entries are inside the plazas, clear of driving lanes.
  arch("mercato-arch",5,6.04,-28.4,11,5.2,"#bd7653","#277b67");
  arch("park-arch",126,9.1,-228,16,6,"#e7d6ad","#ad573d");
  arch("wildlife-arch",172,16.72,-286,17,6.8,"#b98759","#375d46");
  path("prado-lip",41.72,9.1,-208.95,6.56,4);
  path("prado-bend",43,9.1,-218.475,4,15.05);
  path("prado-west",78,9.1,-228,74,4);
  path("prado-turn",113,9.1,-222.5,4,7);
  path("prado-arcade",117.25,9.1,-217,12.5,4);
  path("prado-north",126,9.1,-225.75,5,28.5);
  path("prado-south",126,9.1,-187,5,24);
  // Pedestrian links from the active trolley feeder to both higher squares.
  function ramp(id,from,to,y0,y1){
    const delta=y1-y0, depth=Math.max(.5,Math.abs(delta));
    const p=box([0,.15/depth,0],[1,.3/depth,1]);
    p.rise=delta/depth;
    add("walk-"+id,"East Village · ramp","sidewalk",125,(y0+y1)/2-.3,(from+to)/2,
      [to-from,depth,4],"#cdbb9c",-90,[p]);
  }
  ramp("trolley",51.99,74,5.91,4.15);
  ramp("east",38,41.994,6.49,5.91);
  path("garden",77.26,15.1,-305.7,77.64,4);
  path("zoo",174.55,16.72,-309,84.9,4);
  path("zoo-gate",172,16.72,-292,4,30);
  site={id:"wildlife",name:"San Diego Animal Park",y:16.72};
  for(const [i,x] of [157,187].entries())prop("shelter-"+i,63,x,-287,0,1.55);
  site={id:"prado",name:"Balboa · sculpture court",y:9.1};
  prop("statue",56,148,-217);
  for(let i=0;i<4;i++)prop("planter-"+i,180,116+i*7,-242);

  // Paint the start on the graded right lane, clear of the divider.
  const start=roads.find(o=>o.id==="bin-city-heights"), mark=[];
  const slope=start.parts[0].rise*start.size[1]/(start.parts[0].size[0]*start.size[0]);
  for(let lane=0;lane<2;lane++)for(let j=0;j<8;j++){
    const x=(lane-.5)*.5;
    mark.push({shape:"box",position:[x,.5+x*slope/.1,(j-3.5)/8],size:[.5,.05,.125],
      solid:false,color:(j+lane)%2?"#f4efda":"#26363b",rise:.5*slope/.1});
  }
  const grid=add("race-grid","Logan Heights · timing line","lane-paint",271.5,4.336,Z+2.6,[1,.1,4.8],"#f4efda",0,mark);
  grid.solid=false;

  // Loose props sit 0.5–1 m inside the outside shoulder. A clear lane is
  // always available. They use the existing breakaway contact policy.
  for(const [i,[id,offset,side,asset]] of [
    ["heights",-20,-1,159],["heights",-14,-1,196],["library",6,-1,191],
    ["east",2,-1,159],["east-south",0,-1,196],["logan-east",13,1,191],
    ["logan-west",0,1,159],["grant-south",-3,1,196],["grant",0,1,159],
    ["plaza",0,-1,191],["arcade",5,1,196],["post",0,-1,159],
    ["museum",16,1,159],["promenade",-21,-1,196],["airport-view",5,-1,159],
    ["hillcrest",-19,-1,191],["village",0,-1,159],
  ].entries()){
    const road=roads.find(o=>o.id==="bin-city-"+id),slab=road.parts[0];
    const angle=(road.yaw-(slab.rise?0:90))*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
    const [x,y,z]=road.position;
    site={id:"break",name:"Street course",y:y+.5+(slab.rise??0)*road.size[1]*offset/(slab.size[0]*road.size[0])};
    const o=prop(String(i),asset,x+c*offset+s*side*5.15,z-s*offset+c*side*5.15,angle*180/Math.PI);
    o.destruction={...railDamage};
  }
  return out;
}
