//! Server-only registration of authored yacht-club pickup curbs.
//! These stops come from the admitted room map, never a driver's client packet.
use super::*;
use crate::world::authored_layout::{AuthoredLayout, LayoutGroupKind};

pub(super) fn map_supported(room: &WorldRuntime) -> bool {
    room.round.is_none()
        && matches!(
            room.physics.active_map_id(),
            Some("binational_practice" | "mini_san_diego")
        )
}

/// Accepted regional maps must contain at least two distinct road-connected
/// clubs before NPC ride share can offer a paid journey between them.
pub(super) fn regional_stops(room: &WorldRuntime) -> Vec<Stop> {
    if !map_supported(room) {
        return Vec::new();
    }
    room.physics
        .active_map_definition()
        .and_then(|map| map.authored_layout.as_ref())
        .map(layout_stops)
        .unwrap_or_default()
}

fn layout_stops(layout: &AuthoredLayout) -> Vec<Stop> {
    if layout.repeat
        || !matches!(layout.map_id.as_str(), "binational_practice" | "mini_san_diego")
    {
        return Vec::new();
    }
    let Some(groups) = layout.groups.as_ref() else {
        return Vec::new();
    };
    let objects: std::collections::HashMap<_, _> =
        layout.objects.iter().map(|item| (item.id.as_str(), item)).collect();
    let mut found = Vec::new();
    for group in groups.iter().filter(|group| {
        group.kind == LayoutGroupKind::Block && group.id.starts_with("geo-yacht-")
            && group.id.ends_with("-access")
    }) {
        let Some(club) = group.id.strip_suffix("-access") else { continue };
        if group.parent_id.as_deref() != Some(club)
            || !groups.iter().any(|parent| {
                parent.id == club && parent.kind == LayoutGroupKind::District
            })
        {
            continue;
        }
        // The block's exclusive membership is validated by AuthoredLayout.
        // Require the complete, familiar kit; a curb or decoration alone must
        // not create arbitrary paid dispatch stops on a copied world.
        let members: std::collections::HashSet<_> =
            group.object_ids.iter().map(String::as_str).collect();
        let own = |key: &str| members.contains(key).then(|| objects.get(key).copied()).flatten();
        let curb_key = format!("{}-pickup-curb", group.id);
        let walk_key = format!("{}-passenger-walk", group.id);
        let lot_key = format!("{}-lot-apron", group.id);
        let Some(curb) = own(&curb_key) else { continue };
        let Some(walk) = own(&walk_key) else { continue };
        let Some(lot) = own(&lot_key) else { continue };
        if curb.piece != "sidewalk" || !curb.solid
            || !(1.1..=3.0).contains(&curb.size[0])
            || !(0.05..=0.5).contains(&curb.size[1])
            || !(4.0..=10.0).contains(&curb.size[2])
            || walk.piece != "terrain-grid" || walk.terrain.is_none()
            || lot.piece != "garage-apron" || !lot.solid
        {
            continue;
        }
        let distance = |o: &crate::world::authored_layout::LayoutObject| {
            (curb.position[0] - o.position[0])
                .hypot(curb.position[2] - o.position[2])
        };
        if distance(walk) > 23. || distance(lot) > 38. {
            continue;
        }
        let drive = format!("{}-visitor-road-", group.id);
        let has_road = group.object_ids.iter().filter_map(|id| own(id)).any(|item| {
            item.id.starts_with(&drive)
                && item.solid
                && item.piece == "excavated-road"
                && distance(item) < 40.
        });
        let stalls = group.object_ids.iter().filter_map(|id| own(id))
            .filter(|item| item.piece == "parking-bay"
                && item.id.starts_with(&format!("{}-lot-bay-",group.id)))
            .count();
        if !has_road || stalls < 8 {
            continue;
        }
        let position = [
            curb.position[0],
            curb.position[1] + curb.size[1],
            curb.position[2],
        ];
        if !position.iter().all(|value| value.is_finite())
            || position.iter().any(|value| value.abs() > 99000.)
        {
            continue;
        }
        let name = groups.iter().find(|parent| parent.id == club).unwrap().name.as_str();
        // Stable, bounded label; no untrusted free-form text passed through a
        // ride or used as a command selector.
        let label = name.trim().trim_end_matches(" · editable club");
        found.push((group.id.as_str(), Stop {
            label: format!("{} · guest pickup", label.chars().take(67).collect::<String>()),
            position,
        }));
    }
    // The new, versioned mobility-stop-v1 group can represent any venue.
    // Keep old geo-yacht-* groups working while maps are rebuilt elsewhere.
    let mut all: Vec<(String, Stop)> = found.into_iter()
        .map(|(id, stop)| (id.to_owned(), stop))
        .collect();
    all.extend(super::service_stops::stops(layout));
    all.sort_by(|a, b| a.0.cmp(&b.0));
    let mut distinct: Vec<Stop> = Vec::new();
    for (_, stop) in all {
        // A copied second marker at the same curb cannot generate a
        // second independent origin or destination for paid fares.
        if distinct.iter().any(|old| {
            (old.position[0]-stop.position[0]).hypot(old.position[2]-stop.position[2])<8.
                && (old.position[1]-stop.position[1]).abs()<1.5
        }) {
            continue;
        }
        distinct.push(stop);
        if distinct.len() == 12 {
            break;
        }
    }
    distinct
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(map: &str) -> AuthoredLayout {
        let object = |id: String, piece: &str, position: [f32; 3], size: [f32; 3], solid: bool| {
            serde_json::json!({
                "id":id,"name":"Club access","piece":piece,"position":position,
                "size":size,"yaw":0.,"color":"#abcabc","locked":false,
                "solid":solid,"parts":[{"shape":"box","position":[0.,0.5,0.],"size":[1.,1.,1.]}]
            })
        };
        let mut groups=Vec::new();
        let mut objects=Vec::new();
        for (key, center) in [("coronado-yacht-club", 100.), ("silver-gate-yacht-club", 300.)] {
            let id=format!("geo-yacht-{key}");
            let prefix=format!("{id}-access");
            groups.push(serde_json::json!({"id":id,"name":key,"kind":"district","parentId":null,"objectIds":[]}));
            let mut children=Vec::new();
            let mut append=|suffix: &str,piece:&str,position:[f32;3],size:[f32;3],solid:bool| {
                let name=format!("{prefix}-{suffix}");
                objects.push(object(name.clone(),piece,position,size,solid));
                children.push(name);
            };
            append("pickup-curb","sidewalk",[center,1.,0.],[1.5,0.11,7.2],true);
            append("lot-apron","garage-apron",[center+18.,1.,-8.],[16.,0.22,18.],true);
            append("visitor-road-0","excavated-road",[center-10.,1.,-8.],[8.,0.4,20.],true);
            for i in 0..8 {
                append(&format!("lot-bay-s{i}"),"parking-bay",[center+18.,1.,-8.],[2.9,0.02,5.3],false);
            }
            // A real terrain row is normally generated by the editor. These
            // tests exercise registration, not the terrain compiler.
            let path=format!("{prefix}-passenger-walk");
            objects.push(serde_json::json!({
                "id":path,"name":"Passenger path","piece":"terrain-grid",
                "position":[center+3.,1.,-5.],"size":[2.,0.02,8.],
                "yaw":0.,"color":"#abcabc","solid":true,"locked":false,"parts":[],
                "terrain":{"surface":"firm","columns":2,
                  "points":[[-0.5,0.,-0.5],[0.5,0.,-0.5],[-0.5,0.,0.5],[0.5,0.,0.5]]}
            }));
            children.push(path);
            groups.push(serde_json::json!({"id":prefix,"name":"Visitor parking","kind":"block",
                "parentId":id,"objectIds":children}));
        }
        serde_json::from_value(serde_json::json!({
            "format":"avenlab-world-layout","version":1,"map_id":map,
            "title":"Yacht club test","base":"replace","repeat":false,
            "ground":false,"groups":groups,"objects":objects
        })).unwrap()
    }

    #[test]
    fn only_complete_admitted_club_access_groups_become_pickup_stops() {
        let doc=sample("binational_practice");
        let stops=layout_stops(&doc);
        assert_eq!(stops.len(),2);
        assert!(stops.iter().all(|stop| stop.label.contains("guest pickup")));
        assert_eq!(stops[0].position[1],1.11);
        let mut bad=doc.clone();
        bad.groups.as_mut().unwrap().retain(|g| !g.id.ends_with("-access"));
        assert!(layout_stops(&bad).is_empty());
        let mut bad=doc.clone();
        bad.objects.retain(|o| !o.id.ends_with("-pickup-curb"));
        assert!(layout_stops(&bad).is_empty());
    }

    #[test]
    fn unavailable_worlds_and_incomplete_parking_do_not_create_paid_stops() {
        let mut doc=sample("harbor_loop");
        assert!(layout_stops(&doc).is_empty());
        doc.map_id="mini_san_diego".into();
        assert_eq!(layout_stops(&doc).len(),2);
        doc.repeat=true;
        assert!(layout_stops(&doc).is_empty());
        doc.repeat=false;
        doc.groups.as_mut().unwrap().iter_mut()
            .filter(|g| g.id.ends_with("-access"))
            .for_each(|g| g.object_ids.retain(|id| !id.ends_with("lot-bay-s3")));
        assert!(layout_stops(&doc).is_empty());
    }
}
