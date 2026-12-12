//! Optional, bounded regional contract for primitive authored maps.
//! V1 binds derivation inputs. V2 also binds explicit client payload descriptors
//! into the admitted map revision; the authoritative collision remains complete.

use std::{collections::{BTreeSet, HashMap, HashSet}, sync::OnceLock};
use anyhow::{ensure, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use super::authored_layout::{LayoutObject, PartShape};
use super::block_colliders::{BlockColliderFile, MapLayout, WorldSky};

const MAX_REGIONAL_PAYLOAD_BYTES: u64 = 8 * 1024 * 1024;
const MAX_REGIONAL_MODEL_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct RegionalAssetDependency {
    pub kind: String,
    pub asset: String,
    pub lod: u32,
    pub url: String,
    pub sha256: String,
    pub size: u64,
    pub catalog_hash: String,
}

fn registered_assets() -> &'static [RegionalAssetDependency] {
    static ASSETS: OnceLock<Vec<RegionalAssetDependency>> = OnceLock::new();
    ASSETS.get_or_init(|| serde_json::from_str(include_str!("../assets/models/regional-model-dependencies.json"))
        .expect("valid finite regional asset receipts"))
}

fn catalog_asset(kind: &str, asset: &str) -> Result<&'static Value> {
    static ROAD: OnceLock<Value> = OnceLock::new();
    static MODEL: OnceLock<Value> = OnceLock::new();
    let value = match (kind, asset) {
        ("road", "road_narrow") => ROAD.get_or_init(|| serde_json::from_str(include_str!("../assets/roads/road-colliders.json")).expect("valid road catalog")),
        ("model", "commercial-cafe-01-3x2") => MODEL.get_or_init(|| serde_json::from_str(include_str!("../assets/models/commercial-buildings.json")).expect("valid model catalog")),
        _ => anyhow::bail!("Unsupported regional model asset"),
    };
    value["assets"].as_array().and_then(|assets| assets.iter().find(|value| value["id"] == asset))
        .context("Regional asset is missing from the installed catalog")
}

/// Match regionalAssetCatalogProjection. Raw installed fields preserve the
/// frontend normalization and lane inputs which RoadAsset does not deserialize.
fn asset_catalog_projection(kind: &str, asset: &str) -> Result<Value> {
    let value = catalog_asset(kind, asset)?;
    let lod = value["lods"].as_array().and_then(|lods| lods.iter().find(|row| row["lod"] == 0))
        .context("Regional asset LOD0 is missing")?;
    let paths: Vec<_> = value["paths"].as_array().into_iter().flatten()
        .map(|path| json!([path["width"], path["points"]])).collect();
    let meshes: Vec<_> = value["colliders"].as_array().context("Regional asset colliders are missing")?.iter()
        .map(|mesh| json!([mesh["role"], mesh["vertices"], mesh["indices"]])).collect();
    let classification = if kind == "road" { "road-materials-v1" }
        else if matches!(value["category"].as_str(), Some("buildings" | "city-props")) { "building-surfaces-v1" }
        else { "garage-modules-v1" };
    Ok(json!(["avensky-regional-model-catalog-f32-v1", kind, value["id"], classification, [lod["lod"], lod["url"], lod["sha256"]],
        value.get("source_scale").cloned().unwrap_or(json!(1)), value.get("source_yaw").cloned().unwrap_or(json!(0)),
        value["origin"], value["size"], [value["bounds"]["min"], value["bounds"]["max"]],
        value.get("surface").map(|surface| json!([surface["min"], surface["max"]])),
        value.get("pavement").cloned().unwrap_or(json!(false)), paths, meshes]))
}

fn asset_catalog_hash(kind: &str, asset: &str) -> Result<String> {
    let mut text = String::new();
    canonical(&asset_catalog_projection(kind, asset)?, &mut text)?;
    Ok(format!("{:x}", Sha256::digest(text.as_bytes())))
}

fn object_asset(object: &LayoutObject) -> Result<Option<(&str, &str)>> {
    ensure!(object.road.is_none() || object.model.is_none(), "A regional object has one asset type");
    let (kind, asset, sha) = if let Some(road) = &object.road {
        ensure!(road.lod == 0 && object.piece == format!("glb-{}", road.asset), "Invalid regional road placement or LOD");
        ("road", road.asset.as_str(), road.source_sha256.as_str())
    } else if let Some(model) = &object.model {
        ensure!(object.piece == format!("prefab-{}", model.asset), "Invalid regional model placement");
        ("model", model.asset.as_str(), model.source_sha256.as_str())
    } else { return Ok(None); };
    let receipt = registered_assets().iter().find(|row| row.kind == kind && row.asset == asset)
        .context("Unsupported regional model asset")?;
    ensure!(sha == receipt.sha256 && object.parts.is_empty() && object.terrain.is_none(), "Invalid regional model source revision");
    Ok(Some((kind, asset)))
}

fn deserialize_assets<'de, D>(deserializer: D) -> std::result::Result<Option<Vec<RegionalAssetDependency>>, D::Error>
where D: serde::Deserializer<'de> {
    Vec::<RegionalAssetDependency>::deserialize(deserializer).map(Some)
}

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
    #[serde(default, skip_serializing_if = "Option::is_none", deserialize_with = "deserialize_assets")]
    pub asset_dependencies: Option<Vec<RegionalAssetDependency>>,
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

fn local_bounds(object: &LayoutObject) -> [f32; 4] {
    if let Ok(Some((kind, asset))) = object_asset(object) {
        let catalog = catalog_asset(kind, asset).expect("validated regional model catalog");
        let min = &catalog["bounds"]["min"];
        let max = &catalog["bounds"]["max"];
        let size = &catalog["size"];
        let scale = |value: &Value, axis: usize| value[axis].as_f64().unwrap() as f32 * object.size[axis]
            / size[axis].as_f64().unwrap() as f32;
        [scale(min, 0), scale(min, 2), scale(max, 0), scale(max, 2)]
    } else {
        [-object.size[0] * 0.5, -object.size[2] * 0.5, object.size[0] * 0.5, object.size[2] * 0.5]
    }
}

fn object_bounds(object: &LayoutObject) -> [f32; 4] {
    let (sin, cos) = object.yaw.to_radians().sin_cos();
    let half_x = (object.size[0] * cos.abs() + object.size[2] * sin.abs()) * 0.5;
    let half_z = (object.size[0] * sin.abs() + object.size[2] * cos.abs()) * 0.5;
    let mut bounds = [object.position[0] - half_x, object.position[2] - half_z,
        object.position[0] + half_x, object.position[2] + half_z];
    if object.model.is_some() || object.road.is_some() {
        let local = local_bounds(object);
        bounds = [f32::INFINITY, f32::INFINITY, f32::NEG_INFINITY, f32::NEG_INFINITY];
        for local_x in [local[0], local[2]] {
            for local_z in [local[1], local[3]] {
                let x = object.position[0] + cos * local_x + sin * local_z;
                let z = object.position[2] - sin * local_x + cos * local_z;
                bounds[0] = bounds[0].min(x); bounds[1] = bounds[1].min(z);
                bounds[2] = bounds[2].max(x); bounds[3] = bounds[3].max(z);
            }
        }
    }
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
        ensure!(self.format == "avensky-regional-manifest" && matches!(self.version, 1 | 2 | 3),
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
        ensure!(layout.tornado_route.is_none() && layout.objects.iter().all(|object| object.vehicle.is_none() && object.destruction.is_none()
            && if self.version == 3 && (object.road.is_some() || object.model.is_some()) {
                object_asset(object).is_ok_and(|asset| asset.is_some())
            } else { object.road.is_none() && object.model.is_none()
                && matches!(object.piece.as_str(), "terrain-grid" | "coastal-water-visual" | "building") }),
            "Regional v1 accepts only primitive and terrain source objects: terrain-grid, coastal-water-visual, building");
        self.validate_assets(layout)?;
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
                ensure!(payload.format == "avensky-regional-sector" && payload.version == if self.version == 3 { 2 } else { 1 }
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
            let local = local_bounds(surface);
            let local_x = cos * dx - sin * dz;
            let local_z = sin * dx + cos * dz;
            ensure!(x >= sector.bounds[0] && x <= sector.bounds[2] && z >= sector.bounds[1] && z <= sector.bounds[3]
                && local_x >= local[0] - 0.02 && local_x <= local[2] + 0.02
                && local_z >= local[1] - 0.02 && local_z <= local[3] + 0.02,
                "Regional anchor is outside its declared surface footprint");
        }
        ensure!(unique_ids(&self.protected_object_ids) && self.protected_object_ids.iter()
            .all(|id| objects.get(id.as_str()).is_some_and(|object| object.locked)),
            "Protected regional objects must exist and remain locked");
        self.validate_hashes(file)
    }

    fn validate_assets(&self, layout: &super::authored_layout::AuthoredLayout) -> Result<()> {
        if self.version != 3 {
            ensure!(self.asset_dependencies.is_none(), "Regional v1/v2 cannot declare model dependencies");
            return Ok(());
        }
        let assets = self.asset_dependencies.as_ref().context("Regional v3 requires model dependencies")?;
        ensure!(!assets.is_empty() && assets.len() <= 2, "Invalid regional model dependency count");
        let mut seen = BTreeSet::new();
        let mut bytes = 0;
        for asset in assets {
            let registered = registered_assets().iter().find(|row| row.kind == asset.kind && row.asset == asset.asset && row.lod == asset.lod)
                .context("Unsupported regional model dependency")?;
            ensure!(asset == registered && asset.lod == 0 && asset.size > 0 && asset.size <= MAX_REGIONAL_MODEL_BYTES
                && digest_id(&asset.sha256) && digest_id(&asset.catalog_hash)
                && seen.insert((asset.kind.as_str(), asset.asset.as_str())), "Regional model dependency does not match the installed catalog receipt");
            ensure!(asset_catalog_hash(&asset.kind, &asset.asset)? == asset.catalog_hash, "Installed regional model catalog fingerprint mismatch");
            bytes += asset.size;
        }
        ensure!(bytes <= MAX_REGIONAL_MODEL_BYTES, "Regional model dependencies exceed the byte budget");
        let mut used = BTreeSet::new();
        for object in &layout.objects {
            if let Some(key) = object_asset(object)? {
                ensure!(seen.contains(&key), "Undeclared regional model dependency");
                used.insert(key);
            }
        }
        ensure!(seen == used, "Unused regional model dependency");
        Ok(())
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
                "geometry" => if self.version == 3 { "authored-catalog-models-v1" } else { "authored-primitives-v1" },
                "collision" => if self.version == 3 { "rapier-catalog-models-v1" } else { "rapier-authored-primitives-v1" },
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
    let models = manifest.version == 3;
    let mut dependency_keys = BTreeSet::new();
    if models {
        for object in &objects {
            if let Some(key) = object_asset(object)? { dependency_keys.insert(key); }
        }
    }
    let projected: Vec<Value> = objects.into_iter().map(|object| {
        let parts: Vec<_> = object.parts.iter().map(|part| {
            let shape = match part.shape { PartShape::Box => "box", PartShape::Wedge => "wedge", PartShape::Deck => "deck" };
            json!([shape, part.rise, part.position, part.size, part.color, part.solid])
        }).collect();
        let terrain = object.terrain.as_ref().map(|grid| {
            let fields = serde_json::to_value(grid).expect("validated terrain serializes");
            json!([fields["columns"], fields["points"], fields["surface"], fields["trail"], fields["traffic"]])
        });
        let mut projection = vec![json!(object.id), json!(object.name), json!(object.piece), json!(object.position), json!(object.size),
            json!(object.yaw), json!(object.color), json!(object.locked), json!(object.solid), json!(parts), json!(terrain)];
        if models {
            projection.push(json!(object.road.as_ref().map(|road| json!([road.asset, road.source_sha256,
                [json!(road.variant.left), json!(road.variant.right), json!(road.variant.nw), json!(road.variant.ne),
                    json!(road.variant.sw), json!(road.variant.se), json!(road.variant.markings), json!(road.variant.details), json!(road.variant.flow)],
                [road.collision.surface, road.collision.curbs, road.collision.paving], road.lod]))));
            projection.push(json!(object.model.as_ref().map(|model| json!([model.asset, model.source_sha256,
                [model.visible.floor, model.visible.walls, model.visible.roof, model.visible.details],
                [model.collision.floor, model.collision.walls, model.collision.roof]]))));
        }
        Value::Array(projection)
    }).collect();
    let spawns = |points: &[super::block_colliders::MapSpawnPoint]| -> Vec<Value> {
        points.iter().map(|point| json!([point.chunk, point.local, point.yaw, point.surface_y])).collect()
    };
    let sky = match file.sky { WorldSky::StarryNight => "starry_night", WorldSky::FoggyDay => "foggy_day" };
    let mut projection = json!([
        if models { "avensky-regional-source-f32-v2" } else { "avensky-regional-source-f32-v1" },
        [manifest.world_id, [frame.id, frame.units, frame.up_axis,
            f64_token(frame.horizontal_scale), f64_token(frame.vertical_scale), frame.origin.map(f64_token)]],
        file.map_id,
        [file.coordinate_system.units, file.coordinate_system.up_axis, file.coordinate_system.forward_axis],
        file.cell, file.surface.road_y, ["fixed_grid", [0, 0], [1, 1]], sky,
        spawns(&file.team_spawns.red), spawns(&file.team_spawns.blue),
        [layout.format, layout.version, layout.map_id, "replace", layout.ground, layout.repeat, projected]
    ]);
    if models {
        let declared = manifest.asset_dependencies.as_ref().context("Regional model dependencies are missing")?;
        let dependencies: Vec<_> = dependency_keys.into_iter().map(|(kind, asset)| {
            let row = declared.iter().find(|row| row.kind == kind && row.asset == asset)
                .context("Undeclared regional model dependency")?;
            Ok(json!([row.kind, row.asset, row.lod, row.url, row.sha256, row.size.to_string(), row.catalog_hash]))
        }).collect::<Result<_>>()?;
        projection.as_array_mut().unwrap().push(json!(dependencies));
    }
    Ok(projection)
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

#[cfg(test)]
pub(crate) fn model_fixture() -> BlockColliderFile {
    serde_json::from_str(include_str!(concat!(env!("CARGO_MANIFEST_DIR"),
        "/../frontend/tests/fixtures/regional-model-contract.json"))).expect("shared regional model fixture parses")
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
    fn regional_models_match_frontend_catalog_and_source_hashes_with_complete_measured_collision() {
        let file = model_fixture();
        let manifest = file.regional_manifest.as_ref().unwrap();
        assert_eq!(manifest.version, 3);
        let actual = source_hash(&file, None).unwrap();
        if actual != manifest.source_hash {
            let mut text = String::new();
            canonical(&source_projection(&file, None).unwrap(), &mut text).unwrap();
            panic!("Regional source mismatch: {actual}; canonical={text}");
        }
        for asset in manifest.asset_dependencies.as_ref().unwrap() {
            assert_eq!(asset_catalog_hash(&asset.kind, &asset.asset).unwrap(), asset.catalog_hash);
        }
        for sector in &manifest.sectors {
            let members = sector.object_ids.iter().chain(&sector.dependencies).map(String::as_str).collect();
            assert_eq!(source_hash(&file, Some(&members)).unwrap(), sector.source_hash);
            let descriptor = sector.payload.as_ref().unwrap();
            assert_eq!(descriptor.version, 2);
            let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../frontend/tests/fixtures/regional-payloads").join(descriptor.url.rsplit('/').next().unwrap());
            let bytes = std::fs::read(path).unwrap();
            assert_eq!(bytes.len() as u64, descriptor.size);
            assert_eq!(format!("{:x}", Sha256::digest(&bytes)), descriptor.sha256);
            let payload: Value = serde_json::from_slice(&bytes).unwrap();
            assert_eq!(payload["input_hash"], sector.source_hash);
            assert_eq!(payload["asset_dependencies"].as_array().unwrap().len(), if sector.id.ends_with("west") { 1 } else { 2 });
        }
        assert!(!super::super::rails::needs_expansion(file.authored_layout.as_ref().unwrap()), "the pilot has no implicit rail or lamp objects");
        let world = PhysicsWorld::from_editor_document(file).unwrap();
        assert_eq!(world.block_world.loaded.len(), 1, "remote model presentation retains the complete authoritative tile");
        assert_eq!(world.colliders.len(), 20, "two roads, two measured cafes and four terrain surfaces remain resident");
        assert_eq!(world.map_snapshot().unwrap().authored_layout.as_ref().unwrap().objects.len(), 10);
    }

    #[test]
    fn regional_model_road_anchors_hit_the_named_measured_asphalt_and_reject_missing_support() {
        use rapier3d::prelude::*;
        let file = model_fixture();
        let world = PhysicsWorld::from_editor_document(file.clone()).unwrap();
        let layout = file.authored_layout.as_ref().unwrap();
        for (id, x, z) in [("u4-model-road-west", -80.0, -2.0), ("u4-model-road-east", 80.0, 2.0)] {
            let index = layout.objects.iter().position(|object| object.id == id).unwrap();
            let ray = Ray::new(point![x, 6.05, z], -Vector::y());
            let (handle, distance) = world.query_pipeline.cast_ray(&world.bodies, &world.colliders, &ray, 0.1, true, QueryFilter::only_fixed()).unwrap();
            assert!((distance - 0.05).abs() < 0.0001);
            assert!(world.colliders[handle].shape().as_trimesh().is_some());
            assert_eq!(world.bodies[world.colliders[handle].parent().unwrap()].user_data, (index + 1) as u128);
        }
        let mut missing = file.clone();
        missing.authored_layout.as_mut().unwrap().objects.iter_mut().find(|object| object.id == "u4-model-road-west")
            .unwrap().road.as_mut().unwrap().collision.surface = false;
        reseal(&mut missing);
        let error = PhysicsWorld::from_editor_document(missing).err().unwrap().to_string();
        assert!(error.contains("u4-model-west-road-anchor") && error.contains("lacks support"), "{error}");
        let mut wrong_height = file;
        wrong_height.regional_manifest.as_mut().unwrap().anchors[0].position[1] = 6.25;
        assert!(PhysicsWorld::from_editor_document(wrong_height).err().unwrap().to_string().contains("lacks support"));
    }

    #[test]
    fn regional_models_bind_masks_intent_and_catalog_receipts_before_admission() {
        for mutation in 0..5 {
            let mut file = model_fixture();
            let objects = &mut file.authored_layout.as_mut().unwrap().objects;
            match mutation {
                0 => objects.iter_mut().find_map(|object| object.model.as_mut()).unwrap().visible.details = false,
                1 => objects.iter_mut().find_map(|object| object.model.as_mut()).unwrap().collision.roof = false,
                2 => objects.iter_mut().find_map(|object| object.road.as_mut()).unwrap().variant.flow = "one-way-reverse".into(),
                3 => objects.iter_mut().find_map(|object| object.road.as_mut()).unwrap().variant.markings = false,
                4 => objects.iter_mut().find_map(|object| object.road.as_mut()).unwrap().collision.curbs = false,
                _ => unreachable!(),
            }
            assert!(PhysicsWorld::from_editor_document(file).err().unwrap().to_string().contains("source hash mismatch"));
        }
        for mutation in 0..6 {
            let mut file = model_fixture();
            let assets = file.regional_manifest.as_mut().unwrap().asset_dependencies.as_mut().unwrap();
            match mutation {
                0 => assets[0].catalog_hash = "0".repeat(64),
                1 => assets[0].sha256 = "0".repeat(64),
                2 => assets[0].size += 1,
                3 => assets[0].url = "https://external.invalid/cafe.glb".into(),
                4 => assets[0].lod = 1,
                5 => assets.push(assets[0].clone()),
                _ => unreachable!(),
            }
            assert!(PhysicsWorld::from_editor_document(file).is_err());
        }
        let mut alternate_lod = model_fixture();
        alternate_lod.authored_layout.as_mut().unwrap().objects.iter_mut().find_map(|object| object.road.as_mut()).unwrap().lod = json!("auto");
        assert!(PhysicsWorld::from_editor_document(alternate_lod).is_err());
    }

    #[test]
    fn regional_model_dependencies_are_strict_and_old_versions_never_opt_in_implicitly() {
        for path in ["/regional_manifest/asset_dependencies/0", "/authored_layout/objects/8/model/visible", "/authored_layout/objects/1/road/variant"] {
            let mut value = serde_json::to_value(model_fixture()).unwrap();
            value.pointer_mut(path).unwrap().as_object_mut().unwrap().insert("future".into(), json!(true));
            assert!(serde_json::from_value::<BlockColliderFile>(value).is_err());
        }
        let mut null = serde_json::to_value(model_fixture()).unwrap();
        null["regional_manifest"]["asset_dependencies"] = Value::Null;
        assert!(serde_json::from_value::<BlockColliderFile>(null).is_err());
        for mut file in [fixture(), remote_fixture()] {
            assert!(serde_json::to_value(&file).unwrap()["regional_manifest"].get("asset_dependencies").is_none());
            file.regional_manifest.as_mut().unwrap().asset_dependencies = Some(Vec::new());
            assert!(PhysicsWorld::from_editor_document(file).err().unwrap().to_string().contains("v1/v2 cannot"));
        }
    }

    #[test]
    fn regional_model_coverage_uses_asymmetric_catalog_bounds_and_retains_the_borrowed_road() {
        let mut file = model_fixture();
        let road = file.authored_layout.as_ref().unwrap().objects.iter().find(|object| object.id == "u4-model-road-east").unwrap();
        let bounds = object_bounds(road);
        assert!(bounds[0] < -0.09 && bounds[0] > -0.11);
        assert!(bounds[2] > road.position[0] + road.size[2] * 0.5 + 0.02);
        let manifest = file.regional_manifest.as_mut().unwrap();
        manifest.sectors[0].dependencies.retain(|id| id != "u4-model-road-east");
        manifest.shared_features.retain(|feature| feature.object_id != "u4-model-road-east");
        reseal(&mut file);
        assert!(PhysicsWorld::from_editor_document(file).err().unwrap().to_string().contains("sector boundary"));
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
        future.regional_manifest.as_mut().unwrap().version = 4;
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
