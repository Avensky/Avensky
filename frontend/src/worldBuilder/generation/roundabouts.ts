import { degrees, makePieceObject, pieceById, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { terrainPatch, type StreetTraffic } from "../document/terrainGrid.ts";
import { profilePoint, roadProfile } from "../roads/roadProfiles.ts";
import { meterPieces, circleYieldSigns, circleYieldOffset } from "../roads/streetControls.ts";

import { sidewalk } from "./urbanFootprint.ts";
import { colliderBox } from "./excavation.ts";

const rad = Math.PI / 180;
const asphalt = "#474c4d", paint = "#f2f0dd";
const cross = [0, 90, 180, 270];
const steps = 48;
const lane = 3.65;
// Keep overlapping asphalt below the ring while limiting the vertical wheel step.
const ringUnderlapM = .002;

// Local +Z points south. Positive tangential distance is the approaching driver's right.
function point(angle:number, r:number, t=0, y=0):V3 {
  const c=Math.cos(angle*rad), s=Math.sin(angle*rad);
  return [c*r-s*t, y, -s*r-c*t];
}

export const circleKits = [
  {id:"circle-1", lanes:1, bearings:cross, garden:"grove", name:"Residential circle · 1 lane", use:"Four two-lane streets. Yield at the planted island."},
  {id:"circle-2", lanes:2, bearings:cross, garden:"palms", name:"District roundabout · 2 lanes", use:"Four four-lane streets. Stay in your lane through the circle."},
  {id:"circle-3", lanes:3, bearings:cross, garden:"sails", name:"Tijuana glorieta · 3 lanes", use:"Four six-lane streets. Signals meter entry. Yield to circulating vehicles."},
  {id:"circle-t", lanes:1, bearings:[0,90,180], garden:"cove", name:"Canyon T · 3 roads", use:"A side street joins a through road. A wave sculpture, palms and continuous sidewalk mark the closed side."},
  {id:"circle-y", lanes:1, bearings:[15,90,232.5], garden:"palms", name:"Coastal fork · 3 roads", use:"Uneven Y with a palm garden and three two-lane approaches."},
  {id:"circle-skew", lanes:2, bearings:[7.5,90,195,270], garden:"pool", name:"Market square · 4 roads", use:"Offset four-lane boulevards meet around a stepped fountain."},
  {id:"circle-five", lanes:2, bearings:[15,90,157.5,232.5,300], garden:"sails", name:"Civic glorieta · 5 roads", use:"Five angled four-lane streets meet at a sail sculpture. Two circulating lanes."},
] as const;

type Design = {lanes:1|2|3; bearings:readonly number[]; garden:typeof circleKits[number]["garden"]};

export type RoundaboutApproachConnection = {
  id: string;
  objectId: string;
  kind: "street";
  position: V3;
  yaw: number;
  width: number;
};

export type RoundaboutAccessSelection = {
  groupId: string;
  memberIds: string[];
  approaches: RoundaboutApproachConnection[];
};

/** Recover the public road sockets from one saved roundabout placement.
 * Connection IDs follow the saved approach IDs, so editor reopen and sector
 * packaging do not need to infer a parallel junction identity. */
export function roundaboutConnections(members: readonly LayoutObject[]): RoundaboutApproachConnection[] {
  const gardens = members.filter(item => item.piece.startsWith("circle-garden-"));
  const placementPrefix = gardens[0]?.id.match(/^(scene-circle-[a-z0-9-]+-\d+)-\d+$/)?.[1];
  const approaches = members.filter(item => item.piece.startsWith("section-street-")).sort((a, b) => {
    const serial = (id: string) => Number(id.slice(id.lastIndexOf("-") + 1));
    return serial(a.id) - serial(b.id);
  });
  if (gardens.length !== 1 || !approaches.length) throw Error("Choose one complete saved roundabout group.");
  if (!placementPrefix || approaches.some(item => !item.id.startsWith(placementPrefix + "-")))
    throw Error("Choose one complete saved roundabout group.");
  const garden = gardens[0].piece.slice("circle-garden-".length);
  const kit = circleKits.find(candidate => candidate.garden === garden &&
    approaches.every(item => item.piece === "section-street-" + 2 * candidate.lanes));
  if (!kit || approaches.length !== kit.bearings.length)
    throw Error("Choose one complete saved roundabout group.");
  const rotation = degrees(approaches[0].yaw - 90 - kit.bearings[0]);
  const ordered = kit.bearings.map(bearing => approaches.find(item =>
    Math.abs(degrees(item.yaw - rotation - 90 - bearing)) < 1e-6));
  if (ordered.some(item => !item) || new Set(ordered).size !== ordered.length)
    throw Error("Saved roundabout approaches do not match their junction bearings.");
  return ordered.map(item => {
    const approach = item!;
    const profile = roadProfile(approach.piece)!;
    return {
      id: approach.id + ":road",
      objectId: approach.id,
      kind: "street",
      position: profilePoint(approach, profile, [0, profile.pavement, profile.piece.size[2] / 2]),
      yaw: degrees(approach.yaw),
      width: profile.width * approach.size[0] / profile.piece.size[0],
    };
  });
}

/** Resolve the roundabout placement that owns one selected saved approach. */
export function selectedRoundaboutAccess(layout: Pick<WorldLayout, "groups" | "objects">,
  approachId: string): RoundaboutAccessSelection | undefined {
  const approach = layout.objects.find(item => item.id === approachId);
  const prefix = approach?.id.match(/^(scene-circle-[a-z0-9-]+-\d+)-\d+$/)?.[1];
  if (!approach?.piece.startsWith("section-street-") || !prefix) return undefined;
  let selection: RoundaboutAccessSelection | undefined;
  for (const group of layout.groups ?? []) {
    if (!group.objectIds.includes(approachId)) continue;
    const memberIds = group.objectIds.filter(id => id.startsWith(prefix + "-"));
    const owned = new Set(memberIds);
    const members = layout.objects.filter(item => owned.has(item.id));
    if (members.length !== memberIds.length || owned.size !== memberIds.length) continue;
    let approaches: RoundaboutApproachConnection[];
    try { approaches = roundaboutConnections(members); }
    catch { continue; }
    if (!approaches.some(connection => connection.objectId === approachId)) continue;
    if (selection) return undefined;
    selection = { groupId: group.id, memberIds, approaches };
  }
  return selection;
}

export function fourArmRoundabout(count:1|2|3) {
  return roundabout({lanes:count,bearings:cross,garden:count===1?"grove":count===2?"palms":"sails"});
}

export function roundabout({lanes:count,bearings,garden}:Design) {
  // A pair of 30° returns needs one free ring segment between the two mouths.
  const next=(i:number)=>bearings[i+1]??bearings[0]+360;
  if (bearings.length<3 || bearings.length>5 || bearings.some((a,i)=>
    a<0 || a>=360 || a%7.5!==0 || next(i)-a<67.5))
    throw Error("Use three to five ordered bearings on the 7.5° grid, at least 67.5° apart.");
  if(count===3 && (bearings.length!==4 || bearings.some((a,i)=>a!==cross[i]))) throw Error("Meters require orthogonal approaches.");
  if (![1,2,3].includes(count)) throw Error("Use one to three circulating lanes.");
  const objects:LayoutObject[]=[];
  const profile=roadProfile("section-street-"+(2*count))!;
  const inner=4+count*8, outer=inner+lane*count, fork=outer+19;
  const halfMedian=profile.median/2, travel=count*profile.laneWidth;
  function grid(name:string, rows:V3[][], color:string, traffic?:StreetTraffic) {
    const o=terrainPatch("circle-"+objects.length,name,rows,color,"terrain-grid",color==="#728459"?"grass":"firm");
    if (traffic) o.terrain!.traffic=traffic;
    if (color===paint) o.solid=false;
    objects.push(o);
  }
  const band=(r:number, width:number, top=0, bottom=0) => Array.from({length:steps+1},(_,i) =>
    [point(i*360/steps,r+width,0,bottom),point(i*360/steps,r,0,top)]);
  const bed=inner-2.5;
  grid("Planted central island",Array.from({length:steps/2},(_,i) =>
    [point((i+1)*360/steps,bed,0,.26),point(-i*360/steps,bed,0,.26)]),"#728459");
  grid("Garden edging",band(bed,.24,.26,.15),"#e1d6bd");
  grid("Circular island walk",band(bed+.24,1.96,.15,.15),(garden==="grove" || garden==="cove")?"#d5c6ab":"#bf8064");
  grid("Mountable island curb",band(inner-.3,.3,.15),"#e2daca");
  const gardenSize=2*bed, monument=garden==="pool" || garden==="sails" || garden==="cove";
  const feature=colliderBox("garden","circle-garden-"+garden,[0,.26,0],[gardenSize,monument?bed*.48:1,gardenSize],"#afa28e");
  feature.name=({cove:"Canyon tide garden",pool:"Market fountain",sails:"Pacific sails",grove:"Canyon rock garden",palms:"Coastal spiral"})[garden];
  // Keep a solid base beneath the batched ornamental detail.
  feature.parts[0].size=garden==="cove"?[.185,.88,.185]:monument?[.23,.08,.23]:[.08,.35,.08];
  feature.parts[0].position=[0,feature.parts[0].size[1]/2,0];
  if(garden==="cove") feature.yaw=62;
  objects.push(feature);
  function plant(angle:number,r:number,palm:boolean,h:number,base:number) {
    const position=point(angle,r,0,base), id="tree-"+objects.length;
    const tree=palm ? makePieceObject(pieceById("coastal-feather-palm")!,id,"Feather palm",position,angle*7)
      : colliderBox(id,"street-tree",position,[1,1,1],"#537c43",angle*7);
    if(!palm){
      tree.name="Shade tree";
      tree.parts[0].size=[.065,.53,.065];
      tree.parts[0].position=[0,.265,0];
    }
    const w=h*(palm?.66:.86);
    tree.size=[w,h,w];
    objects.push(tree);
  }
  const trees=garden==="grove"?3:garden==="palms"?7:garden==="pool"?4:0;
  for(let k=0;k<trees;k++) plant(23+360*k/trees,bed*(garden==="grove"?.42:.69),garden!=="grove",6.8+k%3*1.3,.25);
  for(let i=0;i<count;i++) {
    const r=inner+i*lane;
    grid("Circulating lane "+(i+1),band(r,lane),asphalt,"one-way");
    if(i) {
      const stripe=band(r-.075,.15,.025,.025);
      for(let j=0;j<steps;j+=2) grid("Circular lane dash",stripe.slice(j,j+2),paint);
    }
  }
  // The same tangent arcs define the drive lanes, shoulders and raised walks.
  // The fillet centre lies on the 30° radial and its radius is R - 2w.
  const lip=travel+halfMedian, width=lip+profile.shoulder;
  function curve(bearing:number,side:number,r:number,w:number,t:number,inset=0,y=0) {
    const f=r-2*w, theta=t*Math.PI/3;
    return point(bearing,(r+f)*Math.cos(Math.PI/6)-(f-inset)*Math.sin(theta),
      side*(w+f-(f-inset)*Math.cos(theta)),y);
  }
  const {width:walkWidth,bevel,height}=sidewalk;
  function walkEdge(angle:number,side:number,inset:number,top:boolean) {
    const straight=[[fork+36,height],[fork,height],[fork-1.6,.012],[fork-4.4,.012],[fork-6,height]];
    return [...straight.map(([d,y])=>point(angle,d,side*(width+inset),top?y:0)),
      ...Array.from({length:13},(_,j)=>curve(angle,side,outer,width,j/12,inset,top?height:0))];
  }
  for(const [index,bearing] of bearings.entries()) {
    const at=(r:number,t=0,y=0)=>point(bearing,r,t,y);
    const yaw=90+bearing;
    objects.push(makePieceObject(profile.piece,"arm-"+bearing,"Roundabout approach",
      at(fork+profile.piece.size[2]/2,0,-profile.pavement),yaw));
    const run=(inset:number,top:boolean)=>{
      const ring:V3[]=[];
      for(let a=bearing+37.5;a<next(index)-30;a+=7.5) ring.push(point(a,outer+inset,0,top?height:0));
      return [...walkEdge(bearing,1,inset,top),...ring,...walkEdge(next(index),-1,inset,top).reverse()];
    };
    const toe=run(0,false), rim=run(bevel,true);
    const back=run(walkWidth,false), outerRim=run(walkWidth-bevel,true);
    grid("Curved outer sidewalk",back.map((p,i)=>[p,outerRim[i],rim[i]]),"#cbbeac");
    grid("Dropped curb return",rim.map((p,i)=>[p,toe[i]]),"#eee4ce");
    const gap=next(index)-bearing;
    const arrows=Math.ceil(gap/120);
    for(let k=0;k<arrows;k++) {
      const angle=bearing+gap*(k+.5)/arrows;
      const mark=(t:number,w:number)=>[point(angle,inner+lane/2+w,t,.034),point(angle,inner+lane/2-w,t,.034)];
      grid("Circulation arrow shaft",[mark(-1.35,.14),mark(.22,.14)],paint);
      grid("Circulation arrow head",[mark(.22,.69),mark(1.42,.012)],paint);
    }
    // Reserve the entire return and both ramp landings before placing trees.
    const gaps=Math.max(2,Math.floor(gap/45));
    for(let k=0;k<gaps-1;k++){
      const angle=bearing+gap*(k+1)/gaps;
      plant(angle,outer+7.2,garden!=="grove",8.2+k%2,0);
      const verge=makePieceObject(pieceById("plant-bed")!,"verge-"+objects.length,"Mixed verge",point(angle,outer+10),90+angle);
      verge.size=[Math.min(14,Math.max(6,(gap-60)*.45)),.57,12];
      objects.push(verge);
    }
    if(garden==="cove"){
      // Keep sight lines open at the crossing and leave a break for a path.
      for(const d of [7.5,23]){
        const row=makePieceObject(pieceById("plant-hedge-row")!,"hedge-"+objects.length,
          "Curb hedge",point(bearing,fork+d,-width-3.52),bearing+90);
        row.size=[.82,1.16,12.5];
        objects.push(row);
      }
    }
    for(const side of [-1,1]) for(const step of [6,19,32]){
      const d=fork+step, offset=width+5.4;
      plant(bearing+side*Math.atan2(offset,d)/rad,Math.hypot(d,offset),garden!=="grove",8+step%5,0);
    }
    function edge(side:number,i:number,t:number) {
      return curve(bearing,side,inner+i*lane,halfMedian+i*profile.laneWidth,t,0,-ringUnderlapM*t);
    }
    for(const side of [1,-1]) {
      function swept(i:number,shoulder=false) {
        const w=shoulder?width:halfMedian+i*profile.laneWidth;
        return [at(fork,side*w),...Array.from({length:13},(_,j)=>shoulder?
          curve(bearing,side,outer,width,j/12,0,-ringUnderlapM*j/12):edge(side,i,j/12))];
      }
      // The two shoulders converge at a common tangent. Stop one sample
      // short to avoid a zero-area triangle at the shared endpoint.
      const outside=swept(count,true), inside=swept(count);
      const shoulder=outside.slice(0,-1).map((p,i)=>[p,inside[i]]);
      grid("Approach shoulder",side>0?shoulder:shoulder.reverse(),asphalt,"apron");
      for(let i=0;i<count;i++) {
        const left=swept(i), rows=swept(i+1).map((p,j)=>[p,left[j]]);
        if(side<0) rows.reverse();
        grid((side>0?"Yield entry ":"Exit ")+(i+1),rows,asphalt,side>0?"yield":"one-way");
        if(i) for(const j of [0,4]) {
          grid("Approach lane dash",(side===1?[j+2,j]:[j,j+2]).map(k=>[-.022,.022].map(d=>{
            const p=edge(side,i+d,k/12);
            p[1]+=.024;
            return p;
          })),paint);
        }
      }
    }
    // Fill the space between diverging lanes underneath a split pedestrian refuge.
    const under=Array.from({length:13},(_,j)=>[1,-1].map(side=>{
      const p=edge(side,0,j/12);
      p[1]=-.025;
      return p;
    }));
    grid("Splitter paving",[[at(fork,halfMedian),at(fork,-halfMedian)],...under.slice(0,10)],asphalt,"apron");
    const stripe=(r:number,w:number,y:number)=>[at(r,w,y),at(r,-w,y)];
    grid("Crossing cut-through",[stripe(fork-1.5,halfMedian,.006),stripe(fork-4.5,halfMedian,.006)],"#c8b9a0");
    const nose=outer+.85;
    const start=2*(inner-halfMedian)*Math.cos(Math.PI/6);
    const splitterWidth=(d:number)=>inner-halfMedian-
      Math.sqrt((inner-2*halfMedian)**2-Math.max(0,start-d)**2);
    const rows=Array.from({length:9},(_,j)=>{
      const d=fork-4.5-(fork-4.5-nose)*j/8;
      const w=Math.max(.09,splitterWidth(d)-.07);
      return [at(d,w+.045),...stripe(d,w,.14),at(d,-w-.045)];
    });
    grid("Raised splitter island",rows,"#ddcdb5");
    const zebra=colliderBox("zebra-"+bearing,"lane-paint",at(fork-3,0,.012),[2*(width+1),.02,2.7],paint,yaw,false);
    zebra.name="Zebra crossing and tactile landings";
    zebra.parts=[];
    for(const side of [-1,1]) {
      const pad=(x:number,w:number,length:number,color:string)=>zebra.parts.push({
        shape:"box",position:[side*x/zebra.size[0],.5,0],size:[w/zebra.size[0],1,length/2.7],solid:false,color
      });
      for(let j=0;j<count*4;j++) pad(halfMedian+(j+.5)*profile.laneWidth/4,.44,2.65,paint);
      pad(width+.49,.66,2.32,"#e5a635");
      if(halfMedian>1) pad(halfMedian-.37,.56,2.32,"#e5a635");
    }
    objects.push(zebra);
    // Meter the straight approach upstream. A green releases the queue to
    // the separate yield line, never granting priority over the ring.
    if(count===3) {
      const meter=meterPieces[bearing%180===0?0:1];
      objects.push(makePieceObject(meter,"meter-"+bearing,meter.label,at(fork+2,halfMedian+travel+1),yaw));
      grid("Meter stop line",[fork+5.2,fork+4.8].map(r=>[at(r,halfMedian+travel,.04),at(r,halfMedian,.04)]),paint);
    }
    // Keep the detector perpendicular to all incoming lanes, downstream of
    // the crossing and before they fan out. Reserve clear space past the post.
    const line=fork-8;
    const sign=at(line,halfMedian+travel/2+circleYieldOffset(count));
    objects.push(makePieceObject(circleYieldSigns[count-1],"yield-"+bearing,"Yield to circulating traffic",sign,yaw));
    for(let i=0;i<count*3;i++) {
      const tooth=(d:number,t:number)=>at(line-t,halfMedian+((i+.5)/3+d)*profile.laneWidth,.025);
      grid("Yield pavement marking",[[tooth(.01,-.32),tooth(-.01,-.32)],
        [tooth(.11,.32),tooth(-.11,.32)]],paint);
    }
  }
  return objects;
}
