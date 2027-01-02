import { BufferAttribute, BufferGeometry } from "three";

export type Sector = [string, [number, number], [number, number]];
export type SurfaceManifest = {
  version: number; sector_m: number; map_id: string; map_revision: string;
  manifest_sha256: string; collision_sha256: string; sectors: Record<string, Sector>;
  road_paint?: Record<string, string>;
};
export const digestPattern = /^[0-9a-f]{64}$/;
export function privateSurfaceEnabled(mapId: string, visible: boolean, registered: boolean, pin: string | undefined) {
  return visible && registered && mapId === "binational_practice" && !!pin && digestPattern.test(pin);
}

// Both installations use the same authored map revision. Select a second
// trusted visual digest only from the signed-in regional installation receipt.
const pointLoma = {
  revision: "60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87",
  manifest: "d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f",
  collision: "3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c",
  visual: "0b2c2a0b49d2c9f16e51b81ac9253af395b55d3d4f565cdb4df15f25ec5693af",
};

// Keep the native overlay out of untrusted, decoded manifest fields. A
// receipt is required even if a cached sector also exists in an older room.
export const strandFurnitureInstallations = new WeakSet<SurfaceManifest>();
export const caysBayInstallations = new WeakSet<SurfaceManifest>();
export const caysCrossingInstallations = new WeakSet<SurfaceManifest>();
export const streetGroundInstallations = new WeakSet<SurfaceManifest>();
export const ibEighthInstallations = new WeakSet<SurfaceManifest>();
export const ibGroundInstallations = new WeakSet<SurfaceManifest>();
export const palmExit4Installations = new WeakSet<SurfaceManifest>();
export const palmStationInstallations = new WeakSet<SurfaceManifest>();
export const palmWestInstallations = new WeakSet<SurfaceManifest>();
export const palmRainbowInstallations = new WeakSet<SurfaceManifest>();
export const ibWorkshopInstallations = new WeakSet<SurfaceManifest>();
export const ibShoreInstallations = new WeakSet<SurfaceManifest>();
export const bajaTrailInstallations = new WeakSet<SurfaceManifest>();
export const palmCrossings = new WeakSet<SurfaceManifest>();
export const palmInstallations = new WeakSet<SurfaceManifest>();
export function bindPalmInstallation(manifest: SurfaceManifest, receipt: Record<string, unknown>) {
  const native = receipt.native as Record<string, unknown> | undefined;
  const active = native?.exit_5a === true && native.halted === false
    && native.source === "regional_mixed" && manifest.map_revision === pointLoma.revision
    && manifest.manifest_sha256 === pointLoma.manifest && native.manifest_sha256 === pointLoma.manifest
    && manifest.collision_sha256 === pointLoma.collision && native.collision_sha256 === pointLoma.collision;
  const caysExtended = active && native?.cays_bay_repair === 2;
  const caysBay = caysExtended || (active && native?.cays_bay_repair === 1);
  const ground = active && native?.street_ground === 1;
  const ibGround = ground && native?.ib_ground === 1;
  const eighth = ibGround && native?.ib_eighth === 1;
  const crossing = active && native?.palm_crossing === 1 && native.palm_avenue === 2 && native.palm_north === 1
    && native.palm_streets === 1;
  const station = crossing && native?.palm_station === 1;
  const west = crossing && native?.palm_west === 1;
  const exit4 = west && native?.palm_exit4 === 1;
  const rainbow = west && native?.palm_rainbow === 1;
  const shore = eighth && west && native?.ib_shore_roads === 1;
  const workshops = shore && native?.ib_workshops === 1;
  const trail = west && native?.baja_trail === 1;
  const furniture = caysExtended && rainbow && native?.strand_furniture === 1;
  if (strandFurnitureInstallations.has(manifest) === furniture &&
      caysCrossingInstallations.has(manifest) === caysExtended &&
      caysBayInstallations.has(manifest) === caysBay && streetGroundInstallations.has(manifest) === ground &&
      ibEighthInstallations.has(manifest) === eighth &&
      ibGroundInstallations.has(manifest) === ibGround &&
      palmInstallations.has(manifest) === active && palmCrossings.has(manifest) === crossing &&
      palmWestInstallations.has(manifest) === west && palmExit4Installations.has(manifest) === exit4 &&
      ibShoreInstallations.has(manifest) === shore &&
      ibWorkshopInstallations.has(manifest) === workshops &&
      bajaTrailInstallations.has(manifest) === trail &&
      palmRainbowInstallations.has(manifest) === rainbow && palmStationInstallations.has(manifest) === station) return manifest;
  const selected = { ...manifest };
  if (active) palmInstallations.add(selected);
  if (furniture) strandFurnitureInstallations.add(selected);
  if (ground) streetGroundInstallations.add(selected);
  if (caysBay) caysBayInstallations.add(selected);
  if (caysExtended) caysCrossingInstallations.add(selected);
  if (eighth) ibEighthInstallations.add(selected);
  if (ibGround) ibGroundInstallations.add(selected);
  if (crossing) palmCrossings.add(selected);
  if (station) palmStationInstallations.add(selected);
  if (west) palmWestInstallations.add(selected);
  if (exit4) palmExit4Installations.add(selected);
  if (rainbow) palmRainbowInstallations.add(selected);
  if (shore) ibShoreInstallations.add(selected);
  if (workshops) ibWorkshopInstallations.add(selected);
  if (trail) bajaTrailInstallations.add(selected);
  return selected;
}

// The estimates use the 1:1 coastal frame only. A matching public map
// ID by itself is insufficient to position the shoreline.
export function usesCoastalFrame(manifest: SurfaceManifest) {
  if (manifest.map_revision !== pointLoma.revision) return false;
  return (manifest.manifest_sha256 === pointLoma.manifest && manifest.collision_sha256 === pointLoma.collision)
    || (manifest.manifest_sha256 === "46e8f286c2ce06a270cd74ee6e7d72558b2b0fc2e02d8cf914942291614dddcf"
      && manifest.collision_sha256 === "3145e473aa2fcf345a56e43b58d827225af20f08755a5c9b47ed370e3157b121");
}

export function selectSurfacePin(
  pin: string | undefined, receipt: Record<string, unknown>, world: number, revision: string,
) {
  const native = receipt.native as Record<string, unknown> | undefined;
  if (!pin || !digestPattern.test(pin) || native?.source !== "regional_mixed" || native.halted !== false
    || receipt.map !== "binational_practice" || receipt.world_id !== world || receipt.map_revision !== revision) return null;
  if (native.manifest_sha256 !== pointLoma.manifest && native.collision_sha256 !== pointLoma.collision) {
    return pin === pointLoma.visual ? null : pin;
  }
  return native.manifest_sha256 === pointLoma.manifest && native.collision_sha256 === pointLoma.collision
    && revision === pointLoma.revision && receipt.main_world_id === world
    && typeof receipt.profile_id === "string" && receipt.profile_id.length > 0 ? pointLoma.visual : null;
}

export function validManifest(value: unknown): value is SurfaceManifest {
  if (!value || typeof value !== "object") return false;
  const m = value as SurfaceManifest;
  if (m.version !== 1 || m.sector_m !== 160 || m.map_id !== "binational_practice"
    || !digestPattern.test(m.map_revision) || !digestPattern.test(m.manifest_sha256) || !digestPattern.test(m.collision_sha256)
    || !m.sectors || typeof m.sectors !== "object" || Array.isArray(m.sectors)) return false;
  const entries = Object.entries(m.sectors);
  if (m.road_paint !== undefined) {
    if (!m.road_paint || typeof m.road_paint !== "object" || Array.isArray(m.road_paint)) return false;
    const paint = Object.entries(m.road_paint);
    const surfaces = new Set(entries.map(([, sector]) => Array.isArray(sector) ? sector[0] : null));
    if (paint.length > entries.length || !paint.every(([key, digest]) =>
      Object.hasOwn(m.sectors, key) && typeof digest === "string" && digestPattern.test(digest) && !surfaces.has(digest))) return false;
  }
  return entries.length > 0 && entries.length <= 10000 && entries.every(([key, sector]) => {
    if (!/^-?\d+_-?\d+$/.test(key) || !Array.isArray(sector) || sector.length !== 3 || !digestPattern.test(sector[0])) return false;
    const [, min, max] = sector;
    return Array.isArray(min) && min.length === 2 && min.every(Number.isFinite)
      && Array.isArray(max) && max.length === 2 && max.every(Number.isFinite) && min[0] <= max[0] && min[1] <= max[1];
  });
}

export async function checkedBytes(url: string, digest: string, signal: AbortSignal) {
  if (!digestPattern.test(digest)) throw Error("Unknown surface revision");
  const response = await fetch(url, { signal, credentials: "same-origin", redirect: "error" });
  if (!response.ok) throw Error("Private surface unavailable");
  const data = await response.arrayBuffer();
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  if (Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("") !== digest)
    throw Error("Private surface changed");
  return data;
}

export function matchesRoom(manifest: SurfaceManifest, receipt: Record<string, unknown>, world: number, revision: string) {
  const native = receipt.native as Record<string, unknown> | undefined;
  return manifest.version === 1 && manifest.sector_m === 160 && manifest.map_id === "binational_practice"
    && receipt.map === manifest.map_id && receipt.world_id === world && revision === manifest.map_revision
    && receipt.map_revision === revision && native?.source === "regional_mixed" && native.halted === false
    && native.manifest_sha256 === manifest.manifest_sha256 && native.collision_sha256 === manifest.collision_sha256;
}

export function decodeSector(data: ArrayBuffer, paint = false) {
  const view = new DataView(data);
  if (new TextDecoder().decode(new Uint8Array(data, 0, 8)) !== (paint ? "AVMARK01" : "AVSURF01")) throw Error("Unknown visual sector");
  let at = 8;
  const layers: { layer: number; geometry: BufferGeometry }[] = [];
  try {
    for (let layer = 1; layer <= (paint ? 3 : 2); layer++) {
      const nv = view.getUint32(at, true), nf = view.getUint32(at + 4, true);
      at += 8;
      if (at + 12 * (nv + nf) > data.byteLength || Boolean(nv) !== Boolean(nf)) throw Error("Invalid sector bounds");
      if (!nv) continue;
      const vertices = new Float32Array(data, at, 3 * nv);
      at += 12 * nv;
      const faces = new Uint32Array(data, at, 3 * nf);
      at += 12 * nf;
      if (faces.some(v => v >= nv)) throw Error("Invalid sector face");
      const geometry = new BufferGeometry();
      layers.push({ layer, geometry });
      geometry.setAttribute("position", new BufferAttribute(vertices, 3));
      geometry.setIndex(new BufferAttribute(faces, 1));
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    }
    if (at !== data.byteLength) throw Error("Trailing surface data");
    return layers;
  } catch (error) {
    layers.forEach(({ geometry }) => geometry.dispose());
    throw error;
  }
}

export function sectorsNear(manifest: SurfaceManifest, x: number, z: number) {
  const radius = 215;
  return Object.entries(manifest.sectors).flatMap(([, [digest, min, max]]) => {
    const dx = Math.max(0, min[0]-x, x-max[0]), dz = Math.max(0, min[1]-z, z-max[1]);
    return dx*dx + dz*dz <= radius*radius ? [{ digest, distance: dx*dx + dz*dz }] : [];
  }).sort((a,b) => a.distance - b.distance).slice(0, 20).map(s => s.digest);
}
