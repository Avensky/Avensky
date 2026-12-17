import { makePieceObject, pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { region } from "./binationalGeo.ts";
import { colliderBox } from "./excavation.ts";
import { landSurvey } from "./landSurvey.ts";
import { sanDiegoWaterfront } from "./sanDiegoWaterfront.ts";
import marinaAssets from "../../../../avenlab-server/src/assets/staging-marina-layout.json" with {type:"json"};
import {bankHull, bankPiece, bankCollision, boatBeam, boatLength} from "./marinaBoatBank.ts";
import {harborVesselFit, mooredHarborVessel} from "./harborVessel.ts";
import craftProfiles from "../../../../avenlab-server/src/assets/staging-air-water-controls.json" with {type:"json"};

type Local = [number,number];
type Basin = {id:string; short:string; name:string; yaw:number; channel:Local[]};
function anchor(id:string) {
  const reference=sanDiegoWaterfront.find(site=>site.id===id);
  if(!reference)throw Error("Missing waterfront site "+id);
  return {...reference,...region.project(reference.lon,reference.lat)};
}
// Representative public-water approaches of two differently oriented facilities.
// Positions describe the shoreline. Game pontoons and channel depths are authored.
const basins:Basin[] = [
  {id:"sd-yacht-club",short:"sdyc",name:"Shelter Island yacht basin",yaw:24,
    channel:[[0,34],[0,84],[35,113],[63,130]]},
  {id:"marriott-marquis-marina",short:"marriott",name:"Marriott Marquis Marina",yaw:-56,
    channel:[[0,34],[0,57],[-35,84],[-95,120]]},
];
function frame(site:Basin) {
  const {x,z}=anchor(site.id),a=site.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  return {
    at:(u:number,v:number,h=0):V3=>[x+u*c+v*s,h,z-u*s+v*c],
    local:(px:number,pz:number):Local=>[(px-x)*c-(pz-z)*s,(px-x)*s+(pz-z)*c],
  };
}

export const regionalWaterfrontViews: Record<string,{eye:V3;target:V3}> = Object.fromEntries(basins.map(site=>{
  const {at}=frame(site);
  return [site.id,site.short==="sdyc" ? {eye:at(6,42,17),target:at(-2,1,2.1)} : {eye:at(60,78,54),target:at(0,22,1.4)}];
}));

function offsetDistance(u:number,v:number,[a,b]:Local,[x,z]:Local) {
  const dx=x-a,dz=z-b;
  const t=Math.max(0,Math.min(1,((u-a)*dx+(v-b)*dz)/(dx*dx+dz*dz)));
  return Math.hypot(u-a-t*dx,v-b-t*dz);
}

const beds=basins.map(site=>{
  const {at,local}=frame(site);
  const extrema=[...([[-43,-16],[43,-16],[-43,63],[43,63]] as Local[]),
    ...site.channel.flatMap(([u,v])=>([[-33,-33],[-33,33],[33,33],[33,-33]] as Local[]).map(([du,dv])=>[u+du,v+dv] as Local))]
    .map(([u,v])=>at(u,v));
  const xs=extrema.map(p=>p[0]), zs=extrema.map(p=>p[2]);
  return {spacing:site.short==="marriott"?10:16,cityEdge:site.short==="marriott"?at(0,0)[0]:Infinity,x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs),
    grade(x:number,z:number,base:number) {
      const [u,v]=local(x,z);
      // The solid promenade follows the yard on one side and a dredged bed on the other.
      const shoreDistance=Math.max(Math.abs(u)-41,-v-25,v+1,0);
      const bankWeight=Math.max(0,1-shoreDistance/12);
      const bank=base+bankWeight*((site.short==="marriott"?.63:.54)-base);
      const basinDistance=Math.max(Math.abs(u)-53,1-v,v-62,0);
      const channelDistance=Math.min(...site.channel.slice(1).map((p,i)=>offsetDistance(u,v,site.channel[i],p)))-11;
      const influence=Math.max(0,1-Math.max(0,Math.min(basinDistance,channelDistance))/11);
      // Keep the landward edge above water. The quay itself bridges the bed transition.
      const waterWeight=Math.min(influence,Math.max(0,(v+5)/6));
      return bank+waterWeight*(Math.min(bank,-3)-bank);
    }};
});

// Insert fine samples only in the two waterfront footprints. Interpolating the
// installed collision triangles preserves elevations on unmodified shared tile edges.
export function regionalMarinaLand(land:LayoutObject[]):LayoutObject[] {
  return land.map(tile=>{
    const [x,,z]=tile.position,[w,,d]=tile.size,grid=tile.terrain;
    if (!grid) return tile;
    const x0=x-w/2,x1=x+w/2,z0=z-d/2,z1=z+d/2;
    const active=beds.filter(b=>b.x0<x1 && b.x1>x0 && b.z0<z1 && b.z1>z0);
    if(!active.length)return tile;
    const axis=(index:0|2,lo:number,hi:number)=>{
      const values=grid.points.map(p=>tile.position[index]+p[index]*tile.size[index]);
      for(const b of active) {
        const min=Math.max(lo,index===0?b.x0:b.z0),max=Math.min(hi,index===0?b.x1:b.z1);
        for(let n=Math.ceil(min/b.spacing)*b.spacing;n<max;n+=b.spacing) if(n>lo+.01&&n<hi-.01)values.push(n);
      }
      return [...new Set(values)].sort((a,b)=>a-b);
    };
    const xs=axis(0,x0,x1),zs=axis(2,z0,z1),sample=landSurvey([tile]);
    const rows=zs.map(pz=>xs.map(px=>{
      const base=sample(px,pz);
      if(base===undefined)throw Error("Missing regional seabed triangle in "+tile.id);
      return [px,active.reduce((h,b)=>b.grade(px,pz,h),base),pz] as V3;
    }));
    const patch=terrainPatch(tile.id,tile.name,rows,tile.color,"terrain-grid",grid.surface);
    // Retain the original Marriott survey frame on the landward tile that seats the Horton parcels.
    if(active.some(b=>x>=b.cityEdge))return patch;
    // A decimal-metre frame keeps the surveyed 10/16 m grid lines exact and cheap to
    // transmit. Only the local coordinate representation changes; vertices remain at survey stations.
    const points=rows.flat();
    for(const axis of [0,2] as const) {
      const centre=Math.round(patch.position[axis]);
      const extent=patch.size[axis]+2*Math.abs(centre-patch.position[axis]);
      const span=Math.ceil(extent/10)*10;
      if(span>512)continue;
      patch.position[axis]=centre;patch.size[axis]=span;
      for(const [i,point] of points.entries()) patch.terrain!.points[i][axis]=Number(((point[axis]-centre)/span).toFixed(7));
    }
    // Heights retain sub-millimetre precision on these coastal tiles.
    for(const point of patch.terrain!.points) point[1]=Number(point[1].toFixed(5));
    return patch;
  });
}

const wood="#b99870",trim="#374e56",cream="#eee5cf",teal="#277b83";
// Reuse the fitted native hulls and their local fallback hull, deck and rig shapes.
const sailboat=marinaAssets.mooredObjects.find(o=>o.id==="marina-moored-sail-west")! as LayoutObject;
const motorboat=marinaAssets.mooredObjects.find(o=>o.id==="marina-moored-motor-yacht")! as LayoutObject;
function detail(o:LayoutObject,center:V3,size:V3,color:string,solid=false) {
  const unit=(p:V3):V3=>p.map((v,i)=>Number((v/o.size[i]).toFixed(6))) as V3;
  o.parts.push({shape:"box",position:unit(center),size:unit(size),color,...(solid?{}:{solid:false})});
}

// The two existing resident docks use playable boat sizes in the compressed atlas.
// A quarter-size visitor fits the remaining basin and leaves its public launch open.
function restaurantLanding(site:Basin, quay:LayoutObject, house:LayoutObject) {
  const {at}=frame(site), edge=-1.6, gate=-5.1, scale=.25;
  const [w,h]=quay.size;
  function patch(id:string,name:string,rows:V3[][],color:string) {
    // Store the grid in the clubhouse frame so that its vertex coordinates
    // stay compact and the editor can rotate the roof or gangway as one piece.
    const o=terrainPatch("bin-marina-sdyc-"+id,name,rows,color,"terrain-grid","firm");
    const [u,y,v]=o.position;
    o.position=at(u,v,y);o.yaw=site.yaw;
    return o;
  }
  quay.parts=[];
  // Recess only the middle of the seawall. Both ends still meet the member walks.
  detail(quay,[0,h/2,(-13+edge)/2+6],[w,h,13+edge],quay.color,true);
  for(const side of [-1,1])
    detail(quay,[side*20,h/2,(1+edge)/2+6],[14,h,1-edge],quay.color,true);

  house.name="Yacht club restaurant";
  house.parts=[];
  const wall=house.color;
  detail(house,[0,2.05,-3.42],[21,4.1,.16],wall,true);
  for(const side of [-1,1]) {
    detail(house,[side*10.42,2.05,0],[.16,4.1,7],wall,true);
    // A glazed facade opens through to the terrace at the boarding gate.
    const lo=side<0 ? -10.5 : gate+3+1.1, hi=side<0 ? gate+3-1.1 : 10.5;
    detail(house,[(lo+hi)/2,2.05,3.42],[hi-lo,4.1,.16],wall,true);
    detail(house,[(lo+hi)/2,2.4,3.52],[hi-lo-.5,1.7,.06],"#678e99");
  }
  const roof=patch("roof","Clubhouse roof",
    [-13.25,-9,-4.75].map((v,row)=>[-14.6,-10,4,8.6].map((u,col)=>
      [u,row===1 && (col===1 || col===2) ? 7.6 : 4.91,v])),
    "#765740");
  const furniture:LayoutObject[]=[];
  for(const [i,u] of [-8.25,.7,5].entries()) {
    const p=makePieceObject(pieceById("stage-prop-203")!,"bin-marina-sdyc-parasol-"+i,"Parasol "+(i+1),at(u,-3.6,.75),site.yaw);
    p.color="#26598d";
    p.parts=[{shape:"box",position:[0,.46,0],size:[.028,.92,.028],color:cream},
      {shape:"box",position:[0,.9,0],size:[.9,.08,.9],solid:false}];
    furniture.push(p);
    const table=makePieceObject(pieceById("harbor-table")!,"bin-marina-sdyc-table-"+i,"Dining table "+(i+1),at(u,-3.6,.75),site.yaw);
    furniture.push(table);
  }
  const vessel="stage-marina-stepped-glass-superyacht";
  const centreV=edge+.16+harborVesselFit(vessel).beam*scale/2;
  const [x,,z]=at(1,centreV),[qx,,qz]=at(-5.8,29);
  const guest=mooredHarborVessel(vessel,"marina-moored-restaurant-sdyc-guest","Unloading yacht",x,z,0,site.yaw+90,scale);
  const waiting=mooredHarborVessel("stage-yacht","marina-moored-restaurant-sdyc-hold","Next arriving yacht",qx,qz,0,site.yaw+180,scale);
  const hull=guest.parts[0],deck=guest.position[1]+guest.size[1]*(hull.position[1]+hull.size[1]/2);
  const lip=centreV-guest.size[0]*hull.size[0]/2+.075;
  // Meet the exposed stern deck behind the stepped superstructure.
  const ramp=patch("guest-gangway","Guest gangway",
    [[edge-.06,.75],[lip,deck]].map(([v,y])=>[gate-.56,gate+.56].map(u=>[u,y,v])),
    "#c7bca1");
  return [roof,...furniture,ramp,guest,waiting];
}

export function regionalMarinaObjects():LayoutObject[] {
  const items:LayoutObject[]=[];
  for(const site of basins) {
    const {at}=frame(site), prefix="bin-marina-"+site.short+"-";
    const box=(key:string,name:string,piece:string,u:number,v:number,bottom:number,size:V3,color:string,spin=0)=>{
      const item=colliderBox(prefix+key,piece,at(u,v,bottom),size,color,site.yaw+spin);
      delete item.parts[0].solid; // An omitted part flag inherits solid collision.
      item.name=name;items.push(item);return item;
    };
    const nativeDock=(key:string,name:string,asset:string,u:number,v:number,spin=0)=>{
      const definition=pieceById("prefab-"+asset);
      if(!definition)throw Error("Missing yacht club pier asset "+asset);
      const item=makePieceObject(definition,prefix+key,name,at(u,v,.75),site.yaw+spin);
      items.push(item);return item;
    };
    const club=site.short==="sdyc";
    const promenade=box("quay",site.name+" · waterfront walk","sidewalk",0,-6,-2.5,[54,3.25,14], "#cbbda6");
    const house=box("shore-house",club?"San Diego Yacht Club · representative clubhouse":"Marriott marina · representative waterfront office",
      "marina-office",club?-3:5,-9,.75,club?[21,4.1,7]:[14,3.4,7],club?"#eadbbc":"#adbdba");
    if(club) items.push(...restaurantLanding(site,promenade,house));
    else {
      detail(promenade,[0,3.27,6.8],[54,.05,.3],cream);
      const [width,h,depth]=house.size;
      detail(house,[0,h*.58,depth/2+.04],[width*.87,h*.47,.14], "#628c99");
      detail(house,[0,h+.18,.4],[width+2,.42,depth+2],"#efdfc7",true);
      for(const side of [-1,1])detail(house,[side*(width/2-1.4),h/2,depth/2+.5],[.22,h,.24],cream);
      // Two stepped hotel wings distinguish the downtown frontage from the low yacht club.
      for(const [wing,u,v,height] of [["west",-31,-16,12],["east",27,-16,16]] as const) {
        const tower=box("hotel-"+wing,"Marriott waterfront · schematic hotel wing","hotel",u,v,.55,[14,height,6],"#aebfc1");
        for(let y=1.8;y<height;y+=2.2)detail(tower,[0,y,0],[14.4,.48,6.24],"#e6e4d9");
        detail(tower,[0,height+.16,0],[14.5,.34,6.5],cream);
      }
    }
    for(const [n,u] of [-22,-11,15,23].entries()) {
      const p=makePieceObject(pieceById("coastal-feather-palm")!,prefix+"palm-"+n,"Promenade · palm",at(u,-3,.75),(n*83)%360);
      p.size=p.size.map(v=>v*(.72+n%2*.13)) as V3;items.push(p);
    }
    for(const [j,spine] of [-19,19].entries()) {
      const length=club?(j?46:48):(j?48:47);
      const trunk=club
        ? nativeDock("walk-"+j,site.name+" · Landing Stage member dock","lsp-marina-regional-bank-"+length,spine,1+length/2)
        : box("walk-"+j,site.name+" · floating main walk","pier",spine,1+length/2,-.2,[2.1,.95,length],wood);
      if(!club)for(const side of [-1,1])detail(trunk,[side*1.06,.65,0],[.14,.33,length],trim);
      for(const side of [-1,1]) {
        const hull=bankHull(club ? (j===(side+1)/2?"stage-iolla":"stage-marina-classic-wood-runabout")
          : (j===(side+1)/2?"stage-marina-flybridge-cruiser":"stage-iolla"));
        const scale=hull.piece==="stage-marina-flybridge-cruiser"?.72:1;
        const centres:number[]=[];
        const sideCode=side+1, bankWidth=47, fingerBeam=1.3, stationPitch=9;
        // Add the outer pair as one editable finger-pier extension; both decks retain exact collisions.
        const extensionAt=7.5+3.5*stationPitch;
        const extension=club ? undefined : box("finger-"+j+"-extension-"+sideCode,"Outer pair of boarding fingers","pier",
          spine+side*4.4,extensionAt,-.16,[7,.91,stationPitch+fingerBeam],wood);
        if(extension)extension.parts=[];
        for(let k=0;k<5;k++) {
          const v=7.5+stationPitch*k;
          // The regional atlas stores each native bank as one editable assembly
          // to remain inside its installed document budget. Its measured floor
          // is still eleven separate surfaces with open water between fingers.
          if(!club && k<3) {
            const finger=box("finger-"+j+"-"+k+"-"+sideCode,"Boarding finger "+(j+1)+String.fromCharCode(65+k)+(side<0?"W":"E"),
              "pier",spine+side*4.4,v,-.16,[7,.91,fingerBeam],wood);
            detail(finger,[side*3.38,.85,0],[.24,.7,.45],trim);
          } else if(!club) {
            detail(extension!,[0,.455,v-extensionAt],[7,.91,fingerBeam],wood,true);

          }
          for(const face of [-1,1]) {
            // Keep the eight previously installed native yacht objects and their authored identifiers.
            if(face===1 && k<3 && (j+k+sideCode/2)%3===0) {
              const sailing=club || (j+k)%2===1;
              const yacht=structuredClone(sailing?sailboat:motorboat), scale=sailing?.78:.19;
              const profile=craftProfiles.find(craft=>craft.id===yacht.piece)!;
              yacht.id="marina-moored-"+site.short+"-"+j+"-"+k+"-"+sideCode;
              yacht.size=yacht.size.map(n=>n*scale) as V3;
              const offset=2.1/2+.45+profile.dimensions[2]*scale/2;
              yacht.position=at(spine+side*offset,v+2,-profile.draft*scale);
              yacht.yaw=site.yaw-side*90+profile.modelYaw;
              yacht.name=site.name+(sailing?" · Iolla sailboat":" · motor yacht");
              items.push(yacht);
            } else {
              const centre=v+face*(fingerBeam/2+.35+boatBeam(hull)*scale/2);
              centres.push(side*(centre-25));
            }
          }
        }
        const offset=2.1/2+.45+boatLength(hull)*scale/2;
        const bank=box("bank-"+j+"-"+sideCode,hull.name+" · slip bank",bankPiece(hull),spine+side*offset,25,
          -hull.draft*scale,[bankWidth,hull.size[1]*scale,boatLength(hull)*scale],hull.parts[0].color!, -side*90);
        bank.parts=bankCollision(hull,bankWidth,centres,scale);
      }
    }
    if(club) {
      const berth=colliderBox("regional-public-marina-berth","naval-berth",at(0,37),[1,.02,1],teal,site.yaw,false);
      berth.name="Shelter Island · small craft launch";items.push(berth);
    }
  }
  items.push(...embarcaderoPiers());
  // On these solid waterfront objects the renderer and physics already inherit
  // the object color and solidity. Keep the regional editor document compact.
  for (const item of items) for (const part of item.parts) {
    if (item.solid && part.solid === true) delete part.solid;
    if (part.color === item.color) delete part.color;
  }
  return items;
}

const civicSites=["b-street-cruise-pier","broadway-pier"] as const;
for(const id of civicSites) {
  const {x,z}=anchor(id);
  regionalWaterfrontViews[id]=id===civicSites[0]
    ? {eye:[x-58,25,z-43],target:[x-18,1.6,z-7]}
    : {eye:[x-61,26,z+36],target:[x-15,1.5,z]};
}

// The public walk is continuous alongside both terminal frontages. A local
// shore shelf joins the physical shore to the generalized regional terrain.
function embarcaderoPiers():LayoutObject[] {
  const north=anchor(civicSites[0]),south=anchor(civicSites[1]);
  const x=north.x,z=(north.z+south.z)/2,items:LayoutObject[]=[];
  const offsets=[-41,-26,0,26,41];
  const rows=offsets.map(dz=>[-5,0,7,60,155,180].map((dx):V3=>[
    x+dx,Math.abs(dz)>30||dx===-5?-1.9:dx===180?.24:dx===155?.65:.8,z+dz,
  ]));
  items.push(terrainPatch("bin-marina-embarcadero-shore","Embarcadero · shore approach",rows,"#a6a186","terrain-grid","grass"));
  const walk=colliderBox("bin-marina-embarcadero-walk","sidewalk",[x+1.5,-.48,z],[3,1.38,south.z-north.z+17],"#d2c5ad");
  walk.name="North Embarcadero · continuous waterfront walk";items.push(walk);
  for(const id of civicSites) {
    const site=anchor(id),dimensions=site.dimensions!;
    const length=dimensions.pierLengthM/8,width=dimensions.pierWidthM/8,terminal=id===civicSites[0];
    const pier=colliderBox("bin-marina-"+id,"pier",[site.x-length/2,-.64,site.z],[length,1.54,width],"#c0baa9");
    pier.name=site.name+" · measured deck";items.push(pier);
    for(const sign of [-1,1]) {
      detail(pier,[0,1.07,sign*(width/2-.14)],[length,.36,.22],trim);
      for (let i=-2;i<=2;i++)detail(pier,[i*length/5,1.67,sign*(width/2-.38)],[.44,.3,.24],trim);
    }
    // Broadway preserves an eastern forecourt and a small western view court;
    // B Street uses a wider warehouse/boarding envelope between the berth faces.
    const hallLength=terminal?length*.73:length*.46;
    const hall=colliderBox("bin-marina-"+id+"-hall","terminal-hall",
      [site.x-length*(terminal?.51:.62),.9,site.z],[hallLength,terminal?3.3:2.7,width*(terminal?.67:.63)],terminal?"#bdc4be":"#788e93");
    hall.name=terminal?"B Street · passenger terminal exterior":"Broadway Pier · Port Pavilion exterior";
    const [w,h,d]=hall.size;
    detail(hall,[0,h+.08,0],[w+.7,.24,d+.38],terminal?"#e3dfc8":"#b6b9a8");
    for(const sign of [-1,1]) {
      detail(hall,[0,h*.6,sign*(d/2+.03)],[w*.85,h*.48,.075],"#506d79");
      for(let i=-2;i<=2;i++)detail(hall,[i*w/5,h*.6,sign*(d/2+.09)],[.16,h*.72,.14],cream);
    }
    items.push(hall);
    if(terminal) {
      // The vessel and the measured pier share the atlas scale. The Celebrity
      // export is X-long, and its full visual beam exceeds its gameplay hull.
      // Shift bayward to clear the sloping shore shelf under the stern.
      const scale=length/dimensions.pierLengthM;
      const vessel="stage-celebrity-cruise", {beam}=harborVesselFit(vessel);
      const ship=mooredHarborVessel(vessel,"marina-moored-b-street-celebrity","B Street · Celebrity Cruise",
        pier.position[0]-3,site.z-(width+beam*scale)/2-.25,0,-90,scale);
      ship.color=ship.parts[0].color!;
      items.push(ship);
    }
  }
  return items;
}

