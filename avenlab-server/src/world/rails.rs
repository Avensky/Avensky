//! Keep editable layouts compact. Expand measured guardrails once on install,
//! with the same local stations and panel keys as World Builder's railRuns.ts.
use super::authored_layout::{
    AuthoredLayout, DestructionSettings, LayoutObject, LayoutPart, PartShape,
};
use std::{collections::HashMap, sync::OnceLock};

pub fn metal(piece: &str) -> bool {
    matches!(
        piece,
        "highway-guardrail"
            | "downtown-metal-barrier"
            | "rail-bend-a"
            | "rail-bend-b"
            | "rail-return-a"
            | "rail-return-b"
            | "rail-terminal"
            | "rail-cap"
            | "rail-cap-a"
            | "rail-cap-b"
    )
}

pub fn impact_piece(piece: &str, repeat: bool) -> bool {
    metal(piece) || (!repeat && matches!(piece, "barrier" | "breakaway-glass"))
}

type Point = [f64; 3];
#[derive(serde::Deserialize)]
struct Profile {
    runs: Vec<Vec<Point>>,
}

fn profiles() -> &'static HashMap<String, Profile> {
    static PROFILES: OnceLock<HashMap<String, Profile>> = OnceLock::new();
    PROFILES.get_or_init(|| {
        let mut all: HashMap<String, Profile> =
            serde_json::from_str(include_str!("../assets/models/rail-runs.json"))
                .expect("measured rail runs");
        all.extend(
            serde_json::from_str::<HashMap<String, Profile>>(include_str!(
                "../assets/models/highway-rails.json"
            ))
            .expect("highway rail runs"),
        );
        all
    })
}

fn defaults() -> DestructionSettings {
    DestructionSettings {
        enabled: true,
        hp: 5.,
        small_arms: 1.,
        cannon: 1.,
        bomb: 1.,
        rubble: "clear".into(),
    }
}

// Single-box excavation and compact link runs, plus resized straight sections.
// A flat legacy box may be longitudinal in Z. Graded ones always rise along X.
fn split(o: &LayoutObject) -> bool {
    o.piece == "highway-guardrail"
        && o.destruction.as_ref().is_none_or(|d| d.enabled)
        && (o.parts.len() == 1 || o.size[0] > 3.601)
        && o.parts
            .first()
            .is_some_and(|p| p.solid && matches!(p.shape, PartShape::Box))
}

fn spans(
    layout: &AuthoredLayout,
    mut visit: impl FnMut(&LayoutObject, usize, Point, Point, usize),
) {
    for o in &layout.objects {
        let mut index = 0;
        let mut emit = |a: Point, b: Point| {
            let dx = b[0] - a[0];
            let dz = b[2] - a[2];
            let length = (dx * dx + dz * dz).sqrt();
            if length < 0.01 {
                return;
            }
            let n = (length / 3.6).ceil() as usize;
            visit(o, index, a, b, n);
            index += n;
        };
        if split(o) {
            let [w, h, d] = o.size.map(f64::from);
            let rise = f64::from(o.parts[0].rise.unwrap_or_default()) * h;
            if o.parts.len() == 1 && rise == 0. && d > w {
                emit([0., 0., -d / 2.], [0., 0., d / 2.]);
            } else {
                emit([-w / 2., -rise / 2., 0.], [w / 2., rise / 2., 0.]);
            }
        } else {
            let key = o
                .model
                .as_ref()
                .map_or(o.piece.as_str(), |m| m.asset.as_str());
            let Some(profile) = profiles().get(key) else {
                continue;
            };
            let size = if let Some(model) = &o.model {
                if !model.visible.walls {
                    continue;
                }
                model.definition().expect("validated model").size
            } else if let Some(kit) = super::map_kit::piece(key) {
                kit.size()
            } else {
                continue;
            };
            let scale = |p: Point| {
                std::array::from_fn(|i| p[i] * f64::from(o.size[i]) / f64::from(size[i]))
            };
            // Existing Summit Crossing maps already own editable shoulder panels.
            let skip = if key == "wb-bridgeset-bridge03"
                && o.id.strip_suffix("viaduct").is_some_and(|prefix| {
                    let rail_prefix = format!("{prefix}river-rail-");
                    layout
                        .objects
                        .iter()
                        .any(|v| v.id.starts_with(&rail_prefix))
                }) {
                2
            } else {
                0
            };
            for run in &profile.runs[skip..] {
                for pair in run.windows(2) {
                    emit(scale(pair[0]), scale(pair[1]));
                }
            }
        }
    }
}

pub fn count(layout: &AuthoredLayout) -> usize {
    let mut total = 0;
    spans(layout, |_, _, _, _, n| total += n);
    total
}

pub fn expand(layout: &mut AuthoredLayout) {
    let mut panels = Vec::new();
    spans(layout, |o, first, a, b, n| {
        let (sin, cos) = f64::from(o.yaw).to_radians().sin_cos();
        let [dx, dy, dz]: Point = std::array::from_fn(|i| (b[i] - a[i]) / n as f64);
        let width = (dx * dx + dz * dz).sqrt() as f32;
        for j in 0..n {
            let t = j as f64 + 0.5;
            let [x, y, z] = [a[0] + dx * t, a[1] + dy * t, a[2] + dz * t];
            panels.push(LayoutObject {
                finishes: None, trolley: None,
                id: format!("@{}:{}", o.id, first + j),
                name: "Guardrail panel".into(),
                piece: "highway-guardrail".into(),
                position: [
                    o.position[0] + (x * cos + z * sin) as f32,
                    o.position[1] + y as f32,
                    o.position[2] + (z * cos - x * sin) as f32,
                ],
                yaw: o.yaw - dz.atan2(dx).to_degrees() as f32,
                size: [width, 1.05, 0.4],
                color: "#9da9aa".into(),
                locked: false,
                solid: o.solid && o.model.as_ref().is_none_or(|m| m.collision.walls),
                destruction: Some(
                    o.destruction
                        .clone()
                        .filter(|d| split(o) || !d.enabled)
                        .unwrap_or_else(defaults),
                ),
                parts: vec![LayoutPart {
                    shape: PartShape::Box,
                    position: [0., 0.68, 0.],
                    size: [1., 0.37, 0.56],
                    rise: (dy.abs() > 1e-6).then_some(dy as f32 / 1.05),
                    solid: true,
                    color: None,
                }],
                terrain: None,
                model: None,
                road: None,
                vehicle: None,
            });
        }
    });
    // Preserve original indices used by service bays and other authored bodies.
    for o in &mut layout.objects {
        if split(o) {
            o.solid = false;
        }
        if metal(&o.piece) && o.destruction.is_none() {
            o.destruction = Some(defaults());
        }
    }
    layout.objects.extend(panels);
    super::highway_lamps::expand(layout);
}

pub fn needs_expansion(layout: &AuthoredLayout) -> bool {
    layout.objects.iter().any(|o| {
        split(o)
            || (metal(&o.piece) && o.destruction.is_none())
            || profiles().contains_key(&o.piece)
            || o.model
                .as_ref()
                .is_some_and(|m| profiles().contains_key(&m.asset))
    })
}

// Filter only the raised roadside band. Keep the original asphalt triangles,
// including the ramp easing, underside and supports, in the cached kit mesh.
pub(super) fn strip_highway_edges(asset: &mut super::road_colliders::RoadAsset) {
    let Some(profile) = profiles().get(&asset.id) else {
        return;
    };
    // A lamp mast can share the rail material and start below the road.
    // Classify complete triangles by their highest point above the local grade.
    let mast = if matches!(asset.id.get(12..14), Some("25" | "26" | "27")) {
        3.1
    } else {
        2.2
    };
    for mesh in &mut asset.colliders {
        let heights: Vec<f64> = mesh
            .vertices
            .iter()
            .map(|v| {
                let [x, y, z] = v.map(f64::from);
                let mut best = f64::INFINITY;
                let mut elevation = 0.;
                for p in profile.runs.iter().flat_map(|run| run.windows(2)) {
                    let [u, h, w] = p[0];
                    let dx = p[1][0] - u;
                    let dz = p[1][2] - w;
                    let t = (((x - u) * dx + (z - w) * dz) / (dx * dx + dz * dz)).clamp(0., 1.);
                    let d = (x - u - t * dx).powi(2) + (z - w - t * dz).powi(2);
                    if d < best {
                        best = d;
                        elevation = y - h - (p[1][1] - h) * t;
                    }
                }
                elevation
            })
            .collect();
        mesh.indices.retain(|face| {
            let top = face
                .iter()
                .map(|&i| heights[i as usize])
                .fold(f64::NEG_INFINITY, f64::max);
            !(0.18..mast).contains(&top)
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};
    #[test]
    fn rail_catalog_matches_editor_at_native_scale() {
        let assets: Value =
            serde_json::from_str(include_str!("../assets/models/transport.json")).unwrap();
        let mut objects = Vec::new();
        for id in profiles().keys() {
            let mut obj = json!({"id":id,"name":"Road","piece":id,"position":[10,1,2],"yaw":90,
                "color":"#334455","locked":false,"solid":true,"parts":[]});
            if let Some(kit) = super::super::map_kit::piece(id) {
                obj["size"] = json!(kit.size());
            } else {
                let model = assets["assets"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .find(|a| a["id"] == *id)
                    .unwrap();
                obj["piece"] = json!(format!("prefab-{id}"));
                obj["size"] = model["size"].clone();
                obj["model"] = json!({"asset":id,"source_sha256":model["lods"][0]["sha256"],
                    "visible":{"floor":true,"walls":true,"roof":true,"details":true},
                    "collision":{"floor":true,"walls":true,"roof":true}});
            }
            objects.push(obj);
        }
        let mut layout:AuthoredLayout=serde_json::from_value(json!({"format":"avenlab-world-layout",
            "version":1,"map_id":"test","title":"Rail test","base":"replace","repeat":false,"objects":objects})).unwrap();
        layout.validate("test").unwrap();
        assert_eq!(layout.objects.len(), 50);
        assert_eq!(count(&layout), 3455);
        expand(&mut layout);
        let (panels, lamps) = layout.objects[50..].split_at(3455);
        assert_eq!(lamps.len(), 129);
        assert!(lamps.iter().all(|o| o.piece == "highway-lamp" && o.solid));
        assert!(panels.iter().all(|o| o.piece == "highway-guardrail"));
        assert_eq!(
            panels.iter().filter(|p| p.id.starts_with("@kit-")).count(),
            1188
        );
        assert_eq!(panels.len(), 3455);
        assert!(panels
            .iter()
            .all(|p| p.solid && p.size[0] <= 3.601 && p.destruction.as_ref().unwrap().enabled));
        let mid = panels
            .iter()
            .find(|p| p.id == "@kit-highway_25_wide_straight_level:10")
            .unwrap();
        assert_eq!(mid.position, [16., 1., -34.]);
        assert_eq!(mid.yaw, 90.);
    }
}
