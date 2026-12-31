import type { LayoutObject, V3, WorldLayout } from "../document/layoutDocument.ts";
import { restaurantArrivalPaths, yachtClubLanding } from "./yachtClubLanding.ts";
import { yachtClubLandingLegacy } from "./yachtClubLandingLegacy.ts";
import { localBounds } from "../roads/layoutSnapping.ts";
import { authoredSurfaceHeight } from "./authoredSurfaceHeight.ts";
import { waterSurfaceAt } from "./waterRegions.ts";

const radians = Math.PI / 180;
const gangwaySpeed = 1.45, passengerInterval = 1.25, approachSpeed = 1.9, departureSpeed = 3.3;
const passengerCounts = [4, 3] as const;

const distance = (a: V3, b: V3) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);
// Scene centres are rounded by the document writer. Part coordinates are normalized
// to a hull up to 60 m long and therefore need a much tighter tolerance.
const near = (a: V3, b: V3) => distance(a, b) < .035;
const samePart = (a: V3, b: V3) => distance(a,b) < .0001;
const direction = (a: V3, b: V3) => Math.atan2(b[0]-a[0], b[2]-a[2]);
const angleBetween = (a: number, b: number) => Math.atan2(Math.sin(b-a), Math.cos(b-a));

function track(points: V3[]) {
  let length = 0;
  const ends = points.slice(1).map((point, i) => length += distance(points[i], point));
  return { points, ends, length };
}
type Track = ReturnType<typeof track>;
export type ArrivalPose = { position: V3; yaw: number };

function pointOn(path: Track, at: number): ArrivalPose {
  const distance = Math.max(0, Math.min(path.length, at));
  const i = path.ends.findIndex(end => end >= distance);
  const from = path.points[i], to = path.points[i+1], start = path.ends[i-1] ?? 0;
  const ratio = (distance-start)/(path.ends[i]-start || 1);
  const yaw = direction(from, to);
  // Blend the tangent at a corner so a long hull does not snap around its centre.
  const blend = Math.min(2, (path.ends[i]-start)/2);
  let heading = yaw;
  if (blend > 0 && i > 0 && distance < start+blend)
    heading += angleBetween(yaw, direction(path.points[i-1], from)) * .5*(1-(distance-start)/blend);
  if (blend > 0 && i+2 < path.points.length && distance > path.ends[i]-blend)
    heading += angleBetween(yaw, direction(to, path.points[i+2])) * .5*(1-(path.ends[i]-distance)/blend);
  return { position: from.map((v,k) => v+(to[k]-v)*ratio) as V3, yaw: heading };
}

type Visit = {
  approach: Track; walk: Track; departure: Track; count: number; artYaw: number;
  start: number; alongside: number; unload: number; castOff: number; gone: number;
  approachSpeed?: number; departureSpeed?: number; walkSpeed?: number; interval?: number;
};
export type YachtArrivalSite = {
  id: string; name: string; dock: LayoutObject; gate: LayoutObject;
  boats: [LayoutObject, LayoutObject]; visits: Visit[]; duration: number;
  /** 1 for a full-size landing, 1/8 for geographic reference worlds. */
  scale?: number;
};

const required = ["club-guest-dock", "club-guest-ramp-high", "club-guest-ramp-low",
  "club-guest-lip-high", "club-guest-lip-low", "club-dining-terrace", "club-restaurant",
  "club-basin-water", ...restaurantArrivalPaths.map(path => path.id)];
const references: Partial<Record<"pier-kit" | "legacy", Map<string, LayoutObject>>> = {};
const validated = new WeakMap<WorldLayout, YachtArrivalSite[]>();
function sameShape(item: LayoutObject, original: LayoutObject) {
  return item.piece === original.piece && item.solid === original.solid && near(item.size, original.size)
    && item.parts.length === original.parts.length && item.parts.every((p,i) => {
      const q=original.parts[i];
      return p.shape===q.shape && p.rise===q.rise && p.solid===q.solid && samePart(p.position,q.position) && samePart(p.size,q.size);
    }) && JSON.stringify(item.terrain) === JSON.stringify(original.terrain)
    && item.model?.asset === original.model?.asset
    && (!item.model || (["floor","walls","roof","details"] as const).every(role=>
      item.model!.visible[role] === original.model!.visible[role]))
    && (!item.model || (["floor","walls","roof"] as const).every(role=>
      item.model!.collision[role] === original.model!.collision[role]));
}

// Occupied volume of a moving hull or a walking guest in the horizontal plane.
type Volume = { p: V3; yaw: number; x: number; z: number; h: number };
function touches(a: Volume, b: Volume) {
  if (a.p[1]+a.h <= b.p[1] || b.p[1]+b.h <= a.p[1]) return false;
  const dx = b.p[0]-a.p[0], dz = b.p[2]-a.p[2];
  if (Math.hypot(dx,dz) > Math.hypot(a.x,a.z)+Math.hypot(b.x,b.z)) return false;
  for (const axis of [a.yaw, a.yaw+Math.PI/2, b.yaw, b.yaw+Math.PI/2]) {
    const extent = (box:Volume) => Math.abs(Math.sin(axis-box.yaw))*box.x + Math.abs(Math.cos(axis-box.yaw))*box.z;
    if (Math.abs(dx*Math.sin(axis)+dz*Math.cos(axis)) >= extent(a)+extent(b)) return false;
  }
  return true;
}

function keptClear(doc: WorldLayout, prefix:string, visits: Visit[], boats: LayoutObject[], reference:Map<string,LayoutObject>,
  matches: (item: LayoutObject, original: LayoutObject) => boolean) {
  // Only additions or edits can obstruct a commissioned route. Source decorations
  // may vary with the seed, so check their present position in the same way.
  const obstacles: Volume[] = [];
  for (const item of doc.objects) {
    if (!item.solid) continue;
    const orig = item.id.startsWith(prefix) && reference.get(item.id.slice(prefix.length));
    if (orig && matches(item, orig)) continue;
    const bounds=localBounds(item), yaw=item.yaw*radians;
    const x=(bounds.min[0]+bounds.max[0])/2, z=(bounds.min[2]+bounds.max[2])/2;
    obstacles.push({p:[item.position[0]+Math.cos(yaw)*x+Math.sin(yaw)*z,
      item.position[1]+bounds.min[1],item.position[2]-Math.sin(yaw)*x+Math.cos(yaw)*z], yaw,
      x:(bounds.max[0]-bounds.min[0])/2, z:(bounds.max[2]-bounds.min[2])/2, h:bounds.max[1]-bounds.min[1]});
  }
  if (!obstacles.length) return true;
  for (const [i,visit] of visits.entries()) {
    const hull=boats[i], nearRoute = (p: ArrivalPose, person: boolean) => {
      const box: Volume = person
        ? {p: [p.position[0],p.position[1]+.12,p.position[2]], yaw:p.yaw, x:.32, z:.32, h:1.63}
        : {p:p.position,yaw:p.yaw, x:hull.size[0]/2, z:hull.size[2]/2, h:hull.size[1]};
      return obstacles.some(o => touches(box,o));
    };
    for (const path of [visit.approach, visit.departure, visit.walk]) {
      const person = path===visit.walk, steps = Math.ceil(path.length/(person ? .5 : 1.5));
      for (let j=0;j<=steps;j++) if (nearRoute(pointOn(path,path.length*j/steps), person)) return false;
    }
  }
  return true;
}

function identify(doc:WorldLayout, objects:Map<string,LayoutObject>, dock:LayoutObject): YachtArrivalSite | undefined {
  const prefix = dock.id.slice(0,-"club-guest-dock".length);
  const revision = dock.model?.asset === "lsp-marina-guest-quay" ? "pier-kit" : "legacy";
  const reference = references[revision] ??= new Map((revision === "pier-kit"
    ? yachtClubLanding(17) : yachtClubLandingLegacy(17)).objects.map(o=>[o.id,o]));
  const anchor = reference.get("club-guest-dock")!;
  const yaw = (dock.yaw-anchor.yaw)*radians, c=Math.cos(yaw), s=Math.sin(yaw);
  const place = (p:V3): V3 => {
    const x=p[0]-anchor.position[0], z=p[2]-anchor.position[2];
    return [dock.position[0]+c*x+s*z,dock.position[1]+p[1]-anchor.position[1],dock.position[2]-s*x+c*z];
  };
  const matches = (item:LayoutObject, original:LayoutObject) => near(item.position,place(original.position))
    && Math.abs(angleBetween(item.yaw*radians,original.yaw*radians+yaw)) < .0005 && sameShape(item, original);
  for (const id of required) {
    const actual=objects.get(prefix+id);
    if (!actual || !matches(actual,reference.get(id)!)) return;
  }
  const boats = restaurantArrivalPaths.map(p => objects.get(prefix+p.id)!) as YachtArrivalSite["boats"];
  let nextApproach = 0;
  const visits = restaurantArrivalPaths.map((route, i) => {
    const approach = track([place(route.start),place(route.berth)]);
    const walk=track(route.passengers.map(place)), departure=track(route.departure.map(place));
    const start=nextApproach, alongside=start+approach.length/approachSpeed;
    const count=passengerCounts[i], unload=alongside+1.5;
    const castOff=unload+(count-1)*passengerInterval+walk.length/gangwaySpeed+1;
    // Release the next vessel after the departing stern has cleared the entire berth.
    nextApproach=castOff+(boats[i].size[2]+4)/departureSpeed;
    return {approach,walk,departure,count,start,alongside,unload,castOff,
      gone:castOff+departure.length/departureSpeed, artYaw:boats[i].yaw*radians-direction(approach.points[0],approach.points[1])};
  });
  if (!keptClear(doc,prefix,visits,boats,reference,matches)) return;
  const outer = doc.groups?.find(g=>g.id===prefix.slice(0,-1));
  return {id:dock.id,name:outer?.name || (prefix ? dock.name+" ("+prefix.slice(0,-1)+")" : doc.title),
    dock,gate:objects.get(prefix+"club-guest-ramp-high")!,boats,visits,duration:visits[1].gone};
}


/** A compact geographic club uses a separate measured recipe and cannot be
 * validated as a translated full-size restaurant landing. */
function identifyRegional(doc:WorldLayout, objects:Map<string,LayoutObject>,
  group:NonNullable<WorldLayout["groups"]>[number]):YachtArrivalSite | undefined {
  if(group.kind!=="district" || !/^geo-yacht-[\w-]+$/.test(group.id)) return;
  const prefix=group.id+"-", owned=new Set(group.objectIds);
  const get=(key:string) => {
    const id=prefix+key;
    return owned.has(id) ? objects.get(id) : undefined;
  };
  const dock=get("guest-dock"),gangway=get("gangway"),terrace=get("terrace"),cafe=get("cafe");
  const high=get("boat-ramp-high"),low=get("boat-ramp-low");
  const boat1=get("guest-yacht"),boat2=get("waiting-yacht");
  const member0=get("member-walk-0"),member1=get("member-walk-1");
  if(!dock || !gangway || !terrace || !cafe || !high || !low ||
     !boat1 || !boat2 || !member0 || !member1) return;
  if(dock.piece!=="pier" || terrace.piece!=="pier" ||
     gangway.piece!=="terrain-grid" || high.piece!=="terrain-grid" || low.piece!=="terrain-grid" ||
     cafe.model?.asset!=="commercial-cafe-01-3x2" ||
     boat1.piece!=="stage-marina-stepped-glass-superyacht" || boat2.piece!=="stage-yacht") return;
  if(![gangway,high,low].every(o=>o.terrain?.columns===2 && o.terrain.points.length===4)) return;
  const heading=dock.yaw*radians,c=Math.cos(heading),s=Math.sin(heading);
  const at=(u:number,v:number,y:number):V3=>[
    dock.position[0]+c*u+s*(v-8),y,dock.position[2]-s*u+c*(v-8)
  ];
  const aligned=(o:LayoutObject,u:number,v:number,tolerance=.11) =>
    Math.hypot(o.position[0]-at(u,v,0)[0],o.position[2]-at(u,v,0)[2])<tolerance;
  if(!aligned(terrace,0,-2) || !aligned(boat1,0,11) || !aligned(boat2,0,33) ||
     !aligned(member0,-10.5,16) || !aligned(member1,10.5,16) ||
     !aligned(high,-.45,9.575) || !aligned(low,.45,9.575) ||
     !aligned(gangway,0,3.15)) return;
  if(Math.abs(dock.size[0]-12)>.05 || Math.abs(dock.size[2]-1.6)>.05) return;
  const dockTop=dock.position[1]+dock.size[1],terraceTop=terrace.position[1]+terrace.size[1];
  const boats=[boat1,boat2] as [LayoutObject,LayoutObject];
  const boatDeck=(boat:LayoutObject)=>{
    const hull=boat.parts[0];
    return hull ? boat.position[1]+(hull.position[1]+hull.size[1]/2)*boat.size[1] : NaN;
  };
  const heights=boats.map(boatDeck);
  if(heights.some(h=>!Number.isFinite(h)||Math.abs(h-dockTop)>1.15)) return;
  for(const [i,ramp] of [high,low].entries()) {
    const ys=ramp.terrain!.points.map(p=>ramp.position[1]+p[1]*ramp.size[1]);
    if(Math.abs(Math.min(...ys)-Math.min(dockTop,heights[i]))>.06 ||
       Math.abs(Math.max(...ys)-Math.max(dockTop,heights[i]))>.06) return;
  }
  const speed={approach:approachSpeed*.125,departure:departureSpeed*.125,
    walk:gangwaySpeed*.125,interval:passengerInterval};
  let nextStart=0;
  const visits:Visit[]=boats.map((boat,i)=>{
    const berth=at(0,11,boat.position[1]);
    const approach=track([at(0,i===0?21:33,boat.position[1]),berth]);
    const u=i===0?-.45:.45;
    const walk=track([
      at(u,10.35,heights[i]),at(u,8.8,dockTop),at(u,7.3,dockTop),
      at(u,-1,terraceTop),at(u,-4,terraceTop),at(u,-7,terraceTop)
    ]);
    const departure=track([berth,at(0,i===0?25:45,boat.position[1])]);
    const start=nextStart, alongside=start+approach.length/speed.approach;
    const count=passengerCounts[i], unload=alongside+1.5;
    const castOff=unload+(count-1)*speed.interval+walk.length/speed.walk+1;
    const gone=castOff+departure.length/speed.departure;
    // A waiting visitor cannot advance until the previous boat has left.
    nextStart=gone+1;
    return {approach,walk,departure,count,start,alongside,unload,castOff,gone,
      artYaw:boat.yaw*radians-direction(approach.points[0],approach.points[1]),
      approachSpeed:speed.approach,departureSpeed:speed.departure,walkSpeed:speed.walk,
      interval:speed.interval};
  });
  // Check the *entire* moving hull route. A moored boat may clear the
  // surveyed bed while its departure would strike a shallow shelf or leave
  // the authored navigable water. Reject that rehearsal rather than animate
  // a yacht driving over land or through an uncovered part of the coast.
  const water=doc.objects.filter(o=>o.piece==="coastal-water-visual" || o.piece==="excavated-water");
  const bed=doc.objects.filter(o=>o.terrain && o.solid);
  for(const [i,visit] of visits.entries()) {
    const boat=boats[i];
    const datum=waterSurfaceAt(water,boat.position[0],boat.position[2]);
    if(datum===null) return;
    for(const path of [visit.approach,visit.departure]) {
      const steps=Math.max(1,Math.ceil(path.length));
      for(let j=0;j<=steps;j++) {
        const p=pointOn(path,path.length*j/steps).position;
        const sea=waterSurfaceAt(water,p[0],p[2]);
        const floor=authoredSurfaceHeight(bed,p[0],p[2]);
        if(sea===null || Math.abs(sea-datum)>.3 ||
           floor===undefined || floor>boat.position[1]-.08) return;
      }
    }
  }
  // Obstacles added outside the club can block a rehearsal. In-district docks,
  // ramps and furnishings have already passed fixed-route validation above.
  const nearby=doc.objects.filter(o=>o.solid && !owned.has(o.id) && !o.terrain &&
    Math.hypot(o.position[0]-dock.position[0],o.position[2]-dock.position[2])<70);
  const obstacles:Volume[]=nearby.map(o=>({p:o.position,yaw:o.yaw*radians,
    x:o.size[0]/2,z:o.size[2]/2,h:o.size[1]}));
  for(const [i,visit] of visits.entries()) {
    for(const path of [visit.approach,visit.departure,visit.walk]) {
      const human=path===visit.walk;
      const steps=Math.max(1,Math.ceil(path.length/(human?.15:1)));
      for(let j=0;j<=steps;j++) {
        const pose=pointOn(path,path.length*j/steps);
        const volume:Volume=human
          ? {p:pose.position,yaw:pose.yaw,x:.045,z:.045,h:.23}
          : {p:pose.position,yaw:pose.yaw,x:boats[i].size[0]/2,z:boats[i].size[2]/2,h:boats[i].size[1]};
        if(obstacles.some(obstacle=>touches(volume,obstacle))) return;
      }
    }
  }
  return {id:dock.id,name:group.name,dock,gate:high,boats,visits,
    duration:visits[1].gone,scale:.125};
}

export function yachtArrivalSites(doc: WorldLayout | null | undefined): YachtArrivalSite[] {
  if (!doc) return [];
  const cached=validated.get(doc);
  if (cached) return cached;
  const docks=doc.objects.filter(o=>/^(?:land-\d+-)*club-guest-dock$/.test(o.id));
  const hasRegional=doc.groups?.some(group=>group.kind==="district" && /^geo-yacht-[\w-]+$/.test(group.id));
  const objects=docks.length || hasRegional ? new Map(doc.objects.map(o=>[o.id,o])) : new Map<string,LayoutObject>();
  const sites=[...docks.flatMap(dock=>identify(doc,objects,dock) ?? []),
    ...(hasRegional ? (doc.groups??[]).flatMap(group=>identifyRegional(doc,objects,group) ?? []) : [])];
  validated.set(doc,sites);
  return sites;
}

export function arrivalFirstGuestsAt(site:YachtArrivalSite) {
  return site.visits[0].unload+(site.visits[0].interval??passengerInterval)*2;
}

export function arrivalSampleAt(site:YachtArrivalSite, seconds:number) {
  const t=Math.min(site.duration,Math.max(0,Number.isFinite(seconds) ? seconds : 0));
  const boats=site.visits.map(visit=>{
    if (t>=visit.gone) return null;
    const pose=t<visit.castOff ? pointOn(visit.approach,(t-visit.start)*(visit.approachSpeed??approachSpeed)) : pointOn(visit.departure,(t-visit.castOff)*(visit.departureSpeed??departureSpeed));
    return {...pose,yaw:pose.yaw+visit.artYaw};
  });
  const guests: {slot:number; position:V3; yaw:number; speed:number}[]=[];
  let landed=0;
  for (const visit of site.visits) for (let slot=0;slot<visit.count;slot++) {
    const walked=(t-visit.unload-(visit.interval??passengerInterval)*slot)*(visit.walkSpeed??gangwaySpeed);
    if (walked < 0) continue;
    if (walked >= visit.walk.length) { landed++; continue; }
    guests.push({slot,...pointOn(visit.walk,walked),speed:visit.walkSpeed??gangwaySpeed});
  }
  const i=t<site.visits[1].start ? 0 : 1, v=site.visits[i], name=i===0 ? "Superyacht" : "Second yacht";
  const finished=t>=site.duration;
  const status=finished ? "Both yachts departed · "+landed+" guests ashore" :
    t<v.alongside ? name+" approaching" : t<v.unload ? name+" alongside" :
    t<v.castOff ? name+" unloading · "+landed+" ashore" : name+" departing";
  return {boats,guests,status,finished};
}
