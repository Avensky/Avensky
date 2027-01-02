//! Real chassis and tire solves on adjoining pads, isolated from map traffic.
use crate::loose_surface::Surface;
use crate::physics::{PhysicsWorld, SIMULATION_DT};
use crate::vehicle_setup::{config_for_vehicle, staging_fleet_config};
use crate::vehicle_tuning::regional_ride;
use crate::weather::pavement::PAVEMENT_TAG;
use rapier3d::prelude::*;
use serde_json::json;

const LOOSE: [&str; 4] = [
    "terrain-grass",
    "terrain-dirt",
    "terrain-sand",
    "terrain-mud",
];

fn course(id: &str, compound: &str, pads: &[(f32, f32, u128)]) -> (PhysicsWorld, RigidBodyHandle) {
    let base = config_for_vehicle(id)
        .or_else(|| staging_fleet_config(id))
        .unwrap();
    let ride = json!({
        "height": 2, "spring": -1, "compression": -1, "rebound": 1,
        "tire_setup": {"compound": compound}
    });
    let config = regional_ride(base, Some(&ride)).unwrap();
    let mut world = crate::support::tests::blank_world();
    world.set_tire_thermals(true);
    let h = world
        .spawn_vehicle_with_config("driver".into(), id, "red", config)
        .unwrap();
    for &(start, end, tag) in pads {
        let pad = ColliderBuilder::cuboid(12., 0.25, (end - start) * 0.5)
            .translation(vector![0., 29.75, (start + end) * 0.5])
            .user_data(tag)
            .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2))
            .build();
        world.colliders.insert(pad);
    }
    // Engine off isolates tire drag from automatic shifts and engine braking.
    world
        .vehicles
        .get_mut("driver")
        .unwrap()
        .powertrain
        .engine_requested = false;
    world.bodies[h].set_position(
        Isometry::translation(0., config.nominal_chassis_y(30.), -9.),
        true,
    );
    for _ in 0..90 {
        world.step(SIMULATION_DT);
    }
    assert_eq!(world.wheels[&h].len(), 4);
    (world, h)
}

#[test]
fn rolling_across_four_loose_surfaces_keeps_load_and_tire_history_back_on_pavement() {
    let mut pads = vec![(-16., 0., PAVEMENT_TAG)];
    for (i, name) in LOOSE.iter().enumerate() {
        let start = 12. * i as f32;
        pads.push((start, start + 12., Surface::for_piece(name) as u128));
    }
    pads.push((48., 90., PAVEMENT_TAG));

    for (id, compound) in [
        ("brz", "road"),
        ("brz", "all-terrain"),
        ("sierra", "all-terrain"),
        ("review-tacoma-baja", "mud"),
    ] {
        let (mut w, h) = course(id, compound, &pads);
        let fit = w.vehicles["driver"].config;
        let settled: [f32; 4] = std::array::from_fn(|i| w.wheels[&h][i].compression);
        let mut previous = w.vehicle_health["driver"].road_wear.tires;
        w.bodies[h].set_linvel(Vector::z() * 24., true);
        // Measure inside each pad, clear of the seams on both axles. The
        // final sample leaves over a second for the struts to settle.
        let mut drag = [0.; 6];
        for (i, z) in [-6., 6., 18., 30., 42., 76.].into_iter().enumerate() {
            for _ in 0..180 {
                let speed = w.bodies[h].linvel().z;
                w.step(SIMULATION_DT);
                let body = &w.bodies[h];
                assert!(
                    body.linvel().z > 0. && body.translation().x.abs() < 1.,
                    "{id} {z}"
                );
                for (mount, wheel) in w.wheels[&h].iter().enumerate() {
                    assert!(
                        wheel.grounded
                            && wheel.normal_force > 100.
                            && (0.0..=fit.suspension_max_length).contains(&wheel.compression),
                        "{id} {compound} at {:?}, mount {mount}",
                        body.translation()
                    );
                }
                if body.translation().z >= z {
                    drag[i] = (speed - body.linvel().z) / SIMULATION_DT;
                    break;
                }
            }
            assert!(w.bodies[h].translation().z >= z, "{id} stalled before {z}");
            let current = w.vehicle_health["driver"].road_wear.tires;
            for (mount, wheel) in w.wheels[&h].iter().enumerate() {
                assert!(
                    current[mount].wear() > previous[mount].wear()
                        && current[mount].temperature() > previous[mount].temperature(),
                    "{id} {compound} at {z} m, mount {mount}: {:?} -> {:?}",
                    previous[mount],
                    current[mount]
                );
                assert_eq!(wheel.thermal.temp_c, current[mount].temperature());
            }
            previous = current;
            let active = w.vehicles["driver"].config;
            assert_eq!(active.tire_setup, fit.tire_setup);
            assert_eq!(active.damper_scale, fit.damper_scale);
            assert_eq!(active.suspension_sag, fit.suspension_sag);
            assert_eq!(active.suspension_max_length, fit.suspension_max_length);
        }
        eprintln!("{id} {compound} deceleration m/s^2, road/grass/dirt/sand/mud/road: {drag:?}");
        let road = drag[0].max(drag[5]);
        assert!(
            drag[1..5].iter().all(|a| *a > road + 0.1),
            "{id} {compound} {drag:?}"
        );
        assert!(w.vehicles["driver"].tires.sink.iter().all(|d| *d == 0.));
        for (wheel, initial) in w.wheels[&h].iter().zip(settled) {
            assert!(
                (wheel.compression - initial).abs() < 0.005,
                "{id} {compound}"
            );
        }
    }
}

#[test]
fn fitted_treads_change_side_slip_recovery_on_their_own_surfaces() {
    // Compare fresh treads at the same slip and speed. Use the
    // original world axis so body rotation cannot masquerade as grip.
    let recovery = |compound: &str, tag, temp_c| {
        let (mut w, h) = course("brz", compound, &[(-16., 12., tag)]);
        for tire in &mut w.vehicle_health.get_mut("driver").unwrap().road_wear.tires[..4] {
            tire.set_for_test(temp_c, 0.);
        }
        w.bodies[h].set_linvel(vector![9., 0., 15.], true);
        for _ in 0..6 {
            w.step(SIMULATION_DT);
        }
        assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
        9. - w.bodies[h].linvel().x
    };
    let paved = recovery("road", PAVEMENT_TAG, 65.);
    assert!(paved > 0.2);
    assert!((recovery("all-terrain", PAVEMENT_TAG, 65.) - paved).abs() < 0.01);
    for name in LOOSE {
        let tag = Surface::for_piece(name) as u128;
        let street = recovery("road", tag, 65.);
        let trail = recovery("all-terrain", tag, 65.);
        let overheated = recovery("all-terrain", tag, 135.);
        assert!(
            overheated > 0. && overheated < trail * 0.96,
            "{name}: {overheated} {trail}"
        );
        assert!(
            0. < street && street < trail && trail < paved,
            "{name}: {street} {trail} {paved}"
        );
        match name {
            "terrain-mud" => assert!(recovery("mud", tag, 65.) > trail),
            "terrain-sand" => assert!(recovery("mud", tag, 65.) < trail),
            _ => {}
        }
    }
}
