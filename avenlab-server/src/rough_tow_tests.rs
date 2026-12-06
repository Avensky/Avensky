//! Free-moving, coupled Sierra on pavement. Positive tongue load is down on the truck.
use super::*;

fn sierra(lifted: bool, pallet_kg: f32) -> (PhysicsWorld, RigidBodyHandle) {
    let (mut w, h) = course("sierra", 0., pallet_kg, true);
    if lifted {
        let stock = w.vehicles["driver"].config;
        let ride =
            crate::vehicle_tuning::garage_ride(stock, &serde_json::json!({"height": 2})).unwrap();
        w.configure_vehicle_for_player("driver", ride).unwrap();
        for _ in 0..90 {
            w.step(SIMULATION_DT);
        }
    }
    (w, h)
}

fn loaded_rig(lifted: bool) -> (PhysicsWorld, RigidBodyHandle, f32) {
    let (mut w, h) = sierra(lifted, 0.);
    let truck_support = |w: &PhysicsWorld| {
        w.wheels[&h]
            .iter()
            .map(|wheel| wheel.normal_force)
            .sum::<f32>()
    };
    let before = truck_support(&w);
    w.attach_trailer(h).unwrap();
    for _ in 0..90 {
        w.step(SIMULATION_DT);
    }
    let static_load = (0..24).map(|_| tick(&mut w, h)).sum::<f32>() / 24.;
    assert!(
        (1200.0..3000.0).contains(&static_load),
        "level tongue load {static_load} N"
    );
    let extra_support = truck_support(&w) - before;
    assert!(
        (extra_support - static_load).abs() < 300.,
        "level truck support gained {extra_support} N, tongue {static_load} N"
    );
    (w, h, static_load)
}

// Change in deck COM momentum = gravity + tire impulses + ball reaction.
// Angle damping is a pure torque. A shell contact would introduce another
// linear impulse and invalidate this measurement.
fn tick(w: &mut PhysicsWorld, h: RigidBodyHandle) -> f32 {
    let deck = w.trailers[&h].body;
    let vy = w.bodies[deck].linvel().y;
    w.trailers.get_mut(&h).unwrap().tire_vertical_impulse = Some(0.);
    w.step(SIMULATION_DT);
    let body = &w.bodies[deck];
    assert!(!crate::trailer::shell_in_contact(body, &w.narrow_phase));
    let tire_impulse = w
        .trailers
        .get_mut(&h)
        .unwrap()
        .tire_vertical_impulse
        .take()
        .expect("flatbed shell contacted the road during the sample");
    body.mass() * ((body.linvel().y - vy) / SIMULATION_DT - w.gravity.y)
        - tire_impulse / SIMULATION_DT
}

fn slab(w: &mut PhysicsWorld, center: Vector<f32>, rotation: Rotation<f32>, half_length: f32) {
    w.colliders.insert(
        ColliderBuilder::cuboid(52., 0.5, half_length)
            .position(Isometry::from_parts(center.into(), rotation))
            .collision_groups(vehicle_collision_groups(false))
            .build(),
    );
}

// Put both bodies on the entry tangent in their already settled relative pose.
// Leave their position, orientation and velocity entirely to the solver after release.
fn release(
    w: &mut PhysicsWorld,
    h: RigidBodyHandle,
    entry: Vector<f32>,
    rotation: Rotation<f32>,
    speed: f32,
) {
    let shift = Isometry::from_parts(entry.into(), rotation) * Isometry::translation(0., -25., 30.);
    let deck = w.trailers.get(&h).map(|trailer| trailer.body);
    for id in std::iter::once(h).chain(deck) {
        let body = &mut w.bodies[id];
        body.set_position(shift * body.position(), true);
        body.set_angvel(Vector::zeros(), true);
        body.set_linvel(rotation * Vector::z() * speed, true);
    }
    let v = w.vehicles.get_mut("driver").unwrap();
    v.brake = 0.;
    v.handbrake = 0.;
    assert_eq!(v.cockpit.parking_force(), 0.);
    assert!(
        w.trailers
            .get(&h)
            .is_none_or(|trailer| trailer.service_assist == 0.)
    );
}

#[derive(Default)]
struct Run {
    truck_light_ticks: usize,
    truck_airborne_ticks: usize,
    deck_light_ticks: usize,
    min_tongue: f32,
    max_tongue: f32,
    max_roll: f32,
    max_yaw: f32,
    lightest: f32,
}

impl Run {
    fn new() -> Self {
        Self {
            min_tongue: f32::INFINITY,
            max_tongue: f32::NEG_INFINITY,
            lightest: f32::INFINITY,
            ..Self::default()
        }
    }

    fn sample(
        &mut self,
        w: &PhysicsWorld,
        h: RigidBodyHandle,
        surface: Rotation<f32>,
        tongue: f32,
    ) -> bool {
        assert_eq!(w.trailers[&h].service_assist, 0.);
        let deck = w.trailers[&h].body;
        for id in [h, deck] {
            let up = surface.inverse() * (w.bodies[id].rotation() * Vector::y());
            assert!(up.y > 0., "rig rolled over");
            self.max_roll = self.max_roll.max(up.x.atan2(up.y).abs().to_degrees());
        }
        let mut supported = 0;
        for wheel in &w.wheels[&h] {
            let load = if wheel.grounded {
                wheel.normal_force
            } else {
                0.
            };
            self.lightest = self.lightest.min(load);
            supported += usize::from(load >= 100.);
        }
        self.truck_light_ticks += usize::from(supported < 4);
        self.truck_airborne_ticks += usize::from(supported == 0);
        self.deck_light_ticks += usize::from(!w.trailer_grounded(h));
        assert!(tongue.is_finite());
        self.min_tongue = self.min_tongue.min(tongue);
        self.max_tongue = self.max_tongue.max(tongue);
        self.max_yaw = self.max_yaw.max(w.trailer_angle(h).abs());
        supported == 4 && w.trailer_grounded(h)
    }
}

#[test]
fn moving_bank_tow_with_brakes_released() {
    for lifted in [false, true] {
        for degrees in [-12_f32, 12., 20.] {
            let (mut w, h, level) = loaded_rig(lifted);
            let bank = Rotation::from_axis_angle(&Vector::z_axis(), degrees.to_radians());
            let start = vector![0., 80., 0.];
            slab(&mut w, start + bank * vector![0., -0.5, 0.], bank, 80.);
            release(&mut w, h, start, bank, 11.);
            let mut run = Run::new();
            for _ in 0..150 {
                let tongue = tick(&mut w, h);
                run.sample(&w, h, bank, tongue);
            }
            let travel = bank.inverse() * (w.bodies[h].translation() - start);
            let downhill = -degrees.signum() * travel.x;
            println!(
                "TOW BANK lift={lifted} bank={degrees} z={:.2}m slide={downhill:.2}m roll={:.2}deg yaw={:.2}deg tire={:.0}N truck_light={} deck_light={} static={level:.0}N hitch=[{:.0},{:.0}]N",
                travel.z,
                run.max_roll,
                run.max_yaw,
                run.lightest,
                run.truck_light_ticks,
                run.deck_light_ticks,
                run.min_tongue,
                run.max_tongue
            );
            assert!(travel.z > 10. && downhill > 0. && downhill < 35.);
            assert!(run.truck_airborne_ticks == 0 && run.max_yaw < 50.);
            if degrees.abs() <= 12. {
                assert!(
                    run.truck_light_ticks < 5 && run.deck_light_ticks < 5 && run.max_roll < 12.
                );
            }
        }
    }
}

#[test]
fn oblique_crest_tow_recovers_tire_and_hitch_loads() {
    for lifted in [false, true] {
        for (heading, speed) in [(-25_f32, 11.), (25., 11.), (-25., 18.), (25., 18.)] {
            let (mut w, h, level) = loaded_rig(lifted);
            let summit = vector![0., 80., 0.];
            let angle = 0.08_f32.atan();
            let climb = Rotation::from_axis_angle(&Vector::x_axis(), -angle);
            let descent = climb.inverse();
            for (side, pitch) in [(-1., climb), (1., descent)] {
                slab(
                    &mut w,
                    summit + pitch * vector![0., -0.5, side * 50.],
                    pitch,
                    50.,
                );
            }
            let yaw = Rotation::from_axis_angle(&Vector::y_axis(), heading.to_radians());
            let entry = summit + climb * vector![0., 0., -12.];
            release(&mut w, h, entry, climb * yaw, speed);
            let mut run = Run::new();
            let mut recovery = 0;
            let mut settled_load = 0.;
            let deck = w.trailers[&h].body;
            for _ in 0..310 {
                let tongue = tick(&mut w, h);
                let surface = if w.bodies[h].translation().z < 0. {
                    climb
                } else {
                    descent
                };
                let full_contact = run.sample(&w, h, surface, tongue);
                let settled = [h, deck]
                    .iter()
                    .all(|&id| w.bodies[id].angvel().norm() < 0.18);
                if w.bodies[deck].translation().z > 4. && full_contact && settled {
                    recovery += 1;
                    settled_load += tongue;
                    if recovery == 18 {
                        break;
                    }
                } else {
                    recovery = 0;
                    settled_load = 0.;
                }
            }
            let truck_z = w.bodies[h].translation().z;
            let deck_z = w.bodies[deck].translation().z;
            let recovered = settled_load / 18.;
            println!(
                "TOW CREST lift={lifted} heading={heading} speed={speed} truck_z={truck_z:.2}m deck_z={deck_z:.2}m roll={:.2}deg yaw={:.2}deg light={} airborne={} deck_light={} static={level:.0}N hitch=[{:.0},{:.0}]N recovered={recovered:.0}N hold={recovery}",
                run.max_roll,
                run.max_yaw,
                run.truck_light_ticks,
                run.truck_airborne_ticks,
                run.deck_light_ticks,
                run.min_tongue,
                run.max_tongue
            );
            assert!(recovery == 18 && truck_z < 25. && run.max_roll < 30. && run.max_yaw < 25.);
            assert!(
                run.min_tongue < 0. && run.max_tongue > level * 1.25 && run.max_tongue < level * 3.
            );
            assert!(run.truck_light_ticks > 0 && run.deck_light_ticks > 0);
            if speed == 11. {
                assert_eq!(run.truck_airborne_ticks, 0);
            } else {
                assert!((1..30).contains(&run.truck_airborne_ticks));
            }
            assert!((0.65..1.35).contains(&(recovered / level)));
        }
    }
}

/// Near the steep end of the braked reference sweep, a tire can slide or
/// lift well before the truck overturns. Let the rig slide freely even if
/// its shell makes contact, and record the first side to cross 90 degrees.
#[test]
#[ignore = "extended moving bank sweep across five loadouts"]
fn moving_bank_steep_sweep() {
    for (name, lifted, pallet, tow) in [
        ("empty", false, 0., false),
        ("pallet", false, 600., false),
        ("lifted-pallet", true, 600., false),
        ("flatbed", false, 0., true),
        ("lifted-flatbed", true, 0., true),
    ] {
        let grades: &[f32] = if tow {
            &[32., 34., 40., 44.]
        } else {
            &[40., 44.]
        };
        for &degrees in grades {
            let (mut w, h) = sierra(lifted, pallet);
            if tow {
                w.attach_trailer(h).unwrap();
                for _ in 0..90 {
                    w.step(SIMULATION_DT);
                }
            }
            let bank = Rotation::from_axis_angle(&Vector::z_axis(), degrees.to_radians());
            let start = vector![0., 80., 0.];
            slab(&mut w, start + bank * vector![0., -0.5, 0.], bank, 80.);
            release(&mut w, h, start, bank, 11.);
            let deck = w.trailers.get(&h).map(|t| t.body);
            let mut light_ticks = 0;
            let mut peak = 0_f32;
            let mut first_over = None;
            let mut shell_contact_ticks = 0;
            for _ in 0..150 {
                w.step(SIMULATION_DT);
                if let Some(deck) = deck {
                    let body = &w.bodies[deck];
                    shell_contact_ticks +=
                        usize::from(crate::trailer::shell_in_contact(body, &w.narrow_phase));
                }
                light_ticks += usize::from(
                    w.wheels[&h]
                        .iter()
                        .any(|w| !w.grounded || w.normal_force < 100.),
                );
                for id in std::iter::once(h).chain(deck) {
                    let up = bank.inverse() * (w.bodies[id].rotation() * Vector::y());
                    peak = peak.max(up.x.atan2(up.y).to_degrees().abs());
                    if up.y <= 0. && first_over.is_none() {
                        first_over = Some(if id == h { "truck" } else { "deck" });
                    }
                }
                if first_over.is_some() {
                    break;
                }
            }
            let travel = bank.inverse() * (w.bodies[h].translation() - start);
            println!(
                "TOW STEEP bank={degrees} load={name} z={:.2}m slide={:.2}m roll={peak:.2}deg light={light_ticks} shell_ticks={shell_contact_ticks} first_over={first_over:?}",
                travel.z, -travel.x
            );
            assert!(travel.z > 15. && -travel.x > 0.25 && -travel.x < 8. && peak.is_finite());
            if !tow {
                assert!(first_over.is_none() && peak < 15.);
            } else if degrees >= 40. {
                assert!(light_ticks > 0 && shell_contact_ticks > 0);
            }
        }
    }
}

#[test]
fn automatic_park_holds_a_loaded_rig_on_a_grade_and_releases_to_neutral() {
    for grade in [-0.16_f32, 0.16] {
        let (mut w, truck, _) = loaded_rig(false);
        let deck = w.trailers[&truck].body;
        let slope = Rotation::from_axis_angle(&Vector::x_axis(), grade.atan());
        let heading = Rotation::from_axis_angle(&Vector::y_axis(), 20_f32.to_radians());
        let start = vector![0., 85., 0.];
        slab(&mut w, start + slope * vector![0., -0.5, 0.], slope, 60.);
        release(&mut w, truck, start, slope * heading, 0.25);
        let parked = [*w.bodies[truck].translation(), *w.bodies[deck].translation()];
        let driver = w.vehicles.get_mut("driver").unwrap();
        driver.powertrain.engine_requested = false;
        // Automatic selector commands from the cockpit, with the cable released.
        let selector = |gear: u32| (2 << 24) | (1 << 6) | (gear << 7);
        driver.cockpit.receive(Some(selector(8)), 0.25, true);
        assert_eq!(driver.cockpit.parking_force(), 1.);
        let mut peak = 0_f32;
        for _ in 0..600 {
            w.step(SIMULATION_DT);
            for (id, origin) in [truck, deck].into_iter().zip(parked) {
                peak = peak.max((w.bodies[id].translation() - origin).norm());
            }
        }
        println!("Park on grade {grade}: peak truck/deck displacement {peak:.3} m");
        assert!(peak < 0.45 && w.trailer_grounded(truck));
        assert!([truck, deck].into_iter().all(|id| w.bodies[id].linvel().norm() < 0.09));
        let before = *w.bodies[truck].translation();
        let driver = w.vehicles.get_mut("driver").unwrap();
        driver.cockpit.receive(Some(selector(0)), 0., true);
        assert_eq!(driver.cockpit.parking_force(), 0.);
        for _ in 0..180 { w.step(SIMULATION_DT); }
        let travel = slope.inverse() * (w.bodies[truck].translation() - before);
        assert!(travel.z * grade.signum() > 1., "neutral failed to roll, {travel:?}");
    }
}

#[test]
fn parked_tread_follows_moving_ground_and_respects_the_grip_ellipse() {
    use crate::parking_tire::Anchor;
    let mut colliders = ColliderSet::new();
    let road = colliders.insert(ColliderBuilder::cuboid(10., 0.5, 10.).build());
    let dt = SIMULATION_DT / 2.;
    let at = |previous, pose: Isometry<f32>, slip: Vector<f32>, velocity| {
        let point = pose * point![1., 0.5, 2.] + slip;
        Anchor::impulse(previous, road, &pose, point, velocity,
            [pose.rotation * Vector::z(), pose.rotation * Vector::x()], 1000., [130., 220.], dt)
    };
    let (anchor, _) = at(None, Isometry::identity(), Vector::zeros(), Vector::zeros()).unwrap();
    let moved = Isometry::from_parts(vector![4., 1., -7.].into(),
        Rotation::from_axis_angle(&Vector::y_axis(), 0.65));
    let (anchor, j) = at(Some(anchor), moved, Vector::zeros(), Vector::zeros()).unwrap();
    assert!(j.norm() < 0.001, "a tire co-moving with its deck must have no restoring impulse");
    let offset = moved.rotation * vector![0.1, 0., 0.1];
    let (_, saturated) = at(Some(anchor), moved, offset, Vector::zeros()).unwrap();
    let local = moved.rotation.inverse() * saturated;
    let usage = (local.z / (130. * dt)).hypot(local.x / (220. * dt));
    assert!((usage - 1.).abs() < 1e-4 && saturated.dot(&offset) < 0.);
    assert!(at(Some(anchor), moved, offset, moved.rotation * Vector::z()).is_none());
}

#[test]
fn parked_rig_rides_a_moving_road_without_holding_world_position() {
    let (mut w, truck, _) = loaded_rig(false);
    let deck = w.trailers[&truck].body;
    let start = vector![0., 85., 0.];
    let platform = w.bodies.insert(RigidBodyBuilder::kinematic_velocity_based().translation(start).build());
    w.colliders.insert_with_parent(ColliderBuilder::cuboid(20., 0.5, 30.)
        .translation(vector![0., -0.5, 0.])
        .collision_groups(vehicle_collision_groups(false))
        .build(), platform, &mut w.bodies);
    release(&mut w, truck, start, Rotation::identity(), 0.);
    let driver = w.vehicles.get_mut("driver").unwrap();
    driver.powertrain.engine_requested = false;
    driver.cockpit.receive(Some((2 << 24) | (1 << 6) | (8 << 7)), 0., true);
    for _ in 0..60 { w.step(SIMULATION_DT); }
    let offsets = [truck, deck].map(|id| w.bodies[id].translation() - w.bodies[platform].translation());
    let mut peak = 0_f32;
    for i in 0..240 {
        let speed = (i as f32 * SIMULATION_DT).min(1.);
        w.bodies[platform].set_linvel(Vector::x() * speed, true);
        w.step(SIMULATION_DT);
        for (id, offset) in [truck, deck].into_iter().zip(offsets) {
            let relative = w.bodies[id].translation() - w.bodies[platform].translation();
            peak = peak.max((relative - offset).norm());
        }
    }
    println!("Moving road travel {:.2} m, peak truck/deck motion relative to road {peak:.3} m",
        w.bodies[platform].translation().x);
    assert!(w.bodies[platform].translation().x > 3. && peak < 0.35);
    assert!(w.trailer_grounded(truck));
}
