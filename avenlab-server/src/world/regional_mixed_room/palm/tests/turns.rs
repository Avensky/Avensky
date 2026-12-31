//! Every permitted turn at the station, Hollister and Saturn through 9th.
//! Each run starts in a fresh room. The editor supplies only a steering
//! guide, never pavement or a replacement contact result.
use super::{drive, follow_fixture, resample, Grid, Path};
use std::collections::BTreeMap;

fn run_turns(installation: Option<&Path>) {
    let bytes = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/palm-turns.json")).unwrap();
    let guides: BTreeMap<String, Vec<[f32; 3]>> = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(guides.len(), 116, "Refresh the turn inventory with the editor");
    let mut failures = Vec::new();
    for (name, guide) in guides {
        assert!(guide.len() >= 4 && guide.iter().flatten().all(|v| v.is_finite()), "{name}");
        let path = resample(&guide);
        let ok = match installation {
            Some(dir) => drive(dir, &path, Grid::PalmTurn, &name),
            None => follow_fixture(&path, Grid::PalmTurn, &name),
        };
        if !ok {
            failures.push(name);
        }
    }
    assert!(failures.is_empty(), "Failed Palm turns: {failures:?}");
}

#[test]
fn regional_palm_turns_drive_and_stop_on_pavement() {
    run_turns(None);
}

#[test]
#[ignore = "Requires the verified private staging installation"]
pub(super) fn regional_palm_installed_turns() {
    let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
    run_turns(Some(Path::new(&dir)));
}
