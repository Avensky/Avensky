import { socialPacket } from "../../net/socialPacket.ts";
import type { MapDocument } from "./mapDocument.ts";

export const LIVE_EDITOR_REQUEST_BYTES = 1024 * 1024;
export const LIVE_EDITOR_DOCUMENT_BYTES = 2 * 1024 * 1024;
export const LIVE_EDITOR_UPSERTS = 2048;
export const INSTALLED_EDITOR_MAP = "binational_practice";

type JsonRecord = Record<string, unknown>;
export type EditorApplyOptions = { world_id?: number; test_vehicle?: string; runway_id?: string };
export type InstalledEditorBase = {
  map_id: typeof INSTALLED_EDITOR_MAP;
  sha256: string;
  document: MapDocument;
};
export type EditorApplyRequest = EditorApplyOptions & {
  document: MapDocument;
  installed_base?: { map_id: typeof INSTALLED_EDITOR_MAP; sha256: string; remove: string[] };
};
const encoder = new TextEncoder();
const bytes = (value: unknown) => encoder.encode(JSON.stringify(value)).byteLength;
const record = (value: unknown, label: string): JsonRecord => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error(`${label} must be an object.`);
  return value as JsonRecord;
};

function layoutObjects(document: MapDocument, label: string) {
  if (document.authored_layout === undefined) return [];
  const layout = record(document.authored_layout, `${label} layout`);
  if (layout.map_id !== document.map_id) throw Error(`${label} layout belongs to a different map.`);
  if (!Array.isArray(layout.objects)) throw Error(`${label} layout needs its complete object list.`);
  const ids = new Set<string>();
  return layout.objects.map(value => {
    const item = record(value, `${label} piece`);
    if (typeof item.id !== "string" || !/^[\w-]{1,96}$/.test(item.id) || ids.has(item.id))
      throw Error(`${label} contains an invalid, missing or duplicate piece ID.`);
    ids.add(item.id);
    return item as JsonRecord & { id: string };
  });
}

export function isTerrainPilot(document: MapDocument) {
  const meta = document.metadata;
  const layout = document.authored_layout as { objects?: { id?: string }[] } | undefined;
  return !!(meta && typeof meta === "object" && "terrain_test" in meta) ||
    (Array.isArray(layout?.objects) && layout.objects.some(o => typeof o?.id === "string" && o.id.startsWith("silver-strand-1to1-pilot-")));
}

function nativeLayout(document: MapDocument, label: string) {
  const layout = record(document.authored_layout, `${label} layout`);
  if (document.map_id !== INSTALLED_EDITOR_MAP || layout.map_id !== INSTALLED_EDITOR_MAP ||
      layout.format !== "avenlab-world-layout" || layout.version !== 1 || layout.base !== "replace" || layout.repeat !== false)
    throw Error("Installed-base editing requires the complete installed San Diego–Baja world.");
  return layout;
}

/** JSON object member order is immaterial; array order and every authored value are retained. */
function structuralKey(value: unknown): string {
  return JSON.stringify(value, (_key, entry) => entry && typeof entry === "object" && !Array.isArray(entry)
    ? Object.fromEntries(Object.keys(entry).sort().map(key => [key, entry[key]])) : entry);
}

export function editorApplyCommand(request: EditorApplyRequest) {
  return ["editor_apply", request] as const;
}

/** Includes the envelope added by requestSocial, reserving its longest safe sequence ID. */
export function editorApplyRequestBytes(request: EditorApplyRequest) {
  return bytes(socialPacket(...editorApplyCommand(request), "social-" + Number.MAX_SAFE_INTEGER));
}

export function needsInstalledEditorBase(document: MapDocument, options: EditorApplyOptions = {}) {
  const needed = layoutObjects(document, "Draft").length > LIVE_EDITOR_UPSERTS ||
    editorApplyRequestBytes({ ...options, document }) > LIVE_EDITOR_REQUEST_BYTES;
  return document.map_id === INSTALLED_EDITOR_MAP && needed;
}

/** Hash the fetched bytes, including whitespace/newline. The server
 * verifies this against its compiled installed source; no client URL is submitted. */
export async function prepareInstalledEditorBase(raw: ArrayBuffer): Promise<InstalledEditorBase> {
  if (raw.byteLength > LIVE_EDITOR_DOCUMENT_BYTES) throw Error("The installed editor source exceeds the 2 MiB document limit.");
  const source = raw.slice(0);
  const document = record(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(source)), "Installed source") as MapDocument;
  if (document.schema_version !== 2) throw Error("The installed editor source needs schema 2.");
  nativeLayout(document, "Installed source");
  layoutObjects(document, "Installed source");
  const digest = await crypto.subtle.digest("SHA-256", source);
  const sha256 = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
  return { map_id: INSTALLED_EDITOR_MAP, sha256, document };
}

/** Keep small requests unchanged. A large installed-world request carries full
 * headers plus bounded upserts/removals; the server saves the resolved full map. */
export function encodeEditorApplyRequest(document: MapDocument, options: EditorApplyOptions = {}, base?: InstalledEditorBase): EditorApplyRequest {
  const objects = layoutObjects(document, "Draft");
  if (isTerrainPilot(document)) {
    if (options.world_id !== undefined || base) throw Error("Silver Strand is for a test session only.");
    const meta = record(record(document.metadata, "Metadata").terrain_test, "Terrain test");
    if (document.map_id !== INSTALLED_EDITOR_MAP || meta.horizontalScale !== 1 || meta.verticalScale !== 1 ||
        meta.gameZeroNavd88 !== 2 || meta.waterRegistered !== false)
      throw Error("Reload the 1:1 Silver Strand land test.");
  }
  if (bytes(document) > LIVE_EDITOR_DOCUMENT_BYTES) throw Error("This world exceeds the 2 MiB resolved document limit. Reduce its detail before testing.");
  const full = { ...options, document };
  if (objects.length <= LIVE_EDITOR_UPSERTS && editorApplyRequestBytes(full) <= LIVE_EDITOR_REQUEST_BYTES) return full;
  if (document.map_id !== INSTALLED_EDITOR_MAP)
    throw Error(objects.length > LIVE_EDITOR_UPSERTS
      ? "Live tests allow 2,048 pieces. Use fewer blocks or less scenery."
      : "This district exceeds the 1 MiB live request limit. Reduce its detail before testing.");
  const layout = nativeLayout(document, "Draft");
  if (!base) throw Error("Load the installed San Diego–Baja source before testing this large world.");
  if (base.map_id !== INSTALLED_EDITOR_MAP || !/^[0-9a-f]{64}$/.test(base.sha256)) throw Error("Invalid installed-world source identity. Reload the editor.");
  nativeLayout(base.document, "Installed source");
  const original = layoutObjects(base.document, "Installed source"), originalById = new Map(original.map(item => [item.id, item]));
  const currentIds = new Set(objects.map(item => item.id));
  const remove = original.filter(item => !currentIds.has(item.id)).map(item => item.id);
  const upserts = objects.filter(item => {
    const before = originalById.get(item.id);
    return !before || structuralKey(before) !== structuralKey(item);
  });
  if (upserts.length > LIVE_EDITOR_UPSERTS)
    throw Error("This edit changes more than 2,048 pieces. Apply a smaller set of changes to the installed world.");
  // The native resolver replaces in place and appends new IDs. Do not silently
  // reorder a draft whose existing piece order has meaning to the author.
  const resolvedIds = [...original.filter(item => currentIds.has(item.id)).map(item => item.id),
    ...objects.filter(item => !originalById.has(item.id)).map(item => item.id)];
  if (resolvedIds.some((id, index) => id !== objects[index]?.id))
    throw Error("Large installed-world edits must retain existing piece order and append new pieces.");
  const request: EditorApplyRequest = { ...options,
    document: { ...document, authored_layout: { ...layout, objects: upserts } },
    installed_base: { map_id: INSTALLED_EDITOR_MAP, sha256: base.sha256, remove },
  };
  if (editorApplyRequestBytes(request) > LIVE_EDITOR_REQUEST_BYTES)
    throw Error("This edit exceeds the 1 MiB live request limit. Apply a smaller set of changes or reduce detail.");
  return request;
}
