import { footprint, partTransform, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { downtownPavement } from "../roads/threeCityStreet.ts";
import { roadProfile } from "../roads/roadProfiles.ts";
import { landSurvey, terrainFaces } from "./landSurvey.ts";
import { clearance, laidLot, local, type Site } from "./surfaceParking.ts";
import { clipFootprint } from "./terrainCuts.ts";
import { isWaterRegion } from "./waterRegions.ts";
import { footprintObstacle } from "./westRidgeApproach.ts";

const driveLength = 5, driveWidth = 6.4, lotDepth = 18;
const radians = Math.PI / 180;

function roadFrontage(road: LayoutObject) {
  const part = road.parts[0];
  if (!road.solid || part?.shape !== "box" || part.solid === false || road.terrain) return;
  const straight = roadProfile(road.piece);
  if (road.piece !== "excavated-road" && road.piece !== "coastal-road" &&
      road.piece !== "road" && !(straight?.family === "street" && road.piece.startsWith("section-"))) return;
  // A packed downtown pavement may contain an entire junction in a single object.
  // Elevated/freeway decks and tunnel floors have no public driveway frontage.
  if (/freeway|viaduct|motorway|tunnel|bridge/i.test(road.id + " " + road.name) ||
      downtownPavement(road)) return;
  const slab = partTransform(road, part);
  const alongX = Boolean(part.rise) || (road.piece === "coastal-road" && slab.size[0] > slab.size[2]);
  const width = slab.size[alongX ? 2 : 0], span = slab.size[alongX ? 0 : 2];
  const grade = (part.rise ?? 0) * road.size[1] / span;
  if (width < 4 || width > 27 || span < 12 || Math.abs(grade) > .035) return;
  // Some road pieces include a separately fitted curb, median or rail in the
  // same editable object. The road's first part alone carries the approach.
  const fixtures = road.parts.slice(1).filter(part => part.solid !== false).map(part => {
    const {position, size} = partTransform(road, part);
    return {...road, position, size};
  });
  return {fixtures, x:slab.position[0], y:slab.position[1] + slab.size[1]/2, z:slab.position[2],
    w:width, d:span, yaw:road.yaw + (alongX ? 90 : 0), grade};
}

function rectTest(rect: Site, margin = 0) {
  return footprintObstacle({position:[rect.x, rect.y, rect.z], size:[rect.w + margin*2, .1, rect.d + margin*2], yaw:rect.yaw});
}

function intersectsOutline(hit: ReturnType<typeof rectTest>, outline: [number, number][]) {
  return outline.some((point, i) => hit(point, outline[(i+1) % outline.length], 0));
}

// Clip the grass mesh to the two triangles that carry the vehicle. The largest
// ground protrusion occurs at a clipped vertex or at the driveway's diagonal.
function driveClearsGround(faces: V3[][], mouth: Site, top: number, crossRise: number) {
  const c = Math.cos(mouth.yaw*radians), s = Math.sin(mouth.yaw*radians);
  const diagonal = ([u,,v]: V3) => u/driveLength + v/driveWidth - .5;
  const protrudes = ([u,y,v]: V3) => {
    const t = u/driveLength;
    const highSide = (1-t)*(mouth.y + crossRise) + t*top;
    const level = highSide + 2*crossRise*Math.min(0, t + v/driveWidth - .5);
    return y > level + .015;
  };
  for (const face of faces) {
    const localFace = face.map(([x,y,z]): V3 => [c*(x-mouth.x)-s*(z-mouth.z), y, s*(x-mouth.x)+c*(z-mouth.z)]);
    const cut = clipFootprint(localFace,0,driveLength,-driveWidth/2,driveWidth/2);
    for (let i=0; i<cut.length; i++) {
      const a = cut[i], b = cut[(i+1)%cut.length];
      if (protrudes(a)) return false;
      const da = diagonal(a), db = diagonal(b);
      if (da*db < 0) {
        const t = da/(da-db);
        if (protrudes(a.map((v,j) => v+t*(b[j]-v)) as V3)) return false;
      }
    }
  }
  return true;
}

function lotKey(site: LayoutObject) {
  let key = site.id;
  if (key.length > 68) {
    const hash = [...key].reduce((state, char) => Math.imul(state, 31) + char.charCodeAt(0) | 0, 17);
    key = key.slice(0, 59) + "-" + (hash >>> 0).toString(36);
  }
  return key + "-shore-parking";
}

/** One complete public lot on a grass parcel. Its local +X aisle runs from the
 * driveway towards the park. Every bay is the normal individually editable,
 * reservable parking-bay marker. */
export function planWaterfrontParking(objects: LayoutObject[], site: LayoutObject, seed: number, spawns: V3[] = [],
    isNearShore?: (x: number, z: number, y: number) => boolean): LayoutObject[] {
  if (site.piece !== "terrain-grid" || !site.solid || site.terrain?.surface !== "grass" || site.terrain.trail) return [];
  const key = lotKey(site);
  if (objects.some(o => o.id.startsWith(key + "-"))) return [];
  const nearby = footprintObstacle(site);
  const others = objects.filter(o => o.id !== site.id && nearby([o.position[0], o.position[2]],
    [o.position[0], o.position[2]], Math.hypot(o.size[0], o.size[2])/2 + 8));
  const streets = others.flatMap(road => {
    const edge = roadFrontage(road);
    return edge ? [{road, edge}] : [];
  });
  if (!streets.length) return [];
  const ground = landSurvey([site]), outline = footprint(site);
  const faces = [...terrainFaces([site])];
  const terrain = others.filter(o => o.solid && o.terrain);
  const paving = landSurvey(terrain.filter(o => o.terrain?.trail || o.terrain?.surface === "firm" || o.terrain?.surface === "dirt"));
  const relief = landSurvey(terrain);
  const obstructions = [...others.filter(o => !o.terrain), ...streets.flatMap(({edge}) => edge.fixtures)];
  const obstacles = obstructions.map(o => ({
    item:o, outline:footprint(o), contains:footprintObstacle(o),
  }));

  // An extrema query includes partially covered rectangles. A supported centre
  // plus a perimeter that stays outside the rectangle also proves its full
  // footprint is on this contiguous grid, including at concave parcel edges.
  function support(rect: Site) {
    if (ground(rect.x, rect.z) === undefined || intersectsOutline(rectTest(rect, -.002), outline)) return;
    return ground.footprint(rect.x, rect.z, rect.w, rect.d, rect.yaw);
  }
  function blocked(rect: Site, road: LayoutObject, low: number) {
    if (spawns.some(([x,,z]) => clearance(rect, x, z) < 4)) return true;
    if (paving.footprint(rect.x, rect.z, rect.w + .4, rect.d + .4, rect.yaw)) return true;
    const cover = relief.footprint(rect.x, rect.z, rect.w, rect.d, rect.yaw);
    if (cover && cover.high > low + .03) return true;
    const hit = rectTest(rect, .35);
    return obstacles.some(({item, outline, contains}) => {
      if (item === road || (isWaterRegion(item) && item.position[1] + item.size[1] < low - .25)) return false;
      if (["harbor-seabed", "coastal-land", "coastal-land-bridge"].includes(item.piece) &&
          item.position[1] + item.size[1] <= low + .005) return false;
      // The polygon can also completely enclose the proposed rectangle.
      return contains([rect.x, rect.z], [rect.x, rect.z], 0) || intersectsOutline(hit, outline);
    });
  }
  const radius = Math.hypot(site.size[0], site.size[2])/2;
  for (let index = 0; index < streets.length; index++) {
    const {road, edge} = streets[(index + (seed >>> 0) % streets.length) % streets.length];
    const a = edge.yaw*radians, along = (site.position[0]-edge.x)*Math.sin(a) + (site.position[2]-edge.z)*Math.cos(a);
    // The driveway mouth must lie wholly on one actual road slab. Limit search
    // on long roads to the range adjacent to this parcel.
    const from = Math.max(-edge.d/2 + 5, along-radius), to = Math.min(edge.d/2 - 5, along+radius);
    if (to < from) continue;
    const steps = Math.min(96, Math.max(1, Math.ceil((to-from)/12)));
    const stations = Array.from({length:steps}, (_,i) => from + ((i+(seed >>> 0)%steps)%steps + .5) / steps * (to-from));
    stations.push(Math.max(from, Math.min(to, along)));
    for (const station of new Set(stations)) for (const side of [1,-1]) {
      const [x,z] = local(edge, side*edge.w/2, station);
      const mouth: Site = {x,z,y:edge.y + station*edge.grade,w:0,d:0,yaw:(edge.yaw + (side<0 ? 180 : 0)) % 360};
      // Reach the adjacent traffic lane. A curb set back inside the slab can
      // block entry even when the new driveway itself has plenty of space.
      const reach = Math.min(3, edge.w/3);
      const [tx,tz] = local(mouth, -reach/2, 0);
      const throat = {...mouth, x:tx, z:tz, w:reach, d:driveWidth};
      if (blocked(throat, road, mouth.y)) continue;
      const [dx,dz] = local(mouth, driveLength/2, 0);
      const drive = {...mouth, x:dx, z:dz, w:driveLength, d:driveWidth};
      const shoulder = support(drive);
      if (!shoulder || blocked(drive, road, shoulder.low)) continue;
      for (const width of [16, 13]) {
        const [x,z] = local(mouth, driveLength + width/2, 0);
        const lot = {...mouth,x,z,w:width,d:lotDepth};
        if (Math.max(Math.abs(x), Math.abs(z)) > 99975) continue;
        const floor = support(lot);
        if (!floor || floor.high-floor.low > .24 || (isNearShore && !isNearShore(x,z,floor.high)) ||
            blocked(lot, road, floor.low)) continue;
        lot.y = floor.high + .025;
        const crossRise = edge.grade*driveWidth/2*side;
        const lowEntry = mouth.y - Math.abs(crossRise), highEntry = mouth.y + Math.abs(crossRise);
        if (Math.max(Math.abs(lot.y-lowEntry),Math.abs(lot.y-highEntry)) > driveLength*.09 ||
            Math.max(highEntry, lot.y) - shoulder.low > .55) continue;
        if (!driveClearsGround(faces,mouth,lot.y,crossRise)) continue;
        const rows = [-1,1].map(across => [0, driveLength].map(u => {
          const [px,pz] = local(mouth,u,across*driveWidth/2);
          return [px,u===0 ? mouth.y + across*crossRise : lot.y,pz] as V3;
        }));
        const drivePiece = terrainPatch(key+"-drive","Visitor parking driveway",rows,"#62666a","terrain-grid","firm");
        return [drivePiece, ...laidLot(key,"Waterfront visitor parking",lot)];
      }
    }
  }
  return [];
}
