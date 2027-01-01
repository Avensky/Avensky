//! A passive variable damper at the fifth wheel. It cannot steer a parked
//! trailer, add tire grip or consume the driver's service brake budget.
use super::PhysicsWorld;
use rapier3d::prelude::*;

fn ramp(x: f32, start: f32, end: f32) -> f32 {
    let t = ((x - start) / (end - start)).clamp(0., 1.);
    t * t * (3. - 2. * t)
}

// Metres per second in the tractor and bogie frames, radians and radians/s
// at the hitch. Return an incremental damping coefficient in N m s/rad.
fn adjustment(
    forward: f32,
    slide: f32,
    yaw: f32,
    rate: f32,
    brake: f32,
    pull: f32,
    base: f32,
) -> f32 {
    // The tail must slide against the yaw rate. A steady turn or steering
    // transient without lateral slip needs only the normal swivel damping.
    let sway = ramp(forward, 8. - brake * 2., 12.)
        * ramp(rate.abs(), 0.14 - brake * 0.05, 0.5)
        * ramp(-slide * rate.signum(), 0.4 - brake * 0.1, 1.5);

    // Progressive resistance to further folding before the 65 degree stop.
    // Allow ordinary docking in reverse. Cut in earlier under braking at speed.
    let early = ramp(forward, 3., 10.) * (9. + 13. * brake);
    let angle = yaw.abs().to_degrees();
    let folding = if yaw * rate > 0. {
        ramp(angle, 51. - early, 63. - early)
    } else {
        0.
    };

    // Pulling forward unlocks the return stroke while the rig unwinds. There
    // is no centering torque. Traction at the wheels must do the actual work.
    let release = if yaw * rate < 0. {
        ramp(forward, 0.2, 1.8) * ramp(pull, 0., 0.25) * ramp(angle, 36., 55.) * (1. - brake)
    } else {
        0.
    };
    (sway * 48_000.).max(folding * 72_000.) * (1. - release) - release * base * 0.85
}

pub(super) fn impulse(
    world: &PhysicsWorld,
    truck: RigidBodyHandle,
    deck: RigidBodyHandle,
    dt: f32,
) -> Vector<f32> {
    let cab = &world.bodies[truck];
    let van = &world.bodies[deck];
    let up = cab.rotation() * Vector::y();
    let relative = van.angvel() - cab.angvel();
    let rate = relative.dot(&up);
    let base = 1200. + cab.linvel().norm().min(28.) * 235.;
    let passive = (relative - up * rate) * 8500. + up * (base * rate);

    let Some(driver) = world
        .body_to_player
        .get(&truck)
        .and_then(|id| world.vehicles.get(id))
    else {
        return passive * dt;
    };
    let Some(wheels) = world.wheels.get(&truck) else {
        return passive * dt;
    };
    let mut cab_load = 0.;
    let mut van_load = 0.;
    let mut slide = 0.;
    let right = van.rotation() * Vector::x();
    // Weight the bogie's lateral speed by the current substep's actual loads.
    // A hanging wheel on a shoulder cannot trigger a correction.
    for (i, wheel) in wheels.iter().enumerate() {
        if !wheel.grounded || wheel.normal_force < 50. {
            continue;
        }
        if driver.config.trailer_mount(i) {
            let road = wheel.offset
                - Vector::y() * (wheel.full_droop_length() - wheel.compression + wheel.radius);
            slide +=
                wheel.normal_force * van.velocity_at_point(&(van.position() * road)).dot(&right);
            van_load += wheel.normal_force;
        } else {
            cab_load += wheel.normal_force;
        }
    }
    let support = ramp(van_load.min(cab_load), 1000., 16_000.);
    if support == 0. {
        return passive * dt;
    }
    let nose = cab.rotation().inverse() * van.rotation() * Vector::z();
    let forward = cab.linvel().dot(&(cab.rotation() * Vector::z()));
    let brake = driver.brake.max(driver.handbrake).clamp(0., 1.);
    let change = adjustment(
        forward,
        slide / van_load,
        nose.x.atan2(nose.z),
        rate,
        brake,
        driver.throttle,
        base,
    );
    let torque = (change * rate).clamp(-56_000., 56_000.) * support;
    (passive + up * torque) * dt
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semi_sway_needs_loaded_side_slip_opposite_swivel() {
        for sign in [-1., 1.] {
            let correction = |speed: f32, side: f32, rate: f32| {
                adjustment(speed, side * sign, 0.1 * sign, rate * sign, 0., 0., 5000.)
            };
            assert!(correction(17., -1.7, 0.55) > 40_000.);
            assert_eq!(correction(17., 1.7, 0.55), 0.);
            assert_eq!(correction(17., -0.1, 0.55), 0.);
            assert_eq!(correction(17., -1.7, 0.03), 0.);
            assert_eq!(correction(5., -1.7, 0.55), 0.);
            assert_eq!(correction(-12., -1.7, 0.55), 0.);
        }
    }

    #[test]
    fn semi_jackknife_resistance_yields_to_driver_pull_out() {
        for sign in [-1., 1.] {
            let change = |speed, degrees: f32, rate, brake, throttle| {
                adjustment(
                    speed,
                    0.,
                    degrees.to_radians() * sign,
                    rate * sign,
                    brake,
                    throttle,
                    4000.,
                )
            };
            assert_eq!(change(-4., 45., 0.4, 0., 0.), 0.);
            assert_eq!(change(16., 38., 0.4, 0., 0.), 0.);
            assert!(change(16., 38., 0.4, 1., 0.) > 0.);
            assert!(change(-4., 62., 0.4, 0., 0.) > 65_000.);
            assert_eq!(change(0., 62., 0., 0., 1.), 0.);
            assert_eq!(change(-4., 62., -0.2, 0., 1.), 0.);
            assert_eq!(change(3., 62., -0.2, 0., 0.), 0.);
            let recovery = 4000. + change(3., 62., -0.2, 0., 0.5);
            assert!(recovery > 0. && recovery < 1000.);
        }
    }

    #[test]
    fn semi_recovers_from_near_jackknife_when_pulled_forward() {
        for (id, sign) in [
            ("stage-heavy-truck-01", 1.),
            ("stage-semi-truck-white-trailer", -1.),
        ] {
            let mut w = crate::support::tests::blank_world();
            let c = crate::vehicle_setup::staging_fleet_config(id).unwrap();
            let h = w
                .spawn_vehicle_with_config("driver".into(), id, "red", c)
                .unwrap();
            let d = w.semis[&h];
            let pin = c.kingpin().unwrap();
            w.colliders.insert(
                ColliderBuilder::cuboid(60., 0.25, 60.)
                    .translation(vector![0., 29.75, 0.])
                    .user_data(crate::weather::pavement::PAVEMENT_TAG)
                    .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2))
                    .build(),
            );
            let cab = Isometry::translation(0., c.nominal_chassis_y(30.), 0.);
            let turn = Rotation::from_axis_angle(&Vector::y_axis(), sign * 62_f32.to_radians());
            let deck = Isometry::from_parts((cab * pin - turn * pin).into(), turn);
            w.bodies[h].set_position(cab, true);
            w.bodies[d].set_position(deck, true);
            let yaw = |w: &PhysicsWorld| {
                let nose = w.bodies[h].rotation().inverse() * w.bodies[d].rotation() * Vector::z();
                nose.x.atan2(nose.z).abs().to_degrees()
            };
            w.vehicles.get_mut("driver").unwrap().brake = 1.;
            for _ in 0..90 {
                w.step(crate::physics::SIMULATION_DT);
            }
            assert!(yaw(&w) > 58., "{id} shouldn't straighten at rest");
            let v = w.vehicles.get_mut("driver").unwrap();
            v.powertrain.engine_requested = true;
            v.brake = 0.;
            v.handbrake = 0.;
            v.throttle = 0.55;
            for body in [h, d] {
                w.bodies[body].set_linvel(Vector::z() * 3., true);
            }
            for _ in 0..120 {
                w.step(crate::physics::SIMULATION_DT);
                let gap = w.bodies[h].position() * pin - w.bodies[d].position() * pin;
                assert!(gap.norm() < 0.04, "{id}");
            }
            assert!(yaw(&w) < 50., "{id} pull-out yaw {}", yaw(&w));
        }
    }

    #[test]
    fn semi_damper_opposes_swing_without_push_or_airborne_assist() {
        for id in ["stage-heavy-truck-01", "stage-semi-truck-white-trailer"] {
            let mut w = crate::support::tests::blank_world();
            let c = crate::vehicle_setup::staging_fleet_config(id).unwrap();
            let h = w
                .spawn_vehicle_with_config("driver".into(), id, "red", c)
                .unwrap();
            let d = w.semis[&h];
            let pose = Isometry::translation(0., 30., 0.);
            w.bodies[h].set_position(pose, true);
            w.align_semi(h, pose);
            let rate = 0.8;
            for body in [h, d] {
                w.bodies[body].set_linvel(Vector::z() * 16., true);
            }
            w.bodies[d].set_linvel(vector![-2., 0., 16.], true);
            w.bodies[d].set_angvel(Vector::y() * rate, true);
            let dt = 1. / 120.;
            let before = [*w.bodies[h].linvel(), *w.bodies[d].linvel()];
            for (i, wheel) in w.wheels.get_mut(&h).unwrap().iter_mut().enumerate() {
                wheel.grounded = !c.trailer_mount(i);
                wheel.normal_force = 9000.;
            }
            let passive = impulse(&w, h, d, dt);
            assert!((passive.y - rate * (1200. + 16. * 235.) * dt).abs() < 0.01);
            for wheel in w.wheels.get_mut(&h).unwrap() {
                wheel.grounded = true;
            }
            let active = impulse(&w, h, d, dt);
            assert!(active.y > passive.y * 5., "{id}");
            w.damp_hitches(dt);
            assert_eq!(before, [*w.bodies[h].linvel(), *w.bodies[d].linvel()]);
            assert!(w.bodies[h].angvel().y > 0.);
            assert!(w.bodies[d].angvel().y < rate);
            assert!(w.bodies[d].angvel().y > w.bodies[h].angvel().y);
        }
    }
}
