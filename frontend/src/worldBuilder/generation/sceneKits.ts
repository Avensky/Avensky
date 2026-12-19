import { checkRoundaboutAccess, checkStreetAccess, streetAccess, streetAccessKits } from "./streetAccess.ts";
import { districtKit, districtKits } from "./districtKits.ts";
import { parkKit, parkKits } from "./parkKits.ts";
import { furnishings, furnishingFor } from "./furnishing.ts";
import { furnishingConflict } from "./furnishingClearance.ts";
import { cargoQuayFreeboard, harborVesselFit, mooredHarborVessel } from "./harborVessel.ts";
import { isWaterRegion, waterSurfaceAt } from "./waterRegions.ts";
import { snapKitSockets } from "../mapKit/sockets.ts";
import { circleKits, roundabout } from "./roundabouts.ts";
import { turningStreet, turningStreetTemplates } from "./turningStreets.ts";
import { degrees, makePieceObject, parseLayout, pieceById, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { scopeChildKind, selectionBounds } from "../document/layoutScopes.ts";
import { MODERN_HOUSE_16, modernHouse16Layout } from "../models/modernHouse16.ts";
import loftLayout from "./loftInterior13Layout.json" with { type: "json" };
import { LOFT_INTERIOR_13 } from "../models/loftInterior13.ts";
import cornerHotelLayout from "./cornerHotelAccessLayout.json" with { type: "json" };
import { CORNER_HOTEL_ACCESS } from "../models/cornerHotelAccess.ts";

type Member = { piece: string; x: number; y?: number; z: number; yaw: number; id?: string };
export type SceneKit = { id: string; name: string; use: string; members: Member[] };
export const SHOPPING_MALL_SCENE_ID = "shopping-mall";
const at = (piece: string, x: number, z: number, yaw = 0): Member => ({ piece, x, z, yaw });
const exterior = (node: number, x: number, z: number, yaw = 0) => at("stage-prop-" + node, x, z, yaw);
const industrial = (prop: string, x: number, z: number, yaw = 0) =>
  at("prefab-tricities-industrial-prop-" + prop, x, z, yaw);

// All positions are measured in metres from the kit anchor. Author access lanes
// in local space so the same clearances survive rotating the whole arrangement.
export const sceneKits: SceneKit[] = [
  {
    id: "fountain-park", name: "Fountain garden", use: "Center the fountain on a park path or civic plaza.",
    members: [exterior(55, 0, 0), exterior(166, -9, 0, 90), exterior(166, 9, 0, -90),
      exterior(219, -8, 7), industrial("bin", 8, 7), at("stage-tree-maple-2", -13, -11),
      at("stage-tree-birch-1", 13, -11), at("harbor-lamp", 8, -7)],
  }, {
    id: "beach-camp", name: "Beach camp", use: "Place on level sand with the open side facing the water.",
    members: [exterior(205, -4, -4), exterior(205, 4, -4, 145), exterior(203, -4, 3),
      exterior(204, 3, 4, 40), exterior(90, 8, -2), exterior(23, 8, 5), industrial("bin", -8, -2)],
  }, {
    id: "skate-park", name: "Skate park", use: "Keep the middle of the skate course clear for riders.",
    members: [exterior(38, 0, 0), exterior(166, -8, 8), exterior(219, 3, 8),
      industrial("bin", -12, 8), at("harbor-lamp", 12, 8)],
  }, {
    id: "garden-allotment", name: "Backyard garden", use: "Place beside a house or community garden.",
    members: [exterior(30, -4, -2), exterior(178, -2, -2), exterior(179, 1, -2),
      exterior(180, 4, -2), exterior(243, -4, 1), exterior(57, 4, 2), exterior(9, 0, 4)],
  }, {
    id: "apartment-alley", name: "Apartment service alley", use: "Align the row along a rear wall to leave the shortcut open.",
    members: [industrial("dumpster", -3, 0, 90), industrial("bin", 0, 0), industrial("trashbags", 1.3, 0),
      industrial("industrial-crate", 4, 0), industrial("lamp-assembly-a", 6.5, 0)],
  }, {
    id: "laundry-court", name: "Laundry courtyard", use: "Set behind apartments with an open pickup aisle.",
    members: [exterior(171, 0, -3), exterior(126, 0, 3), industrial("dumpster", -7, 0, 90),
      exterior(166, 6, 0, -90), exterior(154, -6, -3)],
  }, {
    id: "roof-plant", name: "Commercial rooftop", use: "Set Y to the roof deck elevation before placing the plant.",
    members: [exterior(44, -6, 1), exterior(66, 2, 1), exterior(114, 10, -4),
      exterior(189, -10, -5), exterior(167, 3, -6), exterior(213, -1, 5)],
  }, {
    id: "bus-stop", name: "Bus stop", use: "Run the long edge along the curb, outside the bus lane.",
    members: [exterior(139, 0, 0), exterior(219, -5, 0), industrial("bin", 3.5, 0),
      at("harbor-lamp", 5, 0)],
  }, {
    id: "subway-plaza", name: "Subway forecourt", use: "Face the station stairs towards an open pedestrian approach.",
    members: [exterior(161, 0, 0), exterior(42, -5, 2), exterior(219, 4, -1),
      exterior(166, 7, -1, -90), industrial("bin", -4, -3), at("harbor-lamp", 5, 4)],
  }, {
    id: "retail-parking", name: "Retail parking entrance", use: "Keep the drive aisle between the booth and the chargers.",
    members: [exterior(47, -5, -3), exterior(6, -5, 3), exterior(37, 5, -4),
      exterior(37, 5, 0), exterior(136, 10, 0), exterior(214, 4, 4), industrial("bin", 10, 5)],
  }, {
    id: "fuel-depot", name: "Fuel depot", use: "Drive tankers down the central aisle between the pumps and storage.",
    members: [exterior(39, -7, -5), exterior(39, -7, 4), exterior(110, 8, -4),
      exterior(115, 8, 5), exterior(144, 13, 4), industrial("roadconstructioncone", -10, 8)],
  }, {
    id: "refinery", name: "Oil refinery", use: "Reserve a large industrial site with vehicle access along the southern edge.",
    members: [at("stage-refinery", 0, 0), exterior(11, -45, 238), exterior(109, 35, 238),
      exterior(110, 51, 238), exterior(21, -58, 238), industrial("forklift", 0, 238)],
  }, {
    id: "container-dock", name: "Container transfer yard", use: "Place on the quay, with an open truck lane between the container rows.",
    members: [exterior(108, -9, -7), exterior(108, -9, 7), exterior(108, 10, -7),
      industrial("forklift", 10, 5, 90), industrial("industrial-crate", 8, 10),
      exterior(198, 12, 10), exterior(133, -13, 0), at("harbor-lamp", 14, -13)],
  }, {
    id: "cargo-berth", name: "Container ship berth", use: "Place the ship over water and set Y to the quay deck. Bollards sit 18 m toward local +Z. On a map without authored water, the waterline is "+cargoQuayFreeboard+" m below the deck.",
    members: [at("stage-container-ship", 0, 0), exterior(133, -55, 18), exterior(133, 55, 18)],
  }, {
    id: "storage-yard", name: "Storage yard", use: "Place the container office facing a clear loading apron.",
    members: [exterior(11, 0, -9), exterior(108, -9, 1), exterior(198, 9, -1),
      exterior(202, 10, 3), industrial("forklift", 8, 8, 180), industrial("industrial-crate", -3, -4)],
  }, {
    id: "tow-yard", name: "Tow and salvage yard", use: "Leave the center open for arriving recovery vehicles.",
    members: [exterior(11, -9, -7), exterior(113, 10, -6), exterior(194, 8, 4),
      industrial("forklift", -8, 4, 180), exterior(217, 12, 4), industrial("roadconstructioncone", -6, 8)],
  }, {
    id: "tire-shop", name: "Tire service bay", use: "Align the workshop bench with the side wall of an open service bay.",
    members: [exterior(217, -4, -3), exterior(207, -4, -5), exterior(232, -1, -4),
      exterior(233, 2, -4), exterior(105, 4, -1), exterior(95, -4, 1)],
  }, {
    id: "taxi-yard", name: "Taxi dispatch yard", use: "Keep the forecourt open for waiting cabs.",
    members: [exterior(11, 0, -7), exterior(37, -7, -1), exterior(37, -7, 3),
      exterior(214, 5, -1), exterior(123, 8, 4), industrial("bin", 5, -5)],
  }, {
    id: "bus-yard", name: "Bus depot", use: "Align the two shelters along the outside of the bus turnaround.",
    members: [exterior(187, -7, -6), exterior(139, 5, -6), exterior(215, 10, -6),
      industrial("bin", -12, -6), exterior(11, 0, 9), at("harbor-lamp", 11, 8)],
  }, {
    id: MODERN_HOUSE_16, name: "Modern House 16",
    use: "Furnished two-storey home. Set Y at ground level. Leave room at the front (+Z) and rear for the open doors. Select a door in Details to swing it.",
    members: modernHouse16Layout.map(part => ({
      id: part.id, piece: "prefab-" + part.asset,
      x: part.position[0], y: part.position[1], z: part.position[2], yaw: part.yaw,
    })),
  }, {
    id: LOFT_INTERIOR_13, name: "Loft Interior 13",
    use: "Furnished loft with a mezzanine, open entrance and independently editable furniture. Set Y to the ground-floor walking level and keep the entrance approach clear.",
    members: loftLayout.placements.map(member => ({
      id: member.id, piece: "prefab-" + member.asset,
      x: member.position[0], y: member.position[1], z: member.position[2], yaw: member.yaw,
    })),
  }, {
    id: CORNER_HOTEL_ACCESS, name: "Corner Hotel loft",
    use: "Furnished loft with two stairs linking the street and upper floor. Keep both street entrances clear. Set Y to street height.",
    members: cornerHotelLayout.placements.map(member => ({
      id: member.id, piece: "prefab-" + member.asset,
      x: member.position[0], y: member.position[1], z: member.position[2], yaw: member.yaw,
    })),
  }, {
    id: SHOPPING_MALL_SCENE_ID, name: "Shopping mall",
    use: "Reserve a clear 281 × 360 m site for the mall and its outdoor apron. Set Y to the ground-floor elevation. The two main entrances face local +Z and −Z; the upper gallery is 5.5 m above the ground floor.",
    members: [at("prefab-shopping-mall-galleria", 0, 0)],
  },
  ...furnishings,
];

/** Leaf areas keep each sampled prop's authored height, scale and material settings. */
export function reusableSceneGroups(base: WorldLayout) {
  const groups = base.groups ?? [];
  const parents = new Set(groups.map(group => group.parentId));
  const reusable = new Set(base.objects.filter(o => !o.road && !o.terrain).map(o => o.id));
  return groups.filter(group => !parents.has(group.id) && group.objectIds.length > 0 &&
    group.objectIds.every(id => reusable.has(id)));
}

export function sceneTemplate(base: WorldLayout, kitId: string) {
  const district=districtKits.find(entry=>entry.id===kitId);
  if(district)return {name:district.name,use:district.use,objects:districtKit(district.id),prefix:"scene-"+district.id,sourceId:null};
  const park=parkKits.find(entry=>entry.id===kitId);
  if(park) return {name:park.name,use:park.use,objects:parkKit(park.id),prefix:"scene-"+park.id,sourceId:null};
  const access = streetAccessKits.find(entry => entry.id === kitId);
  if (access) return { name: access.name, use: access.use, objects: streetAccess(access.lanes),
    prefix: "scene-" + access.id, sourceId: null };
  const circle=circleKits.find(entry=>entry.id===kitId);
  if(circle) return {name:circle.name,use:circle.use,objects:roundabout(circle),
    prefix:"scene-"+circle.id,sourceId:null};
  const road=turningStreetTemplates.find(entry=>entry.id===kitId);
  if(road) return {name:road.name,use:road.use,objects:turningStreet(road.id,"turn",[0,0,0],0,8.5,true).objects,
    prefix:"scene-"+road.id,sourceId:null};
  const kit = sceneKits.find(entry => entry.id === kitId);
  if (kit) {
    const objects = kit.members.map((member, i) => {
      const piece = pieceById(member.piece);
      if (!piece) throw Error("Missing catalog piece " + member.piece);
      if (kit.id === "cargo-berth" && piece.id === "stage-container-ship") {
        const {profile}=harborVesselFit(piece.id);
        return mooredHarborVessel(piece.id,"member-"+(i+1),piece.label,member.x,member.z,-cargoQuayFreeboard,member.yaw-profile.modelYaw);
      }
      return makePieceObject(piece, member.id ?? "member-" + (i + 1), piece.label, [member.x, member.y ?? 0, member.z], member.yaw);
    });
    return { name: kit.name, use: kit.use, objects, prefix: "scene-" + kit.id, sourceId: null };
  }
  const group = reusableSceneGroups(base).find(g => "group:" + g.id === kitId);
  if (!group) throw Error("Choose a scene kit or a saved group of props.");
  const ids = new Set(group.objectIds);
  const { min, max } = selectionBounds(base, group.objectIds)!;
  const pivot: V3 = [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2];
  const objects = base.objects.filter(o => ids.has(o.id)).map(o => ({
    ...structuredClone(o), locked: false,
    position: o.position.map((value, axis) => value - pivot[axis]) as V3,
  }));
  return { name: group.name, objects, prefix: "scene-copy", sourceId: group.id,
    use: "Place an independent copy from the bottom center of the arrangement. Rotation is relative to the original group." };
}

export function placeSceneKit(base: WorldLayout, kitId: string, parentId: string | null, origin: V3, yaw = 0, magnetRadius = 0, findNearby = false) {
  if (origin.length !== 3 || !origin.every(Number.isFinite) || !Number.isFinite(yaw)) {
    throw Error("Enter a finite position and rotation.");
  }
  const template = sceneTemplate(base, kitId);
  const groups = base.groups ?? [];
  // A copied building at building level becomes a sibling. Fixtures installed
  // in a building join its existing membership, the deepest supported scope.
  const target = groups.find(group => group.id === parentId);
  const copyBesideTarget = template.sourceId && target && (target.kind === "building" || target.id === template.sourceId);
  const owner = copyBesideTarget ? target.parentId : parentId;
  const kind = scopeChildKind(base, owner);
  const taken = new Set([...base.objects.map(o => o.id), ...groups.map(g => g.id)]);
  const suffix = (member: LayoutObject, index: number) => kitId === LOFT_INTERIOR_13 || kitId === CORNER_HOTEL_ACCESS || kitId === MODERN_HOUSE_16 ? member.id : String(index + 1);
  let index = 1;
  let id: string;
  do { id = template.prefix + "-" + index++; }
  while (taken.has(id) || template.objects.some((member, i) => taken.has(id + "-" + suffix(member, i))));
  const rotate = (p: V3, degrees: number):V3 => {
    const a=degrees*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
    return [p[0]*c+p[2]*s,p[1],-p[0]*s+p[2]*c];
  };
  const access = streetAccessKits.find(entry => entry.id === kitId);
  const circle = circleKits.some(entry => entry.id === kitId);
  if (magnetRadius > 0) {
    let best: {distance:number; yaw:number; origin:V3} | undefined;
    for (const member of template.objects.filter(o => o.terrain?.traffic === "street-approach" ||
        ((circle || access) && o.piece.startsWith("section-street-")))) {
      const offset = rotate(member.position,yaw);
      const desired = origin.map((v,i) => v+offset[i]) as V3;
      const hit = snapKitSockets({...member,yaw:yaw+member.yaw}, desired, base.objects, magnetRadius);
      // The inner (-Z) end of each profile is already connected to the splitter.
      if (!hit || (circle && hit.lock.moving!==1) || (best && hit.distance >= best.distance)) continue;
      const groupYaw = hit.yaw - member.yaw;
      // Avoid reversing a circle across the street or moving a lot to the opposite side.
      if ((circle || access) && Math.cos((groupYaw-yaw)*Math.PI/180)<=0) continue;
      const attached = rotate(member.position,groupYaw);
      best = {distance:hit.distance, yaw:groupYaw, origin:hit.position.map((v,i)=>v-attached[i]) as V3};
    }
    if (best) {origin=best.origin; yaw=best.yaw;}
  }
  const objects: LayoutObject[] = template.objects.map((member, i) => {
    const offset = rotate(member.position, yaw);
    const position=origin.map((v,axis) => v+offset[axis]) as V3;
    if (kitId === "cargo-berth" && member.piece === "stage-container-ship") {
      const level=waterSurfaceAt(base.objects,position[0],position[2]);
      if (level !== null) position[1]=level-harborVesselFit(member.piece).profile.draft;
      else if (base.objects.some(isWaterRegion)) throw Error("Place the container ship over the mapped water.");
    }
    return { ...member, id: id + "-" + suffix(member, i), yaw: degrees(yaw + member.yaw), position };
  });
  if (access) checkStreetAccess(base.objects, access.lanes, origin, yaw, objects);
  if (circle) checkRoundaboutAccess(base.objects, objects, origin[1]);
  const furniture = furnishingFor(kitId);
  if (furniture) {
    const conflict = furnishingConflict(furniture, objects, base.objects, origin, yaw);
    if (conflict && !findNearby) throw Error(conflict);
    if (conflict) {
      const suggested = nearbyFurniture(furniture, objects, base.objects, origin, yaw);
      if (!suggested) throw Error(conflict + " No clear spot within 1 m.");
      origin = suggested.origin;
      objects.forEach((o, i) => { o.position = suggested.members[i].position; });
    }
  }
  const objectIds = objects.map(o => o.id);
  const updatedGroups = kind ? [...groups, { id, name: template.name, kind, parentId: owner, objectIds }]
    : groups.map(g => g.id === owner ? { ...g, objectIds: [...g.objectIds, ...objectIds] } : g);
  const layout = parseLayout({ ...base,
    ...((kitId === LOFT_INTERIOR_13 || kitId === CORNER_HOTEL_ACCESS) && !base.objects.length ? { ground: false, repeat: false } : {}),
    objects: [...base.objects, ...objects], groups: updatedGroups });
  return { layout, groupId: kind ? id : owner!, origin, yaw };
}

// Search only when requested. Keep the floor and orientation fixed, and
// let the player inspect the proposed anchor before committing the edit.
function nearbyFurniture(kit: typeof furnishings[number], members: LayoutObject[], existing: LayoutObject[], anchor: V3, yaw: number) {
  for (const radius of [.25, .5, .75, 1]) {
    for (let direction = 0; direction < 8; direction++) {
      const angle = direction * Math.PI / 4;
      const shift = ([x,y,z]: V3): V3 => [x + radius * Math.cos(angle), y, z + radius * Math.sin(angle)];
      const moved = members.map(m => ({ ...m, position: shift(m.position) }));
      const origin = shift(anchor);
      if (!furnishingConflict(kit, moved, existing, origin, yaw)) return { members: moved, origin };
    }
  }
}
