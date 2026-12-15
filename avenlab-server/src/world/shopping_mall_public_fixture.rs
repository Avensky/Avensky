//! Explicit public-test variant of the installed map's private mall reference.
//!
//! Public road, flight and session tests cannot load purchased triangles. They
//! keep every installed road and the mall placement transform, but identify the
//! existing three-quad fixture by its own source digest and a public-test name.
//! This is not evidence about the purchased mall interior or its collision.
//! Production startup and its private registry are unchanged.
use std::sync::OnceLock;
use super::{ASSET_ID, Descriptor, decode, descriptor};
use crate::world::{block_colliders::BlockColliderFile, road_colliders::RoadAsset};

const STOCK_OBJECT: &str = "south-bay-plaza-bonita-mall";
const PUBLIC_NAME: &str = "PUBLIC TEST FIXTURE · Plaza Bonita (synthetic)";

fn production() -> &'static Descriptor {
    static VALUE: OnceLock<Descriptor> = OnceLock::new();
    VALUE.get_or_init(|| descriptor(include_bytes!("../assets/models/shopping-mall.json"))
        .expect("valid production mall descriptor"))
}

fn assets() -> &'static [RoadAsset] {
    static VALUE: OnceLock<Vec<RoadAsset>> = OnceLock::new();
    VALUE.get_or_init(|| {
        let expected = descriptor(include_bytes!("../../tests/fixtures/public-mall-catalog.json"))
            .expect("valid public mall fixture descriptor");
        let source = production();
        assert_ne!(expected.assets[0].lods[0].sha256, source.assets[0].lods[0].sha256,
            "public fixture must not impersonate the purchased model revision");
        assert_ne!(expected.collision.as_ref().unwrap().sha256, source.collision.as_ref().unwrap().sha256,
            "public fixture must not impersonate private collision bytes");
        decode(include_bytes!("../../tests/fixtures/public-mall-colliders.json"), &expected)
            .expect("digest-bound original public mall fixture")
    })
}

/// Resolve only the synthetic revision, and only in the test harness or the
/// separately named, loopback-only fixture executable. No runtime flag selects
/// this path in the production binary, including builds with the Cargo feature.
pub(crate) fn definition(id: &str, source_sha256: &str) -> Option<&'static RoadAsset> {
    if !crate::PUBLIC_TEST_WORLD || id != ASSET_ID { return None; }
    assets().iter().find(|asset| asset.id == id && asset.lods[0].sha256 == source_sha256)
}

/// Remap the known stock reference before ordinary validation, rather than
/// weakening model validation or registering fixture bytes under a private SHA.
/// A stale revision, arbitrary mall object, or other map is never rewritten.
/// Ignored private replays initialize the real registry and keep its identity.
pub(crate) fn prepare_stock_map(file: &mut BlockColliderFile) -> usize {
    if !crate::PUBLIC_TEST_WORLD || file.map_id != "binational_practice" { return 0; }
    let expected = &production().assets[0];
    if super::definition(ASSET_ID).is_some_and(|asset| asset.lods[0].sha256 == expected.lods[0].sha256) {
        return 0;
    }
    let Some(layout) = &mut file.authored_layout else { return 0; };
    if layout.map_id != file.map_id { return 0; }
    let mut changed = 0;
    for object in &mut layout.objects {
        if object.id != STOCK_OBJECT || object.piece != "prefab-shopping-mall-galleria" { continue; }
        let Some(model) = &mut object.model else { continue; };
        if model.asset != ASSET_ID || model.source_sha256 != expected.lods[0].sha256 { continue; }
        model.source_sha256.clone_from(&assets()[0].lods[0].sha256);
        object.name = PUBLIC_NAME.into();
        changed += 1;
    }
    changed
}

#[cfg(test)]
mod tests {
    use super::*;

    fn stock() -> BlockColliderFile {
        serde_json::from_slice(include_bytes!("../assets/blocks/binational_practice_colliders.json")).unwrap()
    }

    #[test]
    fn public_stock_variant_keeps_all_roads_and_uses_its_own_fixture_identity() {
        let mut file = stock();
        let original = serde_json::to_value(&file).unwrap();
        assert_eq!(prepare_stock_map(&mut file), 1);
        assert_eq!(prepare_stock_map(&mut file), 0, "fixture preparation is idempotent");
        let object = file.authored_layout.as_ref().unwrap().objects.iter()
            .find(|object| object.id == STOCK_OBJECT).unwrap();
        let model = object.model.as_ref().unwrap();
        assert_eq!(object.name, PUBLIC_NAME);
        assert_eq!(model.source_sha256, assets()[0].lods[0].sha256);
        assert_ne!(model.source_sha256, production().assets[0].lods[0].sha256);
        assert!(model.validate().is_ok());
        assert_eq!(model.shape_count(), 3);
        assert!(super::super::definition(ASSET_ID).is_none(), "public fixture never hydrates the private registry");
        // Compare the complete decoded document after undoing the two explicit
        // fixture-only labels; this covers every road row, transform and spawn.
        let mut actual = serde_json::to_value(&file).unwrap();
        let source_object = original["authored_layout"]["objects"].as_array().unwrap().iter()
            .find(|object| object["id"] == STOCK_OBJECT).unwrap();
        let changed_object = actual["authored_layout"]["objects"].as_array_mut().unwrap().iter_mut()
            .find(|object| object["id"] == STOCK_OBJECT).unwrap();
        changed_object["name"] = source_object["name"].clone();
        changed_object["model"]["source_sha256"] = source_object["model"]["source_sha256"].clone();
        assert_eq!(actual, original);
        // An uploaded whole-map copy remains subject to the editor limit.
        assert!(crate::world::block_colliders::validate_block_collider_file(file.clone()).is_err());
        crate::world::block_colliders::validate_block_collider_source(file, true).unwrap();
    }

    #[test]
    fn public_fixture_does_not_admit_stale_private_or_arbitrary_references() {
        assert!(definition(ASSET_ID, &production().assets[0].lods[0].sha256).is_none());
        for change in 0..3 {
            let mut file = stock();
            let object = file.authored_layout.as_mut().unwrap().objects.iter_mut()
                .find(|object| object.id == STOCK_OBJECT).unwrap();
            match change {
                0 => object.model.as_mut().unwrap().source_sha256 = "f".repeat(64),
                1 => object.id = "some-other-private-mall".into(),
                _ => file.map_id = "another-map".into(),
            }
            assert_eq!(prepare_stock_map(&mut file), 0);
            assert!(crate::world::block_colliders::validate_block_collider_source(file, true).is_err());
        }
    }
}
