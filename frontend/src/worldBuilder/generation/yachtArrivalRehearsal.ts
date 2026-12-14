import type { LayoutObject, V3, WorldLayout } from "../document/layoutDocument.ts";
import { restaurantArrivalPaths, yachtClubLanding } from "./yachtClubLanding.ts";
import { yachtClubLandingLegacy } from "./yachtClubLandingLegacy.ts";
import { localBounds } from "../roads/layoutSnapping.ts";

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
};
export type YachtArrivalSite = {
  id: string; name: string; dock: LayoutObject; gate: LayoutObject;
  boats: [LayoutObject, LayoutObject]; visits: Visit[]; duration: number;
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

export function yachtArrivalSites(doc: WorldLayout | null | undefined): YachtArrivalSite[] {
  if (!doc) return [];
  const cached=validated.get(doc);
  if (cached) return cached;
  const docks=doc.objects.filter(o=>/^(?:land-\d+-)*club-guest-dock$/.test(o.id));
  const objects=docks.length ? new Map(doc.objects.map(o=>[o.id,o])) : new Map<string,LayoutObject>();
  const sites=docks.flatMap(dock=>identify(doc,objects,dock) ?? []);
  validated.set(doc,sites);
  return sites;
}

export function arrivalFirstGuestsAt(site:YachtArrivalSite) {
  return site.visits[0].unload+passengerInterval*2;
}

export function arrivalSampleAt(site:YachtArrivalSite, seconds:number) {
  const t=Math.min(site.duration,Math.max(0,Number.isFinite(seconds) ? seconds : 0));
  const boats=site.visits.map(visit=>{
    if (t>=visit.gone) return null;
    const pose=t<visit.castOff ? pointOn(visit.approach,(t-visit.start)*approachSpeed) : pointOn(visit.departure,(t-visit.castOff)*departureSpeed);
    return {...pose,yaw:pose.yaw+visit.artYaw};
  });
  const guests: {slot:number; position:V3; yaw:number; speed:number}[]=[];
  let landed=0;
  for (const visit of site.visits) for (let slot=0;slot<visit.count;slot++) {
    const walked=(t-visit.unload-passengerInterval*slot)*gangwaySpeed;
    if (walked < 0) continue;
    if (walked >= visit.walk.length) { landed++; continue; }
    guests.push({slot,...pointOn(visit.walk,walked),speed:gangwaySpeed});
  }
  const i=t<site.visits[1].start ? 0 : 1, v=site.visits[i], name=i===0 ? "Superyacht" : "Second yacht";
  const finished=t>=site.duration;
  const status=finished ? "Both yachts departed · "+landed+" guests ashore" :
    t<v.alongside ? name+" approaching" : t<v.unload ? name+" alongside" :
    t<v.castOff ? name+" unloading · "+landed+" ashore" : name+" departing";
  return {boats,guests,status,finished};
}
