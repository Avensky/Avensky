import { accessHeadroom, overlaps, projectsPastFootprint, sidewalk, type Site } from "./urbanFootprint.ts";
import { localBounds } from "../roads/layoutSnapping.ts";
import { degrees, makePieceObject, partTransform, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { clipFootprint } from "./terrainCuts.ts";
import { terrainIndices, terrainPatch } from "../document/terrainGrid.ts";
import { profilePoint, roadProfile } from "../roads/roadProfiles.ts";
import { colliderBox } from "./excavation.ts";
import { laidLot } from "./surfaceParking.ts";

const track = 1.8, walk = sidewalk.width, lotWidth = 16, lotDepth = 18, alley = 6.4;
const placedStreetId = /^(scene-street-access-(?:2|4|6)-\d+)-1$/;
const placedAccessMemberId = /^(scene-street-access-(?:2|4|6)-\d+)-(\d+)$/;

export type StreetAccessConnection = {
  id: string;
  kind: "street" | "driveway" | "service-alley";
  position: V3;
  yaw: number;
  width: number;
};

export type StreetAccessSelection = {
  groupId: string;
  memberIds: string[];
  connections: StreetAccessConnection[];
  driveway: StreetAccessConnection | undefined;
  selectedConnection: StreetAccessConnection;
};

export class AmbiguousStreetAccessError extends Error {}

export const streetAccessKits = [2, 4, 6].map(lanes => ({
  id: "street-access-" + lanes,
  name: lanes === 2 ? "Local street · 2 lanes" : "Arterial · " + lanes + " lanes",
  lanes,
  use: "Snap either end to a matching street. Set Y at pavement height. The lot and rear alley sit on local +X. Rotate 180° to switch sides." +
    (lanes > 2 ? " Enter from the near carriageway only." : ""),
}));

/** Keep both endpoints on the shared road profile. The driveway crosses the
 * cycle track and the lowered walk at grade, without adding AI through lanes. */
export function streetAccess(lanes: number): LayoutObject[] {
  const profile = roadProfile("section-street-" + lanes)!;
  const edge = profile.width / 2, span = profile.piece.size[2];
  const lotStart = edge + track + walk;
  const objects = [makePieceObject(profile.piece, "street", profile.piece.label, [0, -profile.pavement, 0], 0)];
  for (const side of [-1, 1]) {
    const cycle = colliderBox("cycle-" + side, "garage-apron", [side * (edge + walk + track / 2), -.2, 0],
      [track, .2, span], "#338673");
    cycle.name = "Bike track";
    objects.push(cycle);

    // The lot's central aisle is 6.4 m clear. Lower the entire opening
    // and give pedestrians a two-metre transition at each end.
    const half = span / 2, mouth = alley / 2;
    const heights = side < 0 ? [[-half, sidewalk.height], [half, sidewalk.height]] :
      [[-half, sidewalk.height], [-mouth - 2, sidewalk.height], [-mouth, 0], [mouth, 0], [mouth + 2, sidewalk.height], [half, sidewalk.height]];
    // Match the roundabout walk at the street socket. Keep the track
    // outboard so it never ends against a raised pedestrian curb.
    const left = side < 0 ? -edge - walk : edge;
    const rows = heights.map(([z, y]): V3[] => [
      [left, 0, z], [left + sidewalk.bevel, y, z], [left + walk - sidewalk.bevel, y, z], [left + walk, 0, z],
    ]);
    objects.push(terrainPatch("walk-" + side, side > 0 ? "Sidewalk · lowered entrance" : "Sidewalk",
      rows, "#cec9ba", "terrain-grid", "firm"));
  }
  objects.push(...laidLot("access", "Visitor parking", {
    x: lotStart + lotWidth / 2, z: 0, w: lotWidth, d: lotDepth, yaw: 0, y: 0,
  }));
  const rear = colliderBox("alley", "garage-apron", [lotStart + lotWidth + alley / 2, -.22, 0],
    [alley, .22, span], "#505458");
  rear.name = "Service alley";
  objects.push(rear);
  return objects;
}

/** Recover stable, world-space connection points from one saved street-access
 * group. IDs are derived from saved member IDs, so save/reopen and sector
 * packaging do not need a second copy of the geometry. This describes road,
 * driveway and alley handoffs only; it does not claim that a garage building
 * or runtime destination exists. */
export function streetAccessConnections(members: readonly LayoutObject[]): StreetAccessConnection[] {
  const streets = members.filter(item => item.piece.startsWith("section-street-"));
  if (streets.length !== 1) throw Error("Choose one complete saved street-access group.");
  const street = streets[0], profile = roadProfile(street.piece);
  const groupId = street.id.match(/^(.*)-\d+$/)?.[1];
  if (!profile || !groupId) throw Error("Choose one complete saved street-access group.");

  // Original street-access placements persist the street in slot 1 and rear
  // alley in slot 15. User-editable labels can coincide with the parking aisle.
  // Generic scene copies have no kit prefix and keep their prior lookup.
  const kitStreet = placedStreetId.test(street.id);
  const alleys = members.filter(item => item.piece === "garage-apron" &&
    (kitStreet ? item.id === groupId + "-15" : item.name === "Service alley"));
  if (alleys.length !== 1 || alleys[0].id.match(/^(.*)-\d+$/)?.[1] !== groupId) {
    throw Error("Choose one complete saved street-access group.");
  }
  const rear = alleys[0];
  const roadEnd = profile.piece.size[2] / 2;
  const roadWidth = profile.width * street.size[0] / profile.piece.size[0];
  const pavementPoint = (x: number, z: number) =>
    profilePoint(street, profile, [x, profile.pavement, z]);

  const b = rear.yaw * Math.PI / 180, bc = Math.cos(b), bs = Math.sin(b);
  const alleyPoint = (z: number): V3 => [
    rear.position[0] + bs*z,
    rear.position[1] + rear.size[1],
    rear.position[2] + bc*z,
  ];
  const alleyEnd = rear.size[2] / 2;
  const connections: StreetAccessConnection[] = [
    { id: street.id + ":road:start", kind: "street", position: pavementPoint(0, -roadEnd),
      yaw: degrees(street.yaw + 180), width: roadWidth },
    { id: street.id + ":road:end", kind: "street", position: pavementPoint(0, roadEnd),
      yaw: degrees(street.yaw), width: roadWidth },
    { id: street.id + ":driveway", kind: "driveway", position: pavementPoint(profile.width / 2, 0),
      yaw: degrees(street.yaw + 90), width: alley },
    { id: rear.id + ":alley:start", kind: "service-alley", position: alleyPoint(-alleyEnd),
      yaw: degrees(rear.yaw + 180), width: rear.size[0] },
    { id: rear.id + ":alley:end", kind: "service-alley", position: alleyPoint(alleyEnd),
      yaw: degrees(rear.yaw), width: rear.size[0] },
  ];
  const hasCollision = (item: LayoutObject) => item.solid && item.parts.some(part => part.solid !== false);
  // The standard access profiles have one centered, full-footprint pavement
  // slab. A raised median can remain solid after the slab loses collision.
  const streetSupported = street.piece === "section-street-" + profile.lanes
    ? street.solid && street.parts.some(part => part.solid !== false && part.shape === "box" &&
      part.size[0] >= 1 + 2 * Math.abs(part.position[0]) &&
      part.size[2] >= 1 + 2 * Math.abs(part.position[2]) &&
      Math.abs(part.position[1] + part.size[1] / 2 - profile.pavement / profile.piece.size[1]) * street.size[1] <= 1e-6)
    : hasCollision(street);
  const drivewaySupported = !kitStreet || members.some(item =>
    item.id === groupId + "-6" && item.piece === "garage-apron" && hasCollision(item));
  const alleySupported = hasCollision(rear);
  return connections.filter(connection => connection.kind === "service-alley"
    ? alleySupported
    : streetSupported && (connection.kind !== "driveway" || drivewaySupported));
}

/** Resolve every stable road, driveway and service-alley handoff owned by a
 * selected member of a saved access kit. Selecting the through street or
 * parking aisle keeps `driveway` as the primary Connect/Review socket. Selecting
 * the rear service alley focuses its first saved end while `connections`
 * supplies the complete boundary handoff.
 *
 * Selection is intentionally derived from the saved placement group rather
 * than proximity or object order. Reopening, sector packaging and rotated
 * placements therefore recover the same global member and connection IDs.
 * Incomplete, ungrouped or unrelated members do not invent an entrance. */
export function selectedStreetAccess(
  layout: Pick<WorldLayout, "groups" | "objects">,
  selectedId: string,
): StreetAccessSelection | undefined {
  const selected = layout.objects.find(item => item.id === selectedId);
  const member = selected && placedAccessMemberId.exec(selected.id);
  if (!selected || !member) return undefined;
  const [, placement, slot] = member;
  const isStreet = slot === "1" && selected.piece.startsWith("section-street-");
  const isParkingAisle = slot === "6" && selected.piece === "garage-apron";
  const isServiceAlley = slot === "15" && selected.piece === "garage-apron";
  if (!isStreet && !isParkingAisle && !isServiceAlley) return undefined;
  const matches: StreetAccessSelection[] = [];
  for (const group of layout.groups ?? []) {
    if (!group.objectIds.includes(selectedId)) continue;
    // At building depth, several placements share one geographic owner.
    const ownedIds = group.objectIds.filter(id => placedAccessMemberId.exec(id)?.[1] === placement);
    const memberIds = new Set(ownedIds);
    const members = layout.objects.filter(item => memberIds.has(item.id));
    try {
      const connections = streetAccessConnections(members);
      const driveway = connections.find(connection => connection.kind === "driveway");
      const selectedConnection = isServiceAlley
        ? connections.find(connection => connection.id === selected.id + ":alley:start")
        : driveway;
      if (selectedConnection) matches.push({
        groupId: group.id, memberIds: [...ownedIds], connections, driveway, selectedConnection,
      });
    } catch { /* A parent or edited group is not a complete street-access placement. */ }
  }
  if (matches.length > 1) throw new AmbiguousStreetAccessError("Selected street belongs to multiple complete street-access groups.");
  return matches[0];
}

// A ramp can pass above the driveway even when its low end is at street
// height. Clip the actual collision triangles in the zone's local frame.
function pavementMesh(item: LayoutObject) {
  const grid = item.terrain!;
  const a = item.yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const [w,h,d] = item.size, [x,y,z] = item.position;
  const points = grid.points.map(([px,py,pz]): V3 =>
    [x+c*px*w+s*pz*d,y+py*h,z-s*px*w+c*pz*d]);
  return {points, indices: terrainIndices(grid)};
}

function pavementBlocks(mesh: ReturnType<typeof pavementMesh>, zone: AccessZone, floor: number, ceiling: number, grade = 0) {
  const {points,indices}=mesh;
  // Leave shared edges open despite rounding of normalized grid vertices.
  const halfW = zone.w/2 - .0001, halfD = zone.d/2 - .0001;
  for (let i = 0; i < indices.length; i += 3) {
    const face = [points[indices[i]], points[indices[i+1]], points[indices[i+2]]];
    const cut = zone.polygon
      ? clipToPolygon(face,zone.polygon)
      : clipFootprint(face.map(([px,py,pz])=>{
        const dx=px-zone.x,dz=pz-zone.z;
        const along=zone.u*dx+zone.v*dz;
        return [along,py-grade*along,zone.u*dz-zone.v*dx] as V3;
      }), -halfW, halfW, -halfD, halfD);
    if (cut.some(p => p[1] > floor) && cut.some(p => p[1] < ceiling)) return true;
  }
  return false;
}

// Both surfaces are piecewise planar. On their clipped intersection the
// smallest vertical gap occurs at a vertex, including new edge crossings.
function meshBlocksWalk(overhead: ReturnType<typeof pavementMesh>, walkMesh: ReturnType<typeof pavementMesh>, ceiling: number) {
  const faces = [];
  for (let j = 0; j < walkMesh.indices.length; j += 3) {
    const [a, b, c] = walkMesh.indices.slice(j, j+3).map(index => walkMesh.points[index]);
    const bx = b[0]-a[0], bz = b[2]-a[2], cx = c[0]-a[0], cz = c[2]-a[2];
    const det = bx*cz-bz*cx;
    if (Math.abs(det) < 1e-10) continue;
    const polygon: PlanPoint[] = [[a[0],a[2]], [b[0],b[2]], [c[0],c[2]]];
    faces.push({a, polygon, bounds: planBounds(polygon),
      gradeX: ((b[1]-a[1])*cz-(c[1]-a[1])*bz)/det,
      gradeZ: (bx*(c[1]-a[1])-cx*(b[1]-a[1]))/det});
  }
  for (let i = 0; i < overhead.indices.length; i += 3) {
    const face = overhead.indices.slice(i, i+3).map(index => overhead.points[index]);
    if (face.every(p => p[1] < ceiling) || face.every(p => p[1] >= ceiling+sidewalk.height)) continue;
    const bounds = planBounds(face.map(([x,,z]) => [x,z]));
    for (const walk of faces) {
      if (!overlaps(walk.bounds,bounds)) continue;
      // Normalized saved vertices can round across a shared socket edge.
      const cut = clipToPolygon(face,walk.polygon,.00001);
      if (!cut.some(p => p[1] >= ceiling)) continue;
      const [wx,wy,wz] = walk.a;
      if (cut.some(([x,y,z]) => y-wy-(x-wx)*walk.gradeX-(z-wz)*walk.gradeZ < accessHeadroom-1e-6)) return true;
    }
  }
  return false;
}

function clipToPolygon(face: V3[], boundary: PlanPoint[], inset = 0) {
  const area=boundary.reduce((sum,p,i)=>sum+p[0]*boundary[(i+1)%boundary.length][1]-p[1]*boundary[(i+1)%boundary.length][0],0);
  const sign=Math.sign(area);
  if (!sign) return [];
  let result=face;
  for(let i=0;i<boundary.length && result.length;i++) {
    const a=boundary[i],b=boundary[(i+1)%boundary.length];
    const dx=b[0]-a[0], dz=b[1]-a[1], margin=inset*Math.hypot(dx,dz);
    const side=(p:V3)=>sign*(dx*(p[2]-a[1])-dz*(p[0]-a[0]))-margin;
    const next:V3[]=[];
    for(let j=0;j<result.length;j++) {
      const p=result[j],q=result[(j+1)%result.length],dp=side(p),dq=side(q);
      if(dp>=-1e-9) next.push(p);
      if((dp<0)!==(dq<0)) {
        const t=dp/(dp-dq);
        next.push(p.map((value,axis)=>value+t*(q[axis]-value)) as V3);
      }
    }
    result=next;
  }
  return result;
}

type PlanPoint = [number, number];
type AccessZone = Site & { name: string; polygon?: PlanPoint[]; bikeJoin?: boolean };

function rectangle(site: Site): PlanPoint[] {
  const x = site.u * site.w / 2, z = site.v * site.w / 2;
  const px = -site.v * site.d / 2, pz = site.u * site.d / 2;
  return [[site.x-x-px,site.z-z-pz],[site.x+x-px,site.z+z-pz],
    [site.x+x+px,site.z+z+pz],[site.x-x+px,site.z-z+pz]];
}

function polygonOverlaps(a: readonly PlanPoint[], b: readonly PlanPoint[]) {
  const separated = (polygon: readonly PlanPoint[], other: readonly PlanPoint[]) => {
    for (let i = 0; i < polygon.length; i++) {
      const p = polygon[i], q = polygon[(i+1)%polygon.length];
      const x = q[1]-p[1], z = p[0]-q[0];
      let oneMin=Infinity,oneMax=-Infinity,twoMin=Infinity,twoMax=-Infinity;
      for(const v of polygon) {
        const projection=v[0]*x+v[1]*z;
        oneMin=Math.min(oneMin,projection);
        oneMax=Math.max(oneMax,projection);
      }
      for(const v of other) {
        const projection=v[0]*x+v[1]*z;
        twoMin=Math.min(twoMin,projection);
        twoMax=Math.max(twoMax,projection);
      }
      if(oneMax<=twoMin+1e-6 || twoMax<=oneMin+1e-6) return true;
    }
    return false;
  };
  return !separated(a,b) && !separated(b,a);
}

function zoneOverlaps(zone: AccessZone, site: Site) {
  return overlaps(zone,site) && (!zone.polygon || polygonOverlaps(zone.polygon,rectangle(site)));
}

function planBounds(points: PlanPoint[]): Site {
  const xs=points.map(p=>p[0]), zs=points.map(p=>p[1]);
  const minX=Math.min(...xs), maxX=Math.max(...xs), minZ=Math.min(...zs), maxZ=Math.max(...zs);
  return {x:(minX+maxX)/2,z:(minZ+maxZ)/2,u:1,v:0,w:maxX-minX,d:maxZ-minZ};
}

function polygonZone(name: string, polygon: PlanPoint[]): AccessZone {
  return {...planBounds(polygon),name,polygon};
}

function worldPoint(item: LayoutObject, point: V3): V3 {
  const a=item.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  const [x,y,z]=point.map((value,axis)=>value*item.size[axis]) as V3;
  return [item.position[0]+c*x+s*z,item.position[1]+y,item.position[2]-s*x+c*z];
}

function curvedStripZones(item: LayoutObject, name: string) {
  const {columns,points}=item.terrain!;
  const expectedColumns = item.name === "Curved outer sidewalk" ? 3 : 2;
  if (columns !== expectedColumns || points.length < 2 * columns) throw Error("Invalid roundabout strip grid");
  const world=points.map(point=>worldPoint(item,point));
  const zones:AccessZone[]=[];
  const last=points.length/columns-2;
  const outerEdge = columns - 1;
  for(let row=0;row<=last;row++) {
    const a=row*columns,b=a+columns;
    const zone=polygonZone(name,[
      [world[a][0],world[a][2]],[world[b][0],world[b][2]],
      [world[b+outerEdge][0],world[b+outerEdge][2]],[world[a+outerEdge][0],world[a+outerEdge][2]],
    ]);
    // The first and last quads meet a street socket. Its existing cycle
    // track may touch the lowered return there, but not elsewhere on the arc.
    zone.bikeJoin=name==="Sidewalk" && (row===0 || row===last);
    zones.push(zone);
  }
  return zones;
}

function streetFrame(origin: V3, yaw: number, edge: number, span: number) {
  const a = yaw * Math.PI / 180, u = Math.cos(a), v = -Math.sin(a);
  const [x,,z] = origin;
  const zone = (name: string, left: number, right: number, d: number) => {
    const offset = (left + right) / 2;
    return { name, x: x + offset*u, z: z + offset*v, u, v, w: right-left, d };
  };
  const walks = [
    zone("Sidewalk", edge, edge + walk, span),
    zone("Sidewalk", -edge - walk, -edge, span),
  ];
  return { zone, walks, carriageway: zone("Carriageway", -edge, edge, span) };
}

// Use the transformed straight approaches, including arms other than the
// one that snapped, plus the exact curved walk strips between them. Do not
// reserve the open wedge inside a tangent return.
export function checkRoundaboutAccess(existing: LayoutObject[], members: LayoutObject[], pavementY: number) {
  const zones: AccessZone[] = [];
  for (const arm of members) {
    const traffic = arm.terrain?.traffic;
    if (traffic === "yield" || traffic === "one-way" || (traffic === "apron" && arm.name === "Approach shoulder")) {
      zones.push(...curvedStripZones(arm, arm.name));
      continue;
    }
    if ((arm.name === "Curved outer sidewalk" || arm.name === "Dropped curb return") && arm.terrain) {
      zones.push(...curvedStripZones(arm, "Sidewalk"));
      continue;
    }
    if (!arm.piece.startsWith("section-street-")) continue;
    const profile = roadProfile(arm.piece)!;
    const { walks, carriageway } = streetFrame(arm.position, arm.yaw, profile.width / 2, arm.size[2]);
    zones.push(...walks, carriageway);
  }
  checkZones(existing, zones, pavementY, members);
}

// Check after socket alignment. Keep the entrance through the parking aisle
// clear to the alley, including where it crosses the lowered walk.
export function checkStreetAccess(existing: LayoutObject[], lanes: number, origin: V3, yaw: number, members: LayoutObject[]) {
  const profile = roadProfile("section-street-" + lanes)!;
  const edge = profile.width / 2, start = edge + walk + track, rear = start + lotWidth;
  const span = profile.piece.size[2];
  const { zone, walks, carriageway } = streetFrame(origin, yaw, edge, span);
  // Keep the more specific driveway diagnostic where paths cross the
  // lowered entrance. Both paths otherwise run all the way to each socket.
  const zones = [
    zone("Street entrance", edge, rear, alley),
    zone("Visitor parking", start, rear, lotDepth),
    zone("Service alley", rear, rear + alley, span),
    ...walks,
    zone("Bike track", edge + walk, start, span),
    zone("Bike track", -start, -edge - walk, span),
    carriageway,
  ];
  checkZones(existing, zones, origin[1], members);
}

function checkZones(existing: LayoutObject[], zones: AccessZone[], y: number, members: LayoutObject[]) {
  // Only near-ceiling objects need the generated walk's exact bevels and
  // driveway drops. Use the same triangles as the saved collision surface.
  function raisedWalks() {
    return members.filter(o=>o.terrain && (o.name.startsWith("Sidewalk") ||
      o.name==="Curved outer sidewalk" || o.name==="Dropped curb return")).map(o=>{
      const mesh=pavementMesh(o);
      const bounds=planBounds(mesh.points.map(([x,,z])=>[x,z]));
      return {mesh,bounds};
    });
  }
  let raised:ReturnType<typeof raisedWalks> | undefined;
  for (const item of existing) {
    if (!item.solid || (item.terrain && item.terrain.surface !== "firm")) continue;
    // Allow ground under the kit, but reserve already laid apron surfaces
    // at this level. Three metres is a draft clearance for local access.
    const floor = y + (item.piece === "garage-apron" || item.terrain?.traffic ? -.001 : .001);
    const angle = item.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    const ceiling = y + accessHeadroom;
    // Original kits persist cycle slabs in slots 2/4 and walks in 3/5.
    // A renamed member keeps its role. Older generic copies use their labels.
    const slot = /^scene-street-access-(?:2|4|6)-\d+-(\d+)$/.exec(item.id)?.[1];
    const socketWalk = item.terrain?.surface === "firm" &&
      (slot ? slot === "3" || slot === "5" : item.name.startsWith("Sidewalk"));
    const socketTrack = item.piece === "garage-apron" &&
      (slot ? slot === "2" || slot === "4" : item.name === "Bike track");
    let mesh: ReturnType<typeof pavementMesh> | undefined;
    function check(cx: number, cz: number, w: number, d: number, low: number, high: number, rise = 0) {
      const site: Site = {x:cx, z:cz, u:c, v:-s, w, d};
      if (!item.terrain && low+Math.abs(rise)/2>=ceiling &&
          low-Math.abs(rise)/2<ceiling+sidewalk.height) {
        const footprint = {...site,name:"Sidewalk"};
        if ((raised ??= raisedWalks()).some(({mesh,bounds})=>overlaps(bounds,site) &&
            pavementBlocks(mesh,footprint,low-accessHeadroom+1e-6,high,rise/w))) {
          throw Error("Sidewalk headroom overlaps " + item.name + ". Move or raise the obstruction.");
        }
      }
      if (rise) {
        // A graded box rises along its local X axis. Keep only the interval
        // where its top clears the floor and its underside is below headroom.
        const atFloor = (floor - high) / rise;
        const atCeiling = (ceiling - low) / rise;
        const left = Math.max(-.5, Math.min(atFloor, atCeiling));
        const right = Math.min(.5, Math.max(atFloor, atCeiling));
        if (left >= right) return;
        const shift = (left + right) * w / 2;
        site.x += c * shift;
        site.z -= s * shift;
        site.w = (right - left) * w;
      } else if (high <= floor || low >= ceiling) return;
      // A saved straight sidewalk and its bike track deliberately continue
      // beneath the first rows of a curved return. Road ribbons, curbs and
      // props still conflict with the pedestrian route.
      const compatible = (zone:AccessZone) => zone.polygon && zone.bikeJoin &&
        ((socketWalk && high <= y + sidewalk.height + .001) ||
          (socketTrack && high + Math.abs(rise) / 2 <= y + .001));
      const hit = zones.find(zone => !compatible(zone) && zoneOverlaps(zone, site) &&
        (!item.terrain || pavementBlocks(mesh ??= pavementMesh(item), zone, floor, ceiling)));
      if (hit) throw Error(hit.name + " overlaps " + item.name + ". Move or rotate the street and preview again.");
    }
    if (item.parts.length) {
      // A saved storefront may have non-colliding door trim or a canopy
      // outside its structural core. Other markings keep their pass-through behavior.
      const frontage = item.piece === "parcel-shop" || item.piece === "city-building";
      for (const part of item.parts) {
        if (part.solid === false && !(frontage && projectsPastFootprint(part))) continue;
        const {position:[px,py,pz], size:[w,h,d]} = partTransform(item, part);
        check(px,pz,w,d,py-h/2,py+h/2,(part.rise ?? 0) * item.size[1]);
      }
    } else {
      // Catalog objects may have an off-centre pivot.
      const {min,max} = localBounds(item), [ox,oy,oz] = item.position;
      const dx = (min[0]+max[0])/2, dz = (min[2]+max[2])/2;
      const site = {x: ox+c*dx+s*dz, z: oz-s*dx+c*dz, w: max[0]-min[0], d: max[2]-min[2], u: c, v: -s};
      check(site.x, site.z, site.w, site.d, oy+min[1], oy+max[1]);
      if (item.terrain && oy+max[1] >= ceiling && oy+min[1] < ceiling+sidewalk.height) {
        const blocked = (raised ??= raisedWalks()).some(({mesh: walkMesh,bounds}) => overlaps(bounds,site) &&
          meshBlocksWalk(mesh ??= pavementMesh(item), walkMesh, ceiling));
        if (blocked) throw Error("Sidewalk headroom overlaps " + item.name + ". Move or raise the obstruction.");
      }
    }
  }
}
