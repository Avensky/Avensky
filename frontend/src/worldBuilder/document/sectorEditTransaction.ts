import type { LayoutGroup, LayoutObject, WorldLayout } from "./layoutDocument.ts";

const MAX_SECTOR_OBJECTS = 2_048;
const MAX_ACTIVE_PREVIEW_OBJECTS = 2_048;
const MAX_ACTIVE_PREVIEW_BYTES = 8 * 1024 * 1024;

type RegionalSector = {
  id: string;
  bounds: [number, number, number, number];
  object_ids: string[];
  dependencies: string[];
  source_hash: string;
};

/** The authoring subset of the installed U4 regional manifest contract. */
export type SectorAuthoringManifest = {
  format: "avensky-regional-manifest";
  version: 1 | 2 | 3;
  world_id: string;
  map_id: string;
  source_hash: string;
  sectors: RegionalSector[];
  shared_features: {
    object_id: string;
    owner_sector_id: string;
    sector_ids: string[];
  }[];
};

export type SectorNeighborConnection = {
  id: string;
  feature_id: string;
  owner_sector_id: string;
  sector_ids: string[];
  revision: string;
};

export type SectorEditTransaction = {
  format: "avensky-sector-edit-transaction";
  version: 1;
  world_id: string;
  map_id: string;
  manifest_version: SectorAuthoringManifest["version"];
  source_hash: string;
  sector_id: string;
  sector_source_hash: string;
  owner_object_ids: string[];
  borrowed_object_ids: string[];
  group_ids: string[];
  connections: SectorNeighborConnection[];
  base_objects: LayoutObject[];
  preview_objects: LayoutObject[];
  groups: LayoutGroup[];
};

export type SectorEditPatch = {
  format: "avensky-sector-edit-patch";
  version: 1;
  world_id: string;
  map_id: string;
  manifest_version: SectorAuthoringManifest["version"];
  source_hash: string;
  sector_id: string;
  sector_source_hash: string;
  object_ids: string[];
  replacements: LayoutObject[];
  group_ids: string[];
  connections: SectorNeighborConnection[];
};

const identifier = (value: string) => /^[A-Za-z0-9_-]{1,96}$/.test(value);
const digest = (value: string) => /^[a-f0-9]{64}$/.test(value);
const unique = (values: readonly string[]) => new Set(values).size === values.length;
const clone = <T>(value: T): T => structuredClone(value);
const encodedBytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

function validateSector(sector: RegionalSector): void {
  if (!identifier(sector.id) || !digest(sector.source_hash) ||
      sector.bounds.length !== 4 || sector.bounds.some(value => !Number.isFinite(value)) ||
      sector.bounds[0] >= sector.bounds[2] || sector.bounds[1] >= sector.bounds[3] ||
      !unique(sector.object_ids) || !unique(sector.dependencies) ||
      sector.object_ids.some(id => !identifier(id)) || sector.dependencies.some(id => !identifier(id)) ||
      sector.dependencies.some(id => sector.object_ids.includes(id))) {
    throw Error("Invalid regional sector authoring contract");
  }
  if (sector.object_ids.length > MAX_SECTOR_OBJECTS) throw Error("Sector exceeds the active authoring object guard");
}

function manifestSector(manifest: SectorAuthoringManifest, sectorId: string): RegionalSector {
  if (manifest.format !== "avensky-regional-manifest" || ![1, 2, 3].includes(manifest.version) ||
      !identifier(manifest.world_id) || !identifier(manifest.map_id) || !digest(manifest.source_hash) ||
      !identifier(sectorId) || !unique(manifest.sectors.map(sector => sector.id))) {
    throw Error("Invalid regional authoring manifest");
  }
  const sector = manifest.sectors.find(candidate => candidate.id === sectorId);
  if (!sector) throw Error("Unknown regional authoring sector");
  validateSector(sector);
  return sector;
}

function neighborConnections(manifest: SectorAuthoringManifest, sectorId: string): SectorNeighborConnection[] {
  const sectors = new Map(manifest.sectors.map(sector => [sector.id, sector]));
  const seen = new Set<string>();
  return manifest.shared_features.filter(feature => feature.sector_ids.includes(sectorId)).map(feature => {
    if (!identifier(feature.object_id) || !identifier(feature.owner_sector_id) ||
        !unique(feature.sector_ids) || feature.sector_ids.length < 2 ||
        !feature.sector_ids.includes(feature.owner_sector_id) || seen.has(feature.object_id)) {
      throw Error("Invalid regional shared-feature connection");
    }
    seen.add(feature.object_id);
    const owner = sectors.get(feature.owner_sector_id);
    if (!owner || !owner.object_ids.includes(feature.object_id)) throw Error("Shared feature has no owning sector");
    const participants = [...feature.sector_ids].sort().map(id => {
      const sector = sectors.get(id);
      if (!sector) throw Error("Shared feature references an unknown sector");
      validateSector(sector);
      if (id !== feature.owner_sector_id && !sector.dependencies.includes(feature.object_id))
        throw Error("Borrowing sector is missing its shared-feature dependency");
      return `${id}@${sector.source_hash}`;
    });
    return {
      id: `regional-shared-${feature.object_id}`,
      feature_id: feature.object_id,
      owner_sector_id: feature.owner_sector_id,
      sector_ids: [...feature.sector_ids].sort(),
      revision: `u4-v${manifest.version}:${participants.join("+")}`,
    };
  }).sort((a, b) => a.id.localeCompare(b.id));
}

function activeGroups(layout: WorldLayout, active: Set<string>): LayoutGroup[] {
  return clone((layout.groups ?? []).filter(group => group.objectIds.some(id => active.has(id))));
}

function validatePreviewBudget(transaction: Pick<SectorEditTransaction, "preview_objects" | "groups">): void {
  if (transaction.preview_objects.length > MAX_ACTIVE_PREVIEW_OBJECTS)
    throw Error("Sector preview exceeds the active authoring object guard");
  if (encodedBytes({ objects: transaction.preview_objects, groups: transaction.groups }) > MAX_ACTIVE_PREVIEW_BYTES)
    throw Error("Sector preview exceeds the active authoring byte guard");
}

function assertCurrentManifest(transaction: SectorEditTransaction | SectorEditPatch,
  manifest: SectorAuthoringManifest): RegionalSector {
  const sector = manifestSector(manifest, transaction.sector_id);
  if (manifest.world_id !== transaction.world_id || manifest.map_id !== transaction.map_id ||
      manifest.version !== transaction.manifest_version || manifest.source_hash !== transaction.source_hash ||
      sector.source_hash !== transaction.sector_source_hash) {
    throw Error("Sector authoring transaction is stale");
  }
  const currentConnections = neighborConnections(manifest, transaction.sector_id);
  if (JSON.stringify(currentConnections) !== JSON.stringify(transaction.connections))
    throw Error("Sector neighbor connection revision changed");
  return sector;
}

export function beginSectorEdit(layout: WorldLayout, manifest: SectorAuthoringManifest,
  sectorId: string): SectorEditTransaction {
  const sector = manifestSector(manifest, sectorId);
  if (layout.map_id !== manifest.map_id) throw Error("Regional layout and manifest map IDs differ");
  const objects = new Map<string, LayoutObject>();
  for (const object of layout.objects) {
    if (!identifier(object.id) || objects.has(object.id)) throw Error("Invalid or duplicate global placement ID");
    objects.set(object.id, object);
  }
  const activeIds = [...sector.object_ids, ...sector.dependencies];
  const previewObjects = activeIds.map(id => {
    const object = objects.get(id);
    if (!object) throw Error("Regional sector references a missing global placement");
    return clone(object);
  });
  const active = new Set(activeIds);
  const groups = activeGroups(layout, active);
  const transaction: SectorEditTransaction = {
    format: "avensky-sector-edit-transaction",
    version: 1,
    world_id: manifest.world_id,
    map_id: manifest.map_id,
    manifest_version: manifest.version,
    source_hash: manifest.source_hash,
    sector_id: sector.id,
    sector_source_hash: sector.source_hash,
    owner_object_ids: [...sector.object_ids],
    borrowed_object_ids: [...sector.dependencies],
    group_ids: groups.map(group => group.id),
    connections: neighborConnections(manifest, sector.id),
    base_objects: clone(previewObjects),
    preview_objects: previewObjects,
    groups,
  };
  validatePreviewBudget(transaction);
  return transaction;
}

export function previewSectorEdit(transaction: SectorEditTransaction,
  replacements: readonly LayoutObject[], manifest: SectorAuthoringManifest): SectorEditTransaction {
  const sector = assertCurrentManifest(transaction, manifest);
  const ownerIds = new Set(transaction.owner_object_ids);
  const borrowedIds = new Set(transaction.borrowed_object_ids);
  const seen = new Set<string>();
  for (const replacement of replacements) {
    if (!ownerIds.has(replacement.id) || borrowedIds.has(replacement.id))
      throw Error("Only owner-sector placements may be edited");
    if (seen.has(replacement.id)) throw Error("Duplicate sector edit placement");
    seen.add(replacement.id);
    const [x,, z] = replacement.position;
    if (![x, z, replacement.yaw, ...replacement.size].every(Number.isFinite) ||
        x < sector.bounds[0] || x > sector.bounds[2] || z < sector.bounds[1] || z > sector.bounds[3]) {
      throw Error("A local edit cannot transfer placement ownership across a sector boundary");
    }
  }
  const changed = new Map(replacements.map(object => [object.id, clone(object)]));
  const next = clone(transaction);
  next.preview_objects = next.preview_objects.map(object => changed.get(object.id) ?? object);
  validatePreviewBudget(next);
  return next;
}

export function saveSectorEdit(transaction: SectorEditTransaction,
  manifest: SectorAuthoringManifest): SectorEditPatch {
  const sector = assertCurrentManifest(transaction, manifest);
  if (transaction.format !== "avensky-sector-edit-transaction" || transaction.version !== 1 ||
      !unique(transaction.owner_object_ids) || !unique(transaction.borrowed_object_ids) ||
      transaction.owner_object_ids.some(id => !sector.object_ids.includes(id)) ||
      transaction.borrowed_object_ids.some(id => !sector.dependencies.includes(id)) ||
      JSON.stringify(transaction.group_ids) !== JSON.stringify(transaction.groups.map(group => group.id))) {
    throw Error("Invalid sector authoring transaction");
  }
  const bases = new Map(transaction.base_objects.map(object => [object.id, object]));
  const previews = new Map(transaction.preview_objects.map(object => [object.id, object]));
  const activeIds = [...transaction.owner_object_ids, ...transaction.borrowed_object_ids];
  if (!unique(activeIds) || activeIds.some(id => !bases.has(id) || !previews.has(id)) ||
      bases.size !== activeIds.length || previews.size !== activeIds.length) {
    throw Error("Sector transaction changed stable placement IDs");
  }
  validatePreviewBudget(transaction);
  const replacements = transaction.owner_object_ids.filter(id =>
    JSON.stringify(bases.get(id)) !== JSON.stringify(previews.get(id))).map(id => clone(previews.get(id)!));
  return {
    format: "avensky-sector-edit-patch",
    version: 1,
    world_id: transaction.world_id,
    map_id: transaction.map_id,
    manifest_version: transaction.manifest_version,
    source_hash: transaction.source_hash,
    sector_id: transaction.sector_id,
    sector_source_hash: transaction.sector_source_hash,
    object_ids: replacements.map(object => object.id),
    replacements,
    group_ids: [...transaction.group_ids],
    connections: clone(transaction.connections),
  };
}

export function applySectorEdit(layout: WorldLayout, patch: SectorEditPatch,
  manifest: SectorAuthoringManifest): WorldLayout {
  const sector = assertCurrentManifest(patch, manifest);
  if (patch.format !== "avensky-sector-edit-patch" || patch.version !== 1 ||
      !unique(patch.object_ids) || patch.object_ids.length !== patch.replacements.length ||
      patch.replacements.some((object, index) => object.id !== patch.object_ids[index] ||
        !sector.object_ids.includes(object.id))) {
    throw Error("Invalid sector edit patch");
  }
  const replacements = new Map(patch.replacements.map(object => [object.id, clone(object)]));
  const found = new Set<string>();
  const next = clone(layout);
  next.objects = next.objects.map(object => {
    const replacement = replacements.get(object.id);
    if (!replacement) return object;
    found.add(object.id);
    return replacement;
  });
  if (found.size !== replacements.size) throw Error("Sector edit patch references a missing global placement");
  if (JSON.stringify((next.groups ?? []).filter(group => patch.group_ids.includes(group.id)).map(group => group.id)) !==
      JSON.stringify(patch.group_ids)) throw Error("Sector edit patch group identity changed");
  return next;
}
