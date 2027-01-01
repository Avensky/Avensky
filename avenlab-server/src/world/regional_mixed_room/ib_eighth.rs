//! The visible Elm circle, sidewalks and wheel surfaces share one triangle list.
use super::{Catalog, Deserialize, InteractionGroups, Result};

#[derive(Deserialize)]
struct Mesh {
    vertices: Vec<[f32; 3]>,
    faces: Vec<[usize; 4]>,
}

fn pavement() -> Result<Vec<[[f32; 3]; 3]>> {
    let mesh: Mesh = serde_json::from_str(include_str!("../ibEighth.json"))
        .map_err(|_| "invalid 8th Street mesh")?;
    let mut deck = Vec::new();
    for [layer, a, b, c] in mesh.faces {
        if layer == 4 || layer == 5 {
            continue; // striping and the visual soil blend
        }
        if !matches!(layer, 2 | 7) || a.max(b).max(c) >= mesh.vertices.len() {
            return Err("invalid 8th Street face".into());
        }
        deck.push([mesh.vertices[a], mesh.vertices[b], mesh.vertices[c]]);
    }
    Ok(deck)
}

pub(super) fn install(catalog: &mut Catalog, groups: InteractionGroups) -> Result<()> {
    catalog.add_deck(&pavement()?, groups, crate::weather::pavement::PAVEMENT_TAG)
        .map_err(str::to_owned)
}

#[test]
fn regional_ib_eighth_faces_survive_native_precision() {
    let faces = pavement().unwrap();
    assert!(faces.len() > 2000);
    for [a, b, c] in faces {
        let area = (b[2]-a[2])*(c[0]-a[0]) - (b[0]-a[0])*(c[2]-a[2]);
        assert!(area > 1e-7);
    }
}
