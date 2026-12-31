use super::*;

#[derive(Debug)]
struct ImpactResult {
    health: Option<f32>,
    first_hit_speed: Option<f32>,
    first_hit_normal_speed: Option<f32>,
    first_hit_health: Option<f32>,
    colliders_enabled: bool,
    contact_impulse: f32,
}

// Use the installed Harbor panel's measured beam and decorative posts. Move it
// onto a flat test apron so incidence, rather than a slope or steering input,
// is the only difference between runs.
fn impact(source_id: &str, speed: f32, incidence: f32, rail_yaw: f32, enabled: bool) -> ImpactResult {
    let harbor: serde_json::Value = serde_json::from_str(include_str!("assets/blocks/harbor_gate_colliders.json")).unwrap();
    let mut rail = harbor["authored_layout"]["objects"].as_array().unwrap().iter()
        .find(|object| object["id"] == source_id).unwrap().clone();
    rail["id"] = serde_json::json!("test-rail");
    rail["position"] = serde_json::json!([0.0, 0.0, 0.0]);
    rail["yaw"] = serde_json::json!(rail_yaw);
    rail["destruction"]["enabled"] = serde_json::json!(enabled);
    let yaw = (rail_yaw + incidence).to_radians();
    let heading = Vector::new(yaw.sin(), 0.0, yaw.cos());
    let normal = Vector::new(rail_yaw.to_radians().sin(), 0.0, rail_yaw.to_radians().cos());
    let start = -heading * 4.0;
    let mut value: serde_json::Value = serde_json::from_str(include_str!("assets/blocks/coastal_district_colliders.json")).unwrap();
    value["team_spawns"] = serde_json::json!({"red":[{"chunk":[0,0],"local":[start.x,start.z],"yaw":yaw,"surface_y":0}],"blue":[]});
    value["authored_layout"] = serde_json::json!({"format":"avenlab-world-layout","version":1,"map_id":"coastal_district","title":"Starter rail impact range","base":"replace","ground":true,"repeat":false,"objects":[rail]});
    let mut world = PhysicsWorld::from_editor_document(serde_json::from_value(value).unwrap()).unwrap();
    world.set_combat_allowed(false);
    let body = world.spawn_vehicle_for_player("driver".into(), [0.0; 3], "brz", "red").unwrap();
    world.vehicles.get_mut("driver").unwrap().powertrain.engine_requested = false;
    for _ in 0..180 { world.step(SIMULATION_DT); }
    let target = world.bodies.iter().find(|(_, body)| body.user_data == 1).unwrap().0;
    assert!(!world.bodies[target].colliders().is_empty());
    world.bodies[body].set_linvel(heading * speed, true);
    let mut first_hit_speed = None;
    let mut first_hit_normal_speed = None;
    let mut first_hit_health = None;
    let mut contact_impulse = 0.0_f32;
    // The peak may occur on the first of two 120 Hz solves per game tick.
    // Sample every solve over the same three-second observation window.
    for _ in 0..360 {
        let before = *world.bodies[body].linvel();
        world.step(MAX_PHYSICS_SUBSTEP);
        for collider in world.bodies[body].colliders() {
            for pair in world.narrow_phase.contact_pairs_with(*collider) {
                let other = if pair.collider1 == *collider { pair.collider2 } else { pair.collider1 };
                if world.colliders[other].parent() == Some(target) {
                    contact_impulse = contact_impulse.max(pair.total_impulse_magnitude());
                }
            }
        }
        if first_hit_health.is_none() {
            if let Some(hp) = world.asset_health.get("test-rail") {
                first_hit_speed = Some(before.norm());
                first_hit_normal_speed = Some(before.dot(&normal).abs());
                first_hit_health = Some(*hp);
            }
        }
    }
    let colliders_enabled = world.bodies[target].colliders().iter().any(|handle| world.colliders[*handle].is_enabled());
    ImpactResult { health: world.asset_health.get("test-rail").copied(), first_hit_speed, first_hit_normal_speed, first_hit_health, colliders_enabled, contact_impulse }
}

#[test]
fn starter_brz_breaks_metal_rails_at_modest_direct_and_oblique_speeds() {
    // Before this tune, the installed panel retained 0.62 HP at 5.9 m/s
    // head-on and 0.40 HP at 8.5 m/s / 45 degrees. The same coasting car now
    // opens a gap on the first impact, including when the whole setup rotates.
    for (source, speed, incidence, yaw) in [
        ("harbor-38", 5.9, 0.0, 0.0),
        ("harbor-38", 8.5, 45.0, 0.0),
        ("harbor-38", 8.5, 45.0, 73.0),
        ("street-west-barrier-0", 5.9, 0.0, 0.0),
    ] {
        let hit = impact(source, speed, incidence, yaw, true);
        eprintln!("RAIL {source} launch={speed:.1}m/s incidence={incidence:.0} yaw={yaw:.0}: {hit:?}");
        assert_eq!(hit.first_hit_health, Some(0.0), "first contact must break the panel: {hit:?}");
        assert_eq!(hit.health, Some(0.0), "the room retains the authoritative broken asset: {hit:?}");
        assert!(!hit.colliders_enabled, "the same shared panel stops colliding: {hit:?}");
        assert!(hit.first_hit_speed.is_some_and(|v| v <= speed && v > speed - 0.15));
        assert!(hit.first_hit_normal_speed.is_some_and(|v| v > 5.5 && v < 6.25), "a gentler normal impact than the old single-hit threshold: {hit:?}");
    }
}

#[test]
fn parking_grazing_and_non_destructible_panels_remain_solid() {
    for (speed, incidence, enabled) in [(2.5, 0.0, true), (12.0, 80.0, true), (10.0, 0.0, false)] {
        let hit = impact("harbor-38", speed, incidence, 0.0, enabled);
        eprintln!("RAIL protected launch={speed:.1}m/s incidence={incidence:.0} enabled={enabled}: {hit:?}");
        assert!(hit.contact_impulse > 0.0, "the car actually contacted the panel: {hit:?}");
        assert_eq!(hit.health, None, "parking, grazing and protected panels receive no impact damage: {hit:?}");
        assert!(hit.colliders_enabled);
    }
    let below_break_speed = impact("harbor-38", 5.5, 0.0, 0.0, true);
    assert!(below_break_speed.health.is_some_and(|hp| hp > 0.0 && hp < 5.0), "the modest tune must not make every bump remove a rail: {below_break_speed:?}");
    assert_eq!(below_break_speed.health, below_break_speed.first_hit_health, "resting against the damaged panel cannot keep damaging it");
    assert!(below_break_speed.colliders_enabled);
}

// A compact authored run must survive the network round trip as one object.
// Only the contacted panel in the impacted cell loses its collider.
fn check_panel_gap(repeat: bool, kit: bool) {
    use serde_json::{json, Value};
    let mut map: Value = serde_json::from_str(include_str!("assets/blocks/coastal_district_colliders.json")).unwrap();
    let mut rail = json!({"id":"edge","name":"Road edge","piece":"highway-guardrail",
        "position":[0,0,8],"size":[16,1.05,0.4],"yaw":0,"color":"#888888","locked":false,"solid":true,
        "parts":[{"shape":"box","position":[0,0.5,0],"size":[1,1,1],"solid":true}]});
    if kit {
        let catalog: Value = serde_json::from_str(include_str!("assets/roads/map-kit-colliders.json")).unwrap();
        let id = "kit-highway_25_wide_straight_level";
        let road = catalog["assets"].as_array().unwrap().iter().find(|a| a["id"] == id).unwrap();
        rail["piece"] = json!(id);
        rail["size"] = road["size"].clone();
        rail["position"] = json!([-36,0,0]);
        rail["parts"] = json!([]);
    }
    map["team_spawns"] = json!({"red":[{"chunk":[0,0],"local":[0,0],"yaw":0,"surface_y":0}],"blue":[]});
    map["authored_layout"] = json!({"format":"avenlab-world-layout","version":1,"map_id":"coastal_district",
        "title":"Rail impact range","base":"replace","ground":!kit,"repeat":repeat,"objects":[rail]});
    let mut w = PhysicsWorld::from_editor_document(serde_json::from_value(map).unwrap()).unwrap();
    w.set_combat_allowed(false);
    let car = w.spawn_vehicle_for_player("driver".into(), [0.;3], "brz", "red").unwrap();
    w.vehicles.get_mut("driver").unwrap().powertrain.engine_requested = false;
    for _ in 0..180 { w.step(SIMULATION_DT); }
    w.bodies[car].set_linvel(Vector::new(0.,0.,10.), true);
    for _ in 0..120 { w.step(SIMULATION_DT); }
    let index = if kit {10} else {2};
    let key = format!("{}@edge:{index}",if repeat {"0,0/"} else {""});
    assert_eq!(w.asset_health.get(&key),Some(&0.),"{:?}",w.asset_health);
    assert_eq!(w.asset_health.len(),1);
    assert_eq!(w.map_snapshot().unwrap().authored_layout.unwrap().objects.len(),1);
    let check = |world:&PhysicsWorld, x:i32| {
        for i in index-1..=index+1 {
            let body = world.block_world.loaded[&(x,0)].iter().map(|h| &world.bodies[*h])
                .find(|b| b.user_data == (i+2) as u128).unwrap();
            assert!(!body.colliders().is_empty());
            for h in body.colliders() {
                assert_eq!(world.colliders[*h].is_enabled(),x!=0 || i!=index);
            }
        }
    };
    check(&w,0);
    w.unload_block(0,0);
    w.load_block(0,0).unwrap();
    check(&w,0);
    if repeat {
        w.load_block(1,0).unwrap();
        check(&w,1);
    }
}
#[test] fn rail_gap_survives_streaming_and_is_scoped_to_one_tile() { check_panel_gap(true,false); }
#[test] fn rail_gap_on_highway_preserves_adjacent_panels() { check_panel_gap(false,true); }
