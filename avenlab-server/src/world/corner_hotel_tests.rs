//! Synthetic source-safe fixtures; no private meshes or binaries are embedded.
use super::*;
use serde_json::{Value, json};

fn fixture() -> (Value, Descriptor) {
    let mesh = |role| json!({"role":role,"vertices":[[0,0,0],[1,0,0],[0,0,1]],"indices":[[0,1,2]]});
    let assets: Vec<_> = ASSET_IDS.iter().enumerate().map(|(index, id)| json!({
        "id":id,"size":[10,10,10],"lods":[{"sha256":"a".repeat(64)}],
        "colliders":if index == 0 { vec![mesh("walls")] }
            else { vec![mesh("floor"),mesh("walls"),mesh("roof")] }
    })).collect();
    let summaries: Vec<_> = ASSET_IDS.iter().map(|id| json!({
        "id":id,"size":[10,10,10],"bounds":{"min":[-5,0,-5],"max":[5,10,5]},
        "lods":[{"lod":0,"url":format!("/models/interiors/corner-hotel-pilot/{id}.glb"),"sha256":"a".repeat(64)}],
        "colliders":[]
    })).collect();
    let value = json!({"format":"avensky-corner-hotel-access-collision","version":1,"assets":assets});
    let summary = json!({"format":"avensky-corner-hotel-access-catalog","version":1,"ready":false,
        "collision":{"url":COLLISION_URL,"sha256":"b".repeat(64),"size":1},"assets":summaries});
    (value, descriptor(&serde_json::to_vec(&summary).unwrap()).unwrap())
}

fn bind(value: &Value, expected: &mut Descriptor) -> Vec<u8> {
    let bytes = serde_json::to_vec(value).unwrap();
    expected.collision.sha256 = format!("{:x}", Sha256::digest(&bytes));
    expected.collision.size = bytes.len() as u64;
    bytes
}

#[test]
fn exact_three_assets_include_the_walls_only_host_and_real_trimeshes() {
    let (value, mut expected) = fixture();
    let bytes = bind(&value, &mut expected);
    let assets = decode(&bytes, &expected).unwrap();
    assert_eq!(assets.iter().map(|asset| asset.id.as_str()).collect::<Vec<_>>(), ASSET_IDS);
    assert_eq!(assets[0].colliders.len(), 1);
    assert_eq!(assets[0].colliders[0].role, "walls");
    for asset in &assets {
        let shapes = super::super::road_colliders::prepared_shapes(asset, asset.size);
        assert_eq!(shapes.len(), asset.colliders.len());
        assert!(shapes.iter().all(|(_, shape)| shape.as_trimesh().is_some()));
    }
    let mut corrupt = bytes.clone(); corrupt[0] ^= 1;
    assert!(decode(&corrupt, &expected).is_err());
    assert!(decode(&bytes[..bytes.len()-1], &expected).is_err());
    expected.assets[1].lods[0].sha256 = "c".repeat(64);
    assert!(decode(&bytes, &expected).is_err());
}

#[test]
fn wrong_identity_revision_bounds_indices_roles_and_shape_counts_fail_closed() {
    for change in 0..10 {
        let (mut value, mut expected) = fixture();
        match change {
            0 => value["assets"].as_array_mut().unwrap().swap(0, 1),
            1 => value["assets"][1]["id"] = value["assets"][0]["id"].clone(),
            2 => value["assets"][0]["size"][0] = json!(11),
            3 => value["assets"][0]["colliders"][0]["indices"][0][0] = json!(99),
            4 => value["assets"][0]["colliders"][0]["indices"][0] = json!([0,0,1]),
            5 => value["assets"][0]["colliders"][0]["vertices"][0][0] = json!(99),
            6 => value["assets"][0]["colliders"][0]["role"] = json!("details"),
            7 => value["assets"][0]["colliders"] = json!([]),
            8 => { value["assets"].as_array_mut().unwrap().pop(); },
            _ => value["version"] = json!(2),
        }
        let bytes = bind(&value, &mut expected);
        assert!(decode(&bytes, &expected).is_err(), "invalid fixture mutation {change}");
    }
}

#[test]
fn oversized_and_nonfinite_geometry_never_reaches_the_shape_cache() {
    for oversized in [false, true] {
        let (mut value, mut expected) = fixture();
        if oversized {
            value["assets"][0]["colliders"][0]["vertices"] = json!(vec![[0,0,0]; MAX_GEOMETRY + 1]);
        } else {
            let mesh = value["assets"][0]["colliders"][0].clone();
            value["assets"][0]["colliders"] = json!(vec![mesh; 513]);
        }
        let bytes = bind(&value, &mut expected);
        assert!(decode(&bytes, &expected).is_err());
    }
    let (value, mut expected) = fixture();
    let text = serde_json::to_string(&value).unwrap().replacen("[0,0,0]", "[1e999,0,0]", 1);
    let bytes = text.into_bytes();
    expected.collision.size = bytes.len() as u64;
    expected.collision.sha256 = format!("{:x}", Sha256::digest(&bytes));
    assert!(decode(&bytes, &expected).is_err());
}

#[test]
fn descriptor_pins_metadata_and_never_accepts_public_triangles() {
    let committed: Value = serde_json::from_slice(DESCRIPTOR).unwrap();
    let parsed = descriptor(DESCRIPTOR).unwrap();
    assert!(!parsed.ready, "candidate must remain inactive until private delivery review");
    for change in 0..6 {
        let mut value = committed.clone();
        match change {
            0 => value["assets"].as_array_mut().unwrap().swap(0, 1),
            1 => value["collision"]["url"] = json!("/models/wrong.bin"),
            2 => value["assets"][0]["lods"][0]["lod"] = json!(1),
            3 => value["assets"][0]["bounds"]["max"][0] = json!(999),
            4 => value["assets"][0]["colliders"] = json!([{"role":"walls"}]),
            _ => value["assets"][0]["size"][0] = json!(0),
        }
        assert!(descriptor(&serde_json::to_vec(&value).unwrap()).is_err());
    }
    let (value, mut expected) = fixture();
    let bytes = bind(&value, &mut expected);
    assert!(decode(&bytes, &parsed).is_err(), "synthetic geometry cannot impersonate the private revision");
}

#[test]
fn inactive_candidates_cannot_be_physics_definitions_or_generic_catalog_assets() {
    let (_, expected) = fixture();
    assert!(crate::PUBLIC_TEST_WORLD);
    initialize().unwrap();
    assert!(runtime_path(&expected, None, Some("staging")).is_none());
    for id in ASSET_IDS {
        assert!(accepts_id(id));
        assert!(definition(id).is_none());
        assert!(!super::super::model_colliders::assets().iter().any(|asset| asset.id == id));
        let placement = super::super::model_colliders::ModelPlacement {
            asset: id.into(), source_sha256: "a".repeat(64), room_asset: None,
            visible: super::super::model_colliders::Visibility { floor:true, walls:true, roof:true, details:true },
            collision: super::super::model_colliders::Collision { floor:true, walls:true, roof:true },
        };
        assert!(placement.definition().is_none());
        assert!(placement.validate().is_err());
    }
    assert!(!accepts_id("corner-hotel-unregistered"));
}

#[test]
fn activation_and_explicit_paths_require_the_exact_file_without_global_environment_mutation() {
    let (value, mut expected) = fixture();
    let bytes = bind(&value, &mut expected);
    let path = std::env::temp_dir().join(format!("avensky-corner-hotel-test-{}-{}",
        std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
    let (selected, required) = runtime_path(&expected, Some(path.clone()), Some("development")).unwrap();
    assert_eq!(selected, path); assert!(required);
    assert!(load_file(&path, &expected, required).is_err());
    for environment in [None, Some("development"), Some("test"), Some("production")] {
        assert!(!required_file(environment, false));
        assert!(load_file(&path, &expected, false).unwrap().is_none());
    }
    expected.ready = true;
    let (selected, required) = runtime_path(&expected, None, Some(" staging ")).unwrap();
    assert!(required);
    assert_eq!(selected, PathBuf::from(format!("/data/staging/corner-hotel/{}.bin", expected.collision.sha256)));
    std::fs::write(&path, &bytes).unwrap();
    assert_eq!(load_file(&path, &expected, true).unwrap().unwrap().len(), 3);
    let mut corrupt = bytes; corrupt[0] ^= 1;
    std::fs::write(&path, &corrupt).unwrap();
    assert!(load_file(&path, &expected, false).is_err(), "present corrupt files must never be ignored");
    std::fs::remove_file(path).unwrap();
}
