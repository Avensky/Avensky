import { degrees, emptyLayout, parseLayout, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { SHOPPING_MALL_ID, shoppingMallAssets, shoppingMallDescriptor } from "../models/shoppingMallCatalog.ts";
import { placeSceneKit, SHOPPING_MALL_SCENE_ID } from "./sceneKits.ts";

type MallAnchor = { id: string; label: string; position: V3; level: "ground" | "ramp" | "upper" };
type MallReviewOptions = { mapId?: string; origin?: V3; yaw?: number };

// Survey points only: the commercial mesh and collision triangles remain private.
// Y records the supporting surface, not the character's capsule or camera centre.
// Keep the route around the information desk and inside the gallery planters.
const anchors: readonly MallAnchor[] = [
  { id: "south-approach", label: "South approach", position: [4, 0, 70], level: "ground" },
  { id: "south-outer-door", label: "South outer doors", position: [4, 0, 64.09], level: "ground" },
  { id: "south-inner-door", label: "South inner doors", position: [4, 0, 59.91], level: "ground" },
  { id: "south-concourse", label: "South concourse", position: [4, 0, 57], level: "ground" },
  { id: "information-desk-bypass", label: "Alongside the information desk", position: [4, 0, 50], level: "ground" },
  { id: "south-escalator-approach", label: "South escalator approach", position: [-.9, 0, 50], level: "ground" },
  { id: "south-escalator-foot", label: "South escalator foot", position: [-.9, .008, 47], level: "ramp" },
  { id: "south-escalator-middle", label: "South escalator midpoint", position: [-.9, 2.758, 40.77846], level: "ramp" },
  { id: "south-escalator-head", label: "South escalator head", position: [-.9, 5.508, 34.57946], level: "ramp" },
  { id: "south-upper-landing", label: "South upper landing", position: [-.9, 5.5, 33], level: "upper" },
  { id: "east-gallery-south", label: "East gallery south", position: [5.5, 5.5, 33], level: "upper" },
  { id: "east-gallery-south-bridge", label: "East end of south bridge", position: [5.5, 5.5, 20], level: "upper" },
  { id: "east-gallery-middle", label: "East gallery", position: [5.5, 5.5, 0], level: "upper" },
  { id: "east-gallery-north-bridge", label: "East end of north bridge", position: [5.5, 5.5, -20], level: "upper" },
  { id: "north-upper-bridge", label: "North upper bridge", position: [0, 5.5, -20], level: "upper" },
  { id: "west-gallery-north-bridge", label: "West end of north bridge", position: [-5.5, 5.5, -20], level: "upper" },
  { id: "west-gallery-middle", label: "West gallery", position: [-5.5, 5.5, 0], level: "upper" },
  { id: "west-gallery-south-bridge", label: "West end of south bridge", position: [-5.5, 5.5, 20], level: "upper" },
  { id: "south-upper-bridge", label: "South upper bridge", position: [0, 5.5, 20], level: "upper" },
  { id: "north-approach", label: "North approach", position: [4, 0, -70], level: "ground" },
  { id: "north-outer-door", label: "North outer doors", position: [4, 0, -64.09], level: "ground" },
  { id: "north-inner-door", label: "North inner doors", position: [4, 0, -59.91], level: "ground" },
  { id: "north-concourse", label: "North concourse", position: [4, 0, -57], level: "ground" },
];

const routes = [
  { id: "south-entry", label: "South entry and information desk", anchors: ["south-approach", "south-outer-door", "south-inner-door", "south-concourse", "information-desk-bypass", "south-escalator-approach"] },
  { id: "south-ascent", label: "South escalator and upper landing", anchors: ["south-escalator-approach", "south-escalator-foot", "south-escalator-middle", "south-escalator-head", "south-upper-landing", "east-gallery-south"] },
  { id: "upper-gallery", label: "Upper galleries and two bridges", anchors: ["east-gallery-south", "east-gallery-south-bridge", "east-gallery-middle", "east-gallery-north-bridge", "north-upper-bridge", "west-gallery-north-bridge", "west-gallery-middle", "west-gallery-south-bridge", "south-upper-bridge", "east-gallery-south-bridge", "east-gallery-south"] },
  { id: "north-entry", label: "North entry", anchors: ["north-approach", "north-outer-door", "north-inner-door", "north-concourse"] },
];

/** Transform measured access points with the saved object's scale, yaw and origin. */
export function shoppingMallReviewAnchors(object: LayoutObject): MallAnchor[] {
  const asset = shoppingMallAssets[0];
  if (!asset || object.model?.asset !== SHOPPING_MALL_ID || object.model.source_sha256 !== asset.lods[0].sha256)
    throw Error("Choose a shopping mall placement with the current model revision.");
  if (!object.position.every(Number.isFinite) || !Number.isFinite(object.yaw)
    || !object.size.every(n => Number.isFinite(n) && n > 0)) throw Error("Invalid shopping mall transform.");
  const scale = object.size.map((n, i) => n / asset.size[i]);
  const a = object.yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return anchors.map(anchor => {
    const [x, y, z] = anchor.position.map((n, i) => n * scale[i]);
    return { ...anchor, position: [object.position[0] + x * c + z * s,
      object.position[1] + y, object.position[2] - x * s + z * c] };
  });
}

/** A source-safe itinerary for collision and live walking reviews, not a navmesh. */
export function shoppingMallReviewRoute(layout: WorldLayout) {
  const malls = layout.objects.filter(o => o.model?.asset === SHOPPING_MALL_ID);
  if (malls.length !== 1) throw Error("A mall review layout must contain exactly one shopping mall.");
  const object = malls[0], transformed = shoppingMallReviewAnchors(object);
  const byId = new Map(transformed.map(anchor => [anchor.id, anchor]));
  return {
    format: "avensky-shopping-mall-review", version: 1, map_id: layout.map_id,
    object_id: object.id, source_sha256: object.model!.source_sha256,
    collision: shoppingMallDescriptor.collision,
    coordinate_system: "metres, Y up; waypoints lie on supporting surfaces",
    placement: { position: [...object.position], size: [...object.size], yaw: object.yaw },
    anchors: transformed,
    routes: routes.map(route => ({ id: route.id, label: route.label,
      waypoints: route.anchors.map(id => byId.get(id)!) })),
    review: { controller_walk: "required", two_player_walk: "required", physical_phone: "required" },
  };
}

/** Editable candidate on an existing map ID, with no changes to installed maps. */
export function shoppingMallReviewLayout({ mapId = "road_precision", origin = [0, 0, 0], yaw = 0 }: MallReviewOptions = {}): WorldLayout {
  const base: WorldLayout = { ...emptyLayout(mapId), title: "Shopping mall walkthrough", ground: false, repeat: false };
  const { layout } = placeSceneKit(base, SHOPPING_MALL_SCENE_ID, null, origin, yaw);
  const measured = new Map(shoppingMallReviewAnchors(layout.objects[0]).map(anchor => [anchor.id, anchor]));
  return parseLayout({ ...layout, spawns: [
    { id: "spawn-mall-south", team: "red", position: measured.get("south-approach")!.position, yaw: degrees(yaw + 180) },
    { id: "spawn-mall-north", team: "blue", position: measured.get("north-approach")!.position, yaw: degrees(yaw) },
  ] });
}
