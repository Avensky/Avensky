//! Isolate wheel impulses before the hitch redistributes them to the truck.
use super::tests::{flat_road, step};
use super::*;
use crate::physics::SIMULATION_DT;

const DT: f32 = SIMULATION_DT / 2.;

fn rig() -> (PhysicsWorld, RigidBodyHandle, RigidBodyHandle) {
    let (mut w, truck) = flat_road();
    w.attach_trailer(truck).unwrap();
    step(&mut w, 60);
    let deck = w.trailers[&truck].body;
    let driver = w.vehicles.get_mut("driver").unwrap();
    driver.brake = 0.;
    driver.cockpit.enabled = true;
    driver.cockpit.gear = 1;
    (w, truck, deck)
}

#[test]
fn each_flatbed_strut_tracks_its_own_pad_and_relaxes_in_air() {
    let (mut w, truck, deck) = rig();
    let pads = TIRES.map(|(x, z)| {
        w.colliders.insert(
            ColliderBuilder::cuboid(0.25, 0.25, 0.25)
                .translation(vector![x, 39.75, z])
                .collision_groups(vehicle_collision_groups(false))
                .build(),
        )
    });
    w.query_pipeline.update(&w.colliders);

    // Restore the same pose before each sample. With only vertical velocity
    // and level pads the change in momentum gives total strut force.
    let load = |w: &mut PhysicsWorld, bump: f32, speed: f32| {
        let body = &mut w.bodies[deck];
        body.set_position(
            Isometry::translation(0., 40. + REACH - SAG - bump, 0.),
            true,
        );
        body.set_linvel(Vector::y() * speed, true);
        body.set_angvel(Vector::zeros(), true);
        w.apply_trailer_forces(DT);
        (w.bodies[deck].linvel().y - speed) * w.bodies[deck].mass() / DT
    };
    let rest = load(&mut w, 0., 0.);
    assert!((rest - 4. * SPRING * SAG).abs() < 2.);
    let cases = [(0.03, 0.), (-0.03, 0.), (0., 0.2), (0., -0.2)];
    let firm = cases.map(|(bump, speed)| load(&mut w, bump, speed));
    for (wheel, pad) in pads.into_iter().enumerate() {
        w.colliders[pad].user_data = Surface::Dirt as u128;
        for _ in 0..120 {
            assert!((load(&mut w, 0., 0.) - rest).abs() < 1.);
        }
        for (i, response) in w.trailers[&truck].terrain.iter().enumerate() {
            let (_, damping) = response.adjust(SAG, MAX_LOAD / SPRING, SAG, 0.2);
            assert_eq!(damping < 1., i == wheel, "pad {wheel} affected strut {i}");
        }
        for ((bump, speed), road) in cases.into_iter().zip(firm) {
            let loose = load(&mut w, bump, speed);
            // Remove the three unchanged wheels from the measured response.
            let ratio = 1. + 4. * (loose - road) / (road - rest);
            assert!((0.90..0.98).contains(&ratio), "pad {wheel}, ratio {ratio}");
        }
        for _ in 0..120 {
            assert_eq!(load(&mut w, -1., 0.), 0.);
        }
        assert_eq!(w.trailers[&truck].contacts, 0);
        w.colliders[pad].user_data = Surface::Firm as u128;
        assert!((load(&mut w, 0.03, 0.) - firm[0]).abs() < 1.);
    }
}

#[test]
fn flatbed_matches_the_held_cable_without_copying_a_drift_pulse() {
    let (mut w, truck, deck) = rig();
    let sample = |w: &mut PhysicsWorld, pull, latch, pedal, speed| {
        let driver = w.vehicles.get_mut("driver").unwrap();
        driver.handbrake = pull;
        driver.brake = pedal;
        driver.cockpit.parking_fraction = latch;
        driver.cockpit.drift.advance(DT, pull, true, true);
        let body = &mut w.bodies[deck];
        body.set_position(Isometry::translation(0., 25. + REACH - SAG, 0.), true);
        body.set_linvel(Vector::z() * speed, true);
        body.set_angvel(Vector::zeros(), true);
        w.apply_trailer_forces(DT);
        w.bodies[deck].linvel().z
    };
    let coast = sample(&mut w, 0., 0., 0., 14.);
    let full = sample(&mut w, 0., 1., 0., 14.);
    assert!(coast - full > 0.03);
    let pressure = |speed: f32| (coast - speed) / (coast - full);

    for _ in 0..6 {
        sample(&mut w, 1., 0., 0., 14.);
    }
    assert_eq!(sample(&mut w, 0., 0., 0., 14.), coast);
    assert!(w.vehicles["driver"].cockpit.drift.pitch > 0.);
    for tick in 1..=72 {
        let actual = pressure(sample(&mut w, 1., 0., 0., 14.));
        assert!(
            (actual - tick as f32 / 72.).abs() < 0.001,
            "tick {tick}: {actual}"
        );
    }
    assert!(w.trailers[&truck].parking_tires.iter().all(Option::is_none));
    sample(&mut w, 1., 0., 0., 0.);
    assert!(w.trailers[&truck].parking_tires.iter().all(Option::is_some));
    sample(&mut w, 0., 0., 0., 0.);
    assert!(w.trailers[&truck].parking_tires.iter().all(Option::is_none));
    assert!((pressure(sample(&mut w, 0., 0.4, 0., 14.)) - 0.4).abs() < 0.001);
    let cold = w.trailers[&truck].brake_heat.temperature_c();
    assert!((cold - 25.).abs() < 0.01);
    assert!((pressure(sample(&mut w, 1., 0., 0.75, 14.)) - 0.75).abs() < 0.001);
    assert!(w.trailers[&truck].brake_heat.temperature_c() > cold);
}
