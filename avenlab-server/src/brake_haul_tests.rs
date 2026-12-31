use super::*;

const ENTRY_SPEED: f32 = 18.;
const GRADE: f32 = 0.16;

fn flatbed() -> (PhysicsWorld, RigidBodyHandle, RigidBodyHandle) {
    let (mut world, truck) = course("sierra", 0., 0., true);
    world.attach_trailer(truck).unwrap();
    let deck = world.trailers[&truck].body;
    let driver = world.vehicles.get_mut("driver").unwrap();
    driver.cockpit.enabled = true;
    driver.cockpit.automatic = false;
    driver.cockpit.gear = 0;
    driver.vehicle_flags.insert(VehicleStateFlags::ABS);
    for _ in 0..60 {
        world.step(SIMULATION_DT);
    }
    (world, truck, deck)
}

// Place the already-coupled rig on one continuous plane. Gravity drives the
// descent, with brake and steering inputs controlling speed and lane position.
fn descend(world: &mut PhysicsWorld, truck: RigidBodyHandle, deck: RigidBodyHandle, gear: Option<u8>) {
    let rotation = Rotation::from_axis_angle(&Vector::x_axis(), GRADE.atan());
    let forward = rotation * Vector::z();
    let summit = vector![0., 940., 0.];
    let road_center = summit + rotation * vector![0., -0.5, 2450.];
    world.colliders.insert(
        ColliderBuilder::cuboid(28., 0.5, 2500.)
            .position(Isometry::from_parts(road_center.into(), rotation))
            .collision_groups(vehicle_collision_groups(false))
            .build(),
    );
    let transform =
        Isometry::from_parts(summit.into(), rotation) * Isometry::translation(0., -25., 30.);
    for handle in [truck, deck] {
        let body = &mut world.bodies[handle];
        body.set_position(transform * body.position(), true);
        body.set_linvel(forward * ENTRY_SPEED, true);
        body.set_angvel(Vector::zeros(), true);
    }
    let cockpit = &mut world.vehicles.get_mut("driver").unwrap().cockpit;
    cockpit.automatic = gear.is_none();
    cockpit.gear = gear.unwrap_or(1);
    let start = *world.bodies[truck].translation();
    let mut grounded_ticks = 0;
    let mut pressure_sum = 0.;
    let mut ticks = 0;
    let mut applying = false;
    while (world.bodies[truck].translation() - start).dot(&forward) < 2700. {
        ticks += 1;
        assert!(ticks < 60 * 220, "rig did not complete the descent");
        let body = &world.bodies[truck];
        let speed = body.linvel().dot(&forward);
        let heading = body.rotation() * Vector::z();
        let steer = (heading.x + body.translation().x * 0.04) * 2.;
        if speed > ENTRY_SPEED + 0.65 {
            applying = true;
        }
        if speed < ENTRY_SPEED - 0.65 {
            applying = false;
        }
        let pressure = if applying { 0.65 } else { 0. };
        let driver = world.vehicles.get_mut("driver").unwrap();
        driver.brake = pressure;
        driver.steer = steer.clamp(-0.2, 0.2);
        pressure_sum += pressure;
        world.step(SIMULATION_DT);
        grounded_ticks += usize::from(
            world.trailer_grounded(truck)
                && world.wheels[&truck].iter().all(|wheel| wheel.grounded),
        );
    }
    let displacement = world.bodies[truck].translation() - start;
    let distance = displacement.dot(&forward);
    println!(
        "Sierra descent manual gear={gear:?}, distance={distance:.1} m, drop={:.1} m, mean pressure={:.3}, ground contact={grounded_ticks}/{ticks}",
        -displacement.y,
        pressure_sum / ticks as f32
    );
    assert!(world.vehicles["driver"].powertrain.running);
    if let Some(gear) = gear {
        assert_eq!(world.vehicles["driver"].powertrain.gear, i32::from(gear));
    }
    assert!((2700.0..2701.0).contains(&distance));
    assert!(grounded_ticks > ticks * 99 / 100);
    assert!(world.trailer_angle(truck).abs() < 5.);
}

// Both rigid bodies start at the same speed. From this point the truck, its
// joint, and the trailer respond entirely to the normal simulation.
fn measure_stop(world: &mut PhysicsWorld, truck: RigidBodyHandle, deck: RigidBodyHandle) -> f32 {
    for handle in [truck, deck] {
        world.bodies[handle].set_linvel(Vector::z() * ENTRY_SPEED, true);
    }
    world.vehicles.get_mut("driver").unwrap().brake = 1.;
    let start = *world.bodies[truck].translation();
    for _ in 0..600 {
        world.step(SIMULATION_DT);
        if world.bodies[truck].linvel().norm() < 0.3 && world.bodies[deck].linvel().norm() < 0.3 {
            assert!(world.trailer_grounded(truck));
            return (world.bodies[truck].translation() - start).norm();
        }
    }
    panic!("loaded rig did not stop in ten seconds");
}

// Run the force path on every CI pass. Supply a known thermal state to either
// body independently, then compare identical stops. The extended run below
// generates its thermal state entirely by driving the descent.
#[test]
fn the_flatbed_and_pickup_can_fade_independently() {
    use crate::brake_heat::BrakeSet;
    let stop = |hot_pickup, hot_deck| {
        let (mut world, truck, deck) = flatbed();
        if hot_pickup {
            world
                .vehicles
                .get_mut("driver")
                .unwrap()
                .brake_heat
                .advance(BrakeSet::Pickup, 7_200_000., 0., SIMULATION_DT);
        }
        if hot_deck {
            world.trailers.get_mut(&truck).unwrap().brake_heat.advance(
                BrakeSet::Flatbed,
                4_050_000.,
                0.,
                SIMULATION_DT,
            );
        }
        measure_stop(&mut world, truck, deck)
    };
    let cold = stop(false, false);
    let truck = stop(true, false);
    let deck = stop(false, true);
    let both = stop(true, true);
    println!(
        "Loaded 18 m/s stops (m): cold {cold:.2}, pickup faded {truck:.2}, trailer faded {deck:.2}, both {both:.2}"
    );
    assert!(truck > cold * 1.10 && deck > cold * 1.10);
    assert!(both > truck.max(deck) * 1.10 && both < cold * 2.5);
}

#[test]
#[ignore = "sustained 60 Hz loaded descent"]
fn flatbed_descends_and_recovers_service_braking() {
    let (mut world, truck, deck) = flatbed();
    let cold = measure_stop(&mut world, truck, deck);
    let (mut world, truck, deck) = flatbed();
    descend(&mut world, truck, deck, Some(6));
    let truck_heat = world.vehicles["driver"].brake_heat;
    let deck_heat = world.trailers[&truck].brake_heat;
    println!(
        "Brake temperatures after 6th-gear descent: {:.1}°C truck, {:.1}°C flatbed; effectiveness {:.3}/{:.3}",
        truck_heat.temperature_c(),
        deck_heat.temperature_c(),
        truck_heat.effectiveness(),
        deck_heat.effectiveness()
    );
    assert!(truck_heat.warning() && deck_heat.warning());
    let high_temps = [truck_heat.temperature_c(), deck_heat.temperature_c()];

    // Copy only temperatures into an identical settled rig: weather time,
    // origins, joint alignment, gearing and tire states match the cold stop.
    let (mut world, truck, deck) = flatbed();
    world.vehicles.get_mut("driver").unwrap().brake_heat = truck_heat;
    world.trailers.get_mut(&truck).unwrap().brake_heat = deck_heat;
    let hot = measure_stop(&mut world, truck, deck);
    assert!(hot > cold * 1.10, "cold {cold:.2} vs hot {hot:.2}");

    let mut cooling_ticks = 0;
    while world.vehicles["driver"].brake_heat.warning()
        || world.trailers[&truck].brake_heat.warning()
    {
        world.step(SIMULATION_DT);
        cooling_ticks += 1;
        assert!(
            cooling_ticks < 60 * 650,
            "brakes failed to cool while parked"
        );
    }
    let truck_heat = world.vehicles["driver"].brake_heat;
    let deck_heat = world.trailers[&truck].brake_heat;
    let (mut world, truck, deck) = flatbed();
    world.vehicles.get_mut("driver").unwrap().brake_heat = truck_heat;
    world.trailers.get_mut(&truck).unwrap().brake_heat = deck_heat;
    let recovered = measure_stop(&mut world, truck, deck);
    println!(
        "Level 18 m/s stops: cold={cold:.2} m, hot={hot:.2} m, recovered={recovered:.2} m after {:.1}s parked ({:.1}/{:.1}°C)",
        cooling_ticks as f32 * SIMULATION_DT,
        truck_heat.temperature_c(),
        deck_heat.temperature_c()
    );
    assert!((cold - recovered).abs() < cold * 0.03);

    let (mut geared, truck, deck) = flatbed();
    descend(&mut geared, truck, deck, Some(2));
    let geared_truck = geared.vehicles["driver"].brake_heat.temperature_c();
    let geared_deck = geared.trailers[&truck].brake_heat.temperature_c();
    println!(
        "Brake temperatures after 2nd-gear descent: {geared_truck:.1}°C truck, {geared_deck:.1}°C flatbed"
    );
    assert!(geared_truck < high_temps[0] - 5. && geared_deck < high_temps[1] - 5.);
}

// A shifted, high cable roll is a fixture load. Harbor Dispatch's actual cargo
// keeps its authored center. A steering pulse also exercises lateral grip while
// ABS is sharing the brake demand with the loaded outside tires.
#[test]
fn sierra_stops_with_high_offset_freight_and_abs() {
    let run = |abs| {
        let (mut world, truck) = course("sierra", 0., 0., true);
        let mut cable = crate::server::freight::OFFERS[1];
        cable.center = [0.55, 1.25, -1.88];
        let config = world.vehicles["driver"].config;
        world.bodies[truck]
            .set_additional_mass_properties(config.mass_properties() + cable.mass(), true);
        world.bodies[truck].recompute_mass_properties_from_colliders(&world.colliders);
        let driver = world.vehicles.get_mut("driver").unwrap();
        driver.vehicle_flags.set(VehicleStateFlags::ABS, abs);
        driver.cockpit.enabled = true;
        driver.cockpit.automatic = false;
        driver.cockpit.gear = 0;
        for _ in 0..90 {
            world.step(SIMULATION_DT);
        }
        let start = *world.bodies[truck].translation();
        world.bodies[truck].set_linvel(Vector::z() * ENTRY_SPEED, true);
        let mut roll = 0_f32;
        let mut missing_contact_ticks = 0;
        let mut lightly_loaded_ticks = 0;
        let mut distance = 0.;
        for tick in 0..450 {
            let before = *world.bodies[truck].translation();
            world.vehicles.get_mut("driver").unwrap().steer = if tick < 60 { 0.28 } else { 0. };
            world.step(SIMULATION_DT);
            let body = &world.bodies[truck];
            distance += (body.translation() - before).norm();
            let up = body.rotation() * Vector::y();
            assert!(up.y > 0.);
            roll = roll.max((body.rotation() * Vector::x()).y.abs().asin().to_degrees());
            let tires = &world.wheels[&truck];
            if tires.iter().any(|tire| !tire.grounded) {
                missing_contact_ticks += 1;
            } else if tires.iter().any(|tire| tire.normal_force < 100.) {
                lightly_loaded_ticks += 1;
            }
            if body.linvel().norm() < 0.3 {
                let lateral = (body.translation().x - start.x).abs();
                println!(
                    "Offset 760 kg ABS={abs}: stop={distance:.2} m, lateral={lateral:.2} m, roll={roll:.2}°, missing contact={missing_contact_ticks} ticks, all in contact with a tire below 100 N={lightly_loaded_ticks} ticks"
                );
                // The abrupt turn can unload an inside wheel. Require the
                // rig to stay upright and regain four loaded contacts at rest.
                assert!(
                    lateral > 1. && roll < 20. && missing_contact_ticks + lightly_loaded_ticks < 90
                );
                for _ in 0..30 {
                    world.step(SIMULATION_DT);
                }
                assert!(
                    world.wheels[&truck]
                        .iter()
                        .all(|tire| tire.grounded && tire.normal_force > 100.)
                );
                assert!(world.bodies[truck].linvel().norm() < 0.3);
                return distance;
            }
        }
        panic!("off-center load did not come to rest");
    };
    let off = run(false);
    let on = run(true);
    assert!((on - off).abs() < 8.);
}

#[path = "downhill_bend_tests.rs"]
mod downhill_bend_tests;


fn capture_mountain_brakes(w: &PhysicsWorld, truck: RigidBodyHandle, phase: &str) {
    let body = &w.bodies[truck];
    let p = body.translation();
    let q = body.rotation();
    let cab = w.vehicles["driver"].brake_heat;
    let deck = w.trailers[&truck].brake_heat;
    println!("THERMAL {}", serde_json::json!({
        "phase": phase, "hot": cab.warning() || deck.warning(),
        "position": [p.x, p.y, p.z], "rotation": [q.i, q.j, q.k, q.w],
        "speed": body.linvel().norm(), "truck_c": cab.temperature_c(), "deck_c": deck.temperature_c()
    }));
}

/// Follow a sweeping bend on the same uninterrupted 16% slope used for the
/// approach. The speed, heat, gear, suspension and hitch state all carry over.
#[test]
#[ignore = "two 2.7 km mountain approaches with bend braking and parked cooling"]
fn loaded_mountain_drive_and_second_gear() {
    for gear in [Some(2), None] {
        let (mut world, truck, deck) = flatbed();
        descend(&mut world, truck, deck, gear);
        let slope = Rotation::from_axis_angle(&Vector::x_axis(), GRADE.atan());
        let approach_speed = world.bodies[truck].linvel().norm();
        let approach_gear = world.vehicles["driver"].powertrain.gear;
        let temperatures = |w: &PhysicsWorld| [
            w.vehicles["driver"].brake_heat.temperature_c(),
            w.trailers[&truck].brake_heat.temperature_c(),
        ];
        let warning = |w: &PhysicsWorld| {
            w.vehicles["driver"].brake_heat.warning() || w.trailers[&truck].brake_heat.warning()
        };
        let entry_heat = temperatures(&world);
        assert_eq!(warning(&world), gear.is_none(), "warning at turn-in for {gear:?}");
        // Slow on the straight while all tires can brake along their direction
        // of travel. Both transmission selections enter the bend at 9 m/s.
        let brake_marker = *world.bodies[truck].translation();
        for _ in 0..1800 {
            if world.bodies[truck].linvel().norm() <= 9. { break; }
            let cab = &world.bodies[truck];
            let nose = cab.rotation() * Vector::z();
            let steer = (nose.x + cab.translation().x * 0.04) * 2.;
            let driver = world.vehicles.get_mut("driver").unwrap();
            driver.steer = steer.clamp(-0.2, 0.2);
            driver.throttle = 0.;
            driver.brake = 1.;
            world.step(SIMULATION_DT);
        }
        let entry = *world.bodies[truck].translation();
        let turn_in_speed = world.bodies[truck].linvel().norm();
        let approach_braking = (entry - brake_marker).norm();
        println!("Mountain {gear:?} straight approach: {approach_speed:.2} to {turn_in_speed:.2} m/s in {approach_braking:.2} m, heated brakes {entry_heat:?}");
        assert!((8.5..=9.).contains(&turn_in_speed), "failed to reach bend speed, rig at {entry:?}");
        const RADIUS: f32 = 80.;
        let mut previous = entry;
        let mut full_brake_at = None;
        let mut distance = 0.;
        let mut steering_with_brake = 0;
        let mut max_lane_error = 0_f32;
        let entry_nose = slope.inverse() * (world.bodies[truck].rotation() * Vector::z());
        let entry_heading = entry_nose.x.atan2(entry_nose.z);
        let mut peak_hitch = 0_f32;
        let mut stopped = false;
        for _ in 0..1200 {
            let body = &world.bodies[truck];
            let local = slope.inverse() * (body.translation() - entry);
            let nose = slope.inverse() * (body.rotation() * Vector::z());
            let turn = local.z.atan2(RADIUS - local.x);
            let target = turn + 10. / RADIUS;
            let target_yaw = (RADIUS * (1. - target.cos()) - local.x).atan2(RADIUS * target.sin() - local.z);
            max_lane_error = max_lane_error.max(((RADIUS - local.x).hypot(local.z) - RADIUS).abs());
            let driver = world.vehicles.get_mut("driver").unwrap();
            driver.steer = ((nose.x.atan2(nose.z) - target_yaw) * 2.4).clamp(-1., 1.);
            driver.throttle = 0.;
            if full_brake_at.is_some() || turn * RADIUS >= 18. {
                full_brake_at.get_or_insert(distance);
                driver.brake = 1.;
            } else {
                driver.brake = 0.20;
            }
            if driver.steer.abs() > 0.05 && driver.brake > 0. {
                if steering_with_brake == 0 && gear.is_none() {
                    capture_mountain_brakes(&world, truck, "bend");
                }
                steering_with_brake += 1;
                assert_eq!(warning(&world), gear.is_none(), "brake status during turn for {gear:?}");
            }
            world.step(SIMULATION_DT);
            assert!(world.trailers.contains_key(&truck), "rig left the course at {distance:.1} m, lane error {max_lane_error:.2} m");
            let cab = &world.bodies[truck];
            peak_hitch = peak_hitch.max(world.trailer_angle(truck).abs());
            distance += (cab.translation() - previous).norm();
            previous = *cab.translation();
            if full_brake_at.is_some() && cab.linvel().norm() < 0.35
                && world.bodies[deck].linvel().norm() < 0.35 {
                stopped = true;
                break;
            }
        }
        let nose = slope.inverse() * (world.bodies[truck].rotation() * Vector::z());
        let yaw = (nose.x.atan2(nose.z) - entry_heading).to_degrees();
        println!("Mountain {gear:?}: entry gear {approach_gear}, {approach_speed:.2} m/s, truck/deck {entry_heat:?} °C; slowed in {approach_braking:.2} m to {turn_in_speed:.2} m/s at turn-in; stop after {:.2} m full pedal, cab yaw {yaw:.1}°, peak hitch {peak_hitch:.1}°, maximum lane error {max_lane_error:.2} m",
            distance - full_brake_at.unwrap_or(distance));
        assert!(stopped && steering_with_brake > 30 && yaw > 5.);
        assert!(max_lane_error < 3. && peak_hitch < 20.);
        assert!(world.trailer_grounded(truck) && world.wheels[&truck].iter().all(|w| w.grounded));
        assert_eq!(warning(&world), gear.is_none(), "warning at rest for {gear:?}");
        if gear.is_none() {
            capture_mountain_brakes(&world, truck, "parked");
            let park = *world.bodies[truck].translation();
            let trailer_park = *world.bodies[deck].translation();
            let mut cab_drift = 0_f32;
            let mut deck_drift = 0_f32;
            // Automatic selector command 2, gear 8 (Park). Release both pedals
            // and the separate cable, with the ignition off in the same frame.
            let park_request = (2 << 24) | (8 << 7) | (1 << 6);
            let steer = world.vehicles["driver"].steer;
            world.apply_player_input_packet("driver", crate::state::InputPacket {
                r#type: "input".into(), seq: 1, dt: SIMULATION_DT,
                throttle: 0., steer, brake: 0., handbrake: 0.,
                cockpit_mask: Some(park_request), parking_brake: Some(0.), cabin_mask: None,
                vehicleMask: VehicleStateFlags::ABS.bits(), playerMask: 0,
                debug_mask: None, combat: None,
            });
            let driver = &world.vehicles["driver"];
            assert_eq!(driver.cockpit.gear, 8);
            assert_eq!(driver.cockpit.parking_fraction, 0.);
            assert!(!driver.powertrain.engine_requested);
            let mut parked_ticks = 0;
            while warning(&world) && parked_ticks < 60 * 600 {
                world.step(SIMULATION_DT);
                cab_drift = cab_drift.max((world.bodies[truck].translation() - park).norm());
                deck_drift = deck_drift.max((world.bodies[deck].translation() - trailer_park).norm());
                parked_ticks += 1;
            }
            println!("Mountain Drive: parked {:.1} s, warning={}, maximum movement {cab_drift:.3} m cab / {deck_drift:.3} m deck",
                parked_ticks as f32 * SIMULATION_DT, warning(&world));
            assert!(parked_ticks > 0 && !warning(&world), "brakes still hot after parking");
            capture_mountain_brakes(&world, truck, "cool");
            assert!(cab_drift < 1. && deck_drift < 1., "Park allowed the coupled rig to drift");
        }
    }
}
