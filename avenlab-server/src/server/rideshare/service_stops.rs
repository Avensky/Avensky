//! A map-independent, versioned contract for authored passenger collection zones.
 //! The layout is admitted by the server; neither the driver nor a client
 //! supplies stop coordinates, names, membership or fare amounts.
use super::Stop;
use crate::world::authored_layout::{AuthoredLayout, LayoutGroupKind, LayoutObject};
use std::collections::{HashMap, HashSet};

pub(super) const PREFIX: &str = "mobility-stop-v1-";

fn near(a: &LayoutObject, b: &LayoutObject, horizontal: f32, vertical: f32) -> bool {
    (a.position[0] - b.position[0]).hypot(a.position[2] - b.position[2]) <= horizontal
        && (a.position[1] - b.position[1]).abs() <= vertical
}

fn dimensions(o: &LayoutObject, width: (f32, f32), height: (f32, f32), depth: (f32, f32)) -> bool {
    (width.0..=width.1).contains(&o.size[0])
        && (height.0..=height.1).contains(&o.size[1])
        && (depth.0..=depth.1).contains(&o.size[2])
}

/// Any independently named district may own a service stop. The v1 block
/// includes an actual road approach, layby, pedestrian route and at least one
/// marked passenger-car bay. All objects must belong to this exact block.
/// The ID is stable across geometry edits and map-regeneration.
pub(super) fn stops(layout: &AuthoredLayout) -> Vec<(String, Stop)> {
    if layout.repeat {
        return Vec::new();
    }
    let Some(groups) = layout.groups.as_ref() else {
        return Vec::new();
    };
    let objects: HashMap<&str, &LayoutObject> =
        layout.objects.iter().map(|o| (o.id.as_str(), o)).collect();
    let districts: HashMap<_, _> = groups.iter()
        .filter(|g| g.kind == LayoutGroupKind::District)
        .map(|g| (g.id.as_str(), g))
        .collect();
    let mut out = Vec::new();
    for group in groups.iter().filter(|g| g.kind == LayoutGroupKind::Block && g.id.starts_with(PREFIX)) {
        let Some(parent) = group.parent_id.as_deref().and_then(|p| districts.get(p)) else {
            continue;
        };
        let owned: HashSet<&str> = group.object_ids.iter().map(String::as_str).collect();
        let own = |key: &str| owned.contains(key).then(|| objects.get(key).copied()).flatten();
        let key = |part: &str| format!("{}-{part}", group.id);
        let (Some(curb), Some(walk), Some(layby), Some(bay)) =
            (own(&key("curb")), own(&key("walk")), own(&key("layby")), own(&key("bay-0")))
        else {
            continue;
        };
        if !curb.solid || curb.piece != "sidewalk"
            || !dimensions(curb, (1.1, 3.2), (0.05, 0.6), (4., 12.))
            || walk.piece != "terrain-grid" || !walk.solid || walk.terrain.is_none()
            || !layby.solid || layby.piece != "garage-apron"
            || !dimensions(layby, (3., 28.), (0.1, 1.0), (5., 30.))
            || bay.piece != "parking-bay" || bay.solid
            || !near(curb, walk, 16., 1.5)
            || !near(curb, layby, 22., 1.5)
            || !near(curb, bay, 24., 1.5)
        {
            continue;
        }
        let road_prefix = format!("{}-approach-road-", group.id);
        let road = group.object_ids.iter().filter(|id| id.starts_with(&road_prefix))
            .filter_map(|id| own(id))
            .any(|o| o.solid && o.piece == "excavated-road"
                && near(curb, o, 35., 2.));
        if !road {
            continue;
        }
        let position = [curb.position[0], curb.position[1] + curb.size[1], curb.position[2]];
        if !position.iter().all(|v| v.is_finite() && v.abs() < 99000.) {
            continue;
        }
        let label = parent.name.trim();
        if label.is_empty() {
            continue;
        }
        out.push((group.id.clone(), Stop {
            label: format!("{} · pickup", label.chars().take(67).collect::<String>()),
            position,
        }));
    }
    out.sort_by(|a, b| a.0.cmp(&b.0));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn example() -> AuthoredLayout {
        let district = "venue-market-square";
        let id = "mobility-stop-v1-market-entrance";
        let specs = [
            ("curb", "sidewalk", [50., 1., 0.], [1.5, 0.11, 7.2], true),
            ("walk", "terrain-grid", [52., 1., -3.], [2., 0.1, 8.], true),
            ("layby", "garage-apron", [54., 1., -5.], [9., 0.22, 13.], true),
            ("bay-0", "parking-bay", [55., 1., -5.], [2.9, 0.02, 5.3], false),
            ("approach-road-0", "excavated-road", [52., 1., -17.], [9., 0.4, 27.], true),
        ];
        let objects: Vec<_> = specs.iter().map(|(suffix, piece, position, size, solid)| {
            let id = format!("{id}-{suffix}");
            let terrain = if *piece == "terrain-grid" {
                serde_json::json!({"surface":"firm","columns":2,
                    "points":[[-0.5,0.,-0.5],[0.5,0.,-0.5],[-0.5,0.,0.5],[0.5,0.,0.5]]})
            } else {
                serde_json::Value::Null
            };
            serde_json::json!({
                "id":id,"name":suffix,"piece":piece,"position":position,"size":size,
                "yaw":0.,"color":"#cccccc","locked":false,"solid":solid,"parts":[],
                "terrain":terrain
            })
        }).collect();
        let members: Vec<_> = specs.iter().map(|(suffix, ..)| format!("{id}-{suffix}")).collect();
        serde_json::from_value(serde_json::json!({
            "format":"avenlab-world-layout","version":1,"title":"Portable mobility stops",
            "map_id":"binational_practice","base":"replace","ground":false,"repeat":false,
            "objects":objects,
            "groups":[
                {"id":district,"name":"Market Square","kind":"district","parentId":null,"objectIds":[]},
                {"id":id,"name":"Passenger pickup","kind":"block",
                    "parentId":district,"objectIds":members}
            ]
        })).expect("mobility fixture is a valid layout")
    }

    #[test]
    fn mobility_stop_contract_is_independent_of_venue_type_or_map_coordinates() {
        let doc = example();
        let found = stops(&doc);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].0, "mobility-stop-v1-market-entrance");
        assert_eq!(found[0].1.position, [50., 1.11, 0.]);
        assert!(found[0].1.label.starts_with("Market Square"));
        let mut moved = doc.clone();
        for item in &mut moved.objects { item.position[0] += 700.; }
        assert_eq!(stops(&moved)[0].0, found[0].0);
        assert_eq!(stops(&moved)[0].1.position[0], 750.);
    }

    #[test]
    fn mobility_stop_refuses_markers_without_supported_pavement_and_membership() {
        let good = example();
        for suffix in ["curb","walk","layby","bay-0","approach-road-0"] {
            let mut bad = good.clone();
            bad.groups.as_mut().unwrap()[1].object_ids.retain(|id| !id.ends_with(suffix));
            assert!(stops(&bad).is_empty(), "missing {suffix}");
        }
        let mut bad = good.clone();
        bad.objects.iter_mut().find(|o| o.id.ends_with("-curb")).unwrap().size[1] = 2.;
        assert!(stops(&bad).is_empty());
        let mut bad = good.clone();
        bad.groups.as_mut().unwrap()[1].parent_id = Some("not-a-venue".into());
        assert!(stops(&bad).is_empty());
        let mut bad = good.clone();
        bad.repeat = true;
        assert!(stops(&bad).is_empty());
    }

    #[test]
    fn mobility_stop_road_and_staging_require_same_elevation() {
        let mut doc = example();
        doc.objects.iter_mut().find(|o| o.id.ends_with("approach-road-0")).unwrap().position[1] += 8.;
        assert!(stops(&doc).is_empty());
    }
}
