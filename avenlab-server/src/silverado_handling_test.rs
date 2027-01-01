//! Silverado ambulance handling candidate A09. Test-only; no fleet admission,
//! source art, licensed bytes or changes to the accepted wheel and door fit.
use crate::{
    aven_tire::differential::Differential,
    physics::{PhysicsWorld, SIMULATION_DT as DT},
    vehicle_setup::{config_for_vehicle, staging_fleet_config, staging_test_config, SIERRA},
    vehicle_state::{Pickup, VehicleConfig},
};
use rapier3d::prelude::*;

const ID: &str = "silverado-a09-test";
const PLAYER: &str = "ambulance-test";
const MPH: f32 = 2.2369363;
const SURFACE: f32 = 30.;

fn candidate() -> VehicleConfig {
    // Rounded fit-derived wheel dimensions; all load/handling values are
    // gameplay estimates, not certified manufacturer specifications.
    let mut c = VehicleConfig {
        mass: 4200.,
        engine_force: 13020.,
        brake_force: 35280.,
        max_speed: 38.,
        front_wheel_drive: false,
        differential: Differential::LimitedSlip { preload_nm: 100., power_lock: 0.42 },
        pickup: Some(Pickup { empty_front: 0.47, helper_rate: 0.75,
            independent_rear: false, baja_skid_plate: false, landing_damper: false, droop_limit: None, droop_offset: 0., work: None }),
        all_terrain_tires: false,
        front_axle_z: 2.738,
        rear_axle_z: -1.693,
        front_track_width: 1.883,
        rear_track_width: 2.004,
        wheel_radius: 0.470,
        wheel_y: 0.470 + 0.080 + 0.280 - 0.125 - 1.403,
        chassis_half_extents: [1.22, 1.313, 3.72],
        chassis_com_offset: [0., 0.09, 0.],
        center_of_mass_height: 0.90,
        suspension_rest_length: 0.080,
        suspension_max_length: 0.280,
        suspension_sag: 0.125,
        suspension_damping_ratio: 1.0,
        max_steer_angle: 0.50,
        ackermann: 0.90,
        arb_front: 35000.,
        arb_rear: 22000.,
        suspension_fit: None,
        hydraulic_preset: None,
        road_hull: None,
        abs_enabled: true,
        tcs_enabled: true,
        ..SIERRA
    };
    c.resources.nos_seconds = 0.;
    c.resources.utility = false;
    c.resources.model.gear_ratios = [4.03, 2.36, 1.53, 1.15, 0.85, 0.67];
    c.resources.model.final_drive = c.resources.model.effective_final_drive(c.wheel_radius, c.max_speed);
    c
}

fn course(loaded: bool, bump_side: Option<f32>) -> (PhysicsWorld, RigidBodyHandle) {
    let c = candidate();
    let mut w = PhysicsWorld::new();
    w.select_map("road_precision").unwrap();
    let h = w.spawn_vehicle_with_config(PLAYER.into(), ID, "red", c).unwrap();
    let pavement = |x, z, hx, hz, rise| {
        ColliderBuilder::cuboid(hx, 0.25, hz)
            .translation(vector![x, SURFACE - 0.25 + rise, z])
            .user_data(crate::weather::pavement::PAVEMENT_TAG)
            .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2))
            .build()
    };
    w.colliders.insert(pavement(0., 0., 100., 300., 0.));
    if let Some(side) = bump_side {
        w.colliders.insert(pavement(side * 0.97, 10., 0.65, 1., 0.06));
    }
    w.step(DT);
    w.bodies[h].set_position(Isometry::translation(0., c.nominal_chassis_y(SURFACE), 0.), true);
    w.bodies[h].set_linvel(Vector::zeros(), true);
    w.bodies[h].set_angvel(Vector::zeros(), true);
    let car = w.vehicles.get_mut(PLAYER).unwrap();
    car.powertrain.engine_requested = true;
    car.cockpit.enabled = true;
    car.brake = 1.;
    if loaded { w.set_delivery_pallet(PLAYER, true); }
    for _ in 0..180 { w.step(DT); }
    (w, h)
}

#[test]
fn candidate_is_not_registered_and_keeps_nominal_fit() {
    assert!(config_for_vehicle("stage-silverado-ambulance").is_none());
    assert!(staging_fleet_config("stage-silverado-ambulance").is_some());
    for id in [ID, "silverado-ambulance"] {
        assert!(config_for_vehicle(id).is_none());
        assert!(staging_fleet_config(id).is_none());
        assert!(staging_test_config(id).is_none());
    }
    let c = candidate();
    assert_eq!(c.wheels, 4);
    assert!((c.wheelbase() - 4.431).abs() < 0.001);
    assert!((c.nominal_chassis_y(0.) - 1.403).abs() < 0.001);
    assert!(c.nominal_chassis_y(0.) + c.chassis_com_offset[1] - c.chassis_half_extents[1] > 0.15);
    assert_eq!(c.resources.nos_seconds, 0.);
}

#[test]
fn loaded_suspension_preserves_travel() {
    let mut samples = Vec::new();
    for loaded in [false, true] {
        let (w, h) = course(loaded, None);
        let wheels = &w.wheels[&h];
        let total: f32 = wheels.iter().map(|x| x.normal_force).sum();
        let rear = wheels[2..].iter().map(|x| x.compression).sum::<f32>() / 2.;
        let mass = w.bodies[h].mass();
        let front = wheels[..2].iter().map(|x| x.normal_force).sum::<f32>() / total;
        println!("A09 loaded={loaded} mass={mass:.1} normal={total:.0} rear_sag={rear:.3} front_share={front:.3}");
        assert!((total / (mass * 9.81) - 1.).abs() < 0.05);
        assert!(wheels.iter().all(|x| x.grounded && x.compression < candidate().suspension_max_length * 0.90));
        assert!((0.35..0.55).contains(&front));
        samples.push((mass, rear));
    }
    assert!((samples[1].0 - samples[0].0 - crate::harbor_delivery::PALLET_KG).abs() < 1.);
    assert!(samples[1].1 > samples[0].1);
}

#[test]
fn dry_and_wet_service_braking_empty_and_loaded() {
    for loaded in [false, true] {
        for weather in [12., 144.] {
            let (mut w, h) = course(loaded, None);
            w.simulation_time_s = weather;
            assert_eq!(crate::weather::road_wetness(weather, 0., 0.) > 0., weather > 12.);
            let start = *w.bodies[h].translation();
            w.bodies[h].set_linvel(Vector::z() * (35. / MPH), true);
            let mut stopped = false;
            let mut distance = 0.;
            for _ in 0..600 {
                let old = *w.bodies[h].translation();
                w.step(DT);
                let b = &w.bodies[h];
                let delta = b.translation() - old;
                distance += delta.x.hypot(delta.z);
                assert!((b.rotation() * Vector::y()).y > 0.90, "unstable under braking");
                if b.linvel().x.hypot(b.linvel().z) < 0.5 {
                    stopped = true;
                    break;
                }
            }
            println!("A09 loaded={loaded} weather={weather} stop_m={distance:.2} lateral_m={:.3}", w.bodies[h].translation().x - start.x);
            assert!(stopped && (8.0..65.0).contains(&distance));
            assert!((w.bodies[h].translation().x - start.x).abs() < 1.);
        }
    }
}

#[test]
fn mirrored_cornering_and_one_sided_bumps() {
    for loaded in [false, true] {
        for side in [-1., 1.] {
            let (mut w, h) = course(loaded, Some(side));
            w.vehicles.get_mut(PLAYER).unwrap().brake = 0.;
            w.bodies[h].set_linvel(Vector::z() * (25. / MPH), true);
            let mut min_up = 1_f32;
            let mut max_travel = 0_f32;
            let mut unsupported = 0;
            for tick in 0..180 {
                let car = w.vehicles.get_mut(PLAYER).unwrap();
                car.steer = side * 0.22 * ((tick as f32 - 60.) / 24.)
                    .min((144. - tick as f32) / 24.).clamp(0.,1.);
                w.step(DT);
                let b = &w.bodies[h];
                min_up = min_up.min((b.rotation() * Vector::y()).y);
                let wheels = &w.wheels[&h];
                for wheel in wheels {
                    max_travel = max_travel.max(wheel.compression / candidate().suspension_max_length);
                }
                if wheels.iter().filter(|x| x.grounded).count() < 3 { unsupported += 1; }
            }
            println!("A09 loaded={loaded} side={side} min_up={min_up:.3} max_travel={max_travel:.3} unsupported_ticks={unsupported}");
            assert!(min_up > 0.85);
            assert!(max_travel < 1.0);
            assert!(unsupported < 12);
            assert!(w.wheels[&h].iter().all(|x| x.grounded));
        }
    }
}
