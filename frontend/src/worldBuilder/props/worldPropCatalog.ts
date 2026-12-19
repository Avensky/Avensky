import { propUse } from "./cityCuration.ts";
import { industrialModel, works } from "../industry/catalog.ts";
import { plantModel } from "../planting/catalog.ts";
import { roadProfile } from "../roads/roadProfiles.ts";
import { PIECES, type Piece } from "../document/layoutDocument.ts";
import { kitAsset } from "../mapKit/catalog.ts";
import { modelAsset, type ModelAsset } from "../models/modelCatalog.ts";
import { roadAsset } from "../roads/roadCatalog.ts";
import { vehicleAsset } from "../vehicles/vehicleCatalog.ts";
import { stagingSceneryFor } from "./stagingScenery.ts";
import { streetProp } from "./streetPropCatalog.ts";
import { words, worldPropRole } from "./worldPropRoles.ts";

type Delivery = "runtime-model" | "local-pack" | "staging-model" | "authored-prefab";
type Collision = "measured-mesh" | "authored-parts" | "authored-proxy" | "none";
// These dimensions describe the driving ribbon before placement scaling.
function deckProfile(path: NonNullable<ModelAsset["paths"]>[number]) {
  const first = path.points[0], last = path.points.at(-1)!;
  const dx = last[0] - first[0], dz = last[2] - first[2], chord = Math.hypot(dx, dz);
  let length = 0, deviation = 0, low = first[1], high = first[1];
  for (let i = 1; i < path.points.length; i++) {
    const [x, y, z] = path.points[i], previous = path.points[i - 1];
    length += Math.hypot(x - previous[0], y - previous[1], z - previous[2]);
    if (chord > 0) deviation = Math.max(deviation, Math.abs((x - first[0]) * dz - (z - first[2]) * dx) / chord);
    low = Math.min(low, y); high = Math.max(high, y);
  }
  return { widthM: path.width, lengthM: Number(length.toFixed(2)), elevationRangeM: Number((high - low).toFixed(2)),
    alignment: deviation > 0.1 || chord === 0 ? "curved" : "straight" };
}

type Source = { artId: string; delivery: Delivery; lodCount: number; collision: Collision;
  roadWidthsM: number[]; socketCount: number; decks?: ReturnType<typeof deckProfile>[] };

function sourceOf(piece: Piece): Source {
  const authored: Source = {
    artId: "prefab:" + piece.id, delivery: "authored-prefab", lodCount: 0,
    collision: piece.solid !== false && piece.parts.some(part => part.solid !== false) ? "authored-parts" : "none",
    roadWidthsM: [], socketCount: 0,
  };
  if(!piece.id.startsWith("stage-prop-")&&industrialModel(piece.id))return {...authored,artId:"sha256:"+works.sha256+"#"+piece.id,delivery:"local-pack",lodCount:1};
  const plant=plantModel(piece.id);
  if(plant)return {...authored,artId:"sha256:"+plant.sha256,delivery:"local-pack",lodCount:1};
  const profile=roadProfile(piece.id);
  if(profile) return {...authored,roadWidthsM:[profile.width],socketCount:profile.sockets.length};
  const model = piece.model && modelAsset(piece.model.asset);
  const road = piece.road && roadAsset(piece.road.asset);
  const asset = model || road;
  if (asset) {
    const lod0 = asset.lods.find(lod => lod.lod === 0)!;
    const decks = model?.paths?.map(deckProfile);
    return { ...authored, artId: "sha256:" + lod0.sha256 + (model?.source_node ? "#node:" + model.source_node : ""),
      delivery: lod0.url.startsWith("local:") ? "local-pack" : "runtime-model", lodCount: asset.lods.length,
      collision: piece.solid !== false && asset.colliders.some(mesh => mesh.indices.length)
        ? model?.collision_kind ?? "measured-mesh" : "none",
      roadWidthsM: decks?.map(deck => deck.widthM) ?? [], ...(decks?.length ? {decks} : {}),
      socketCount: 2 * (decks?.length ?? 0) };
  }
  const kit = kitAsset(piece.id);
  if (kit) return { ...authored, artId: "mesh:/models/roads/" + kit.lodFiles[0] + "#" + (kit.node ?? "scene"),
    delivery: "runtime-model", lodCount: kit.lodFiles.length, socketCount: kit.sockets.length,
    roadWidthsM: [...new Set(kit.sockets.map(socket => socket.widthM))],
    collision: kit.collisionFile ? "measured-mesh" : "none" };
  const stage = stagingSceneryFor(piece.id);
  if (stage && !stage.urls.length) return authored;
  if (stage) return { ...authored, artId: "mesh:" + stage.urls[0] + "#" + (stage.node ?? "scene"),
    delivery: "staging-model", lodCount: stage.urls.length };
  const street = streetProp(piece.id);
  if (street) return { ...authored, artId: "mesh:" + street.source + "#" + street.node,
    delivery: "runtime-model", lodCount: 1 };
  const vehicle = piece.vehicle && vehicleAsset(piece.vehicle.asset);
  if (vehicle) return { ...authored, artId: "mesh:" + vehicle.url + "#scene", delivery: "runtime-model", lodCount: 1 };
  return authored;
}

function describe(piece: Piece) {
  const base=worldPropRole(piece);
  const policy=propUse(piece.id);
  const {family,role}=policy.family??base;
  const terms=[...base.terms,...words(policy.aliases)];
  const usedIn=base.usedIn;
  const source = sourceOf(piece);
  const stageNode = stagingSceneryFor(piece.id)?.node;
  const name = role.toLowerCase() === piece.label.toLowerCase() ? piece.label : role + " · " + piece.label;
  const label = name + " · " + (piece.id.startsWith("city-")&&industrialModel(piece.id)?"City · ":"") + piece.collection + (stageNode === undefined ? "" : " · Node " + stageNode);
  return { id: piece.id, label, sourceLabel: piece.label, collection: piece.collection!, category: piece.category,
    role, family, terms, ...(policy.use?{use:policy.use}:{}), status:policy.status, ...(policy.note?{note:policy.note}:{}), description: piece.description, sizeM: piece.size,
    ...(usedIn ? {usedIn} : {}), ...source, collision_kind: source.collision };
}
type Definition = ReturnType<typeof describe>;
export type WorldProp = Definition & { sameArtIds: string[]; alternativeIds: string[] };

function buildCatalog() {
  const byArt = new Map<string, Definition[]>(), byFamily = new Map<string, Definition[]>();
  const definitions = PIECES.map(describe);
  for (const record of definitions) {
    for (const [key, index] of [[record.artId, byArt], [record.family, byFamily]] as const) {
      const group = index.get(key) ?? [];
      group.push(record);
      index.set(key, group);
    }
  }
  const worldProps: WorldProp[] = definitions.map(record => ({
    ...record,
    sameArtIds: byArt.get(record.artId)!.filter(other => other.id !== record.id).map(other => other.id).sort(),
    alternativeIds: byFamily.get(record.family)!.filter(other => other.artId !== record.artId).map(other => other.id).sort(),
  }));
  const byId = new Map(worldProps.map(record => [record.id, record]));
  return {byId, searchIndex: worldProps.map(searchTerms)};
}
// The city map and generator previews can run without ever opening the prop palette.
let cached: ReturnType<typeof buildCatalog> | undefined;
function catalog() { return cached ??= buildCatalog(); }
export const worldProp = (id: string) => catalog().byId.get(id);

// Prefer measured, usable assets and authored examples when a request matches equally well.
// Additional LODs indicate supported viewing distances. This does not rate aesthetic style.
function quality(prop: WorldProp, installed?: ReadonlySet<string>) {
  // The CLI can inspect the catalog without a device. A known inventory lets the
  // editor prefer a fitted model over a local-pack piece currently shown as a proxy.
  const localArt = prop.delivery === "local-pack" && installed ? (installed.has(prop.id) ? 8 : -14) : 0;
  return (prop.status==="Manual only"?-40:prop.status==="Variant"?-6:0) + (prop.usedIn ? 12 : 0) + (prop.delivery === "authored-prefab" ? 0 : 8)
    + (prop.collision === "measured-mesh" ? 4 : 0) + (prop.roadWidthsM.length || prop.socketCount ? 3 : 0)
    + Math.min(2, Math.max(0, prop.lodCount - 1)) + localArt;
}

function searchTerms(record: WorldProp) {
  const main = new Set([...words(record.role), ...words(record.sourceLabel), ...record.terms, ...words(record.family)]);
  for (const deck of record.decks ?? []) {
    main.add(deck.alignment);
    main.add(deck.elevationRangeM > 0.25 ? "graded" : "level");
    for (const measure of [deck.widthM, deck.lengthM]) {
      main.add(String(measure));
      main.add(measure + "m");
    }
    main.add("m");
  }
  const additional = words([record.use??"",record.id, record.collection, record.description, record.usedIn ?? ""].join(" "));
  return {record, main, all: new Set([...main, ...additional])};
}

// Match complete words before allowing prefixes. A query for a bridge need not surface all
// tunnel fittings just because their source collection is called BridgeSet.
const singular = (word: string) => word.length > 4 && word.endsWith("s") ? word.slice(0, -1) : word;
export function searchWorldProps(query: string, options: {
  include?: (record: WorldProp) => boolean; installed?: ReadonlySet<string>;
} = {}): WorldProp[] {
  const text = query.trim().toLowerCase(), terms = [...new Set(words(text).map(singular))];
  const requestedFamily: Record<string, string> = {
    bridge: "bridge-span", bridges: "bridge-span", "road bridge": "bridge-span",
    opening: "tunnel-portal", "tunnel opening": "tunnel-portal", "tunnel entrance": "tunnel-portal",
  };
  const hits: {record: WorldProp; relevance: number; quality: number}[] = [];
  for (const {record, main, all} of catalog().searchIndex) {
    if (options.include && !options.include(record)) continue;
    let relevance = 0;
    for (const term of terms) {
      if (main.has(term) || main.has(term + "s")) relevance += 3;
      else if (all.has(term) || all.has(term + "s")) relevance++;
      else if (term.length >= 3 && [...main].some(word => word.startsWith(term))) relevance++;
      else { relevance = -1; break; }
    }
    if (relevance >= 0 && requestedFamily[text] === record.family) relevance += 2;
    if (record.id === text) relevance = 10000;
    if (relevance < 0) continue;
    hits.push({record, relevance, quality: quality(record, options.installed)});
  }
  return hits.sort((a, b) => b.relevance - a.relevance || b.quality - a.quality || a.record.id.localeCompare(b.record.id, "en"))
    .map(({record}) => record);
}
