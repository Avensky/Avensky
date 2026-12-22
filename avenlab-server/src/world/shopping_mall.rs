//! Private, source-bound mall triangles. Visual room streaming never unloads them.
use std::{path::{Path, PathBuf}, sync::OnceLock};
use anyhow::{Context, ensure};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use super::road_colliders::RoadAsset;

const ASSET_ID: &str = "shopping-mall-galleria";
const MAX_BYTES: u64 = 64 * 1024 * 1024;
const MAX_GEOMETRY: usize = 2_000_000;
static ASSETS: OnceLock<Vec<RoadAsset>> = OnceLock::new();

#[derive(Deserialize)]
struct Descriptor {
    format: String,
    version: u32,
    ready: bool,
    collision: Option<PrivateObject>,
    assets: Vec<AssetSummary>,
}
#[derive(Deserialize)]
struct PrivateObject { url: String, sha256: String, size: u64 }
#[derive(Deserialize)]
struct AssetSummary { id: String, size: [f32; 3], bounds: Bounds, lods: Vec<super::road_colliders::RoadLod> }
#[derive(Deserialize)]
struct Bounds { min: [f32; 3], max: [f32; 3] }
#[derive(Deserialize)]
struct PrivateCatalog { format: String, version: u32, assets: Vec<RoadAsset> }

fn hash(value: &str) -> bool {
    value.len() == 64 && value.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}
fn descriptor(bytes: &[u8]) -> anyhow::Result<Descriptor> {
    let value: Descriptor = serde_json::from_slice(bytes).context("Invalid mall descriptor")?;
    ensure!(value.format == "avensky-shopping-mall-catalog" && value.version == 1, "Unsupported mall descriptor");
    if value.assets.is_empty() {
        ensure!(!value.ready && value.collision.is_none(), "Empty mall cannot be activated");
        return Ok(value);
    }
    ensure!(value.assets.len() == 1, "Expected one mall prefab");
    let object = value.collision.as_ref().context("Missing private mall collision identity")?;
    let filename = object.url.strip_prefix("/models/world/shopping-mall/").context("Invalid private mall object path")?;
    ensure!(filename.ends_with(".bin") && filename.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b"._-".contains(&b))
        && hash(&object.sha256) && object.size > 0 && object.size <= MAX_BYTES, "Invalid private mall object identity");
    let asset = &value.assets[0];
    ensure!(asset.id == ASSET_ID && asset.size.iter().all(|n| n.is_finite() && *n > 0.0 && *n <= 512.0)
        && asset.lods.len() == 1 && hash(&asset.lods[0].sha256), "Invalid mall prefab identity");
    ensure!((0..3).all(|i| asset.bounds.min[i].is_finite() && asset.bounds.max[i].is_finite()
        && asset.bounds.min[i] <= asset.bounds.max[i]), "Invalid mall bounds");
    Ok(value)
}

fn decode(bytes: &[u8], expected: &Descriptor) -> anyhow::Result<Vec<RoadAsset>> {
    let object = expected.collision.as_ref().context("Missing mall collision object")?;
    ensure!(bytes.len() as u64 == object.size && object.size <= MAX_BYTES, "Mall collision byte count mismatch");
    ensure!(format!("{:x}", Sha256::digest(bytes)) == object.sha256, "Mall collision digest mismatch");
    let catalog: PrivateCatalog = serde_json::from_slice(bytes).context("Invalid private mall collision")?;
    ensure!(catalog.format == "avensky-shopping-mall-collision" && catalog.version == 1
        && catalog.assets.len() == 1 && expected.assets.len() == 1, "Invalid private mall catalog");
    let asset = &catalog.assets[0];
    let summary = &expected.assets[0];
    ensure!(asset.id == ASSET_ID && asset.id == summary.id && asset.size.iter().zip(summary.size).all(|(a, b)| (*a - b).abs() < 0.0001)
        && asset.lods.len() == 1 && asset.lods[0].sha256 == summary.lods[0].sha256, "Mall collision source revision mismatch");
    ensure!(!asset.colliders.is_empty() && asset.colliders.len() <= 512, "Invalid mall collision shape count");
    let mut vertices = 0usize;
    let mut triangles = 0usize;
    let mut roles = [false; 3];
    for mesh in &asset.colliders {
        let role = match mesh.role.as_str() {
            "floor" => 0, "walls" => 1, "roof" => 2,
            _ => anyhow::bail!("Invalid mall collision role"),
        };
        roles[role] = true;
        vertices += mesh.vertices.len(); triangles += mesh.indices.len();
        ensure!(mesh.vertices.len() >= 3 && !mesh.indices.is_empty()
            && vertices <= MAX_GEOMETRY && triangles <= MAX_GEOMETRY, "Invalid mall geometry count");
        ensure!(mesh.vertices.iter().all(|v| (0..3).all(|i| v[i].is_finite()
            && v[i] >= summary.bounds.min[i] - 1.0 && v[i] <= summary.bounds.max[i] + 1.0)), "Mall collision vertex outside bounds");
        ensure!(mesh.indices.iter().all(|t| t.iter().all(|i| (*i as usize) < mesh.vertices.len())
            && t[0] != t[1] && t[0] != t[2] && t[1] != t[2]), "Invalid mall collision triangle");
    }
    ensure!(roles.iter().all(|included| *included), "Mall collision is missing a structural role");
    Ok(catalog.assets)
}

/// GE02 v1 only: decode the original against the trusted installed descriptor,
/// and the replacement against its independently trusted manifest digest.
/// Prove that the closed leaf + replacement conserve every original face.
/// Neither the production registry nor the road shape cache is touched.
#[cfg(test)]
pub(super) fn decode_door_partition(
    descriptor_bytes: &[u8], original: &[u8], replacement: &[u8],
    expected_replacement_sha: &str, leaf_world: &[[[f32; 3]; 3]],
) -> anyhow::Result<RoadAsset> {
    let mut expected = descriptor(descriptor_bytes)?;
    let mut old = decode(original, &expected)?;
    let object = expected.collision.as_mut().context("Missing original collision binding")?;
    ensure!(hash(expected_replacement_sha) && !leaf_world.is_empty()
        && leaf_world.len() <= 8192, "Invalid candidate binding");
    object.sha256 = expected_replacement_sha.to_owned();
    object.size = replacement.len() as u64;
    let mut new = decode(replacement, &expected)?;
    let old = old.pop().context("Missing original mall")?;
    let new = new.pop().context("Missing replacement mall")?;
    ensure!(old.pavement == new.pavement
        && old.colliders.len() == 3 && new.colliders.len() == 3,
        "GE02 v1 requires the three original structural meshes");
    let mut removed = Vec::new();
    for (before, after) in old.colliders.iter().zip(&new.colliders) {
        ensure!(before.role == after.role && before.vertices == after.vertices,
            "Candidate altered mesh role, order or vertices");
        if before.role != "walls" {
            ensure!(before.indices == after.indices, "Candidate altered floor or roof faces");
            continue;
        }
        // The preparation recipe retains the original vertex table and removes
        // an ordered subset of wall faces. No reordering, additions or silent
        // loss of surrounding walls is allowed. Linear scan, bounded leaf list.
        let mut retained = after.indices.iter().peekable();
        for tri in &before.indices {
            if retained.peek().is_some_and(|next| *next == tri) {
                retained.next();
            } else {
                ensure!(removed.len() < leaf_world.len(), "Too many wall faces removed");
                removed.push(tri.map(|i| before.vertices[i as usize]));
            }
        }
        ensure!(retained.next().is_none(), "Candidate adds or reorders wall faces");
    }
    ensure!(removed == leaf_world, "Closed leaf does not reconstruct the exact removed wall faces");
    // No cached shapes here: a later candidate cooker must use the full new
    // content revision and must not use the original asset id/size cache key.
    Ok(new)
}

fn required_file(environment: Option<&str>, explicit: bool) -> bool {
    // Match deployment_env.rs's server-owned AVENLAB_ENV spelling and trimming.
    explicit || environment.is_some_and(|value| value.trim() == "staging")
}

fn load_file(path: &Path, expected: &Descriptor, required: bool) -> anyhow::Result<Option<Vec<RoadAsset>>> {
    let object = expected.collision.as_ref().context("Mall collision has not been registered")?;
    let metadata = match std::fs::metadata(path) {
        Err(error) if !required && error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        value => value.context("Private mall collision file is unavailable")?,
    };
    ensure!(metadata.is_file() && metadata.len() == object.size && metadata.len() <= MAX_BYTES, "Private mall collision file size mismatch");
    let bytes = std::fs::read(path).context("Private mall collision file could not be read")?;
    Ok(Some(decode(&bytes, expected)?))
}

/// Called before persisted layouts are admitted. Activated staging releases and
/// explicit local imports require the exact digest file. Ordinary public builds
/// without the purchased asset keep other maps available and reject mall layouts.
pub fn initialize() -> anyhow::Result<()> {
    let expected = descriptor(crate::SHOPPING_MALL_DESCRIPTOR)?;
    let explicit = std::env::var_os("AVENSKY_MALL_COLLISION_PATH");
    if !expected.ready && explicit.is_none() { return Ok(()); }
    let object = expected.collision.as_ref().context("Mall collision has not been registered")?;
    let required = required_file(std::env::var("AVENLAB_ENV").ok().as_deref(), explicit.is_some());
    let path = explicit.map(PathBuf::from).unwrap_or_else(|| PathBuf::from(format!("/data/staging/mall/{}.bin", object.sha256)));
    if let Some(assets) = load_file(&path, &expected, required)? {
        ASSETS.set(assets).map_err(|_| anyhow::anyhow!("Mall collision was initialized twice"))?;
    }
    Ok(())
}

pub fn definition(id: &str) -> Option<&'static RoadAsset> {
    ASSETS.get()?.iter().find(|asset| asset.id == id)
}

// Public test geometry is separately identified and never enters ASSETS, the
// production registry. The additional Cargo target alone cannot enable it in
// the deployed binary; main.rs also fixes PUBLIC_TEST_WORLD to false there.
#[cfg(any(test, feature = "public-integration-server"))]
#[path = "shopping_mall_public_fixture.rs"]
pub(crate) mod public_fixture;

#[cfg(test)]
#[path = "shopping_mall_replay.rs"]
mod private_replay;

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    fn fixture() -> (serde_json::Value, Descriptor) {
        let mesh = |role| json!({"role":role,"vertices":[[0,0,0],[1,0,0],[0,0,1]],"indices":[[0,1,2]]});
        let value = json!({"format":"avensky-shopping-mall-collision","version":1,"assets":[{
            "id":ASSET_ID,"size":[10,10,10],"lods":[{"sha256":"a".repeat(64)}],
            "colliders":[mesh("floor"),mesh("walls"),mesh("roof")]}]});
        let summary = json!({"format":"avensky-shopping-mall-catalog","version":1,"ready":false,
            "collision":{"url":"/models/world/shopping-mall/shopping-mall-colliders.v1.bin","sha256":"b".repeat(64),"size":1},
            "assets":[{"id":ASSET_ID,"size":[10,10,10],"bounds":{"min":[-5,0,-5],"max":[5,10,5]},"lods":[{"sha256":"a".repeat(64)}]}]});
        (value, descriptor(&serde_json::to_vec(&summary).unwrap()).unwrap())
    }
    fn bind(value: &serde_json::Value, expected: &mut Descriptor) -> Vec<u8> {
        let bytes = serde_json::to_vec(value).unwrap();
        let object = expected.collision.as_mut().unwrap();
        object.sha256 = format!("{:x}", Sha256::digest(&bytes)); object.size = bytes.len() as u64;
        bytes
    }
    #[test]
    fn private_mall_uses_exact_digest_source_and_real_trimeshes() {
        let (value, mut expected) = fixture();
        let bytes = bind(&value, &mut expected);
        let assets = decode(&bytes, &expected).unwrap();
        let shapes = super::super::road_colliders::prepared_shapes(&assets[0], [20.0, 10.0, 10.0]);
        assert_eq!(shapes.len(), 3);
        assert!(shapes.iter().all(|(_, shape)| shape.as_trimesh().is_some()));
        let mut corrupt = bytes.clone(); corrupt[0] ^= 1;
        assert!(decode(&corrupt, &expected).is_err());
        assert!(decode(&bytes[..bytes.len()-1], &expected).is_err());
        expected.assets[0].lods[0].sha256 = "c".repeat(64);
        assert!(decode(&bytes, &expected).is_err());
    }
    #[test]
    fn malformed_and_incomplete_geometry_never_registers() {
        for change in 0..4 {
            let (mut value, mut expected) = fixture();
            match change {
                0 => value["assets"][0]["colliders"][0]["indices"][0][0] = json!(99),
                1 => value["assets"][0]["colliders"][0]["vertices"][0][0] = json!(99),
                2 => { value["assets"][0]["colliders"].as_array_mut().unwrap().pop(); },
                _ => value["assets"][0]["size"][0] = json!(11),
            }
            let bytes = bind(&value, &mut expected);
            assert!(decode(&bytes, &expected).is_err());
        }
    }
    #[test]
    fn inactive_or_unhydrated_mall_is_not_a_physics_definition() {
        assert!(definition(ASSET_ID).is_none());
        let empty = br#"{"format":"avensky-shopping-mall-catalog","version":1,"ready":false,"collision":null,"assets":[]}"#;
        assert!(descriptor(empty).is_ok());
        let active = String::from_utf8(empty.to_vec()).unwrap().replace("false", "true");
        assert!(descriptor(active.as_bytes()).is_err());
    }
    #[test]
    fn public_builds_can_omit_private_mall_but_staging_and_explicit_imports_cannot() {
        let (_, expected) = fixture();
        let missing = std::env::temp_dir().join(format!("avensky-mall-missing-{}-{}",
            std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        for environment in [None, Some("development"), Some("test"), Some("production")] {
            assert!(!required_file(environment, false));
            assert!(load_file(&missing, &expected, required_file(environment, false)).unwrap().is_none());
        }
        assert!(required_file(Some(" staging "), false));
        assert!(required_file(Some("development"), true));
        assert!(load_file(&missing, &expected, true).is_err());
        std::fs::write(&missing, b"invalid private candidate").unwrap();
        assert!(load_file(&missing, &expected, false).is_err(), "an installed invalid candidate must not be silently ignored");
        std::fs::remove_file(missing).unwrap();
    }
    #[test]
    fn public_integration_fixture_validates_without_impersonating_the_private_revision() {
        let expected = descriptor(include_bytes!("../../tests/fixtures/public-mall-catalog.json")).unwrap();
        let bytes = include_bytes!("../../tests/fixtures/public-mall-colliders.json");
        let production = descriptor(include_bytes!("../assets/models/shopping-mall.json")).unwrap();
        assert!(expected.ready, "the public fixture must exercise required loading");
        assert_ne!(expected.collision.as_ref().unwrap().sha256, production.collision.as_ref().unwrap().sha256);
        assert_ne!(expected.assets[0].lods[0].sha256, production.assets[0].lods[0].sha256);
        let assets = decode(bytes, &expected).unwrap();
        assert_eq!(assets[0].colliders.len(), 3);
        assert!(decode(bytes, &production).is_err(), "the deployment catalog must reject synthetic geometry");
    }
}
