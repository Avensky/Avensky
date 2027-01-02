//! Server replays with the garage chassis and one surface tag per contact.
use crate::loose_surface::Surface;
use crate::physics::{PhysicsWorld, SIMULATION_DT};
use crate::vehicle_setup::{config_for_vehicle, staging_fleet_config, workshop_truck_config, workshop_truck_ids};
use rapier3d::prelude::*;

fn launch(id: &str, tag: u128, at: bool) -> (f32, f32) {
    let mut c = staging_fleet_config(id).or_else(|| config_for_vehicle(id)).unwrap();
    c.all_terrain_tires = at;
    launch_config(id, tag, c)
}

fn launch_config(id: &str, tag: u128, c: crate::vehicle_state::VehicleConfig) -> (f32, f32) {
    let mut w = crate::support::tests::blank_world();
    // Isolate the static pavement multiplier. A/T and road rubber heat
    // and wear at different rates even on the same piece of asphalt.
    if tag == crate::weather::pavement::PAVEMENT_TAG {
        w.set_tire_thermals(false);
    }
    let h = w.spawn_vehicle_with_config("driver".into(), id, "red", c).unwrap();
    crate::support::tests::place(&mut w, "driver", 0., 0.);
    for (_, collider) in w.colliders.iter_mut() {
        if collider.parent() != Some(h) {
            collider.user_data = tag;
        }
    }
    w.vehicles.get_mut("driver").unwrap().powertrain.engine_requested = true;
    for _ in 0..120 { w.step(SIMULATION_DT); }
    w.simulation_time_s = 12.;
    let start = w.bodies[h].translation().z;
    w.vehicles.get_mut("driver").unwrap().throttle = 1.;
    for _ in 0..240 { w.step(SIMULATION_DT); }
    (w.bodies[h].translation().z - start, w.bodies[h].linvel().z * 2.2369363)
}

#[test]
fn dirt_launch_improves_on_the_same_truck_without_extra_pavement_speed() {
    let dirt = Surface::for_piece("terrain-dirt") as u128;
    let road = crate::weather::pavement::PAVEMENT_TAG;
    for id in ["review-sierra-2500-hd-double-cab", "review-tacoma-baja", "sierra", "brz"] {
        let c = staging_fleet_config(id).or_else(|| config_for_vehicle(id)).unwrap();
        let street = launch(id, dirt, false);
        let paved = launch(id, road, false);
        assert!(street.0 > 1. && paved.0 > 1., "{id}");
        if id == "brz" {
            assert!(!c.all_terrain_tires && street.0 < paved.0);
            eprintln!("{id} 4 s dirt {street:?}, paved {paved:?} (m, mph)");
            continue;
        }
        assert!(c.all_terrain_tires);
        let trail = launch(id, dirt, true);
        let paved_at = launch(id, road, true);
        eprintln!("{id} 4 s dirt street {street:?}, AT {trail:?}, paved street {paved:?}, AT {paved_at:?} (m, mph)");
        assert!(trail.0 > street.0 && trail.1 > street.1, "{id}");
        assert!((paved.0 - paved_at.0).abs() < 0.01 && (paved.1 - paved_at.1).abs() < 0.01, "{id}");
    }
}

#[test]
fn spring_rate_and_damper_edits_keep_the_mechanical_stop_across_chassis() {
    use crate::vehicle_tuning::garage_ride;
    use serde_json::json;
    for id in ["brz", "camaro", "mini", "cx30", "fortuner", "landcruiser", "sierra",
        "supra", "skyline34", "interceptor", "enforcer", "charger70", "ae86", "timecar",
        "stage-supra-1998", "review-tacoma-baja"].into_iter().chain(workshop_truck_ids())
    {
        let base = config_for_vehicle(id).or_else(|| workshop_truck_config(id))
            .or_else(|| staging_fleet_config(id)).unwrap();
        let stock = base.suspension_max_length - base.suspension_sag;
        for (spring, compression) in [(-2, -1), (0, 1), (2, 0)] {
            for height in [0, 1, 2] {
                let preset = json!({"height":height, "spring":spring, "compression":compression,
                    "rebound":1, "front":-1, "rear":-1});
                for field in ["rebound", "compression", "front", "rear", "unchanged"] {
                    let mut ride = preset.clone();
                    if field != "unchanged" { ride[field] = json!(0); }
                    let c = garage_ride(base, &ride).unwrap();
                    let lift = height as f32 / 100.;
                    let available = c.suspension_max_length - c.suspension_sag;
                    assert!((available - stock - lift).abs() < 1e-6, "{id} {ride}");
                    assert_eq!(c.suspension_rest_length, base.suspension_rest_length);
                    assert!((c.nominal_chassis_y(0.) - base.nominal_chassis_y(0.) - lift).abs() < 1e-5);
                    let loaded = c.spring_compression(c.suspension_sag);
                    assert!((loaded * (1. + spring as f32 * 0.1) - base.suspension_sag).abs() < 1e-6);
                    assert_eq!(c.spring_compression(0.), 0.);
                    assert!((c.spring_compression(c.suspension_sag + 0.01) - loaded - 0.01).abs() < 1e-6);
                    assert_eq!(c.mu_base, base.mu_base);
                    if height == 2 && spring == -2 && field == "rebound" {
                        eprintln!("{id} custom Rally compression {:.2} -> {:.2} mm", stock*1000., available*1000.);
                    }
                }
            }
        }
    }
}

#[test]
fn regional_work_fleet_trail_struts_keep_hub_limits_and_rate_through_damper_edits() {
    use crate::vehicle_tuning::regional_ride;
    use serde_json::json;
    for id in ["sierra", "review-tacoma-baja"].into_iter().chain(workshop_truck_ids()) {
        let base = config_for_vehicle(id).or_else(|| workshop_truck_config(id))
            .or_else(|| staging_fleet_config(id)).unwrap();
        let strapped = matches!(id, "review-cars3-2021-ram-1500-trx" | "review-colorado-z71" | "review-silverado-centennial");
        for (spring, compression) in [(-2, -1), (0, 1)] {
            let mut ride = json!({"height":2,"spring":spring,"compression":compression,
                "rebound":1,"front":-1,"rear":-1});
            let c = regional_ride(base, Some(&ride)).unwrap();
            let full_drop = c.suspension_sag + 0.020;
            if id == crate::vehicle_setup::VALLEY_32 {
                assert!((full_drop - 0.116).abs() < 1e-6, "{id}");
                assert!((c.suspension_max_length - 0.216).abs() < 1e-6, "{id}");
            } else if matches!(id, crate::vehicle_setup::VITO | crate::vehicle_setup::SHVAN) {
                let total = if id == crate::vehicle_setup::VITO { 0.135 } else { 0.115 };
                assert!((full_drop - 0.095).abs() < 1e-6, "{id}");
                assert!((c.suspension_max_length - total).abs() < 1e-6, "{id}");
            } else if id == crate::vehicle_setup::S730 {
                assert!((full_drop - 0.095).abs() < 1e-6, "{id}");
                assert!((c.suspension_max_length - 0.145).abs() < 1e-6, "{id}");
            } else if id == crate::vehicle_setup::TACTICAL_44 {
                assert!((full_drop - 0.125).abs() < 1e-6, "{id}");
                assert!((c.suspension_max_length - 0.245).abs() < 1e-6, "{id}");
            } else if id == crate::vehicle_setup::LIGHTBODY_85 {
                assert!((full_drop - 0.125).abs() < 1e-6, "{id}");
                assert!((c.suspension_max_length - 0.243).abs() < 1e-6, "{id}");
            } else if strapped {
                assert!((full_drop - 0.125).abs() < 1e-6, "{id}");
                assert!((c.suspension_max_length - 0.250).abs() < 1e-6, "{id}");
            } else {
                let expected = if spring == 0 { base.suspension_sag + 0.010 } else { base.suspension_sag / 0.8 };
                assert!((c.suspension_sag - expected).abs() < 1e-6, "{id}");
            }
            assert!(c.pickup.unwrap().landing_damper, "{id}");
            let mut last = 0.;
            for step in 1..=20 {
                let load = c.spring_compression(c.suspension_sag * step as f32 / 20.);
                assert!(load > last, "{id} {ride}");
                last = load;
            }
            ride["compression"] = json!(0);
            let custom = regional_ride(base, Some(&ride)).unwrap();
            assert_eq!(custom.suspension_max_length, c.suspension_max_length);
            assert_eq!(custom.suspension_sag, c.suspension_sag);
            assert_ne!(custom.damper_scale, c.damper_scale);
        }
    }
}

#[test]
fn regional_contact_patch_controls_are_bounded_and_preserve_suspension_geometry() {
    use crate::vehicle_tuning::regional_ride;
    use serde_json::json;
    let base = config_for_vehicle("brz").unwrap();
    for key in ["pressure", "sidewall", "width"] {
        for value in [json!(-3), json!(3), json!(0.5), json!("1")] {
            let mut request = json!({"tire_setup":{"compound":"mud"}});
            request["tire_setup"][key] = value;
            assert!(regional_ride(base, Some(&request)).is_err(), "{request}");
        }
        let fit = |step| {
            let mut request = json!({"tire_setup":{"compound":"all-terrain"}});
            request["tire_setup"][key] = json!(step);
            let c = regional_ride(base, Some(&request)).unwrap();
            assert_eq!(c.wheel_radius, base.wheel_radius);
            assert_eq!(c.nominal_chassis_y(0.), base.nominal_chassis_y(0.));
            assert_eq!(c.suspension_max_length, base.suspension_max_length);
            c.tire_setup
        };
        let (a,b) = if key == "pressure" { (fit(-2),fit(2)) } else { (fit(2),fit(-2)) };
        assert!(a.flotation(false) > b.flotation(false));
        assert!(a.loose_response(Surface::Sand, false).0 > b.loose_response(Surface::Sand, false).0);
        assert!(a.pavement_drag() > b.pavement_drag());
        assert_eq!(fit(0).grip(true, 0., 1.), (1.,1.));
    }
    for (id, air, hydraulic) in [("brz",true,true),("stage-supra-1998",true,true),("review-tacoma-baja",false,false)] {
        let base = config_for_vehicle(id).or_else(|| staging_fleet_config(id)).unwrap();
        let requests = [
            (json!({"air_preset":"lift","height":2,"spring":-1,"rebound":1}), air),
            (json!({"hydraulic_preset":"level","height":-1,"spring":1,"compression":2,
                "rebound":1,"front":-1,"rear":-1}), hydraulic),
        ];
        for (ride, expected) in requests {
            assert_eq!(regional_ride(base,Some(&ride)).is_ok(),expected,"{id} {ride}");
        }
    }
}

#[test]
fn saved_mud_compound_and_low_pressure_change_loose_launches_at_factory_power() {
    use crate::vehicle_tuning::regional_ride;
    use serde_json::json;
    for id in ["brz","sierra","stage-supra-1998","review-tacoma-baja"] {
        let base = config_for_vehicle(id).or_else(|| staging_fleet_config(id)).unwrap();
        let run = |compound:&str, pressure:i8, surface:Surface| {
            let ride = json!({"height":2,"spring":-2,"rebound":0,"compression":-1,
                "tire_setup":{"compound":compound,"pressure":pressure}});
            let c = regional_ride(base, Some(&ride)).unwrap();
            assert_eq!(c.engine_force, base.engine_force);
            assert_eq!(c.resources.reduction, base.resources.reduction);
            launch_config(id, surface as u128, c)
        };
        let at = run("all-terrain",0,Surface::Mud);
        let mud = run("mud",0,Surface::Mud);
        let firm = run("all-terrain",2,Surface::Sand);
        let soft = run("all-terrain",-2,Surface::Sand);
        eprintln!("{id} 4s mud A/T vs M/T {at:?} {mud:?}, sand high vs low {firm:?} {soft:?}");
        assert!(mud.0 > at.0 && mud.1 > at.1, "{id} {at:?} {mud:?}");
        assert!(soft.0 > firm.0 && soft.1 > firm.1, "{id} {firm:?} {soft:?}");
    }
}

#[test]
fn coast_trail_compound_works_under_both_suspensions_without_changing_power_or_pavement() {
    use crate::vehicle_tuning::{practice_ride, regional_brz_config, TireSetup};
    use serde_json::json;
    let base = config_for_vehicle("brz").unwrap();
    let pavement = crate::weather::pavement::PAVEMENT_TAG;
    for (name, spring, compression) in [("Rally", -2, -1), ("Baja", 0, 1)] {
        let mut request = json!({"height":2,"spring":spring,"compression":compression,
            "rebound":1,"front":-1,"rear":-1,"gearbox":"stock"});
        let road = regional_brz_config(Some(&request)).unwrap();
        assert_eq!(road.tire_setup, TireSetup::STOCK);
        request["tire_setup"] = json!({"compound":"all-terrain","front":0,"rear":0});
        let fitted = regional_brz_config(Some(&request)).unwrap();
        let practice = practice_ride("brz", base, &request).unwrap();
        assert_eq!(fitted.tire_setup, TireSetup::ALL_TERRAIN);
        assert_eq!(practice.tire_setup, fitted.tire_setup);
        assert_eq!(practice.suspension_max_length, fitted.suspension_max_length);
        assert_eq!(fitted.suspension_sag, road.suspension_sag);
        assert_eq!(fitted.damper_scale, [if name == "Rally" { 0.9 } else { 1.1 }, 1.1]);
        assert!((fitted.suspension_rest_length - base.suspension_rest_length).abs() < 1e-6);
        assert!((fitted.suspension_max_length - fitted.suspension_sag - 0.075).abs() < 1e-6);
        assert!((fitted.nominal_chassis_y(0.) - base.nominal_chassis_y(0.) - 0.02).abs() < 1e-6);
        assert!(!fitted.all_terrain_tires);
        assert_eq!((fitted.engine_force, fitted.max_speed, fitted.mu_base, fitted.wheel_radius),
            (base.engine_force, base.max_speed, base.mu_base, base.wheel_radius));
        request["gearbox"] = json!("low");
        assert!(practice_ride("brz", base, &request).is_err());
        for (label, tag) in [("dirt", Surface::Dirt as u128), ("sand", Surface::Sand as u128),
            ("mud", Surface::Mud as u128), ("grass", Surface::Grass as u128), ("paved", pavement)] {
            let street = launch_config("brz", tag, road);
            let trail = launch_config("brz", tag, fitted);
            eprintln!("Coast {name} {label} 4s (m, mph) road={street:?} AT={trail:?}");
            if tag == pavement {
                assert_eq!(street, trail);
            } else {
                assert!(trail.0 > street.0 && trail.1 > street.1, "{name} {label}");
            }
        }
    }
}

#[test]
fn coast_tread_and_suspension_are_independent_and_factory_reset_is_neutral() {
    use crate::vehicle_tuning::{garage_ride, regional_brz_config, TireSetup};
    use serde_json::json;
    let stock = regional_brz_config(None).unwrap();
    let at = json!({"tire_setup":{"compound":"all-terrain"}});
    let tires = regional_brz_config(Some(&at)).unwrap();
    assert_eq!(tires.tire_setup, TireSetup::ALL_TERRAIN);
    assert_eq!(tires.suspension_max_length, stock.suspension_max_length);
    assert_eq!(tires.damper_scale, stock.damper_scale);
    let custom = regional_brz_config(Some(&json!({"height":2,"spring":-2}))).unwrap();
    assert_eq!(custom.tire_setup, TireSetup::STOCK);
    assert!((custom.suspension_max_length - custom.suspension_sag - 0.075).abs() < 1e-6);
    for bad in [json!({"height":3}), json!({"trailKit":"baja"}),
        json!({"tire_setup":{"compound":"all-terrain","front":-3}}),
        json!({"tire_setup":{"compound":"all-terrain","grip":8}})] {
        assert!(regional_brz_config(Some(&bad)).is_err());
    }
    assert!(garage_ride(config_for_vehicle("tank").unwrap(), &at).is_err());
    let sierra = config_for_vehicle("sierra").unwrap();
    assert!(sierra.tire_setup.all_terrain(sierra.all_terrain_tires));
    for compound in ["rain","track"] {
        let swapped = garage_ride(sierra, &json!({"tire_setup":{"compound":compound}})).unwrap();
        assert!(swapped.all_terrain_tires && !swapped.tire_setup.all_terrain(swapped.all_terrain_tires));
        let reset = garage_ride(sierra, &json!({})).unwrap();
        assert!(reset.tire_setup.all_terrain(reset.all_terrain_tires));
    }
}

#[test]
fn trail_fitment_is_independent_of_donor_mass() {
    for id in ["review-wrangler-sport-s-1941-2025", "review-wrangler-unlimited-rubicon-2013",
        "review-wrangler-rubicon-4xe-2024", "review-wrangler-adventure-rubicon",
        "review-fortuner-sigma4", "review-land-cruiser-lc300-vxr", "review-tacoma-trd-pro-2024",
        "review-sierra-2500-hd-double-cab", "review-tacoma-baja"] {
        let c = staging_fleet_config(id).unwrap();
        assert!(c.all_terrain_tires && c.suspension_max_length - c.suspension_sag >= 0.15, "{id}");
        assert!(c.center_of_mass_height < 0.5 * c.front_track_width.min(c.rear_track_width), "{id}");
    }
    for id in ["stage-city-bus", "review-sprinter-2006", "review-granvia-hybrid", "stage-forklift"] {
        assert!(!staging_fleet_config(id).unwrap().all_terrain_tires, "{id}");
    }
}

// Garage upgrades retain a single family identity but launch different rigs.
// Pin the hub locations in each model's frame, including the Sprint's longer
// overhang. Only the No. 27 has the wide, independently sprung rear end.
#[test]
fn regional_work_fleet_tacoma_builds_keep_their_installed_running_gear() {
    for (id, front, radius, track, trophy) in [
        ("review-tacoma-single-cab", 1.777136, 0.3954, 1.568085, false),
        ("review-tacoma-baja-sprint", 1.711148, 0.3954, 1.568085, false),
        ("review-tacoma-baja", 1.63444, 0.470, 1.980, true),
    ] {
        let c = crate::world::regional_mixed_room::palm_vehicle_config(id)
            .unwrap_or_else(|| panic!("{id} missing from regional garage"));
        assert!((c.wheelbase() - 3.26888).abs() < 1e-5, "{id}");
        assert_eq!((c.front_axle_z, c.wheel_radius), (front, radius), "{id}");
        assert_eq!((c.front_track_width, c.rear_track_width), (track, track), "{id}");
        let suspension = c.pickup.unwrap();
        assert_eq!(suspension.independent_rear, trophy, "{id}");
        assert_eq!(suspension.landing_damper, trophy, "{id}");
    }
}

#[test]
fn trucks_stay_upright_over_one_sided_bumps() {
    fn run(id: &str, tag: u128, side: f32, speed: f32, rise: f32,
           legacy: bool, ride: Option<&serde_json::Value>) -> (f32, f32, usize) {
        let mut w: PhysicsWorld = crate::support::tests::blank_world();
        let mut c = staging_fleet_config(id)
            .or_else(|| workshop_truck_config(id))
            .or_else(|| config_for_vehicle(id))
            .unwrap();
        if ride.is_some() {
            c = crate::vehicle_tuning::regional_ride(c, ride).unwrap();
        }
        if legacy {
            // Recreate the heavy fleet default before building the rigid body.
            c.center_of_mass_height = c.nominal_chassis_y(0.) * 0.85;
            let donor = crate::vehicle_setup::SIERRA;
            c.suspension_rest_length = donor.suspension_rest_length;
            c.suspension_max_length = donor.suspension_max_length;
            c.suspension_sag = donor.suspension_sag;
        }
        let h = w.spawn_vehicle_with_config("driver".into(), id, "red", c).unwrap();
        let x = side * c.front_track_width * 0.5;
        let surface = |x: f32, z: f32, half_width: f32, half_length: f32, height: f32| {
            ColliderBuilder::cuboid(half_width, 0.25, half_length)
                .translation(vector![x, 29.75 + height, z])
                .user_data(tag)
                .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2))
                .build()
        };
        w.colliders.insert(surface(0., 0., 60., 90., 0.));
        w.colliders.insert(surface(x, 6., 0.65, 0.9, rise));
        w.bodies[h].set_position(Isometry::translation(0., c.nominal_chassis_y(30.), 0.), true);
        w.vehicles.get_mut("driver").unwrap().powertrain.engine_requested = true;
        for _ in 0..90 {
            w.step(SIMULATION_DT);
        }
        w.simulation_time_s = 12.;
        w.bodies[h].set_linvel(Vector::z() * speed, true);
        let mut crossed = [false; 2];
        let mut peak = 0_f32;
        let mut min_up = 1_f32;
        let mut lift_ticks = 0;
        for tick in 0..150 {
            w.vehicles.get_mut("driver").unwrap().steer = if tick < 45 { -side * 0.18 } else { 0. };
            w.step(SIMULATION_DT);
            let rot = w.bodies[h].rotation();
            let up = (rot * Vector::y()).y;
            let roll = (rot * Vector::x()).y.atan2(up).to_degrees().abs();
            assert!(roll.is_finite() && up.is_finite());
            peak = peak.max(roll);
            min_up = min_up.min(up);
            let wheels = &w.wheels[&h];
            lift_ticks += usize::from(wheels.iter().any(|wheel| !wheel.grounded));
            for wheel in wheels {
                let p = wheel.world_center;
                if wheel.grounded && (p[0] - x).abs() < 0.65 && (p[2] - 6.).abs() < 0.9 {
                    crossed[usize::from(!wheel.steer)] = true;
                }
            }
        }
        if !legacy {
            let z = w.bodies[h].translation().z;
            assert_eq!(crossed, [true; 2], "side={side} speed={speed} rise={rise}");
            assert!(z > 18., "side={side} speed={speed} rise={rise} z={z}");
            assert!(min_up > 0.90, "side={side} speed={speed} rise={rise} up={min_up}");
            assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
        }
        (peak, min_up, lift_ticks)
    }

    let sierra_hd = "review-sierra-2500-hd-double-cab";
    let paved = crate::weather::pavement::PAVEMENT_TAG;
    let mut old_roll = 0.;
    let mut new_roll = 0.;
    for (speed, rise) in [(16., 0.06), (22., 0.10)] {
        for side in [-1., 1.] {
            let old = run(sierra_hd, paved, side, speed, rise, true, None);
            let new = run(sierra_hd, paved, side, speed, rise, false, None);
            eprintln!(
                "Sierra 2500 side={side:+} v={speed}m/s bump={rise}m roll={:.2}->{:.2}deg up={:.3}->{:.3} lift_ticks={}->{}",
                old.0, new.0, old.1, new.1, old.2, new.2
            );
            old_roll += old.0;
            new_roll += new.0;
            for id in ["sierra", "review-tacoma-baja"].into_iter().chain(workshop_truck_ids()) {
                let (roll, _, lift) = run(id, paved, side, speed, rise, false, None);
                eprintln!("{id} paved side={side:+} v={speed}m/s bump={rise}m roll={roll:.2}deg lift_ticks={lift}");
            }
            for id in [sierra_hd, "sierra", "review-tacoma-baja"].into_iter().chain(workshop_truck_ids()) {
                let dirt = run(id, Surface::Dirt as u128, side, speed, rise, false, None);
                eprintln!("{id} dirt side={side:+} v={speed}m/s bump={rise}m roll={:.2}deg up={:.3} lift_ticks={}",
                    dirt.0, dirt.1, dirt.2);
            }
        }
    }
    assert!(new_roll < old_roll, "summed peak roll {old_roll} -> {new_roll}");
    for (name, spring, compression) in [("Baja", 0, 1), ("Rally", -2, -1)] {
        let tune = serde_json::json!({"height":2, "spring":spring, "compression":compression,
            "rebound":1, "front":-1, "rear":-1, "tire_setup":{"compound":"all-terrain"}});
        for id in ["sierra", "review-tacoma-baja"].into_iter().chain(workshop_truck_ids()) {
            for (side, tag) in [(-1., paved), (1., Surface::Dirt as u128)] {
                let (roll, _, lift) = run(id, tag, side, 22., 0.10, false, Some(&tune));
                eprintln!("{id} {name} surface={tag} roll={roll:.2}deg lift_ticks={lift}");
            }
        }
    }
}
