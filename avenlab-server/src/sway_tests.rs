//! Free-running Sierra and loaded recovery flatbed on the same dry, level road.
use super::tests::{flat_road, friend_rig, hitch_error, step};
use super::*;
use crate::physics::SIMULATION_DT;

#[derive(Clone, Copy, Debug)]
enum Load {
    Contract,
    Player,
}

fn cruising_rig(speed: f32, load: Load) -> (PhysicsWorld, RigidBodyHandle) {
    let (mut world, truck) = match load {
        Load::Contract => {
            let (mut world, truck) = flat_road();
            world.attach_trailer(truck).unwrap();
            (world, truck)
        }
        Load::Player => {
            let (mut world, truck, owner) = friend_rig();
            world.attach_friend_vehicle(truck, owner, &[]).unwrap();
            (world, truck)
        }
    };
    step(&mut world, 60);
    let deck = world.trailers[&truck].body;
    let driver = world.vehicles.get_mut("driver").unwrap();
    driver.brake = 0.;
    driver.handbrake = 0.;
    driver.cockpit.enabled = true;
    driver.cockpit.automatic = false;
    driver.cockpit.gear = 0;
    for h in [truck, deck].into_iter().chain(world.friend_cargo(truck)) {
        world.bodies[h].set_linvel(Vector::z() * speed, true);
    }
    (world, truck)
}

#[derive(Debug, Default)]
struct Response {
    peak_angle_deg: f32,
    angle_area_deg_s: f32,
    rebound_deg: f32,
    braking_ticks: usize,
    deck_c: f32,
    truck_speed_mps: f32,
    release_demand: f32,
}

fn tail_kick(active: bool, load: Load, speed: f32, impulse: f32) -> Response {
    let (mut world, truck) = cruising_rig(speed, load);
    let deck = world.trailers[&truck].body;
    world.trailers.get_mut(&truck).unwrap().sway_disabled = !active;
    step(&mut world, 12);
    let tail = world.bodies[deck].position() * point![0., 0., -2.5];
    world.bodies[deck].apply_impulse_at_point(Vector::x() * impulse, tail, true);

    let mut response = Response::default();
    for _ in 0..150 {
        world.step(SIMULATION_DT);
        let signed_angle = world.trailer_angle(truck);
        let angle = signed_angle.abs();
        response.rebound_deg = response.rebound_deg.max(impulse.signum() * signed_angle);
        response.peak_angle_deg = response.peak_angle_deg.max(angle);
        response.angle_area_deg_s += angle * SIMULATION_DT;
        response.braking_ticks += usize::from(world.trailers[&truck].sway_braking());
        assert!(hitch_error(&world, truck) < 0.06);
    }
    let trailer = &world.trailers[&truck];
    response.deck_c = trailer.brake_heat.temperature_c();
    let cab = &world.bodies[truck];
    response.truck_speed_mps = cab.linvel().dot(&(cab.rotation() * Vector::z()));
    // The 2.5 s metric includes the rebound. Continue rolling another
    // second so the recovery interval can expire after the last slip.
    step(&mut world, 60);
    response.release_demand = world.trailers[&truck].sway.demand.abs();
    assert!((world.vehicles["driver"].brake_heat.temperature_c() - 25.).abs() < 0.01);
    response
}

#[test]
fn electric_brakes_reduce_hitch_swing_after_a_tail_strike_from_either_side() {
    let responses = [
        (Load::Contract, 19., -3500.),
        (Load::Contract, 19., 3500.),
        (Load::Player, 19., -3500.),
        (Load::Player, 19., 3500.),
        (Load::Contract, 15., 2450.),
    ].map(|(load, speed, impulse)| {
        let passive = tail_kick(false, load, speed, impulse);
        let active = tail_kick(true, load, speed, impulse);
        println!("{speed} m/s, {impulse} N·s tail impulse, {load:?}: passive {passive:?}, active {active:?}");

        (passive, active)
    });
    for (passive, active) in responses {
        assert!(active.release_demand < 0.001, "{active:?}");
        assert_eq!(passive.braking_ticks, 0);
        assert!(active.braking_ticks >= 3 && active.deck_c > passive.deck_c + 0.1);
        // The initial kick is delivered before any control can react. Require
        // less initial deflection and a substantially smaller rebound, with a
        // limited speed penalty over the whole 2.5-second recovery.
        assert!(active.peak_angle_deg < passive.peak_angle_deg * 0.98);
        assert!(active.rebound_deg < passive.rebound_deg * 0.80);
        assert!(active.truck_speed_mps > passive.truck_speed_mps * 0.90);
        assert!(active.angle_area_deg_s < passive.angle_area_deg_s * 0.93);
    }
}

#[test]
fn electric_sway_brakes_stay_idle_during_a_normal_bend_and_reverse_docking() {
    for (speed, steer) in [(17., 0.22), (-3., 0.5)] {
        let (mut world, truck) = cruising_rig(speed, Load::Contract);
        let mut peak_angle = 0_f32;
        for tick in 0..135 {
            world.vehicles.get_mut("driver").unwrap().steer = steer * (tick as f32 / 30.).min(1.);
            world.step(SIMULATION_DT);
            peak_angle = peak_angle.max(world.trailer_angle(truck).abs());
            assert_eq!(
                world.trailers[&truck].sway.demand, 0.,
                "speed {speed}, tick {tick}"
            );
        }
        println!("Undisturbed {speed} m/s bend: {peak_angle:.2}° peak articulation");
        assert!(peak_angle > 2.);
        assert!((world.trailers[&truck].brake_heat.temperature_c() - 25.).abs() < 0.01);
    }
}

#[test]
fn loss_of_side_support_releases_the_sway_brakes() {
    for airborne in [false, true] {
        let (mut world, truck) = cruising_rig(19., Load::Contract);
        let deck = world.trailers[&truck].body;
        let tail = world.bodies[deck].position() * point![0., 0., -2.5];
        world.bodies[deck].apply_impulse_at_point(Vector::x() * 3500., tail, true);
        for _ in 0..8 {
            world.step(SIMULATION_DT);
            if world.trailers[&truck].sway_braking() {
                break;
            }
        }
        assert!(world.trailers[&truck].sway_braking());
        let before = world.trailers[&truck].brake_heat.temperature_c();

        // Sample the tire solver at a controlled pose before the hitch can
        // bring the lifted side back to the pavement.
        if airborne {
            let position = world.bodies[deck].translation() + Vector::y() * 4.;
            world.bodies[deck].set_translation(position, true);
        } else {
            let rotation = world.bodies[deck].rotation()
                * rapier3d::math::Rotation::from_axis_angle(&Vector::z_axis(), 0.22);
            world.bodies[deck].set_rotation(rotation, true);
        }
        world.apply_trailer_forces(SIMULATION_DT / 2.);
        let rig = &world.trailers[&truck];
        assert_eq!(rig.contacts, if airborne { 0 } else { 2 });
        assert!(!rig.sway_braking());
        if airborne {
            assert_eq!(rig.sway.demand, 0.);
        }
        assert!(rig.brake_heat.temperature_c() <= before);
    }
}
