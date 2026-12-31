//! Exact private collision for the three-asset Corner Hotel access candidate.
//! Public summaries never become physics definitions without verified triangles.
use std::{path::{Path, PathBuf}, sync::OnceLock};
use anyhow::{Context, ensure};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use super::road_colliders::RoadAsset;

const DESCRIPTOR: &[u8] = include_bytes!("../assets/models/corner-hotel-access.json");
const ASSET_IDS: [&str; 3] = [
    "corner-hotel-loft-host",
    "corner-hotel-common-access",
    "corner-hotel-loft13-two-exits",
];
const COLLISION_URL: &str = "/models/interiors/corner-hotel-pilot/corner-hotel-collision.v1.bin";
const MAX_BYTES: u64 = 8 * 1024 * 1024;
const MAX_GEOMETRY: usize = 200_000;
static ASSETS: OnceLock<Vec<RoadAsset>> = OnceLock::new();

#[derive(Deserialize)]
struct Descriptor {
    format: String,
    version: u32,
    ready: bool,
    collision: PrivateObject,
    assets: Vec<AssetSummary>,
}
#[derive(Deserialize)]
struct PrivateObject { url: String, sha256: String, size: u64 }
#[derive(Deserialize)]
struct AssetSummary {
    id: String,
    size: [f32; 3],
    bounds: Bounds,
    lods: Vec<SummaryLod>,
    colliders: Vec<serde_json::Value>,
}
#[derive(Deserialize)]
struct SummaryLod { lod: u32, url: String, sha256: String }
#[derive(Deserialize)]
struct Bounds { min: [f32; 3], max: [f32; 3] }
#[derive(Deserialize)]
struct PrivateCatalog { format: String, version: u32, assets: Vec<RoadAsset> }

fn hash(value: &str) -> bool {
    value.len() == 64 && value.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}

fn descriptor(bytes: &[u8]) -> anyhow::Result<Descriptor> {
    let value: Descriptor = serde_json::from_slice(bytes).context("Invalid Corner Hotel descriptor")?;
    ensure!(value.format == "avensky-corner-hotel-access-catalog" && value.version == 1,
        "Unsupported Corner Hotel descriptor");
    ensure!(value.collision.url == COLLISION_URL && hash(&value.collision.sha256)
        && value.collision.size > 0 && value.collision.size <= MAX_BYTES,
        "Invalid private Corner Hotel object identity");
    ensure!(value.assets.len() == ASSET_IDS.len(), "Expected three Corner Hotel assets");
    for (asset, id) in value.assets.iter().zip(ASSET_IDS) {
        ensure!(asset.id == id && asset.colliders.is_empty()
            && asset.size.iter().all(|n| n.is_finite() && *n > 0.0 && *n <= 512.0)
            && asset.lods.len() == 1 && asset.lods[0].lod == 0
            && asset.lods[0].url == format!("/models/interiors/corner-hotel-pilot/{id}.glb")
            && hash(&asset.lods[0].sha256), "Invalid Corner Hotel asset identity");
        ensure!((0..3).all(|i| asset.bounds.min[i].is_finite() && asset.bounds.max[i].is_finite()
            && asset.bounds.min[i].abs() <= 512.0 && asset.bounds.max[i].abs() <= 512.0
            && asset.bounds.min[i] < asset.bounds.max[i]
            && ((asset.bounds.max[i] - asset.bounds.min[i]) - asset.size[i]).abs() < 0.0001),
            "Invalid Corner Hotel bounds");
    }
    Ok(value)
}

fn decode(bytes: &[u8], expected: &Descriptor) -> anyhow::Result<Vec<RoadAsset>> {
    ensure!(bytes.len() as u64 == expected.collision.size && expected.collision.size <= MAX_BYTES,
        "Corner Hotel collision byte count mismatch");
    ensure!(format!("{:x}", Sha256::digest(bytes)) == expected.collision.sha256,
        "Corner Hotel collision digest mismatch");
    let catalog: PrivateCatalog = serde_json::from_slice(bytes).context("Invalid private Corner Hotel collision")?;
    ensure!(catalog.format == "avensky-corner-hotel-access-collision" && catalog.version == 1
        && catalog.assets.len() == ASSET_IDS.len() && expected.assets.len() == ASSET_IDS.len(),
        "Invalid private Corner Hotel catalog");
    let mut vertices = 0usize;
    let mut triangles = 0usize;
    for ((asset, summary), id) in catalog.assets.iter().zip(&expected.assets).zip(ASSET_IDS) {
        ensure!(asset.id == id && asset.id == summary.id
            && asset.size.iter().zip(summary.size).all(|(a, b)| a.is_finite() && (*a - b).abs() < 0.0001)
            && asset.lods.len() == 1 && asset.lods[0].sha256 == summary.lods[0].sha256,
            "Corner Hotel collision source revision mismatch");
        ensure!(!asset.colliders.is_empty() && asset.colliders.len() <= 512,
            "Invalid Corner Hotel collision shape count");
        for mesh in &asset.colliders {
            ensure!(matches!(mesh.role.as_str(), "floor" | "walls" | "roof"),
                "Invalid Corner Hotel collision role");
            vertices += mesh.vertices.len();
            triangles += mesh.indices.len();
            ensure!(mesh.vertices.len() >= 3 && !mesh.indices.is_empty()
                && vertices <= MAX_GEOMETRY && triangles <= MAX_GEOMETRY,
                "Invalid Corner Hotel geometry count");
            ensure!(mesh.vertices.iter().all(|v| (0..3).all(|i| v[i].is_finite()
                && v[i] >= summary.bounds.min[i] - 1.0 && v[i] <= summary.bounds.max[i] + 1.0)),
                "Corner Hotel collision vertex outside bounds");
            ensure!(mesh.indices.iter().all(|t| t.iter().all(|i| (*i as usize) < mesh.vertices.len())
                && t[0] != t[1] && t[0] != t[2] && t[1] != t[2]),
                "Invalid Corner Hotel collision triangle");
        }
        // The retained host is walls-only. Do not invent floor/roof colliders
        // or reject it because its separate common-access asset supplies them.
    }
    Ok(catalog.assets)
}

fn required_file(environment: Option<&str>, explicit: bool) -> bool {
    explicit || environment.is_some_and(|value| value.trim() == "staging")
}

fn runtime_path(expected: &Descriptor, explicit: Option<PathBuf>, environment: Option<&str>)
    -> Option<(PathBuf, bool)>
{
    if !expected.ready && explicit.is_none() { return None; }
    let required = required_file(environment, explicit.is_some());
    let path = explicit.unwrap_or_else(|| PathBuf::from(format!(
        "/data/staging/corner-hotel/{}.bin", expected.collision.sha256)));
    Some((path, required))
}

fn load_file(path: &Path, expected: &Descriptor, required: bool) -> anyhow::Result<Option<Vec<RoadAsset>>> {
    let metadata = match std::fs::metadata(path) {
        Err(error) if !required && error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        value => value.context("Private Corner Hotel collision file is unavailable")?,
    };
    ensure!(metadata.is_file() && metadata.len() == expected.collision.size && metadata.len() <= MAX_BYTES,
        "Private Corner Hotel collision file size mismatch");
    let bytes = std::fs::read(path).context("Private Corner Hotel collision file could not be read")?;
    Ok(Some(decode(&bytes, expected)?))
}

/// Load before saved layouts are admitted. An inactive public descriptor does
/// nothing; an explicit local file may validate a private candidate. Activated
/// staging and all explicit imports fail closed on missing or invalid bytes.
pub fn initialize() -> anyhow::Result<()> {
    // The separately named public fixture binary must stay runnable without
    // purchased assets after production activation. Main fixes this constant
    // to false in a deployed binary, even when the fixture feature is built.
    #[cfg(any(test, feature = "public-integration-server"))]
    if crate::PUBLIC_TEST_WORLD { return Ok(()); }
    let expected = descriptor(DESCRIPTOR)?;
    let explicit = std::env::var_os("AVENSKY_CORNER_HOTEL_COLLISION_PATH").map(PathBuf::from);
    let environment = std::env::var("AVENLAB_ENV").ok();
    let Some((path, required)) = runtime_path(&expected, explicit, environment.as_deref()) else {
        return Ok(());
    };
    if let Some(assets) = load_file(&path, &expected, required)? {
        ASSETS.set(assets).map_err(|_| anyhow::anyhow!("Corner Hotel collision was initialized twice"))?;
    }
    Ok(())
}

pub fn accepts_id(id: &str) -> bool { ASSET_IDS.contains(&id) }

pub fn definition(id: &str) -> Option<&'static RoadAsset> {
    ASSETS.get()?.iter().find(|asset| asset.id == id)
}

#[cfg(test)]
#[path = "corner_hotel_tests.rs"]
mod tests;
