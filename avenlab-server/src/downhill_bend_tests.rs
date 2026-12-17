use super::*;
use crate::brake_heat::BrakeSet;

struct BendStop {
    stopping_distance: f32,
    turn_angle: f32,
    lane_error: f32,
    peak_hitch: f32,
    drop: f32,
    truck_grounded: f32,
    deck_grounded: f32,
    min_truck_support: usize,
    braking_speed: f32,
}

// Both directions share a 45 m radius centerline on a 16% downhill plane.
// Carry the settled truck, joint and recovery flatbed onto the approach together.
// After the matched entry speed is set, only steering and service pressure change.
fn brake_into_bend(direction: f32, faded: bool, entry_speed: f32) -> BendStop {
    const RADIUS: f32 = 45.;
    let (mut world, truck, deck) = flatbed();
    let pitch = Rotation::from_axis_angle(&Vector::x_axis(), GRADE.atan());
    let summit = vector![0., 150., 0.];
    let road = Isometry::from_parts(summit.into(), pitch);
    world.colliders.insert(
        ColliderBuilder::cuboid(100., 0.5, 110.)
            .position(road * Isometry::translation(0., -0.5, 35.))
            .collision_groups(vehicle_collision_groups(false))
            .build(),
    );
    let start_pose = road * Isometry::translation(0., -25., 30.);
    for handle in [truck, deck] {
        let body = &mut world.bodies[handle];
        body.set_position(start_pose * body.position(), true);
        body.set_linvel(pitch * Vector::z() * entry_speed, true);
        body.set_angvel(Vector::zeros(), true);
    }
    if faded {
        world
            .vehicles
            .get_mut("driver")
            .unwrap()
            .brake_heat
            .advance(BrakeSet::Pickup, 7_200_000., 0., SIMULATION_DT);
        world.trailers.get_mut(&truck).unwrap().brake_heat.advance(
            BrakeSet::Flatbed,
            4_050_000.,
            0.,
            SIMULATION_DT,
        );
    }
    let start = *world.bodies[truck].translation();
    let mut last = start;
    let mut distance = 0.;
    let mut lane_error = 0_f32;
    let mut peak_hitch = 0_f32;
    let mut braking_start = None;
    let mut truck_grounded_ticks = 0;
    let mut deck_grounded_ticks = 0;
    let mut min_truck_support = 4;
    let mut turn_angle = 0.;
    let mut last_heading = 0.;
    for tick in 1..=900 {
        let body = &world.bodies[truck];
        let position = pitch.inverse() * (body.translation() - start);
        let forward = pitch.inverse() * (body.rotation() * Vector::z());
        let radial_x = RADIUS + direction * position.x;
        let angle = position.z.atan2(radial_x);
        let ahead = angle + 8. / RADIUS;
        let aim_x = direction * RADIUS * (ahead.cos() - 1.) - position.x;
        let aim_z = RADIUS * ahead.sin() - position.z;
        let heading = forward.x.atan2(forward.z);
        let change: f32 = heading - last_heading;
        turn_angle -= direction * change.sin().atan2(change.cos());
        last_heading = heading;
        let difference = heading - aim_x.atan2(aim_z);
        let error = difference.sin().atan2(difference.cos());
        let speed = body.linvel().norm();
        let driver = world.vehicles.get_mut("driver").unwrap();
        driver.steer = (error * 2.4).clamp(-1., 1.);
        // Brake on turn-in, then continue around the curve and stop on the grade.
        if braking_start.is_some() || angle * RADIUS >= 30. {
            braking_start.get_or_insert((distance, speed));
            driver.brake = 1.;
        } else {
            driver.brake = ((speed - 8.5) * 0.10).clamp(0., 0.47);
        }
        world.step(SIMULATION_DT);
        let body = &world.bodies[truck];
        distance += (body.translation() - last).norm();
        last = *body.translation();
        lane_error = lane_error.max((radial_x.hypot(position.z) - RADIUS).abs());
        peak_hitch = peak_hitch.max(world.trailer_angle(truck).abs());
        let supported = world.wheels[&truck]
            .iter()
            .filter(|wheel| wheel.grounded && wheel.normal_force >= 100.)
            .count();
        truck_grounded_ticks += usize::from(supported == 4);
        deck_grounded_ticks += usize::from(world.trailer_grounded(truck));
        min_truck_support = min_truck_support.min(supported);
        if let Some((start_distance, braking_speed)) = braking_start {
            if body.linvel().norm() < 0.4 && world.bodies[deck].linvel().norm() < 0.4 {
                return BendStop {
                    truck_grounded: truck_grounded_ticks as f32 / tick as f32,
                    deck_grounded: deck_grounded_ticks as f32 / tick as f32,
                    min_truck_support,
                    braking_speed,
                    stopping_distance: distance - start_distance,
                    turn_angle: turn_angle.to_degrees(),
                    lane_error,
                    peak_hitch,
                    drop: start.y - body.translation().y,
                };
            }
        }
    }
    panic!("loaded rig failed to stop in the downhill bend");
}

#[test]
fn loaded_flatbed_brakes_while_following_a_downhill_bend() {
    let results = [-1., 1.].map(|direction| {
        [10., ENTRY_SPEED].map(|entry| {
            [false, true].map(|faded| {
                let run = brake_into_bend(direction, faded, entry);
                println!(
                    "Downhill bend direction={direction} entry={entry} faded={faded} full-brake speed={:.2} m/s, distance={:.2} m, turn={:.1}°, lane error={:.2} m, hitch={:.1}°, drop={:.2} m, four loaded truck tires={:.1}%, four deck contacts={:.1}%, minimum loaded truck tires={}",
                    run.braking_speed, run.stopping_distance, run.turn_angle, run.lane_error, run.peak_hitch,
                    run.drop, run.truck_grounded * 100., run.deck_grounded * 100., run.min_truck_support
                );
                run
            })
        })
    });
    for [cautious, fast] in results {
        for [cold, hot] in [&cautious, &fast] {
            assert!(hot.stopping_distance > cold.stopping_distance * 1.10);
        }
        // The hot approach arrives at the full-brake marker faster; these are
        // complete driving scenarios, including their different turn-in speeds.
        // A severely faded fast run may overshoot. Require both cautious
        // runs to track the bend and stop with meaningful truck support.
        for run in cautious {
            assert!(run.lane_error < 0.75 && run.turn_angle > 40. && run.drop > 5.);
            assert!(run.truck_grounded > 0.99 && run.deck_grounded > 0.99);
            assert!(run.min_truck_support >= 3 && run.peak_hitch < 15.);
        }
    }
}
