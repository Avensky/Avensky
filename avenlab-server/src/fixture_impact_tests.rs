use super::*;
use serde_json::{Value, json};

fn fixture(piece: &str) -> Value {
    if piece == "harbor-lamp" {
        let harbor: Value =
            serde_json::from_str(include_str!("assets/blocks/harbor_gate_colliders.json")).unwrap();
        let mut lamp = harbor["authored_layout"]["objects"]
            .as_array()
            .unwrap()
            .iter()
            .find(|o| o["piece"] == piece)
            .unwrap()
            .clone();
        lamp["id"] = json!("light");
        // Center the offset Harbor mast at the origin in this test.
        lamp["position"] = json!([0, 0, -0.90472]);
        lamp["yaw"] = json!(0);
        return lamp;
    }
    // Match the core lamp's off-center post and the guide marker's
    // decorative cap. Only solid parts may produce an impact.
    let (position, size, parts) = match piece {
        "lamp" => (
            json!([1, 0, 0]),
            json!([2.5, 7, 0.6]),
            json!([
                {"shape":"box","position":[-0.4,0.48,0],"size":[0.06,0.96,0.22]},
                {"shape":"box","position":[0,0.94,0],"size":[0.86,0.035,0.22]},
                {"shape":"box","position":[0.36,0.92,0],"size":[0.25,0.04,0.65]}
            ]),
        ),
        "pass-marker" => (
            json!([0, 0, 0]),
            json!([0.18, 1, 0.18]),
            json!([
                {"shape":"box","position":[0,0.43,0],"size":[1,0.86,1]},
                {"shape":"box","position":[0,0.93,0],"size":[0.94,0.14,0.94],"solid":false}
            ]),
        ),
        "highway-lamp" => (
            json!([0, 0, 0]),
            json!([0.2, 7, 0.2]),
            json!([
                {"shape":"box","position":[0,0.5,0],"size":[1,1,1]}
            ]),
        ),
        _ => panic!("Unknown lamp"),
    };
    json!({"id":"light","name":"Lamp","piece":piece,
        "position":position,"size":size,"yaw":0,"color":"#888888","locked":false,"solid":true,
        "parts":parts})
}

fn strike(light: Value, repeat: bool, start: [f32; 2], velocity: [f32; 2]) -> (PhysicsWorld, bool) {
    let mut map: Value = serde_json::from_str(include_str!(
        "assets/blocks/coastal_district_colliders.json"
    ))
    .unwrap();
    let yaw = if start[1] == 0.0 {
        std::f32::consts::FRAC_PI_2
    } else {
        0.0
    };
    let mut neighbor = fixture("pass-marker");
    neighbor["id"] = json!("neighbor");
    neighbor["position"] = json!([5, 0, 5]);
    map["team_spawns"] =
        json!({"red":[{"chunk":[0,0],"local":start,"yaw":yaw,"surface_y":0}],"blue":[]});
    map["authored_layout"] = json!({"format":"avenlab-world-layout","version":1,"map_id":"coastal_district",
        "title":"Light impact range","base":"replace","ground":true,"repeat":repeat,"objects":[light,neighbor]});
    let mut world =
        PhysicsWorld::from_editor_document(serde_json::from_value(map).unwrap()).unwrap();
    world.set_combat_allowed(false);
    let car = world
        .spawn_vehicle_for_player("driver".into(), [0.; 3], "brz", "red")
        .unwrap();
    world
        .vehicles
        .get_mut("driver")
        .unwrap()
        .powertrain
        .engine_requested = false;
    for _ in 0..180 {
        world.step(SIMULATION_DT);
    }
    world.bodies[car].set_linvel(Vector::new(velocity[0], 0., velocity[1]), true);
    let mut touched = false;
    for _ in 0..120 {
        world.step(SIMULATION_DT);
        for collider in world.bodies[car].colliders() {
            for pair in world.narrow_phase.contact_pairs_with(*collider) {
                let other = if pair.collider1 == *collider {
                    pair.collider2
                } else {
                    pair.collider1
                };
                if world.colliders[other]
                    .parent()
                    .is_some_and(|h| world.bodies[h].user_data == 1)
                    && pair.total_impulse_magnitude() > 0.0
                {
                    touched = true;
                }
            }
        }
    }
    (world, touched)
}

fn check_collider(world: &PhysicsWorld, tile: i32, object: u128, enabled: bool) {
    let body = world.block_world.loaded[&(tile, 0)]
        .iter()
        .map(|h| &world.bodies[*h])
        .find(|b| b.user_data == object)
        .unwrap();
    assert!(!body.colliders().is_empty());
    assert!(
        body.colliders()
            .iter()
            .all(|h| world.colliders[*h].is_enabled() == enabled)
    );
}

#[test]
fn starter_car_breaks_only_the_struck_light_from_front_or_side() {
    for (piece, start, velocity) in [
        ("harbor-lamp", [0., -4.], [0., 11.]),
        ("lamp", [-4., 0.], [11., 0.]),
        ("highway-lamp", [0., -4.], [0., 11.]),
        ("pass-marker", [-4., 0.], [8., 0.]),
    ] {
        let (w, _) = strike(fixture(piece), false, start, velocity);
        assert_eq!(
            w.asset_health.get("light"),
            Some(&0.),
            "{piece}: {:?}",
            w.asset_health
        );
        assert_eq!(w.asset_health.len(), 1);
        check_collider(&w, 0, 1, false);
        check_collider(&w, 0, 2, true);
        assert!(
            w.map_snapshot().unwrap().authored_layout.unwrap().objects[0]
                .destruction
                .is_none()
        );
    }
}

#[test]
fn moderate_strike_damages_a_light_without_removing_it() {
    for (piece, max_hp) in [("lamp", 12.), ("pass-marker", 6.)] {
        let (w, touched) = strike(fixture(piece), false, [0., -4.], [0., 5.]);
        assert!(touched);
        let hp = w.asset_health["light"];
        assert!(hp > 0. && hp < max_hp, "{piece}: {hp}");
        check_collider(&w, 0, 1, true);
    }
}

#[test]
fn grazing_parking_and_protected_lights_do_not_break() {
    let mut protected = fixture("harbor-lamp");
    protected["destruction"] =
        json!({"enabled":false,"hp":1,"smallArms":0,"cannon":0,"bomb":0,"rubble":"clear"});
    for (o, start, velocity) in [
        (protected, [0., -4.], [0., 14.]),
        (fixture("lamp"), [0., -4.], [0., 2.5]),
        (fixture("lamp"), [-1.09, -1.5], [2., 12.]),
    ] {
        let (w, touched) = strike(o, false, start, velocity);
        assert!(touched, "No real contact at {velocity:?}");
        assert!(
            w.asset_health.is_empty(),
            "{velocity:?}: {:?}",
            w.asset_health
        );
        check_collider(&w, 0, 1, true);
    }
    let mut decorative = fixture("lamp");
    decorative["solid"] = json!(false);
    let (w, touched) = strike(decorative, false, [0., -4.], [0., 12.]);
    assert!(!touched && w.asset_health.is_empty());
}

#[test]
fn custom_light_health_and_outage_survive_streaming_in_one_tile() {
    let mut o = fixture("lamp");
    o["destruction"] =
        json!({"enabled":true,"hp":1,"smallArms":0,"cannon":0,"bomb":0,"rubble":"clear"});
    let (mut w, _) = strike(o, true, [0., -4.], [0., 5.]);
    assert_eq!(w.asset_health.get("0,0/light"), Some(&0.));
    assert_eq!(w.asset_health.len(), 1);
    w.unload_block(0, 0);
    w.load_block(0, 0).unwrap();
    w.load_block(1, 0).unwrap();
    check_collider(&w, 0, 1, false);
    check_collider(&w, 1, 1, true);
}

#[test]
fn highway_mast_behind_a_broken_panel_leaves_the_deck_and_other_lights_intact() {
    let piece = "kit-highway_25_wide_straight_level";
    let catalog: Value =
        serde_json::from_str(include_str!("assets/roads/map-kit-colliders.json")).unwrap();
    let road = catalog["assets"]
        .as_array()
        .unwrap()
        .iter()
        .find(|a| a["id"] == piece)
        .unwrap();
    let mut map: Value = serde_json::from_str(include_str!(
        "assets/blocks/coastal_district_colliders.json"
    ))
    .unwrap();
    // Turn the inlet so a car driving along +Z hits the beam at z=6,
    // then reaches the first fitted shaft at (-0.4, 6.4315).
    map["team_spawns"] =
        json!({"red":[{"chunk":[0,0],"local":[0,0],"yaw":0,"surface_y":0}],"blue":[]});
    map["authored_layout"] = json!({"format":"avenlab-world-layout","version":1,"map_id":"coastal_district",
        "title":"Highway mast range","base":"replace","ground":false,"repeat":false,
        "objects":[{"id":"road","name":"Highway","piece":piece,"position":[12.6,0,0],
            "yaw":180,"size":road["size"],"color":"#888888","solid":true,"locked":false,"parts":[]}]});
    let mut w = PhysicsWorld::from_editor_document(serde_json::from_value(map).unwrap()).unwrap();
    w.set_combat_allowed(false);
    // A yielding rail absorbs speed. A second pass through the real opening
    // must be able to hit the shaft independently, with no invisible wall.
    for (driver, target) in [("first", "@road:38"), ("second", "@road:lamp0")] {
        let car = w
            .spawn_vehicle_for_player(driver.into(), [0.; 3], "brz", "red")
            .unwrap();
        w.vehicles
            .get_mut(driver)
            .unwrap()
            .powertrain
            .engine_requested = false;
        for _ in 0..180 {
            w.step(SIMULATION_DT);
        }
        assert!(w.bodies[car].translation().y > 0.);
        w.bodies[car].set_linvel(Vector::new(0., 0., 12.), true);
        for _ in 0..120 {
            w.step(SIMULATION_DT);
            if w.asset_health.get(target) == Some(&0.) {
                break;
            }
        }
        assert_eq!(
            w.asset_health.get(target),
            Some(&0.),
            "{driver}: {:?}",
            w.asset_health
        );
        w.despawn_vehicle_for_player(driver);
    }
    assert_eq!(w.asset_health.len(), 2);
    let objects = &w
        .active_map
        .as_ref()
        .unwrap()
        .authored_layout
        .as_ref()
        .unwrap()
        .objects;
    for id in [
        "road",
        "@road:38",
        "@road:lamp0",
        "@road:lamp1",
        "@road:37",
        "@road:39",
    ] {
        let index = objects.iter().position(|o| o.id == id).unwrap();
        check_collider(
            &w,
            0,
            index as u128 + 1,
            !matches!(id, "@road:38" | "@road:lamp0"),
        );
    }
    assert_eq!(
        w.map_snapshot()
            .unwrap()
            .authored_layout
            .unwrap()
            .objects
            .len(),
        1
    );
}

#[test]
fn logan_breakaways_respond_to_vehicle_contact_without_a_combat_session() {
    let file: Value = serde_json::from_slice(include_bytes!("assets/blocks/binational_practice_colliders.json")).unwrap();
    let objects = file["authored_layout"]["objects"].as_array().unwrap();
    for piece in ["stage-prop-159", "stage-prop-191", "stage-prop-196"] {
        let mut prop = objects.iter().find(|v| v["piece"]==piece &&
            v["id"].as_str().unwrap().starts_with("sd-core-break-")).unwrap().clone();
        prop["position"]=json!([0,0,0]);
        prop["yaw"]=json!(0);
        let id=prop["id"].as_str().unwrap().to_owned();
        let (w, touched) = strike(prop.clone(), false, [0., -5.], [0., 12.]);
        assert_eq!(w.asset_health.get(&id),Some(&0.),"{piece} contact={touched} registered={} health={:?}", w.has_impact_barriers, w.asset_health);
        assert_eq!(w.asset_health.len(),1);
        check_collider(&w,0,1,false);
        check_collider(&w,0,2,true);

        prop["destruction"]["enabled"]=json!(false);
        let (w, _) = strike(prop, false, [0., -5.], [0., 12.]);
        assert!(!w.asset_health.contains_key(&id));
        check_collider(&w,0,1,true);
    }
}
