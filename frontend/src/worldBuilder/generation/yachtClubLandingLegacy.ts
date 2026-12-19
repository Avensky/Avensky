// Frozen pre-pier-kit recipe: old saved yacht-club layouts retain their arrival rehearsal.
// New generation lives in yachtClubLanding.ts; do not update these reference shapes.
import { emptyLayout, makePieceObject, parseLayout, pieceById, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { COASTAL_MAP_ID } from "./coastalMap.ts";
import { colliderBox } from "./excavation.ts";
import { mooredHarborVessel } from "./harborVessel.ts";
import { landscapeRoad } from "./lakeAster.ts";

const sea = -2, bed = -10, terraceY = .5, quayY = -1, hullEdge = 7;
const nearGate = -15, berthEnd = 5.5;
const restaurantName = "Yacht club restaurant landing";
const visitors = [
  {piece:"stage-marina-stepped-glass-superyacht", id:"marina-moored-club-arrival", label:"Visiting superyacht", gate:-5, berthX:19, startX:3, level:"high"},
  {piece:"stage-yacht", id:"marina-moored-club-holding", label:"Next yacht in the arrival queue", gate:5, berthX:5, startX:-66, level:"low"},
] as const;

// The high gate reaches the exposed stern deck behind the 60 m yacht's cabin.
// The other gate meets the 40 m yacht at midships, one metre above the water.
function arrivalPath(v:typeof visitors[number]) {
  const boat=mooredHarborVessel(v.piece,v.id,v.label,v.berthX,0,sea,90);
  const hull=boat.parts[0], z=hullEdge+hull.size[0]*boat.size[0]/2;
  const deck=boat.position[1]+(hull.position[1]+hull.size[1]/2)*boat.size[1];
  const berth:V3=[v.berthX,boat.position[1],z], start:V3=[v.startX,boat.position[1],z];
  const embarkZ=v.level==="low" ? hullEdge+.43 : z-.8; // Narrow side deck outside the 40 m yacht’s deckhouse.
  const passengers:V3[]=[[v.gate,deck,embarkZ],[v.gate,deck,hullEdge],[v.gate,deck,berthEnd],
    [v.gate,terraceY,nearGate],[v.gate,terraceY,-21],[0,terraceY,-25],[0,terraceY,-27]];
  // Hold the original heading until the longest stern has cleared the quay.
  const departure:V3[]=[berth,[85,berth[1],z]];
  for (const deg of [15,30,45,60,75,90]) {
    const a=deg*Math.PI/180;
    departure.push([85+24*Math.sin(a),berth[1],z+24*(1-Math.cos(a))]);
  }
  departure.push([109,berth[1],110],[109,berth[1],163]);
  return {id:v.id,berth,start,passengers,departure};
}
export const restaurantArrivalPaths = visitors.map(arrivalPath);

function prop(id:string, piece:string, name:string, x:number, y:number, z:number, yaw=0) {
  const model=pieceById(piece);
  if (!model) throw Error("Missing yacht club asset "+piece);
  return makePieceObject(model,"club-"+id,name,[x,y,z],yaw);
}

function box(id:string,name:string,piece:string,x:number,top:number,z:number,w:number,h:number,d:number,color:string) {
  const o=colliderBox("club-"+id,piece,[x,top-h,z],[w,h,d],color);
  o.name=name;
  return o;
}

function surface(id:string,name:string,x0:number,x1:number,z0:number,z1:number,y0:number,y1:number,
    color:string, material:"grass"|"sand"|"firm"="firm") {
  return terrainPatch(id,name,[[[x0,y0,z0],[x1,y0,z0]],[[x0,y1,z1],[x1,y1,z1]]],color,"terrain-grid",material);
}

function dock(id:string, name:string,x:number,z:number,w:number,d:number,deck=quayY) {
  const o=box(id,name,"pier",x,deck,z,w,.96,d,"#ac9375");
  for (const side of [-1,1]) o.parts.push(w>d
    ? {shape:"box",position:[0,.68,side*.488],size:[1,.29,.024],color:"#485052",solid:false}
    : {shape:"box",position:[side*.488,.68,0],size:[.024,.29,1],color:"#485052",solid:false});
  return o;
}

function terraceRail(id:string,x0:number,x1:number,z:number) {
  const span=x1-x0, o=box("terrace-rail-"+id,"Dining terrace · timber railing","rail",(x0+x1)/2,terraceY+1.04,z,span,1.04,.12,"#ddd9cd");
  o.parts=[{shape:"box",position:[0,.97,0],size:[1,.06,1],color:"#916c48"},
    {shape:"box",position:[0,.35,0],size:[1,.05,.65]}];
  const n=Math.ceil(span/1.8);
  for (let i=0;i<=n;i++) o.parts.push({shape:"box",position:[i/n-.5,.48,0],size:[.1/span,.96,1]});
  return o;
}

// Four planar hips meet a short timber ridge. Separate the slopes so every
// triangle follows a roof pitch, including the corners seen from the water.
function hippedRoof(id:string, x:number, z:number, w:number, d:number, ridge:number,
    eave:number, peak:number, timber:string) {
  const px=(a:number,b:number,c:number):V3=>[x+a,b,z+c];
  const r=.09;
  const face=(side:string,rows:V3[][])=>terrainPatch("club-"+id+"-"+side,"Clubhouse · "+id+" "+side,
    rows,timber,"terrain-grid","firm");
  return [
    face("rear",[[px(-w,eave,-d),px(w,eave,-d)],[px(-ridge,peak,-r),px(ridge,peak,-r)]]),
    face("waterfront",[[px(-ridge,peak,r),px(ridge,peak,r)],[px(-w,eave,d),px(w,eave,d)]]),
    face("west",[[px(-w,eave,-d),px(-ridge,peak,-r)],[px(-w,eave,d),px(-ridge,peak,r)]]),
    face("east",[[px(ridge,peak,-r),px(w,eave,-d)],[px(ridge,peak,r),px(w,eave,d)]]),
    box(id+"-ridge","Clubhouse · cedar ridge","pier",x,peak+.04,z,ridge*2+.1,.09,r*2+.03,"#87664d"),
  ];
}

function diningWindows(side:number) {
  const width=14.3, x=side*(1.7+width/2);
  const wall=box("dining-glass-"+(side<0?"west":"east"),"Restaurant · waterfront dining windows","rail",
    x,terraceY+3.75,-27.7,width,3.75,.24,"#daccb5");
  wall.parts=[
    {shape:"box",position:[0,.135,0],size:[1,.27,1],color:"#957758"},
    {shape:"box",position:[0,.59,0],size:[1,.64,.63],color:"#598089"},
    {shape:"box",position:[0,.30,.34],size:[1,.045,.25]},
    {shape:"box",position:[0,.77,.34],size:[1,.027,.25]},
    {shape:"box",position:[0,.955,0],size:[1,.09,1],color:"#b08b62"},
  ];
  for(let i=0;i<=6;i++) wall.parts.push({shape:"box",position:[i/6-.5,.60,.33],size:[.14/width,.64,.29]});
  return wall;
}

function restaurant(seed:number) {
  // This café faces local +X. Fit its dining room under the continuous clubhouse
  // roof and align its front door with the open portal at the end of the aisle.
  const building=prop("restaurant","prefab-commercial-cafe-01-3x2","Yacht club · waterfront restaurant",0,terraceY,-27.8,-90);
  building.size=[17,5.35,30];
  building.position[2]-=building.size[0]/2;
  const terrace=box("dining-terrace","Restaurant · dining terrace","pier",0,terraceY,-22.5,47,.8,15,"#b79b79");
  const roofCenter=-35, halfDepth=13.9, halfWidth=22, ridge=8.1, eave=4.65, peak=9.25;
  const pieces=[building,terrace,...hippedRoof("veranda-roof",0,roofCenter,halfWidth,halfDepth,ridge,eave,peak,"#936d52"),
    ...[-1,1].map(diningWindows)];
  // An open, cream-trimmed portal frames the actual doorway. Its sides remain
  // outside the passenger route. The roof shades the inland row of café tables.
  for (const side of [-1,1]) {
    pieces.push(box("entry-post-"+(side+1),"Restaurant · entrance jamb","pier",side*1.66,terraceY+3.4,-27.14,.26,3.4,.65,"#f1e3cc"));
  }
  pieces.push(box("entry-head","Restaurant · entry lintel","pier",0,terraceY+3.45,-27.02,3.9,.22,.8,"#eee0c9"));
  pieces.push(box("veranda-fascia","Waterfront veranda · eave trim","pier",0,eave+.02,roofCenter+halfDepth-.03,44.05,.24,.22,"#e5d8c1"));
  for(const x of [-20.1,-13,-7.3,7.3,13,20.1]) pieces.push(box("veranda-post-"+String(Math.round(x*10)+201),
    "Covered veranda · timber post","pier",x,eave-.09,-21.45,.24,eave-.09-terraceY,.24,"#eee2cb"));
  // Shallow shingle courses follow the changing width of the seaward hip.
  for (let i=1;i<=7;i++) {
    const t=i/9, width=2*(halfWidth+(ridge-halfWidth)*t);
    pieces.push(box("roof-course-"+i,"Clubhouse · cedar shingle course","rail",0,eave+(peak-eave)*t+.033,
      roofCenter+halfDepth*(1-t)+.09*t,width,.055,.095,"#805f49"));
  }
  // A glazed roof lantern marks the restaurant entrance from across the basin.
  const lantern=box("roof-lantern","Clubhouse · glazed lantern","pier",0,10.35,roofCenter,7.4,1.65,3.7,"#5a7981");
  lantern.parts.push({shape:"box",position:[0,.90,0],size:[1.02,.18,1.04],color:"#ece0cb"});
  for(const xp of [-.47,-.235,0,.235,.47]) lantern.parts.push({shape:"box",position:[xp,.51,.49],size:[.027,.78,.05],color:"#d9c4a7"});
  pieces.push(lantern,...hippedRoof("lantern-roof",0,roofCenter,4.15,2.15,1.75,10.38,11.75,"#80604c"));
  for(const [i,[x0,x1]] of [[-23.5,-6.5],[-3.5,3.5],[6.5,23.5]].entries())
    pieces.push(terraceRail(String(i),x0,x1,nearGate-.13));
  // A clear central aisle serves the two passenger gates. Furniture sits in
  // side bays so the umbrellas, chairs and table edges stay out of this walk.
  let n=0;
  for(const side of [-1,1]) for(const offset of [9.5,14.7,19.8]) for(const z of [-18.0,-24.6]) {
    const x=side*offset, i=++n, yaw=(seed%16-8)*.85+side*i%3*4;
    pieces.push(prop("table-"+i,"harbor-table","Restaurant · café table "+i,x,terraceY,z,yaw));
    for(const [c,dx,dz] of [[0,-.8,0],[1,.8,0],[2,0,-.8],[3,0,.8]]) {
      pieces.push(prop("chair-"+i+"-"+c,"harbor-chair","Restaurant · terrace chair",x+dx,terraceY,z+dz,Math.atan2(-dx,-dz)*180/Math.PI));
    }
    if(z>-21) {
      const umbrella=prop("parasol-"+i,"stage-prop-203","Restaurant · terrace parasol",x,terraceY,z,yaw);
      // Only the pole collides at table height. Reserve the canopy for head clearance.
      umbrella.size=[3.55,2.85,3.55];
      umbrella.color="#386da6";
      umbrella.parts=[{shape:"box",position:[0,.44,0],size:[.033,.88,.033],color:"#e9dfc5"}];
      // Crossed rectangles and cut corners give each stepped course an octagonal
      // silhouette in the lightweight editor and during native-model streaming.
      for(const [span,height,depth,color] of [[1,.745,.055,"#315f95"],[.82,.797,.067,"#386da6"],
        [.60,.855,.065,"#4177ae"],[.36,.912,.064,"#4c7eb1"],[.14,.967,.052,"#5685b5"]] as const) {
        for(const [xf,zf] of [[1,.54],[.82,.82],[.54,1]])
          umbrella.parts.push({shape:"box",position:[0,height,0],size:[span*xf,depth,span*zf],color,solid:false});
      }
      pieces.push(umbrella);
    }
  }
  return pieces;
}

const sideFleet=["stage-marina-flybridge-cruiser","stage-marina-classic-wood-runabout",
  "stage-marina-cruising-catamaran","stage-marina-red-center-console"] as const;
function memberDock(bank:string, spine:number, seed:number) {
  const members=[dock("member-"+bank,"Members · "+bank+" main dock",spine,41,3,86)];
  const inlet=surface("club-member-"+bank+"-access","Members · sloping shore gangway",
    spine-1.5,spine+1.5,nearGate,-2,terraceY,quayY,"#b9a78a");
  members.push(inlet);
  for (let j=0;j<5;j++) for(const side of [-1,1]) {
    const station=4+j*18, fingerWidth=1.4, boats:LayoutObject[]=[];
    for(const [k,face] of [-1,1].entries()) {
      const choice=(seed%sideFleet.length+j*3+k+(side===1 ? 2 : 0)+(bank==="east"?1:0))%sideFleet.length;
      const number=2*j+k+1, o=mooredHarborVessel(sideFleet[choice],
        "marina-moored-club-"+bank+"-"+(side<0?"W":"E")+number,bank+" members · slip "+number,0,0,sea,side<0?90:-90);
      o.position[0]=spine+side*(1.5+.65+o.size[2]/2);
      o.position[2]=station+face*(fingerWidth/2+.4+o.size[0]/2);
      boats.push(o);
    }
    const length=Math.max(...boats.map(o=>o.size[2]))*.95;
    members.push(dock("finger-"+bank+"-"+j+"-"+(side+1),"Members · paired slip finger",
      spine+side*(1.5+length/2),station,length,fingerWidth),...boats);
  }
  return members;
}

export function yachtClubLandingLegacy(seed:number):WorldLayout {
  if (!Number.isSafeInteger(seed) || seed<0 || seed>0xffffffff) throw Error("Choose a whole waterfront seed from 0 to 4294967295.");
  const shore=surface("club-shore","Club grounds",-198,198,-80,nearGate,terraceY-.06,terraceY-.06,"#84946f","grass");
  // The elevated grounds end in a vertical quay wall. Closing the face down
  // through the waterline prevents the sky showing below the single-sided turf.
  const seawall=box("seawall","Club shore · stone quay wall","pier",0,terraceY-.06,nearGate-.17,
    396,terraceY-sea+1,.38,"#877f70");
  const wallCap=box("seawall-cap","Club shore · stone coping","pier",0,terraceY-.035,nearGate-.16,
    396,.15,.52,"#b1a58e");
  const basin=surface("waterfront-bed","Sheltered basin · sand bed",-198,198,nearGate,198,bed,bed,"#977e64","sand");
  const water=colliderBox("club-basin-water","excavated-water",[0,sea-.04,(nearGate+198)/2],[396,.04,198-nearGate],"#4b8589",0,false);
  water.name="Sheltered yacht club basin";
  const publicAccess=[...landscapeRoad([[-188,terraceY-.05,-70],[188,terraceY-.05,-70]],"club",()=>"Yacht club drive")];
  // The landward path reaches the veranda to one side of the building.
  publicAccess.push(surface("club-shore-path","Restaurant · shore entrance",24,28,-67,nearGate-1,terraceY-.025,terraceY-.025,"#c6b48f"),
    surface("club-terrace-link","Restaurant · shore to terrace",22.8,28,-20,-16.3,terraceY-.02,terraceY-.02,"#c6b48f"));
  for(const [i,x] of [-41,-32,37,47].entries()) publicAccess.push(prop("palm-"+i,"coastal-feather-palm",
    "Club promenade · feather palm",x,terraceY-.06,-32-(i%2)*5,(seed%360+84*i)%360));

  const quay=dock("guest-dock","Restaurant · visiting yacht landing",7.5,4,93,3);
  const landing=[quay];
  for(const x of [-32,-13,14,45]) landing.push(prop("bollard-"+(x+33),"stage-prop-133","Guest landing · mooring bollard",
    x,quayY,5.05,90));
  for (const [i,v] of visitors.entries()) {
    const path=restaurantArrivalPaths[i], height=path.passengers[0][1];
    // The shore lip meets the hull edge without projecting into the departure lane.
    // Each graded walk reaches its own gate in the terrace railing.
    landing.push(box("guest-lip-"+v.level,"Guest landing · "+v.level+" boarding lip","gangway",v.gate,height,
      (berthEnd+hullEdge)/2,1.8,.12,hullEdge-berthEnd,"#bec3c0"));
    landing.push(surface("club-guest-ramp-"+v.level,"Guest landing · "+v.level+" boarding ramp",
      v.gate-.9,v.gate+.9,nearGate,berthEnd,terraceY,height,"#bdab91"));
  }
  // Link the front landing to the public shore independently of the boarding gates.
  for (const x of [-36,51]) landing.push(surface("club-quay-access-"+(x<0?"west":"east"),"Quay · shore access gangway",
    x-1.3,x+1.3,nearGate,2.5,terraceY-.06,quayY,"#ad9a80"));
  const boats=visitors.map((v,i)=>{
    const [x,,z]=i===0 ? restaurantArrivalPaths[i].berth : restaurantArrivalPaths[i].start;
    return mooredHarborVessel(v.piece,v.id,v.label,x,z,sea,90);
  });
  const groups=[
    {id:"waterfront-shore",name:"Shore and navigable basin",pieces:[shore,seawall,wallCap,basin,water]},
    {id:"club-access",name:"Club entrance and promenade",pieces:publicAccess},
    {id:"club-dining",name:"Restaurant and waterfront dining terrace",pieces:restaurant(seed)},
    {id:"club-guest-landing",name:"Restaurant guest landing and arrivals",pieces:[...landing,...boats]},
    {id:"club-members-west",name:"Members · west dock and slips",pieces:memberDock("west",-118,seed)},
    {id:"club-members-east",name:"Members · east dock and slips",pieces:memberDock("east",150,seed)},
  ];
  return parseLayout({...emptyLayout(COASTAL_MAP_ID),title:restaurantName,ground:false,repeat:false,
    objects:groups.flatMap(g=>g.pieces),groups:groups.map(g=>({id:g.id,name:g.name,kind:"district",parentId:null,objectIds:g.pieces.map(o=>o.id)})),
    spawns:[{id:"spawn-red-1",team:"red",position:[-29,terraceY+.05,-70],yaw:90},
      {id:"spawn-blue-1",team:"blue",position:[31,terraceY+.05,-70],yaw:-90}]});
}
