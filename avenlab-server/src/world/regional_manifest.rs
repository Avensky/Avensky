//! Optional, bounded regional contract for primitive authored maps.
//! V1 binds derivation inputs. V2 also binds explicit client payload descriptors
//! into the admitted map revision; the authoritative collision remains complete.

use std::collections::{BTreeSet, HashMap, HashSet};
use anyhow::{ensure, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use super::authored_layout::{LayoutObject, PartShape};
use super::block_colliders::{BlockColliderFile, MapLayout, WorldSky};

const MAX_REGIONAL_PAYLOAD_BYTES: u64 = 8 * 1024 * 1024;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct CoordinateFrame {
    pub id: String,
    pub units: String,
    pub up_axis: String,
    pub horizontal_scale: f64,
    pub vertical_scale: f64,
    pub origin: [f64; 3],
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct RegionalPayloadDescriptor {
    pub format: String,
    pub version: u32,
    pub url: String,
    pub sha256: String,
    pub size: u64,
}

// An absent field preserves v1 serialization. Explicit null is not an absent
// descriptor and must not silently turn a v2 map into local preparation.
fn deserialize_payload<'de, D>(deserializer: D) -> std::result::Result<Option<RegionalPayloadDescriptor>, D::Error>
where D: serde::Deserializer<'de> {
    RegionalPayloadDescriptor::deserialize(deserializer).map(Some)
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct RegionalSector {
    pub id: String,
    pub bounds: [f32; 4],
    pub object_ids: Vec<String>,
    pub dependencies: Vec<String>,
    pub source_hash: String,
    #[serde(default, skip_serializing_if = "Option::is_none", deserialize_with = "deserialize_payload")]
    pub payload: Option<RegionalPayloadDescriptor>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct RegionalArtifact {
    pub sector_id: String,
    pub kind: String,
    pub contract: String,
    pub input_hash: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct SharedFeature {
    pub object_id: String,
    pub owner_sector_id: String,
    pub sector_ids: Vec<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct RegionalAnchor {
    pub id: String,
    pub sector_id: String,
    pub surface_id: String,
    pub deck_id: String,
    pub position: [f32; 3],
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct RegionalManifest {
    pub format: String,
    pub version: u32,
    pub map_id: String,
    pub world_id: String,
    pub coordinate_frame: CoordinateFrame,
    pub source_hash: String,
    pub sectors: Vec<RegionalSector>,
    pub artifacts: Vec<RegionalArtifact>,
    pub shared_features: Vec<SharedFeature>,
    pub anchors: Vec<RegionalAnchor>,
    pub protected_object_ids: Vec<String>,
}

fn identifier(id: &str) -> bool {
    !id.is_empty() && id.len() <= 96
        && id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
}

fn digest_id(hash: &str) -> bool {
    hash.len() == 64 && hash.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}

fn unique_ids(ids: &[String]) -> bool {
    let mut seen = HashSet::new();
    ids.iter().all(|id| identifier(id) && seen.insert(id.as_str()))
}

fn contains(bounds: [f32; 4], x: f32, z: f32) -> bool {
    x >= bounds[0] - 0.02 && z >= bounds[1] - 0.02
        && x <= bounds[2] + 0.02 && z <= bounds[3] + 0.02
}

fn intersects(a: [f32; 4], b: [f32; 4]) -> bool {
    a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
}

fn object_bounds(object: &LayoutObject) -> [f32; 4] {
    let (sin, cos) = object.yaw.to_radians().sin_cos();
    let half_x = (object.size[0] * cos.abs() + object.size[2] * sin.abs()) * 0.5;
    let half_z = (object.size[0] * sin.abs() + object.size[2] * cos.abs()) * 0.5;
    let mut bounds = [object.position[0] - half_x, object.position[2] - half_z,
        object.position[0] + half_x, object.position[2] + half_z];
    // Valid authored parts may extend beyond the nominal normalized box.
    // Include their actual scaled/rotated corners for both visible geometry
    // and collision membership; terrain vertices remain inside the base box.
    for part in &object.parts {
        for side_x in [-0.5, 0.5] {
            for side_z in [-0.5, 0.5] {
                let local_x = (part.position[0] + side_x * part.size[0]) * object.size[0];
                let local_z = (part.position[2] + side_z * part.size[2]) * object.size[2];
                let x = object.position[0] + cos * local_x + sin * local_z;
                let z = object.position[2] - sin * local_x + cos * local_z;
                bounds[0] = bounds[0].min(x);
                bounds[1] = bounds[1].min(z);
                bounds[2] = bounds[2].max(x);
                bounds[3] = bounds[3].max(z);
            }
        }
    }
    bounds
}

impl RegionalManifest {
    /// Called by the shared installed-map/editor validator before any runtime
    /// replacement or saved-map mutation. Absent manifests retain legacy paths.
    pub fn validate(&self, file: &BlockColliderFile) -> Result<()> {
        ensure!(self.format == "avensky-regional-manifest" && matches!(self.version, 1 | 2),
            "Unsupported regional manifest format");
        ensure!(identifier(&self.map_id) && self.map_id == file.map_id && identifier(&self.world_id),
            "Regional map/world identity mismatch");
        let frame = &self.coordinate_frame;
        ensure!(identifier(&frame.id) && frame.units == "meters" && frame.up_axis == "y"
            && frame.horizontal_scale.is_finite() && frame.horizontal_scale > 0.0 && frame.horizontal_scale <= 1.0
            && frame.vertical_scale.is_finite() && frame.vertical_scale > 0.0 && frame.vertical_scale <= 1.0
            && frame.origin.iter().all(|n| n.is_finite() && n.abs() <= 1e6),
            "Invalid regional coordinate frame");
        ensure!(file.schema_version == 2 && file.roads.is_empty() && file.buildings.is_empty()
            && file.visuals.is_empty()
            && matches!(file.layout, MapLayout::FixedGrid { origin: [0, 0], size: [1, 1] }),
            "Regional v1 requires one primitive authored map tile");
        let layout = file.authored_layout.as_ref().context("Regional source layout is missing")?;
        ensure!(layout.replaces_base() && !layout.repeat,
            "Regional v1 requires a non-repeating replacement layout");
        ensure!(layout.tornado_route.is_none() && layout.objects.iter().all(|object| object.road.is_none() && object.model.is_none()
            && object.vehicle.is_none() && object.destruction.is_none()
            && matches!(object.piece.as_str(), "terrain-grid" | "coastal-water-visual" | "building")),
            "Regional v1 accepts only primitive and terrain source objects: terrain-grid, coastal-water-visual, building");
        ensure!(digest_id(&self.source_hash) && !self.sectors.is_empty() && self.sectors.len() <= 64,
            "Invalid regional source hash or sector budget");
        ensure!(self.anchors.len() <= 256 && self.shared_features.len() <= layout.objects.len()
            && self.protected_object_ids.len() <= layout.objects.len(), "Regional metadata exceeds its budget");
        let objects: HashMap<_, _> = layout.objects.iter().map(|object| (object.id.as_str(), object)).collect();
        let mut sectors = HashMap::new();
        let mut owners = HashMap::new();
        let mut memberships = 0;
        for sector in &self.sectors {
            ensure!(identifier(&sector.id) && sectors.insert(sector.id.as_str(), sector).is_none(),
                "Duplicate or invalid regional sector ID");
            ensure!(sector.bounds.iter().all(|v| v.is_finite() && v.abs() <= 1e6)
                && sector.bounds[0] < sector.bounds[2] && sector.bounds[1] < sector.bounds[3],
                "Invalid regional sector bounds");
            ensure!(unique_ids(&sector.object_ids) && unique_ids(&sector.dependencies)
                && digest_id(&sector.source_hash), "Invalid regional sector membership or hash");
            if self.version == 1 {
                ensure!(sector.payload.is_none(), "Regional v1 cannot declare sector payloads");
            } else {
                let payload = sector.payload.as_ref().context("Regional v2 requires every sector payload")?;
                ensure!(payload.format == "avensky-regional-sector" && payload.version == 1
                    && digest_id(&payload.sha256) && payload.size > 0 && payload.size <= MAX_REGIONAL_PAYLOAD_BYTES
                    && payload.url == format!("/models/regional/{}/{}.{}.bin", self.world_id, sector.id, payload.sha256),
                    "Invalid or unsupported regional sector payload descriptor");
            }
            memberships += sector.object_ids.len() + sector.dependencies.len();
            ensure!(memberships <= 8192, "Regional sector membership exceeds its budget");
            for id in &sector.object_ids {
                ensure!(objects.contains_key(id.as_str()) && owners.insert(id.as_str(), sector.id.as_str()).is_none(),
                    "Every regional source object must have exactly one owner");
            }
            for id in &sector.dependencies {
                ensure!(objects.contains_key(id.as_str()) && !sector.object_ids.contains(id),
                    "Invalid regional borrowed object");
            }
        }
        ensure!(owners.len() == objects.len(), "Regional source objects are missing owners");
        for (i, a) in self.sectors.iter().enumerate() {
            for b in &self.sectors[i + 1..] {
                ensure!(a.bounds[2] <= b.bounds[0] || b.bounds[2] <= a.bounds[0]
                    || a.bounds[3] <= b.bounds[1] || b.bounds[3] <= a.bounds[1],
                    "Regional sector interiors overlap");
            }
        }
        let mut shared = HashMap::new();
        for feature in &self.shared_features {
            ensure!(identifier(&feature.object_id) && unique_ids(&feature.sector_ids)
                && feature.sector_ids.len() >= 2 && feature.sector_ids.len() <= self.sectors.len()
                && feature.sector_ids.contains(&feature.owner_sector_id)
                && owners.get(feature.object_id.as_str()) == Some(&feature.owner_sector_id.as_str())
                && shared.insert(feature.object_id.as_str(), feature).is_none(),
                "Invalid shared regional feature ownership");
            for id in &feature.sector_ids {
                let sector = sectors.get(id.as_str()).context("Shared feature references an unknown sector")?;
                ensure!(id == &feature.owner_sector_id || sector.dependencies.contains(&feature.object_id),
                    "Shared regional feature membership is not reciprocal");
            }
        }
        for sector in &self.sectors {
            for dependency in &sector.dependencies {
                ensure!(shared.get(dependency.as_str()).is_some_and(|feature| feature.sector_ids.contains(&sector.id)),
                    "Regional dependency has no reciprocal shared feature");
            }
            for id in sector.object_ids.iter().chain(&sector.dependencies) {
                let bounds = object_bounds(objects[id.as_str()]);
                ensure!(intersects(bounds, sector.bounds), "Regional object does not overlap its declared sector");
                if !shared.contains_key(id.as_str()) {
                    ensure!(contains(sector.bounds, bounds[0], bounds[1]) && contains(sector.bounds, bounds[2], bounds[3]),
                        "Unshared regional object crosses its sector boundary");
                }
            }
        }
        for (id, object) in &objects {
            let bounds = object_bounds(object);
            for sector in &self.sectors {
                if intersects(bounds, sector.bounds) {
                    ensure!(sector.object_ids.iter().chain(&sector.dependencies).any(|member| member == id),
                        "Regional object is missing a sector it overlaps");
                }
            }
        }
        let mut anchor_ids = HashSet::new();
        for anchor in &self.anchors {
            ensure!(identifier(&anchor.id) && identifier(&anchor.surface_id) && anchor.deck_id == anchor.surface_id
                && anchor_ids.insert(anchor.id.as_str()) && anchor.position.iter().all(|v| v.is_finite() && v.abs() <= 1e6),
                "Invalid regional anchor identity or position");
            let sector = sectors.get(anchor.sector_id.as_str()).context("Regional anchor sector is missing")?;
            let surface = objects.get(anchor.surface_id.as_str()).context("Regional anchor surface is missing")?;
            ensure!(surface.solid && (sector.object_ids.contains(&anchor.surface_id) || sector.dependencies.contains(&anchor.surface_id)),
                "Regional anchor surface is outside its sector membership");
            let [x, _, z] = anchor.position;
            let dx = x - surface.position[0];
            let dz = z - surface.position[2];
            let (sin, cos) = surface.yaw.to_radians().sin_cos();
            ensure!(x >= sector.bounds[0] && x <= sector.bounds[2] && z >= sector.bounds[1] && z <= sector.bounds[3]
                && (cos * dx - sin * dz).abs() <= surface.size[0] * 0.5 + 0.02
                && (sin * dx + cos * dz).abs() <= surface.size[2] * 0.5 + 0.02,
                "Regional anchor is outside its declared surface footprint");
        }
        ensure!(unique_ids(&self.protected_object_ids) && self.protected_object_ids.iter()
            .all(|id| objects.get(id.as_str()).is_some_and(|object| object.locked)),
            "Protected regional objects must exist and remain locked");
        self.validate_hashes(file)
    }

    fn validate_hashes(&self, file: &BlockColliderFile) -> Result<()> {
        ensure!(source_hash(file, None)? == self.source_hash, "Regional source hash mismatch");
        let sectors: HashMap<_, _> = self.sectors.iter().map(|sector| (sector.id.as_str(), sector)).collect();
        for sector in &self.sectors {
            let members = sector.object_ids.iter().chain(&sector.dependencies).map(String::as_str).collect();
            ensure!(source_hash(file, Some(&members))? == sector.source_hash,
                "Regional sector source hash mismatch: {}", sector.id);
        }
        ensure!(self.artifacts.len() == self.sectors.len() * 4, "Missing required regional artifact");
        let mut seen = HashSet::new();
        for artifact in &self.artifacts {
            let sector = sectors.get(artifact.sector_id.as_str()).context("Regional artifact sector is missing")?;
            let contract = match artifact.kind.as_str() {
                "geometry" => "authored-primitives-v1",
                "collision" => "rapier-authored-primitives-v1",
                "navigation" => "driving-lanes-v1",
                "water" => "authored-water-v1",
                _ => anyhow::bail!("Unknown regional artifact kind"),
            };
            ensure!(artifact.contract == contract && artifact.input_hash == sector.source_hash
                && seen.insert((artifact.sector_id.as_str(), artifact.kind.as_str())),
                "Incompatible or duplicate regional artifact input");
        }
        Ok(())
    }

    /// Validate the built candidate, before admission can replace the old room.
    /// v1 surface/deck IDs identify one authored primitive body. The ray starts
    /// near the requested elevation so an overlapping upper deck is not used as
    /// a substitute for the named lower surface.
    pub(crate) fn validate_anchor_support(&self, world: &crate::physics::PhysicsWorld) -> Result<()> {
        use rapier3d::prelude::*;
        let layout = world.active_map_definition().and_then(|map| map.authored_layout.as_ref())
            .context("Regional candidate source is missing")?;
        for anchor in &self.anchors {
            let object_index = layout.objects.iter().position(|object| object.id == anchor.surface_id)
                .context("Regional candidate anchor surface is missing")?;
            let [x, y, z] = anchor.position;
            let ray = Ray::new(point![x, y + 0.05, z], -Vector::y());
            let hit = world.query_pipeline.cast_ray(
                &world.bodies, &world.colliders, &ray, 0.1, true, QueryFilter::only_fixed());
            ensure!(hit.is_some_and(|(handle, distance)| {
                (0.05 - distance).abs() <= 0.02
                    && world.colliders[handle].parent().is_some_and(|body|
                        world.bodies[body].user_data == (object_index + 1) as u128)
            }), "Regional anchor {} lacks support on its declared surface", anchor.id);
        }
        Ok(())
    }
}

/// Must match regionalSourceProjection in frontend/src/world/regionalManifest.ts.
/// All values are positional arrays/scalars. Geometry numbers are canonicalized
/// as authoritative f32 bits instead of decimal JSON spellings.
fn source_projection(file: &BlockColliderFile, selected: Option<&BTreeSet<&str>>) -> Result<Value> {
    let layout = file.authored_layout.as_ref().context("Regional source layout is missing")?;
    let manifest = file.regional_manifest.as_ref().context("Regional source identity is missing")?;
    let frame = &manifest.coordinate_frame;
    let f64_token = |number: f64| format!("d{:016x}", if number == 0.0 { 0 } else { number.to_bits() });
    let mut objects: Vec<_> = layout.objects.iter()
        .filter(|object| selected.is_none_or(|ids| ids.contains(object.id.as_str()))).collect();
    objects.sort_by(|a, b| a.id.cmp(&b.id));
    ensure!(selected.is_none_or(|ids| ids.len() == objects.len()), "Unknown regional source object");
    let projected: Vec<Value> = objects.into_iter().map(|object| {
        let parts: Vec<_> = object.parts.iter().map(|part| {
            let shape = match part.shape { PartShape::Box => "box", PartShape::Wedge => "wedge", PartShape::Deck => "deck" };
            json!([shape, part.rise, part.position, part.size, part.color, part.solid])
        }).collect();
        let terrain = object.terrain.as_ref().map(|grid| {
            let fields = serde_json::to_value(grid).expect("validated terrain serializes");
            json!([fields["columns"], fields["points"], fields["surface"], fields["trail"], fields["traffic"]])
        });
        json!([object.id, object.name, object.piece, object.position, object.size,
            object.yaw, object.color, object.locked, object.solid, parts, terrain])
    }).collect();
    let spawns = |points: &[super::block_colliders::MapSpawnPoint]| -> Vec<Value> {
        points.iter().map(|point| json!([point.chunk, point.local, point.yaw, point.surface_y])).collect()
    };
    let sky = match file.sky { WorldSky::StarryNight => "starry_night", WorldSky::FoggyDay => "foggy_day" };
    Ok(json!([
        "avensky-regional-source-f32-v1",
        [manifest.world_id, [frame.id, frame.units, frame.up_axis,
            f64_token(frame.horizontal_scale), f64_token(frame.vertical_scale), frame.origin.map(f64_token)]],
        file.map_id,
        [file.coordinate_system.units, file.coordinate_system.up_axis, file.coordinate_system.forward_axis],
        file.cell, file.surface.road_y, ["fixed_grid", [0, 0], [1, 1]], sky,
        spawns(&file.team_spawns.red), spawns(&file.team_spawns.blue),
        [layout.format, layout.version, layout.map_id, "replace", layout.ground, layout.repeat, projected]
    ]))
}

fn canonical(value: &Value, output: &mut String) -> Result<()> {
    match value {
        Value::Array(values) => {
            output.push('[');
            for (index, value) in values.iter().enumerate() {
                if index != 0 { output.push(','); }
                canonical(value, output)?;
            }
            output.push(']');
        }
        Value::Number(value) => {
            use std::fmt::Write;
            let number = value.as_f64().context("Invalid regional source number")? as f32;
            ensure!(number.is_finite(), "Non-finite regional source coordinate");
            let bits = if number == 0.0 { 0 } else { number.to_bits() };
            write!(output, "f{bits:08x}").expect("writing to String cannot fail");
        }
        Value::Object(_) => anyhow::bail!("Regional projection must not contain objects"),
        _ => output.push_str(&serde_json::to_string(value)?),
    }
    Ok(())
}

pub(crate) fn source_hash(file: &BlockColliderFile, selected: Option<&BTreeSet<&str>>) -> Result<String> {
    let mut text = String::new();
    canonical(&source_projection(file, selected)?, &mut text)?;
    Ok(format!("{:x}", Sha256::digest(text.as_bytes())))
}

#[cfg(test)]
pub(crate) fn fixture() -> BlockColliderFile {
    serde_json::from_str(include_str!(concat!(env!("CARGO_MANIFEST_DIR"),
        "/../frontend/tests/fixtures/regional-contract.json"))).expect("shared regional fixture parses")
}

#[cfg(test)]
pub(crate) fn remote_fixture() -> BlockColliderFile {
    serde_json::from_str(include_str!(concat!(env!("CARGO_MANIFEST_DIR"),
        "/../frontend/tests/fixtures/regional-remote-contract.json"))).expect("shared remote regional fixture parses")
}

/// Test-only authoring helper for applying the same fixture under an installed
/// environment ID. Production admission never repairs or trusts a stale hash.
#[cfg(test)]
pub(crate) fn reseal(file: &mut BlockColliderFile) {
    let complete = source_hash(file, None).unwrap();
    let hashes: HashMap<String, String> = file.regional_manifest.as_ref().unwrap().sectors.iter().map(|sector| {
        let members = sector.object_ids.iter().chain(&sector.dependencies).map(String::as_str).collect();
        (sector.id.clone(), source_hash(file, Some(&members)).unwrap())
    }).collect();
    let manifest = file.regional_manifest.as_mut().unwrap();
    manifest.source_hash = complete;
    for sector in &mut manifest.sectors { sector.source_hash = hashes[&sector.id].clone(); }
    for artifact in &mut manifest.artifacts { artifact.input_hash = hashes[&artifact.sector_id].clone(); }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::PhysicsWorld;
    use super::super::block_colliders::validate_block_collider_file;

    #[test]
    fn regional_shared_fixture_matches_frontend_hashes_and_builds_supported_snapshot() {
        let file = fixture();
        let source = file.regional_manifest.as_ref().unwrap().source_hash.clone();
        assert_eq!(source_hash(&file, None).unwrap(), source);
        let world = PhysicsWorld::from_editor_document(file).unwrap();
        let snapshot = world.map_snapshot().unwrap();
        assert_eq!(snapshot.regional_manifest.unwrap().source_hash, source);
        assert!(snapshot.map_revision.as_ref().is_some_and(|revision| revision.len() == 64));
        assert_eq!(world.block_world.loaded.len(), 1, "sectors do not create independent physics worlds");
    }

    #[test]
    fn regional_remote_descriptors_bind_bytes_and_revision_without_changing_source_or_collision() {
        let local = fixture();
        let remote = remote_fixture();
        assert_eq!(source_hash(&local, None).unwrap(), source_hash(&remote, None).unwrap());
        let local_world = PhysicsWorld::from_editor_document(local.clone()).unwrap();
        let remote_world = PhysicsWorld::from_editor_document(remote.clone()).unwrap();
        assert_ne!(local_world.map_revision(), remote_world.map_revision());
        assert_eq!(remote_world.block_world.loaded.len(), 1, "remote presentation does not partition server collision");
        assert_eq!(local_world.colliders.len(), remote_world.colliders.len());
        let legacy = serde_json::to_value(&local).unwrap();
        assert!(legacy["regional_manifest"]["sectors"].as_array().unwrap().iter().all(|sector| sector.get("payload").is_none()));
        let manifest = remote.regional_manifest.as_ref().unwrap();
        for sector in &manifest.sectors {
            let descriptor = sector.payload.as_ref().unwrap();
            let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../frontend/tests/fixtures/regional-payloads")
                .join(descriptor.url.rsplit('/').next().unwrap());
            let bytes = std::fs::read(path).expect("published fixture bytes exist");
            assert_eq!(bytes.len() as u64, descriptor.size);
            assert_eq!(format!("{:x}", Sha256::digest(&bytes)), descriptor.sha256);
            let payload: Value = serde_json::from_slice(&bytes).unwrap();
            assert_eq!(payload["world_id"], manifest.world_id);
            assert_eq!(payload["map_id"], manifest.map_id);
            assert_eq!(payload["sector_id"], sector.id);
            assert_eq!(payload["source_hash"], manifest.source_hash);
            assert_eq!(payload["input_hash"], sector.source_hash);
            assert!(payload.get("map_revision").is_none());
        }
        let mut changed = remote;
        changed.regional_manifest.as_mut().unwrap().sectors[0].payload.as_mut().unwrap().size += 1;
        let changed_world = PhysicsWorld::from_editor_document(changed).unwrap();
        assert_ne!(remote_world.map_revision(), changed_world.map_revision(), "the full admitted revision binds descriptor metadata");
    }

    #[test]
    fn regional_remote_descriptor_versions_paths_and_budgets_fail_closed() {
        let mut downgraded = remote_fixture();
        downgraded.regional_manifest.as_mut().unwrap().version = 1;
        assert!(PhysicsWorld::from_editor_document(downgraded).err().unwrap().to_string().contains("v1 cannot"));
        let mut incomplete = remote_fixture();
        incomplete.regional_manifest.as_mut().unwrap().sectors[1].payload = None;
        assert!(PhysicsWorld::from_editor_document(incomplete).err().unwrap().to_string().contains("requires every"));
        let mut future = remote_fixture();
        future.regional_manifest.as_mut().unwrap().version = 3;
        assert!(PhysicsWorld::from_editor_document(future).is_err());
        for mutation in 0..7 {
            let mut file = remote_fixture();
            let payload = file.regional_manifest.as_mut().unwrap().sectors[0].payload.as_mut().unwrap();
            match mutation {
                0 => payload.version = 2,
                1 => payload.format = "future-format".into(),
                2 => payload.size = 0,
                3 => payload.size = MAX_REGIONAL_PAYLOAD_BYTES + 1,
                4 => payload.url = "https://external.invalid/sector.bin".into(),
                5 => payload.url = payload.url.replace("u4-west.", "../u4-west."),
                6 => payload.sha256 = "0".repeat(64),
                _ => unreachable!(),
            }
            assert!(PhysicsWorld::from_editor_document(file).err().unwrap().to_string().contains("payload descriptor"));
        }
    }

    #[test]
    fn regional_remote_payload_fields_remain_strict_and_null_is_never_absent() {
        let mut unknown = serde_json::to_value(remote_fixture()).unwrap();
        unknown["regional_manifest"]["sectors"][0]["payload"]["future"] = json!(true);
        assert!(serde_json::from_value::<BlockColliderFile>(unknown).is_err());
        for version in [1, 2] {
            let mut null = serde_json::to_value(remote_fixture()).unwrap();
            null["regional_manifest"]["version"] = json!(version);
            null["regional_manifest"]["sectors"][0]["payload"] = Value::Null;
            assert!(serde_json::from_value::<BlockColliderFile>(null).is_err());
        }
    }

    #[test]
    fn regional_stale_source_and_artifact_contracts_fail_real_admission() {
        let mut geometry = fixture();
        geometry.authored_layout.as_mut().unwrap().objects.iter_mut()
            .find(|object| object.id == "u4-road-east").unwrap().position[1] += 0.05;
        assert!(PhysicsWorld::from_editor_document(geometry).err().unwrap().to_string().contains("source hash mismatch"));

        let mut artifact = fixture();
        artifact.regional_manifest.as_mut().unwrap().artifacts[0].input_hash = "0".repeat(64);
        assert!(PhysicsWorld::from_editor_document(artifact).err().unwrap().to_string().contains("artifact input"));

        let mut contract = fixture();
        contract.regional_manifest.as_mut().unwrap().artifacts[0].contract = "future-v2".into();
        assert!(PhysicsWorld::from_editor_document(contract).err().unwrap().to_string().contains("artifact input"));

        let mut identity = fixture();
        identity.regional_manifest.as_mut().unwrap().world_id = "a-different-world".into();
        assert!(PhysicsWorld::from_editor_document(identity).err().unwrap().to_string().contains("source hash mismatch"));
        let mut frame = fixture();
        frame.regional_manifest.as_mut().unwrap().coordinate_frame.origin[0] += 0.0000000001;
        assert!(PhysicsWorld::from_editor_document(frame).err().unwrap().to_string().contains("source hash mismatch"));
    }

    #[test]
    fn regional_partition_rejects_missing_shared_ownership_and_unlocked_protection() {
        let mut missing = fixture();
        let manifest = missing.regional_manifest.as_mut().unwrap();
        manifest.shared_features.clear();
        for sector in &mut manifest.sectors { sector.dependencies.clear(); }
        assert!(validate_block_collider_file(missing).is_err(), "removing both declarations cannot hide the crossing bridge");

        let mut duplicate = fixture();
        let manifest = duplicate.regional_manifest.as_mut().unwrap();
        let borrowed = manifest.sectors[1].dependencies[0].clone();
        manifest.sectors[1].object_ids.push(borrowed);
        assert!(validate_block_collider_file(duplicate).is_err());

        let mut protected = fixture();
        let id = protected.regional_manifest.as_ref().unwrap().protected_object_ids[0].clone();
        protected.authored_layout.as_mut().unwrap().objects.iter_mut().find(|object| object.id == id).unwrap().locked = false;
        reseal(&mut protected);
        assert!(validate_block_collider_file(protected).err().unwrap().to_string().contains("Protected"));
    }

    #[test]
    fn regional_partition_covers_parts_outside_the_nominal_object_box() {
        let mut file = fixture();
        let layout = file.authored_layout.as_mut().unwrap();
        let mut object = layout.objects.iter().find(|object| object.id == "u4-water-west").unwrap().clone();
        object.id = "u4-part-overhang".into();
        object.name = "Primitive part beyond nominal bounds".into();
        object.piece = "building".into();
        object.position = [-4.0, 3.0, -40.0];
        object.size = [4.0, 1.0, 4.0];
        object.solid = true;
        object.parts = vec![super::super::authored_layout::LayoutPart {
            shape: PartShape::Box, rise: None, position: [1.5, 0.5, 0.0],
            size: [1.0, 1.0, 1.0], color: None, solid: true,
        }];
        assert_eq!(object_bounds(&object), [-6.0, -42.0, 4.0, -38.0]);
        layout.objects.push(object);
        file.regional_manifest.as_mut().unwrap().sectors.iter_mut()
            .find(|sector| sector.id == "u4-west").unwrap().object_ids.push("u4-part-overhang".into());
        reseal(&mut file);
        let error = PhysicsWorld::from_editor_document(file.clone()).err().unwrap().to_string();
        assert!(error.contains("sector boundary"), "{error}");

        let manifest = file.regional_manifest.as_mut().unwrap();
        manifest.sectors.iter_mut().find(|sector| sector.id == "u4-east").unwrap()
            .dependencies.push("u4-part-overhang".into());
        manifest.shared_features.push(SharedFeature {
            object_id: "u4-part-overhang".into(), owner_sector_id: "u4-west".into(),
            sector_ids: vec!["u4-west".into(), "u4-east".into()],
        });
        reseal(&mut file);
        PhysicsWorld::from_editor_document(file).unwrap();
    }

    #[test]
    fn regional_anchor_requires_actual_support_on_the_named_deck() {
        let mut wrong_height = fixture();
        wrong_height.regional_manifest.as_mut().unwrap().anchors[0].position[1] += 1.0;
        assert!(PhysicsWorld::from_editor_document(wrong_height).err().unwrap().to_string().contains("lacks support"));

        let mut wrong_surface = fixture();
        let anchor = &mut wrong_surface.regional_manifest.as_mut().unwrap().anchors[0];
        anchor.surface_id = "u4-road-west".into();
        anchor.deck_id = anchor.surface_id.clone();
        anchor.position = [-1.0, 14.0, 0.0];
        assert!(PhysicsWorld::from_editor_document(wrong_surface).err().unwrap().to_string().contains("lacks support"));

        let mut off_ribbon = fixture();
        off_ribbon.regional_manifest.as_mut().unwrap().anchors[0].position = [-20.0, 14.0, 20.0];
        assert!(PhysicsWorld::from_editor_document(off_ribbon).is_err(), "rotated AABB inclusion does not prove triangle support");
    }

    #[test]
    fn regional_unknown_fields_and_legacy_absence_cannot_silently_change_contracts() {
        let mut value = serde_json::to_value(fixture()).unwrap();
        value["regional_manifest"]["unknown_revision"] = json!("ignored?");
        assert!(serde_json::from_value::<BlockColliderFile>(value).is_err());

        for piece in ["canal-lift", "highway-guardrail"] {
            let mut intrinsic = fixture();
            let object = intrinsic.authored_layout.as_mut().unwrap().objects.iter_mut()
                .find(|object| object.id == "u4-water-west").unwrap();
            object.piece = piece.into();
            object.solid = true;
            object.parts.iter_mut().for_each(|part| part.solid = true);
            reseal(&mut intrinsic);
            assert!(PhysicsWorld::from_editor_document(intrinsic).err().unwrap().to_string()
                .contains("only primitive and terrain"), "{piece} needs a future explicit collider contract");
        }

        let legacy: BlockColliderFile = serde_json::from_str(include_str!("../assets/blocks/road_precision_colliders.json")).unwrap();
        let serialized = serde_json::to_value(&legacy).unwrap();
        assert!(serialized.get("regional_manifest").is_none());
        let expected = format!("{:x}", Sha256::digest(serde_json::to_vec(&legacy).unwrap()));
        let world = PhysicsWorld::from_editor_document(legacy).unwrap();
        assert_eq!(world.map_revision(), Some(expected.as_str()));
        assert!(serde_json::to_value(world.map_snapshot()).unwrap().get("regional_manifest").is_none());
    }
}
