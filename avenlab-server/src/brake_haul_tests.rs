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
fn descend(world: &mut PhysicsWorld, truck: RigidBodyHandle, deck: RigidBodyHandle, gear: u8) {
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
    world.vehicles.get_mut("driver").unwrap().cockpit.gear = gear;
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
        "Sierra descent gear={gear}, distance={distance:.1} m, drop={:.1} m, mean pressure={:.3}, ground contact={grounded_ticks}/{ticks}",
        -displacement.y,
        pressure_sum / ticks as f32
    );
    assert!(world.vehicles["driver"].powertrain.running);
    assert_eq!(world.vehicles["driver"].powertrain.gear, i32::from(gear));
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

#[test]
#[ignore = "sustained 60 Hz loaded descent"]
fn flatbed_descends_and_recovers_service_braking() {
    let (mut world, truck, deck) = flatbed();
    let cold = measure_stop(&mut world, truck, deck);
    let (mut world, truck, deck) = flatbed();
    descend(&mut world, truck, deck, 6);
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
    descend(&mut geared, truck, deck, 2);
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
        let mut unloaded_ticks = 0;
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
            unloaded_ticks += usize::from(
                world.wheels[&truck]
                    .iter()
                    .any(|tire| !tire.grounded || tire.normal_force < 100.),
            );
            if body.linvel().norm() < 0.3 {
                let lateral = (body.translation().x - start.x).abs();
                println!(
                    "Offset 760 kg ABS={abs}: stop={distance:.2} m, lateral={lateral:.2} m, roll={roll:.2}°, unloaded ticks={unloaded_ticks}"
                );
                assert!(lateral > 1. && roll < 20. && unloaded_ticks < 8);
                return distance;
            }
        }
        panic!("off-center load did not come to rest");
    };
    let off = run(false);
    let on = run(true);
    assert!((on - off).abs() < 8.);
}
