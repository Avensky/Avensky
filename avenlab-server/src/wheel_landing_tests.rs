//! Pull the pedals only in flight. The landing then isolates stored wheel
//! motion from throttle, service braking and cable pressure at the contact.
use super::*;

#[derive(Debug)]
struct DropResult {
    front: f32,
    rear: f32,
    air_speed: f32,
    landed_speed: f32,
    peak_yaw: f32,
}

fn drop_run(tcs: bool, throttle: f32, brake: f32, cable: f32) -> DropResult {
    let id = "review-tacoma-baja";
    let config = crate::vehicle_setup::staging_fleet_config(id).unwrap();
    let mut world = PhysicsWorld::new();
    let road = 30.;
    let pavement = crate::weather::pavement::PAVEMENT_TAG;
    // Paved approach, then a level landing with dirt under one side.
    for (x, z, width, half_length, tag) in [
        (0., -35., 20., 30., pavement),
        (-10., 45., 10., 50., pavement),
        (10., 45., 10., 50., Surface::Dirt as u128),
    ] {
        world.colliders.insert(
            ColliderBuilder::cuboid(width, 0.25, half_length)
                .translation(vector![x, road - 0.25, z])
                .user_data(tag)
                .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2))
                .build(),
        );
    }
    let h = world
        .spawn_vehicle_at_site(
            "driver".into(),
            id,
            "red",
            config,
            None,
            Some([0., road, -35., 0.]),
        )
        .unwrap();
    world
        .vehicles
        .get_mut("driver")
        .unwrap()
        .powertrain
        .engine_requested = true;
    for _ in 0..120 {
        world.step(crate::physics::SIMULATION_DT);
    }

    // Establish rolling wheel speeds in second gear before lifting the body.
    let car = world.vehicles.get_mut("driver").unwrap();
    car.cockpit.enabled = true;
    car.cockpit.automatic = false;
    car.cockpit.gear = 2;
    car.cockpit.assist = if tcs { 0 } else { 2 };
    world.bodies[h].set_linvel(Vector::z() * 15., true);
    let dt = 1. / 120.;
    for _ in 0..90 {
        world.step(dt);
    }
    let car = &world.vehicles["driver"];
    assert!(car.powertrain.running && car.powertrain.gear == 2);
    assert_eq!(car.vehicle_flags.contains(VehicleStateFlags::TCS), tcs);
    assert!(
        world.wheels[&h]
            .iter()
            .all(|w| w.grounded && w.wheel_speed * w.radius > 10.)
    );
    let speed = world.bodies[h].linvel().z;
    world.bodies[h].set_position(
        Isometry::translation(0., config.nominal_chassis_y(road) + 0.75, 0.),
        true,
    );
    world.bodies[h].set_linvel(Vector::z() * speed, true);
    world.bodies[h].set_angvel(Vector::zeros(), true);
    let car = world.vehicles.get_mut("driver").unwrap();
    car.throttle = throttle;
    car.brake = brake;
    car.handbrake = cable;
    for _ in 0..30 {
        world.step(dt);
        assert!(
            world.wheels[&h]
                .iter()
                .all(|w| !w.grounded && w.normal_force == 0.)
        );
    }
    let wheels = &world.wheels[&h];
    let tread = |i: usize| wheels[i].wheel_speed * wheels[i].radius;
    let front = (tread(0) + tread(1)) * 0.5;
    let rear = (tread(2) + tread(3)) * 0.5;
    let air_speed = world.bodies[h].linvel().z;

    let car = world.vehicles.get_mut("driver").unwrap();
    car.throttle = 0.;
    car.brake = 0.;
    car.handbrake = 0.;
    let mut first = None;
    let mut landed_speed = None;
    let mut peak_yaw = 0_f32;
    let mut supported = 0;
    for tick in 0..240 {
        world.step(dt);
        let wheels = &world.wheels[&h];
        let body = &world.bodies[h];
        let car = &world.vehicles["driver"];
        assert_eq!(car.cockpit.drift.pressure, 0.);
        assert!((body.rotation() * Vector::y()).y > 0.94);
        assert!(wheels.iter().all(|w| w.wheel_speed.is_finite()));
        peak_yaw = peak_yaw.max(body.angvel().y.abs());
        // A snapshot ray can hit one tick before a tire carries load.
        if wheels.iter().any(|w| w.normal_force > 100.) {
            first.get_or_insert(tick);
        }
        if first.is_some_and(|impact| tick == impact + 3) {
            assert_eq!(car.powertrain.drive_throttle, 0.);
            landed_speed = Some(body.linvel().z);
        }
        if wheels.iter().all(|w| w.grounded && w.normal_force > 100.) {
            supported += 1;
        } else {
            supported = 0;
        }
    }
    assert!(supported >= 60 && world.bodies[h].linvel().y.abs() < 0.1);
    DropResult {
        front,
        rear,
        air_speed,
        landed_speed: landed_speed.unwrap(),
        peak_yaw,
    }
}

#[test]
fn bottomed_road_fleet_baja_airborne_controls_change_split_grip_touchdown() {
    for tcs in [false, true] {
        let coast = drop_run(tcs, 0., 0., 0.);
        let gas = drop_run(tcs, 1., 0., 0.);
        let pedal = drop_run(tcs, 0., 1., 0.);
        let cable = drop_run(tcs, 0., 0., 1.);
        println!(
            "BAJA split TCS={tcs} coast={coast:?} gas={gas:?} pedal={pedal:?} cable={cable:?}"
        );
        for result in [&coast, &gas, &pedal, &cable] {
            assert!((result.air_speed - coast.air_speed).abs() < 0.001);
            assert!(result.peak_yaw < 1.);
        }
        assert!(gas.rear > coast.rear + 0.1);
        assert!((cable.front - coast.front).abs() < 0.01 && cable.rear < coast.rear - 0.1);
        assert!(pedal.front < coast.front - 0.1 && pedal.rear < coast.rear - 0.1);
        assert!(gas.landed_speed > coast.landed_speed + 0.001);
        assert!(pedal.landed_speed < coast.landed_speed - 0.001);
        assert!(cable.landed_speed < coast.landed_speed - 0.001);
    }
}
