//! Every permitted turn at the station, Hollister and Saturn through 9th.
//! Each run starts in a fresh room. The editor supplies only a steering
//! guide, never pavement or a replacement contact result.
use super::{drive, follow_fixture, resample, Grid, Path};
use std::collections::BTreeMap;

// Partition the public fixture by section for faster parallel replays.
// The installed run verifies the full inventory in a single test.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Section { Station, North, Central, Fork }

fn section(name: &str) -> Section {
    match name.split('/').next().unwrap() {
        "Saturn" | "Hollister" | "Harris" => Section::Station,
        arm if arm.ends_with(" North") => Section::North,
        "9th" | "Emory" | "10th" | "11th" | "Florida" => Section::Fork,
        _ => Section::Central,
    }
}

fn run_turns(installation: Option<&Path>, part: Option<Section>, expected: usize) {
    let bytes = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/palm-turns.json")).unwrap();
    let guides: BTreeMap<String, Vec<[f32; 3]>> = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(guides.len(), 114, "Refresh the turn inventory with the editor");
    for street in ["Thermal", "18th"] {
        assert!(guides.contains_key(&format!("{street}/west/south/1")));
        assert!(guides.contains_key(&format!("{street}/south/east/1")));
        assert!(!guides.contains_key(&format!("{street}/east/south/1")));
        assert!(!guides.contains_key(&format!("{street}/south/west/1")));
    }
    let guides: Vec<_> = guides.into_iter()
        .filter(|(name, _)| part.is_none_or(|s| s == section(name)))
        .collect();
    assert_eq!(guides.len(), expected);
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
fn regional_palm_turns_drive_north() {
    run_turns(None, Some(Section::North), 12);
}

#[test]
fn regional_palm_turns_drive_station() {
    run_turns(None, Some(Section::Station), 26);
}

#[test]
fn regional_palm_turns_drive_central() {
    run_turns(None, Some(Section::Central), 36);
}

#[test]
fn regional_palm_turns_drive_fork() {
    run_turns(None, Some(Section::Fork), 40);
}

#[test]
#[ignore = "Requires the verified private staging installation"]
pub(super) fn regional_palm_installed_turns() {
    let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
    run_turns(Some(Path::new(&dir)), None, 114);
}
