import isEqual from "lodash-es/isEqual.js";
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

export type SectorEditAcceptance = {
  format: "avensky-sector-edit-acceptance";
  version: 1;
  world_id: string;
  map_id: string;
  manifest_version: SectorAuthoringManifest["version"];
  base_source_hash: string;
  next_source_hash: string;
  sector_id: string;
  object_ids: string[];
  replacements: LayoutObject[];
  participants: {
    sector_id: string;
    base_source_hash: string;
    next_source_hash: string;
  }[];
  connections: {
    id: string;
    feature_id: string;
    owner_sector_id: string;
    sector_ids: string[];
    base_revision: string;
    next_revision: string;
  }[];
};

export type AcceptedSectorEdit = {
  layout: WorldLayout;
  manifest: SectorAuthoringManifest;
  receipt: SectorEditAcceptance;
};

export type SectorOwnershipTransfer = {
  format: "avensky-sector-ownership-transfer";
  version: 1;
  world_id: string;
  map_id: string;
  manifest_version: SectorAuthoringManifest["version"];
  base_source_hash: string;
  next_source_hash: string;
  feature_id: string;
  current_owner_sector_id: string;
  next_owner_sector_id: string;
  participants: {
    sector_id: string;
    base_source_hash: string;
    next_source_hash: string;
  }[];
};

/** Validate the optional authoring manifest carried by one saved project.
 * Runtime residency owns a separate copy; the editor only accepts a complete
 * source-bound contract before exposing sector review controls. */
export function sectorAuthoringManifest(value: unknown, expectedMapId: string): SectorAuthoringManifest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const manifest = clone(value as SectorAuthoringManifest);
  if (manifest.map_id !== expectedMapId || !Array.isArray(manifest.sectors) ||
      !Array.isArray(manifest.shared_features)) return null;
  try {
    for (const sector of manifest.sectors) {
      manifestSector(manifest, sector.id);
      neighborConnections(manifest, sector.id);
    }
    return manifest;
  } catch {
    return null;
  }
}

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

/** Prepare an explicit authoring-only transfer for one shared placement.
 * Every participant supplies both its current and next source revision, so a
 * boundary change cannot be committed through only one sector preview. */
export function prepareSectorOwnershipTransfer(manifest: SectorAuthoringManifest,
  featureId: string, nextOwnerSectorId: string, nextSourceHash: string,
  nextSectorSourceHashes: Readonly<Record<string, string>>): SectorOwnershipTransfer {
  if (!identifier(featureId) || !identifier(nextOwnerSectorId) || !digest(nextSourceHash) ||
      nextSourceHash === manifest.source_hash) throw Error("Invalid sector ownership transfer revision");
  const matches = manifest.shared_features.filter(feature => feature.object_id === featureId);
  if (matches.length !== 1) throw Error("Shared feature ownership transfer requires one existing feature");
  const feature = matches[0];
  if (feature.owner_sector_id === nextOwnerSectorId || !feature.sector_ids.includes(nextOwnerSectorId))
    throw Error("Shared feature ownership transfer requires a different participating owner");
  manifestSector(manifest, feature.owner_sector_id);
  const sectorIds = [...feature.sector_ids].sort();
  if (JSON.stringify(Object.keys(nextSectorSourceHashes).sort()) !== JSON.stringify(sectorIds))
    throw Error("Ownership transfer must revise every participating sector");
  // Reuse the normal boundary validator before recording a transfer proposal.
  for (const sectorId of sectorIds) neighborConnections(manifest, sectorId);
  const sectors = new Map(manifest.sectors.map(sector => [sector.id, sector]));
  const participants = sectorIds.map(sectorId => {
    const sector = sectors.get(sectorId)!;
    const next = nextSectorSourceHashes[sectorId];
    if (!digest(next) || next === sector.source_hash)
      throw Error("Ownership transfer requires a new source hash for every participating sector");
    return { sector_id: sectorId, base_source_hash: sector.source_hash, next_source_hash: next };
  });
  return {
    format: "avensky-sector-ownership-transfer",
    version: 1,
    world_id: manifest.world_id,
    map_id: manifest.map_id,
    manifest_version: manifest.version,
    base_source_hash: manifest.source_hash,
    next_source_hash: nextSourceHash,
    feature_id: featureId,
    current_owner_sector_id: feature.owner_sector_id,
    next_owner_sector_id: nextOwnerSectorId,
    participants,
  };
}

/** Apply a complete authoring manifest revision. This changes ownership
 * metadata only; the stable placement, saved groups and world document stay
 * outside the operation. Runtime residency and persistence remain separate. */
export function applySectorOwnershipTransfer(manifest: SectorAuthoringManifest,
  transfer: SectorOwnershipTransfer): SectorAuthoringManifest {
  if (transfer.format !== "avensky-sector-ownership-transfer" || transfer.version !== 1 ||
      transfer.world_id !== manifest.world_id || transfer.map_id !== manifest.map_id ||
      transfer.manifest_version !== manifest.version || transfer.base_source_hash !== manifest.source_hash) {
    throw Error("Sector ownership transfer is stale");
  }
  const hashes = Object.fromEntries(transfer.participants.map(participant =>
    [participant.sector_id, participant.next_source_hash]));
  const expected = prepareSectorOwnershipTransfer(manifest, transfer.feature_id,
    transfer.next_owner_sector_id, transfer.next_source_hash, hashes);
  const participants = new Map(transfer.participants.map(row => [row.sector_id, row]));
  if (expected.current_owner_sector_id !== transfer.current_owner_sector_id ||
      participants.size !== transfer.participants.length ||
      expected.participants.some(row => participants.get(row.sector_id)?.base_source_hash !== row.base_source_hash))
    throw Error("Invalid or incomplete sector ownership transfer");

  const next = clone(manifest);
  next.source_hash = transfer.next_source_hash;
  const feature = next.shared_features.find(candidate => candidate.object_id === transfer.feature_id)!;
  feature.owner_sector_id = transfer.next_owner_sector_id;
  const nextHashes = new Map(transfer.participants.map(participant =>
    [participant.sector_id, participant.next_source_hash]));
  for (const sector of next.sectors) {
    const sourceHash = nextHashes.get(sector.id);
    if (sourceHash) sector.source_hash = sourceHash;
    if (sector.id === transfer.current_owner_sector_id) {
      sector.object_ids = sector.object_ids.filter(id => id !== transfer.feature_id);
      sector.dependencies = [...sector.dependencies, transfer.feature_id];
    } else if (sector.id === transfer.next_owner_sector_id) {
      sector.dependencies = sector.dependencies.filter(id => id !== transfer.feature_id);
      sector.object_ids = [...sector.object_ids, transfer.feature_id];
    }
  }
  for (const participant of transfer.participants) {
    manifestSector(next, participant.sector_id);
    neighborConnections(next, participant.sector_id);
  }
  return next;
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

function validateLocalReplacement(sector: RegionalSector, connections: readonly SectorNeighborConnection[],
  original: LayoutObject | undefined, replacement: LayoutObject): void {
  const [x, y, z] = replacement.position;
  if (![x, y, z, replacement.yaw, ...replacement.size].every(Number.isFinite))
    throw Error("Invalid sector placement transform");
  if (x >= sector.bounds[0] && x <= sector.bounds[2] && z >= sector.bounds[1] && z <= sector.bounds[3]) return;
  // A shared street may keep its original anchor outside its new owner's bounds.
  if (original && connections.some(c => c.feature_id === replacement.id && c.owner_sector_id === sector.id) &&
      isEqual(original, { ...replacement, name: original.name })) return;
  throw Error("A local edit cannot transfer placement ownership across a sector boundary");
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
    validateLocalReplacement(sector, transaction.connections,
      transaction.base_objects.find(object => object.id === replacement.id), replacement);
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

function validateSectorEditPatch(patch: SectorEditPatch,
  manifest: SectorAuthoringManifest): RegionalSector {
  const sector = assertCurrentManifest(patch, manifest);
  if (patch.format !== "avensky-sector-edit-patch" || patch.version !== 1 ||
      !unique(patch.object_ids) || patch.object_ids.length !== patch.replacements.length ||
      patch.replacements.some((object, index) => object.id !== patch.object_ids[index] ||
        !sector.object_ids.includes(object.id))) {
    throw Error("Invalid sector edit patch");
  }
  return sector;
}

export function applySectorEdit(layout: WorldLayout, patch: SectorEditPatch,
  manifest: SectorAuthoringManifest): WorldLayout {
  const sector = validateSectorEditPatch(patch, manifest);
  if (layout.map_id !== patch.map_id) throw Error("Invalid sector edit patch");
  const replacements = new Map(patch.replacements.map(object => [object.id, clone(object)]));
  const found = new Set<string>();
  const next = clone(layout);
  next.objects = next.objects.map(object => {
    const replacement = replacements.get(object.id);
    if (!replacement) return object;
    validateLocalReplacement(sector, patch.connections, object, replacement);
    found.add(object.id);
    return replacement;
  });
  if (found.size !== replacements.size) throw Error("Sector edit patch references a missing global placement");
  if (JSON.stringify((next.groups ?? []).filter(group => patch.group_ids.includes(group.id)).map(group => group.id)) !==
      JSON.stringify(patch.group_ids)) throw Error("Sector edit patch group identity changed");
  return next;
}

function acceptedSectorEdit(manifest: SectorAuthoringManifest, patch: SectorEditPatch,
  nextSourceHash: string,
  nextSectorSourceHashes: Readonly<Record<string, string>>): {
    manifest: SectorAuthoringManifest;
    receipt: SectorEditAcceptance;
  } {
  validateSectorEditPatch(patch, manifest);
  if (!digest(nextSourceHash) || nextSourceHash === manifest.source_hash || patch.object_ids.length === 0)
    throw Error("Accepted sector edit requires a new complete source revision");

  const changedConnections = patch.connections.filter(connection =>
    patch.object_ids.includes(connection.feature_id));
  const participantIds = new Set([patch.sector_id]);
  for (const connection of changedConnections) {
    for (const sectorId of connection.sector_ids) participantIds.add(sectorId);
  }
  const sortedParticipants = [...participantIds].sort();
  if (JSON.stringify(Object.keys(nextSectorSourceHashes).sort()) !==
      JSON.stringify(sortedParticipants)) {
    throw Error("Accepted sector edit must revise every participating sector");
  }

  const sectors = new Map(manifest.sectors.map(sector => [sector.id, sector]));
  const participants = sortedParticipants.map(sectorId => {
    const sector = sectors.get(sectorId);
    const next = nextSectorSourceHashes[sectorId];
    if (!sector || !digest(next) || next === sector.source_hash)
      throw Error("Accepted sector edit requires a new revision for every participating sector");
    return { sector_id: sectorId, base_source_hash: sector.source_hash,
      next_source_hash: next };
  });

  const next = clone(manifest);
  next.source_hash = nextSourceHash;
  const nextHashes = new Map(participants.map(participant =>
    [participant.sector_id, participant.next_source_hash]));
  for (const sector of next.sectors) {
    const revision = nextHashes.get(sector.id);
    if (revision) sector.source_hash = revision;
  }
  for (const participant of participants) {
    manifestSector(next, participant.sector_id);
    neighborConnections(next, participant.sector_id);
  }
  const nextConnections = new Map(neighborConnections(next, patch.sector_id)
    .map(connection => [connection.id, connection]));
  const connections = changedConnections.map(connection => {
    const updated = nextConnections.get(connection.id);
    if (!updated || updated.feature_id !== connection.feature_id ||
        updated.owner_sector_id !== connection.owner_sector_id ||
        !isEqual(updated.sector_ids, connection.sector_ids)) {
      throw Error("Accepted sector edit changed a stable neighbor connection");
    }
    return { id: connection.id, feature_id: connection.feature_id,
      owner_sector_id: connection.owner_sector_id,
      sector_ids: [...connection.sector_ids], base_revision: connection.revision,
      next_revision: updated.revision };
  });
  return { manifest: next, receipt: {
    format: "avensky-sector-edit-acceptance",
    version: 1,
    world_id: manifest.world_id,
    map_id: manifest.map_id,
    manifest_version: manifest.version,
    base_source_hash: manifest.source_hash,
    next_source_hash: nextSourceHash,
    sector_id: patch.sector_id,
    object_ids: [...patch.object_ids],
    replacements: clone(patch.replacements),
    participants,
    connections,
  } };
}

/** Create the source-bound receipt that an authoring publisher can retain
 * after rebuilding the complete source and every sector touched by a shared
 * placement. Hashes are supplied by that builder; this editor helper neither
 * invents them nor changes an installed world. */
export function prepareSectorEditAcceptance(manifest: SectorAuthoringManifest,
  patch: SectorEditPatch, nextSourceHash: string,
  nextSectorSourceHashes: Readonly<Record<string, string>>): SectorEditAcceptance {
  return acceptedSectorEdit(manifest, patch, nextSourceHash,
    nextSectorSourceHashes).receipt;
}

/** Apply a saved patch and its complete manifest receipt as one pure
 * transaction. Any stale, partial or changed input rejects before either
 * returned document becomes observable to the caller. */
export function applySectorEditAcceptance(layout: WorldLayout,
  manifest: SectorAuthoringManifest, patch: SectorEditPatch,
  receipt: SectorEditAcceptance): AcceptedSectorEdit {
  if (receipt.format !== "avensky-sector-edit-acceptance" || receipt.version !== 1 ||
      receipt.world_id !== manifest.world_id || receipt.map_id !== manifest.map_id ||
      receipt.manifest_version !== manifest.version ||
      receipt.base_source_hash !== manifest.source_hash ||
      receipt.sector_id !== patch.sector_id || !isEqual(receipt.object_ids, patch.object_ids)) {
    throw Error("Sector edit acceptance receipt is stale or invalid");
  }
  const hashes = Object.fromEntries(receipt.participants.map(participant =>
    [participant.sector_id, participant.next_source_hash]));
  if (Object.keys(hashes).length !== receipt.participants.length)
    throw Error("Sector edit acceptance receipt has duplicate participants");
  const expected = acceptedSectorEdit(manifest, patch, receipt.next_source_hash, hashes);
  if (!isEqual(expected.receipt, receipt))
    throw Error("Sector edit acceptance receipt is incomplete or changed");
  return { layout: applySectorEdit(layout, patch, manifest),
    manifest: expected.manifest, receipt: clone(receipt) };
}

/** Validate the latest accepted authoring receipt after a browser project is
 * reopened. The project already contains the accepted layout and manifest,
 * so this check never reapplies the patch or changes either document. */
export function retainedSectorEditAcceptance(layout: WorldLayout,
  manifest: SectorAuthoringManifest, value: unknown): SectorEditAcceptance {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Invalid retained sector edit acceptance receipt");
  const receipt = clone(value as SectorEditAcceptance);
  if (receipt.format !== "avensky-sector-edit-acceptance" || receipt.version !== 1 ||
      receipt.world_id !== manifest.world_id || receipt.map_id !== manifest.map_id ||
      receipt.map_id !== layout.map_id || receipt.manifest_version !== manifest.version ||
      !digest(receipt.base_source_hash) || !digest(receipt.next_source_hash) ||
      receipt.base_source_hash === receipt.next_source_hash ||
      receipt.next_source_hash !== manifest.source_hash || !identifier(receipt.sector_id) ||
      !Array.isArray(receipt.object_ids) || !Array.isArray(receipt.replacements) ||
      !Array.isArray(receipt.participants) || !Array.isArray(receipt.connections) ||
      !unique(receipt.object_ids) || receipt.object_ids.length === 0 ||
      receipt.object_ids.length !== receipt.replacements.length) {
    throw Error("Retained sector edit acceptance does not match the project manifest");
  }
  manifestSector(manifest, receipt.sector_id);

  const objects = new Map(layout.objects.map(object => [object.id, object]));
  if (objects.size !== layout.objects.length || receipt.replacements.some((replacement, index) =>
    replacement.id !== receipt.object_ids[index] ||
    !isEqual(objects.get(replacement.id), replacement))) {
    throw Error("Retained sector edit acceptance does not match the project layout");
  }

  const requiredParticipants = new Set([receipt.sector_id]);
  const currentConnections = new Map(neighborConnections(manifest, receipt.sector_id)
    .map(connection => [connection.id, connection]));
  const expectedConnectionIds = [...currentConnections.values()]
    .filter(connection => receipt.object_ids.includes(connection.feature_id))
    .map(connection => connection.id).sort();
  if (!isEqual(receipt.connections.map(connection => connection?.id).sort(),
    expectedConnectionIds)) {
    throw Error("Retained sector edit acceptance has incomplete neighbor receipts");
  }
  const connectionIds = new Set<string>();
  for (const connection of receipt.connections) {
    if (!identifier(connection.id) || !identifier(connection.feature_id) ||
        !identifier(connection.owner_sector_id) ||
        !receipt.object_ids.includes(connection.feature_id) || connectionIds.has(connection.id) ||
        !Array.isArray(connection.sector_ids) || !unique(connection.sector_ids) ||
        connection.sector_ids.length < 2 || !connection.sector_ids.includes(connection.owner_sector_id) ||
        typeof connection.base_revision !== "string" || typeof connection.next_revision !== "string" ||
        connection.base_revision === connection.next_revision) {
      throw Error("Invalid retained sector edit neighbor receipt");
    }
    connectionIds.add(connection.id);
    const current = currentConnections.get(connection.id);
    if (!current || current.feature_id !== connection.feature_id ||
        current.owner_sector_id !== connection.owner_sector_id ||
        !isEqual(current.sector_ids, connection.sector_ids) ||
        current.revision !== connection.next_revision) {
      throw Error("Retained sector edit acceptance does not match neighbor revisions");
    }
    for (const sectorId of connection.sector_ids) requiredParticipants.add(sectorId);
  }

  const participantIds = receipt.participants.map(participant => participant.sector_id);
  if (!unique(participantIds) || !isEqual([...participantIds].sort(),
    [...requiredParticipants].sort())) {
    throw Error("Retained sector edit acceptance has incomplete participants");
  }
  for (const participant of receipt.participants) {
    const sector = manifestSector(manifest, participant.sector_id);
    if (!digest(participant.base_source_hash) || !digest(participant.next_source_hash) ||
        participant.base_source_hash === participant.next_source_hash ||
        participant.next_source_hash !== sector.source_hash) {
      throw Error("Retained sector edit acceptance does not match sector revisions");
    }
  }
  return receipt;
}

/** Resolve a preview against the current saved copy immediately before editor commit. */
export function applyReviewedSectorEdit(layout: WorldLayout, preview: SectorEditTransaction,
  manifest: SectorAuthoringManifest): WorldLayout {
  const patch = saveSectorEdit(preview, manifest);
  const current = beginSectorEdit(layout, manifest, preview.sector_id);
  if (!isEqual(current.base_objects, preview.base_objects) || !isEqual(current.groups, preview.groups)) {
    throw Error("Sector placements or groups changed during review");
  }
  return applySectorEdit(layout, patch, manifest);
}

/** Carry a private preview across a revision confined to other sectors.
 * Saved patches still require their exact manifest revision. */
export function refreshSectorReview(layout: WorldLayout, preview: SectorEditTransaction,
  before: SectorAuthoringManifest, after: SectorAuthoringManifest): SectorEditTransaction {
  const patch = saveSectorEdit(preview, before);
  const { sectors: oldSectors, source_hash: oldHash, ...oldHeader } = before;
  const { sectors: newSectors, source_hash: newHash, ...newHeader } = after;
  if (!isEqual(oldHeader, newHeader) || !isEqual(manifestSector(before, preview.sector_id),
      manifestSector(after, preview.sector_id))) throw Error("Sector authoring transaction is stale");
  const oldRevisions = new Map(oldSectors.map(sector => [sector.id, sector.source_hash]));
  const sectorRevisionChanged = oldRevisions.size !== newSectors.length ||
    newSectors.some(sector => oldRevisions.get(sector.id) !== sector.source_hash);
  if ((oldHash !== newHash) !== sectorRevisionChanged) {
    throw Error("Manifest and sector revisions disagree");
  }
  const current = beginSectorEdit(layout, after, preview.sector_id);
  if (!isEqual(current.connections, preview.connections) || !isEqual(current.groups, preview.groups) ||
      !isEqual(current.base_objects, preview.base_objects)) throw Error("Sector review inputs changed");
  return previewSectorEdit(current, patch.replacements, after);
}
