import { parseLayout, type LayoutObject, type WorldLayout } from "../worldBuilder/document/layoutDocument.ts";
import type { MapDocument } from "../worldBuilder/document/mapDocument.ts";
import {
  MAX_REGIONAL_PAYLOAD_BYTES, regionalCanonical, regionalObjectProjection, regionalPayloadUrl,
  regionalSourceHash, validateRegionalManifestStructure, type RegionalSector,
} from "./regionalManifest.ts";

export type RegionalPayload = {
  format: "avensky-regional-sector";
  version: 1;
  world_id: string;
  map_id: string;
  sector_id: string;
  source_hash: string;
  input_hash: string;
  objects: LayoutObject[];
};

export type RegionalPayloadExport = {
  sectorId: string;
  url: string;
  sha256: string;
  size: number;
  bytes: Uint8Array<ArrayBuffer>;
};

function fail(message: string): never { throw new Error("Regional payload: " + message); }

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("expected an object");
  return value as Record<string, unknown>;
}

function fields(value: unknown, required: string[], optional: string[] = []): Record<string, unknown> {
  const object = record(value), allowed = new Set([...required, ...optional]);
  if (required.some(key => !Object.hasOwn(object, key)) || Object.keys(object).some(key => !allowed.has(key)))
    fail("missing or unsupported fields");
  return object;
}

function primitiveFields(value: unknown): void {
  const object = fields(value, ["id", "name", "piece", "position", "size", "yaw", "color", "locked", "solid", "parts"], ["terrain"]);
  if (!["terrain-grid", "coastal-water-visual", "building"].includes(String(object.piece)) || !Array.isArray(object.parts))
    fail("only static primitive objects are supported");
  for (const part of object.parts) fields(part, ["shape", "position", "size"], ["rise", "color", "solid"]);
  if (Object.hasOwn(object, "terrain")) fields(object.terrain, ["columns", "points"], ["surface", "trail", "traffic"]);
}

/** Match shared objects by their supported source meaning, not JSON key order
 * or the decimal spelling chosen for equivalent authoritative f32 values. */
export function canonicalRegionalObject(object: LayoutObject): string {
  return regionalCanonical(regionalObjectProjection(object));
}

async function bytesHash(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const hash = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map(value => value.toString(16).padStart(2, "0")).join("");
}

/** Copy only fields covered by the current source contract. The fixture
 * exporter never carries model URLs, editor metadata or future object fields. */
function exportObject(object: LayoutObject): LayoutObject {
  return {
    id: object.id, name: object.name, piece: object.piece,
    position: [...object.position], size: [...object.size], yaw: object.yaw,
    color: object.color, locked: object.locked, solid: object.solid,
    parts: object.parts.map(part => ({
      shape: part.shape,
      ...(part.rise === undefined ? {} : { rise: part.rise }),
      position: [...part.position], size: [...part.size],
      ...(part.color === undefined ? {} : { color: part.color }),
      ...(part.solid === undefined ? {} : { solid: part.solid }),
    })),
    ...(object.terrain ? { terrain: {
      columns: object.terrain.columns,
      points: object.terrain.points.map(point => [...point]),
      ...(object.terrain.surface === undefined ? {} : { surface: object.terrain.surface }),
      ...(object.terrain.trail === undefined ? {} : { trail: object.terrain.trail }),
      ...(object.terrain.traffic === undefined ? {} : { traffic: object.terrain.traffic }),
    } } : {}),
  };
}

/** Deterministic encoding used only by the fixed, source-safe fixture builder.
 * There is no publication operation here. Output bytes never contain their
 * descriptor, asset-release ID or the final admitted map_revision. */
export async function exportRegionalPayload(map: MapDocument, sector: RegionalSector): Promise<RegionalPayloadExport> {
  const manifest = validateRegionalManifestStructure(map);
  if (!manifest || !manifest.sectors.includes(sector)) fail("sector is outside the source manifest");
  const layout = map.authored_layout as WorldLayout;
  const members = new Set([...sector.object_ids, ...sector.dependencies]);
  const objects = layout.objects.filter(object => members.has(object.id))
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0).map(exportObject);
  if (objects.length !== members.size || await regionalSourceHash(map, [...members]) !== sector.source_hash)
    fail("source input does not match its sector");
  const payload: RegionalPayload = {
    format: "avensky-regional-sector", version: 1,
    world_id: manifest.world_id, map_id: map.map_id, sector_id: sector.id,
    source_hash: manifest.source_hash, input_hash: sector.source_hash, objects,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload) + "\n");
  if (bytes.byteLength > MAX_REGIONAL_PAYLOAD_BYTES) fail("sector exceeds the byte budget");
  const sha256 = await bytesHash(bytes);
  return { sectorId: sector.id, url: regionalPayloadUrl(manifest.world_id, sector.id, sha256),
    sha256, size: bytes.byteLength, bytes };
}

/** Verify both cold responses and cached bytes before creating render objects.
 * The full admitted source remains available for navigation and comparison;
 * the returned geometry objects come exclusively from the received payload. */
export async function verifyRegionalPayload(
  map: MapDocument,
  sector: RegionalSector,
  bytes: ArrayBuffer,
  signal?: AbortSignal,
): Promise<LayoutObject[]> {
  signal?.throwIfAborted();
  const manifest = validateRegionalManifestStructure(map);
  if (!manifest || manifest.version !== 2 || !manifest.sectors.includes(sector) || !sector.payload)
    fail("a v2 sector descriptor is required");
  const descriptor = sector.payload;
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength !== descriptor.size || bytes.byteLength > MAX_REGIONAL_PAYLOAD_BYTES)
    fail("byte count does not match the descriptor");
  const received = new Uint8Array(bytes);
  if (await bytesHash(received) !== descriptor.sha256) fail("SHA-256 does not match the descriptor");
  signal?.throwIfAborted();
  let decoded: unknown;
  try { decoded = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(received)); }
  catch { fail("invalid UTF-8 JSON"); }
  const payload = fields(decoded, ["format", "version", "world_id", "map_id", "sector_id", "source_hash", "input_hash", "objects"]);
  if (payload.format !== descriptor.format || payload.version !== descriptor.version ||
      payload.world_id !== manifest.world_id || payload.map_id !== map.map_id || payload.sector_id !== sector.id ||
      payload.source_hash !== manifest.source_hash || payload.input_hash !== sector.source_hash)
    fail("payload identity or source input does not match the admitted sector");
  const members = new Set([...sector.object_ids, ...sector.dependencies]);
  if (!Array.isArray(payload.objects) || payload.objects.length !== members.size) fail("incomplete sector membership");
  for (const object of payload.objects) primitiveFields(object);
  const source = map.authored_layout as WorldLayout;
  const parsed = parseLayout({ format: source.format, version: source.version, map_id: source.map_id,
    title: source.title, base: source.base, ground: source.ground, repeat: source.repeat, objects: payload.objects }, map.map_id);
  if (parsed.objects.some(object => !members.has(object.id))) fail("unexpected sector membership");
  const candidate = { ...map, authored_layout: { ...source, objects: parsed.objects } } as MapDocument;
  if (await regionalSourceHash(candidate, [...members]) !== sector.source_hash) fail("decoded sector source hash mismatch");
  signal?.throwIfAborted();
  return parsed.objects;
}
