//! Sierra recovery flatbed. Freight includes a covered car on the deck body.
//! Player transport secures the original car body to a bare deck. A trailer is indexed by the tractor body, never a player name,
//! so resuming the same truck cannot transfer or duplicate the load.
use crate::loose_surface::Surface;
use crate::vehicle_forces::terrain_suspension::Response as TerrainResponse;
use crate::physics::{PhysicsWorld, vehicle_collision_groups};
use rapier3d::prelude::*;

#[path = "friend_cargo.rs"]
mod friend_cargo;
#[cfg(test)]
#[path = "sway_tests.rs"]
mod sway_tests;
#[cfg(test)]
#[path = "flatbed_response_test.rs"]
mod flatbed_response_test;

#[path = "trailer_sway.rs"]
mod trailer_sway;
use trailer_sway::SwayControl;

const TRUCK_BALL: [f32; 3] = [0., -0.54, -3.14];
const COUPLER: [f32; 3] = [0., -0.10, 4.20];
const TIRES: [(f32, f32); 4] = [(-0.99, -0.95), (0.99, -0.95), (-0.99, 0.05), (0.99, 0.05)];
// At rest the deck center is 0.65 m above the road. The axle group
// carries about 88% of 1,770 kg. 95 mm sag gives ~40 kN/m per wheel.
const REACH: f32 = 0.745;
const SAG: f32 = 0.095;
const MAX_LOAD: f32 = 20_000.;
const SPRING: f32 = 40_000.;
const DAMPER: f32 = 5_800.;
// Distance from the truck origin to the ball, then the ball to the tandem center.
const RIG_TURN_ARM: f32 = -TRUCK_BALL[2] + COUPLER[2] - (TIRES[0].1 + TIRES[2].1) * 0.5;

pub(crate) struct Trailer {
    pub(crate) body: RigidBodyHandle,
    player_cargo: Option<RigidBodyHandle>,
    contacts: u8,
    terrain: [TerrainResponse; 4],
    parking_tires: [Option<crate::parking_tire::Anchor>; 4],
    #[cfg(test)]
    pub(crate) tire_vertical_impulse: Option<f32>,
    pub(crate) brake_heat: crate::brake_heat::BrakeHeat,
    pub(crate) service_assist: f32,
    sway: SwayControl,
    sway_braking: bool,
    #[cfg(test)]
    sway_disabled: bool,
}

#[cfg(test)]
pub(crate) fn shell_in_contact(body: &RigidBody, narrow_phase: &NarrowPhase) -> bool {
    body.colliders().iter().any(|c| narrow_phase.contact_pairs_with(*c).any(|p| p.has_any_active_contact))
}

impl Trailer {
    /// An automatic sway correction added service braking at a loaded tire.
    pub(crate) fn sway_braking(&self) -> bool {
        self.sway_braking
    }

    pub(crate) fn grounded(&self) -> bool {
        self.contacts == 4
    }
}

pub(crate) fn spawn_pose(truck: &RigidBody) -> Isometry<f32> {
    let offset = Vector::from(TRUCK_BALL) - Vector::from(COUPLER);
    truck.position() * Isometry::translation(offset.x, offset.y, offset.z)
}

fn support_ray(pose: &Isometry<f32>, x: f32, z: f32) -> Ray {
    Ray::new(pose * point![x, 0., z], pose.rotation * -Vector::y())
}

/// Tangential impulse per trailer wheel. Unpowered road tires keep their
/// own grip and rolling losses even when the truck has trail tires or lockers.
fn tire_impulse(surface: Surface, vx: f32, vz: f32, brake: f32, load: f32, dt: f32) -> (f32, f32, f32) {
    let tire = surface.tire_response(false);
    // Tandem wheels scrub in a turn. The service brakes and cornering
    // share a friction ellipse, with passive drag in either direction.
    let lateral = -vx * 6.0 / vz.abs().max(2.);
    let direction = (vz / 0.35).clamp(-1., 1.);
    let brake_demand = -brake * 0.72 * direction;
    let longitudinal = -0.014 * direction + brake_demand;
    let demand = (lateral * lateral + longitudinal * longitudinal).sqrt();
    let scaled = load * dt / (demand / 0.88).max(1.);
    (
        lateral * scaled * tire.lateral_grip,
        longitudinal * scaled * tire.drive_grip + tire.rolling_impulse(vz, load, dt),
        -brake_demand * scaled * tire.drive_grip * vz,
    )
}

struct WheelContact {
    collider: ColliderHandle,
    surface: Surface,
    point: Point<f32>,
    normal: Vector<f32>,
    velocity: Vector<f32>,
    right: Vector<f32>,
    along: Vector<f32>,
    load: f32,
}

impl PhysicsWorld {
    pub(crate) fn can_attach_trailer(&self, truck: RigidBodyHandle) -> bool {
        self.trailer_space_clear(truck, None)
    }

    fn trailer_space_clear(&self, truck: RigidBodyHandle, moving_cargo: Option<RigidBodyHandle>) -> bool {
        let Some(body) = self.bodies.get(truck) else {
            return false;
        };
        if self.trailers.contains_key(&truck)
            || body.linvel().norm() >= 0.5
            || body.angvel().norm() >= 0.5
            || (body.rotation() * Vector::y()).y < 0.94
        {
            return false;
        }
        let pose = spawn_pose(body);
        // Check the full load, drawbar and wheel space before adding anything.
        // Also reject disabled vehicles even if they do not collide with cars.
        self.query_pipeline
            .intersection_with_shape(
                &self.bodies,
                &self.colliders,
                &(pose * Isometry::translation(0., 0.54, 0.72)),
                &Cuboid::new(vector![1.24, 0.99, 3.48]),
                QueryFilter::default()
                    .exclude_sensors()
                    .exclude_rigid_body(truck)
                    .predicate(&|_, collider| moving_cargo.is_none() || collider.parent() != moving_cargo),
            )
            .is_none()
            && TIRES.iter().all(|&(x, z)| {
                let ray = support_ray(&pose, x, z);
                self.query_pipeline
                    .cast_ray_and_get_normal(
                        &self.bodies,
                        &self.colliders,
                        &ray,
                        REACH,
                        true,
                        QueryFilter::only_fixed().exclude_sensors(),
                    )
                    .is_some_and(|(_, hit)| hit.time_of_impact > 0.50 && hit.normal.y > 0.92)
            })
    }

    pub(crate) fn attach_trailer(&mut self, truck: RigidBodyHandle) -> Result<(), String> {
        // Two requests can arrive before the next simulation tick.
        self.bodies
            .propagate_modified_body_positions_to_colliders(&mut self.colliders);
        self.query_pipeline.update(&self.colliders);
        if !self.can_attach_trailer(truck) {
            return Err("Stop on level ground with 11 m clear behind the Sierra.".into());
        }
        self.spawn_trailer(truck, None);
        Ok(())
    }

    fn spawn_trailer(&mut self, truck: RigidBodyHandle, player_cargo: Option<RigidBodyHandle>) -> RigidBodyHandle {
        let pose = spawn_pose(&self.bodies[truck]);
        let handle = self.bodies.insert(
            RigidBodyBuilder::dynamic()
                .position(pose)
                .additional_solver_iterations(4)
                .ccd_enabled(true)
                .build(),
        );
        // The shell masses produce the actual combined center of gravity and
        // inertia. The load sits slightly forward of the tandem axle center.
        for (half, local, mass) in [
            ([1.18, 0.10, 2.70], [0., 0., 0.], 500.),
            ([0.10, 0.065, 0.75], [0., -0.10, 3.45], 20.),
            ([0.93, 0.425, 2.225], [0., 0.61, 0.16], 1080.),
            ([0.82, 0.29, 1.225], [0., 1.14, 0.], 170.),
        ].into_iter().take(if player_cargo.is_some() { 2 } else { 4 }) {
            let shape = ColliderBuilder::cuboid(half[0], half[1], half[2])
                .translation(Vector::from(local))
                .mass(mass)
                .collision_groups(vehicle_collision_groups(false))
                .build();
            self.colliders
                .insert_with_parent(shape, handle, &mut self.bodies);
        }
        let hitch = SphericalJointBuilder::new()
            .local_anchor1(Point::from(TRUCK_BALL))
            .local_anchor2(Point::from(COUPLER))
            .contacts_enabled(false)
            // Mechanical stops leave a little margin before a 65° jackknife.
            .limits(JointAxis::AngY, [-1.10, 1.10])
            .limits(JointAxis::AngX, [-0.60, 0.60])
            .limits(JointAxis::AngZ, [-0.62, 0.62]);
        self.joints.insert(truck, handle, hitch, true);
        self.trailers.insert(
            truck,
            Trailer {
                body: handle,
                player_cargo,
                contacts: 0,
                terrain: Default::default(),
                parking_tires: Default::default(),
                #[cfg(test)]
                tire_vertical_impulse: None,
                brake_heat: Default::default(),
                service_assist: 0.,
                sway: Default::default(),
                sway_braking: false,
                #[cfg(test)]
                sway_disabled: false,
            },
        );
        self.query_pipeline.update(&self.colliders);
        handle
    }

    pub(crate) fn detach_trailer(&mut self, truck: RigidBodyHandle) {
        let Some(trailer) = self.trailers.remove(&truck) else {
            return;
        };
        if let Some(owner) = trailer.player_cargo.and_then(|cargo| self.body_to_player.get(&cargo))
            .and_then(|owner| self.vehicles.get_mut(owner))
        {
            owner.carried_by = None;
        }
        // Removing the deck removes both joints. Its owner's independent car
        // body retains its pose and momentum even when a tractor is destroyed.
        self.bodies.remove(
            trailer.body,
            &mut self.island_manager,
            &mut self.colliders,
            &mut self.joints,
            &mut self.multibody_joints,
            true,
        );
        self.query_pipeline.update(&self.colliders);
    }

    pub(crate) fn trailer_body(&self, truck: RigidBodyHandle) -> Option<&RigidBody> {
        self.bodies.get(self.trailers.get(&truck)?.body)
    }

    pub(crate) fn trailer_grounded(&self, truck: RigidBodyHandle) -> bool {
        self.trailers.get(&truck).is_some_and(Trailer::grounded)
    }

    pub(crate) fn trailer_stopped(&self, truck: RigidBodyHandle) -> bool {
        self.trailer_grounded(truck)
            && self.trailer_body(truck).is_some_and(|body| {
                body.linvel().norm() < 0.35
                    && body.angvel().norm() < 0.20
                    && (body.rotation() * Vector::y()).y > 0.94
            })
    }

    pub(crate) fn trailer_angle(&self, truck: RigidBodyHandle) -> f32 {
        let Some(body) = self.trailer_body(truck) else {
            return 0.;
        };
        let dir = self.bodies[truck].rotation().inverse() * (body.rotation() * Vector::z());
        dir.x.atan2(dir.z).to_degrees()
    }

    pub(crate) fn apply_trailer_forces(&mut self, dt: f32) {
        for (&truck, trailer) in &mut self.trailers {
            trailer.contacts = 0;
            trailer.sway_braking = false;
            let previous_parking = std::mem::take(&mut trailer.parking_tires);
            let Some(vehicle) = self
                .body_to_player
                .get(&truck)
                .and_then(|id| self.vehicles.get(id))
            else {
                continue;
            };
            let tractor = &self.bodies[truck];
            let deck = &self.bodies[trailer.body];
            let forward = deck.rotation() * Vector::z();
            let up = deck.rotation() * Vector::y();
            let effectiveness = trailer.brake_heat.effectiveness();
            let pedal = vehicle.brake.max(trailer.service_assist) * effectiveness;
            // The truck has already advanced the cable on this substep.
            // Limit the momentary component to the driver's actual pull so
            // a drift pulse after release cannot lock the trailer wheels.
            let pull = vehicle.handbrake.min(vehicle.cockpit.drift.pressure);
            let cable = pull.max(vehicle.cockpit.parking_force());
            let mut service_work = 0.;
            let speed = deck.linvel().dot(&forward).abs();
            // A viscous coupler dissipates relative yaw at road speed without
            // pulling a slow or reversing trailer artificially straight.
            let rate = (deck.angvel() - tractor.angvel()).dot(&up);
            let damping = 240. + 2750. * ((speed - 4.) / 14.).clamp(0., 1.);
            let yaw_impulse = up * (-rate * damping).clamp(-3500., 3500.) * dt;
            let mut impulse = Vector::zeros();
            let mut torque = Vector::zeros();
            let mut forward_sum = 0.;
            let mut side_sum = 0.;
            let mut load_sum = 0.;
            let contacts: [_; TIRES.len()] = std::array::from_fn(|wheel| {
                let (x, z) = TIRES[wheel];
                let terrain = &mut trailer.terrain[wheel];
                let ray = support_ray(deck.position(), x, z);
                let Some((collider, hit)) = self.query_pipeline.cast_ray_and_get_normal(
                    &self.bodies,
                    &self.colliders,
                    &ray,
                    REACH,
                    true,
                    QueryFilter::exclude_dynamic().exclude_sensors(),
                ).filter(|(_, hit)| hit.normal.dot(&up) >= 0.6 && hit.time_of_impact > 0.) else {
                    terrain.airborne(dt);
                    return None;
                };
                let normal = hit.normal;
                let point = ray.point_at(hit.time_of_impact);
                let road_velocity = self.colliders[collider]
                    .parent()
                    .and_then(|h| self.bodies.get(h))
                    .map_or_else(Vector::zeros, |r| r.velocity_at_point(&point));
                let velocity = deck.velocity_at_point(&point) - road_velocity;
                // Each passive road tire follows its own surface. The same
                // filtered response as the truck preserves the deck's sag
                // and fades out at full extension and the spring load cap.
                let surface = Surface::from_collider_tag(self.colliders[collider].user_data);
                terrain.update(surface, false, false, dt);
                let speed = velocity.dot(&normal);
                let (stroke, damping) =
                    terrain.adjust(SAG, MAX_LOAD / SPRING, REACH - hit.time_of_impact, speed);
                let load = (SPRING * stroke - DAMPER * damping * speed).clamp(0., MAX_LOAD);
                if load <= 0. {
                    return None;
                }
                let right = normal.cross(&forward).normalize();
                let along = right.cross(&normal);
                forward_sum += load * velocity.dot(&along);
                side_sum += load * velocity.dot(&right);
                load_sum += load;
                trailer.contacts += 1;
                Some(WheelContact { collider, surface, point, normal, velocity, right, along, load })
            });
            if trailer.contacts >= 2 {
                let travel_speed = forward_sum / load_sum;
                let dir = tractor.rotation().inverse() * forward;
                // The trailer normally points inside the cab's previous path
                // in a bend. Account for that articulation during recovery.
                let cab_rate = tractor.angvel().dot(&up);
                let turn_lag = (RIG_TURN_ARM * cab_rate).atan2(travel_speed.max(1.));
                let angle_error = dir.x.atan2(dir.z) + turn_lag;
                trailer.sway.update(travel_speed, side_sum / load_sum, rate, angle_error, dt);
            } else {
                trailer.sway = SwayControl::default();
            }
            #[cfg(test)]
            if trailer.sway_disabled {
                trailer.sway = SwayControl::default();
            }
            for (wheel, contact) in contacts.into_iter().enumerate() {
                let Some(WheelContact { collider, surface, point: p, normal: n, velocity, right, along, load }) = contact else {
                    continue;
                };
                let vz = velocity.dot(&along);
                let vx = velocity.dot(&right);
                let sway = trailer.sway.wheel_demand(TIRES[wheel].0) * effectiveness;
                // Intervention only adds brake authority. A stronger cable or
                // service request retains both its existing force and heat share.
                let correcting = vz > 0. && sway > pedal.max(cable);
                let service = if correcting { sway } else { pedal };
                let brake = service.max(cable).clamp(0., 1.);
                // The driver, sway controller and grade assist share the same
                // electric actuator. Only the electric share heats the brakes.
                let service_share = if brake > 0. { service / (service + cable) } else { 0. };
                let (side, drive, brake_work) = tire_impulse(surface, vx, vz, brake, load, dt);
                service_work += brake_work * service_share;
                trailer.sway_braking |= correcting && brake_work > 0.;
                let mut tangent = right * side + along * drive;
                // Transmission P also requests a full cable. Each anchor
                // independently checks rolling speed, normal load and grip.
                if cable >= 1. {
                    let tire = surface.tire_response(false);
                    let limits = [load * 0.72 * tire.drive_grip, load * 0.88 * tire.lateral_grip];
                    if let Some((anchor, j)) = crate::parking_tire::Anchor::impulse(
                        previous_parking[wheel], collider, self.colliders[collider].position(),
                        p, velocity, [along, right], load, limits, dt,
                    ) {
                        trailer.parking_tires[wheel] = Some(anchor);
                        tangent = j;
                    }
                }
                let j = n * (load * dt) + tangent;
                impulse += j;
                // Sum moments about the actual COM at the ground contact,
                // including braking pitch and lateral load transfer.
                torque += (p - deck.center_of_mass()).cross(&j);
            }
            trailer.brake_heat.advance(crate::brake_heat::BrakeSet::Flatbed, service_work, speed, dt);
            #[cfg(test)]
            if let Some(vertical) = &mut trailer.tire_vertical_impulse {
                // Accumulate both suspension substeps. Shell contact supplies
                // a separate impulse and invalidates this tire-only balance.
                if shell_in_contact(deck, &self.narrow_phase) {
                    trailer.tire_vertical_impulse = None;
                } else {
                    *vertical += impulse.y;
                }
            }
            self.bodies[trailer.body].apply_impulse(impulse, true);
            self.bodies[trailer.body].apply_torque_impulse(torque + yaw_impulse, true);
            self.bodies[truck].apply_torque_impulse(-yaw_impulse, true);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::SIMULATION_DT;

    #[test]
    fn trailer_tires_lose_cornering_and_braking_grip_on_loose_ground() {
        let sample =
            |s, forward, brake| tire_impulse(s, 1., forward, brake, 3800., SIMULATION_DT / 2.);
        let firm = sample(Surface::Firm, 8., 1.);
        for surface in [Surface::Mud, Surface::Sand, Surface::Dirt, Surface::Grass] {
            let loose = sample(surface, 8., 1.);
            let reverse = sample(surface, -8., 1.);
            assert!(loose.0 < 0. && loose.0.abs() < firm.0.abs());
            assert!(loose.1 < 0. && loose.1.abs() < firm.1.abs());
            assert_eq!(reverse.1, -loose.1);
            assert!(sample(surface, 8., 0.).1 < sample(Surface::Firm, 8., 0.).1);
            assert_eq!(sample(surface, 0., 1.).1, 0.);
            assert_eq!(loose.2, reverse.2);
            assert!(loose.2 > 0. && loose.2 < firm.2);
            assert_eq!(sample(surface, 8., 0.).2, 0.);
            assert_eq!(sample(surface, 0., 1.).2, 0.);
        }
    }

    pub(super) fn step(w: &mut PhysicsWorld, ticks: usize) {
        for _ in 0..ticks {
            w.step(SIMULATION_DT);
        }
    }

    pub(super) fn flat_road() -> (PhysicsWorld, RigidBodyHandle) {
        flat_road_for("sierra")
    }

    fn flat_road_for(vehicle_id: &str) -> (PhysicsWorld, RigidBodyHandle) {
        let mut w = PhysicsWorld::new();
        w.select_map("road_precision").unwrap();
        let h = w
            .spawn_vehicle_for_player("driver".into(), [0.; 3], vehicle_id, "red")
            .unwrap();
        w.colliders.insert(
            ColliderBuilder::cuboid(50., 0.5, 90.)
                .translation(vector![0., 24.5, 0.])
                .collision_groups(vehicle_collision_groups(false))
                .build(),
        );
        step(&mut w, 1);
        let truck = w.vehicles.get_mut("driver").unwrap();
        truck.powertrain.engine_requested = true;
        truck.brake = 1.;
        w.bodies[h].set_position(
            Isometry::translation(0., truck.config.nominal_chassis_y(25.), 0.),
            true,
        );
        w.bodies[h].set_linvel(Vector::zeros(), true);
        w.bodies[h].set_angvel(Vector::zeros(), true);
        step(&mut w, 90);
        (w, h)
    }

    pub(super) fn friend_rig() -> (PhysicsWorld, RigidBodyHandle, RigidBodyHandle) {
        let (mut world, truck) = flat_road();
        let cargo = world.spawn_vehicle_for_player("owner".into(), [0.;3], "frs", "blue").unwrap();
        let car = world.vehicles.get_mut("owner").unwrap();
        car.brake = 1.;
        car.powertrain.engine_requested = false;
        world.bodies[cargo].set_position(Isometry::translation(4., car.config.nominal_chassis_y(25.), -7.4), true);
        step(&mut world, 90);
        (world, truck, cargo)
    }

    #[test]
    fn friend_flatbed_carries_the_existing_mass_and_releases_the_same_car_on_clear_ground() {
        let (mut w, truck, cargo) = friend_rig();
        let counts = (w.bodies.len(), w.colliders.len(), w.joints.len());
        let fuel = w.vehicles["owner"].powertrain.fuel_liters;
        let original_mass = w.bodies[cargo].mass();
        let original = *w.bodies[cargo].position();
        assert!(w.attach_friend_vehicle(truck, cargo, &[[0.,25.,-7.4]]).is_err());
        assert_eq!(w.bodies[cargo].position(), &original);
        assert_eq!((w.bodies.len(), w.colliders.len(), w.joints.len()), counts);
        w.attach_friend_vehicle(truck, cargo, &[]).unwrap();
        let deck = w.trailers[&truck].body;
        assert_eq!(w.bodies.len(), counts.0 + 1);
        assert_eq!(w.joints.len(), counts.2 + 2);
        assert!(w.attach_friend_vehicle(truck, cargo, &[]).is_err());
        assert!(w.recover_vehicle_for_player("owner").is_err());
        assert!(w.change_vehicle_for_player("driver", "frs").is_err());

        // Reconnect to a new entity id without creating a second cargo body.
        assert!(w.reassign_player("owner", "returning"));
        assert_eq!(w.friend_carrier(cargo), Some(truck));
        step(&mut w, 90);
        assert!((w.bodies[deck].mass() - 520.).abs() < 0.5);
        assert_eq!(w.bodies[cargo].mass(), original_mass);
        let config = w.vehicles["returning"].config;
        let mount = Isometry::translation(0., config.nominal_chassis_y(0.10), 0.);
        let from = *w.bodies[cargo].translation();
        let driver = w.vehicles.get_mut("driver").unwrap();
        driver.brake = 0.;
        driver.throttle = 0.5;
        driver.steer = 0.15;
        for h in [truck, deck, cargo] { w.bodies[h].set_linvel(Vector::z()*4., true); }
        assert!(w.release_friend_vehicle(truck, &[]).is_err());
        for _ in 0..120 {
            step(&mut w, 1);
            let relative = w.bodies[deck].position().inverse() * w.bodies[cargo].position();
            assert!((relative.translation.vector - mount.translation.vector).norm() < 0.04);
            assert!(relative.rotation.angle() < 0.02);
            assert!(w.wheels[&cargo].iter().all(|wheel| wheel.wheel_speed == 0. && wheel.tire_contact.is_none()));
        }
        assert!((w.bodies[cargo].translation() - from).norm() > 4.);
        let driver = w.vehicles.get_mut("driver").unwrap();
        driver.throttle = 0.;
        driver.steer = 0.;
        driver.brake = 1.;
        driver.cockpit.enabled = true;
        driver.cockpit.gear = 8;
        for _ in 0..600 { step(&mut w, 1); if w.trailer_stopped(truck) && w.bodies[truck].linvel().norm() < 0.1 { break; } }
        let target = w.friend_unload_pose(truck, &[]).unwrap();
        let p = target.translation.vector;
        assert!(w.place_friend_vehicle_at(truck, target, &[[p.x,25.,p.z]]).is_err());
        assert_eq!(w.friend_cargo(truck), Some(cargo));
        w.release_friend_vehicle(truck, &[]).unwrap();
        assert_eq!((w.bodies.len(), w.colliders.len(), w.joints.len()), counts);
        assert_eq!(w.vehicles["returning"].body, cargo);
        assert_eq!(w.vehicles["returning"].powertrain.fuel_liters, fuel);
        assert_eq!(w.friend_carrier(cargo), None);
        assert_eq!(*w.bodies[cargo].position(), target);
        step(&mut w, 40);
        assert!(w.wheels[&cargo].iter().all(|wheel| wheel.grounded));
    }

    #[test]
    fn friend_flatbed_forced_departure_only_removes_the_departing_vehicle() {
        for cargo_leaves in [true, false] {
            let (mut w, truck, cargo) = friend_rig();
            w.attach_friend_vehicle(truck, cargo, &[]).unwrap();
            let deck = w.trailers[&truck].body;
            let surviving = if cargo_leaves { truck } else { cargo };
            let original = *w.bodies[surviving].position();
            w.despawn_vehicle_for_player(if cargo_leaves { "owner" } else { "driver" });
            assert!(!w.bodies.contains(deck));
            assert!(w.trailers.is_empty());
            assert_eq!(*w.bodies[surviving].position(), original);
            assert_eq!(w.friend_carrier(surviving), None);
        }
    }

    #[test]
    fn loaded_rig_heats_only_its_service_brakes_in_either_direction() {
        for (speed, pedal, cable) in [
            (0., 1., 0.), (12., 0., 0.), (12., 0., 1.),
            (12., 0.6, 0.), (-12., 0.6, 0.), (12., 0.6, 0.8),
        ] {
            let (mut world, tractor) = flat_road();
            world.attach_trailer(tractor).unwrap();
            step(&mut world, 60);
            let deck = world.trailers[&tractor].body;
            let driver = world.vehicles.get_mut("driver").unwrap();
            driver.cockpit.enabled = true;
            driver.cockpit.automatic = false;
            driver.cockpit.gear = 0;
            driver.brake = pedal;
            driver.handbrake = cable;
            for handle in [tractor, deck] {
                world.bodies[handle].set_linvel(Vector::z() * speed, true);
            }
            step(&mut world, 20);
            let truck_c = world.vehicles["driver"].brake_heat.temperature_c();
            let deck_c = world.trailers[&tractor].brake_heat.temperature_c();
            if speed != 0. && pedal > 0. {
                assert!(truck_c > 25.5 && deck_c > 25.5, "{speed}: {truck_c}, {deck_c}");
            } else {
                assert!((truck_c - 25.).abs() < 0.01 && (deck_c - 25.).abs() < 0.01,
                    "speed {speed}, pedal {pedal}, cable {cable}: {truck_c}, {deck_c}");
            }
        }
    }

    #[test]
    fn full_pedal_or_cable_retains_its_force_and_heat_during_a_swing() {
        let run = |pedal, cable, disabled| {
            let (mut world, truck) = flat_road();
            world.attach_trailer(truck).unwrap();
            // This case compares sway intervention against an already full
            // actuator. Finish winding up the cable before the tail strike.
            world.vehicles.get_mut("driver").unwrap().handbrake = cable;
            step(&mut world, 60);
            let deck = world.trailers[&truck].body;
            world.trailers.get_mut(&truck).unwrap().sway_disabled = disabled;
            world.vehicles.get_mut("driver").unwrap().brake = pedal;
            for body in [truck, deck] {
                world.bodies[body].set_linvel(Vector::z() * 18., true);
            }
            let tail = world.bodies[deck].position() * point![0., 0., -2.5];
            world.bodies[deck].apply_impulse_at_point(Vector::x() * 3500., tail, true);
            let mut detected = false;
            for _ in 0..30 {
                step(&mut world, 1);
                detected |= world.trailers[&truck].sway.demand.abs() > 0.1;
                assert!(!world.trailers[&truck].sway_braking());
            }
            assert_ne!(detected, disabled);
            (*world.bodies[deck].translation(), world.trailers[&truck].brake_heat.temperature_c())
        };
        for (pedal, cable) in [(1., 0.), (0., 1.)] {
            let (passive_position, passive_c) = run(pedal, cable, true);
            let (active_position, active_c) = run(pedal, cable, false);
            assert!((passive_position - active_position).norm() < 0.005);
            assert!((passive_c - active_c).abs() < 0.005);
            if pedal == 0. {
                assert!((active_c - 25.).abs() < 0.01);
            } else {
                assert!(active_c > 26.);
            }
        }
    }

    #[test]
    fn ordinary_road_car_keeps_its_cold_braking_response() {
        let stop = |inject_heat| {
            let (mut world, handle) = flat_road_for("frs");
            let driver = world.vehicles.get_mut("driver").unwrap();
            if inject_heat {
                driver.brake_heat.advance(crate::brake_heat::BrakeSet::Pickup, 10_000_000., 0., 0.01);
            }
            let start = driver.brake_heat.temperature_c();
            world.bodies[handle].set_linvel(Vector::z() * 14., true);
            step(&mut world, 30);
            assert_eq!(world.vehicles["driver"].brake_heat.temperature_c(), start);
            world.bodies[handle].linvel().z
        };
        let cold = stop(false);
        assert!(cold < 13. && (cold - stop(true)).abs() < 0.01);
    }

    pub(super) fn hitch_error(w: &PhysicsWorld, h: RigidBodyHandle) -> f32 {
        let ball = w.bodies[h].position() * Point::from(TRUCK_BALL);
        let socket = w.trailer_body(h).unwrap().position() * Point::from(COUPLER);
        (ball - socket).norm()
    }

    #[test]
    fn flatbed_checks_the_space_and_transfers_load_through_a_removable_joint() {
        let (mut w, h) = flat_road();
        let rear = |w: &PhysicsWorld| {
            w.wheels[&h][2..]
                .iter()
                .map(|wheel| wheel.normal_force)
                .sum::<f32>()
        };
        let before = rear(&w);
        let block = w.colliders.insert(
            ColliderBuilder::cuboid(0.4, 1., 0.4)
                .translation(vector![0., 26., -8.])
                .build(),
        );
        assert!(w.attach_trailer(h).is_err());
        assert!(w.trailers.is_empty());
        w.colliders
            .remove(block, &mut w.island_manager, &mut w.bodies, true);
        let counts = (w.bodies.len(), w.colliders.len(), w.joints.len());
        w.attach_trailer(h).unwrap();
        assert!(w.attach_trailer(h).is_err());
        step(&mut w, 120);
        let deck = w.trailer_body(h).unwrap();
        let extra = rear(&w) - before;
        let tongue =
            w.wheels[&h].iter().map(|t| t.normal_force).sum::<f32>() - w.bodies[h].mass() * 9.81;
        println!(
            "loaded flatbed: tongue={tongue:.1} N, extra rear support={extra:.1} N, deck={:.3} m, ball error={:.4} m",
            deck.translation().y - 25.,
            hitch_error(&w, h)
        );
        assert!((deck.mass() - 1770.).abs() < 0.5 && (w.bodies[h].mass() - 2650.).abs() < 0.5);
        assert!(w.trailer_stopped(h) && hitch_error(&w, h) < 0.025);
        assert!((1100.0..3200.0).contains(&tongue) && extra > tongue);
        assert!((deck.translation().y - 25.65).abs() < 0.05);
        w.detach_trailer(h);
        w.detach_trailer(h);
        assert_eq!((w.bodies.len(), w.colliders.len(), w.joints.len()), counts);
        assert!(w.trailer_body(h).is_none());
        step(&mut w, 90);
        assert!((rear(&w) - before).abs() < 200.);
    }

    #[test]
    fn flatbed_backs_through_a_turn_without_welding_to_the_truck() {
        let (mut w, h) = flat_road();
        w.attach_trailer(h).unwrap();
        step(&mut w, 60);
        let deck = w.trailers[&h].body;
        let start = w.bodies[deck].translation().z;
        let car = w.vehicles.get_mut("driver").unwrap();
        car.brake = 0.;
        car.steer = 0.5;
        car.throttle = -0.45;
        for body in [h, deck] {
            w.bodies[body].set_linvel(-Vector::z() * 3., true);
        }
        let mut peak = 0_f32;
        for _ in 0..105 {
            step(&mut w, 1);
            peak = peak.max(w.trailer_angle(h).abs());
            assert!(hitch_error(&w, h) < 0.06);
        }
        let distance = start - w.bodies[deck].translation().z;
        println!("reverse: deck={distance:.2} m, peak articulation={peak:.2} deg");
        assert!(distance > 2. && (3.0..65.0).contains(&peak));
        assert!(w.trailer_grounded(h));
    }

    #[test]
    fn flatbed_brakes_share_the_stop_and_damp_a_sway_disturbance() {
        let (mut w, h) = flat_road();
        w.attach_trailer(h).unwrap();
        step(&mut w, 60);
        let deck = w.trailers[&h].body;
        for body in [h, deck] {
            w.bodies[body].set_linvel(Vector::z() * 14., true);
        }
        // Apply each brake setting to the same starting velocity. Isolate the
        // electric brake impulse before the hitch distributes it to the truck.
        let start = *w.bodies[deck].linvel();
        w.vehicles.get_mut("driver").unwrap().brake = 0.;
        w.apply_trailer_forces(SIMULATION_DT / 2.);
        let coast = w.bodies[deck].linvel().z;
        w.bodies[deck].set_linvel(start, true);
        w.bodies[deck].set_angvel(Vector::zeros(), true);
        w.vehicles.get_mut("driver").unwrap().brake = 1.;
        w.apply_trailer_forces(SIMULATION_DT / 2.);
        let braked = w.bodies[deck].linvel().z;
        assert!(coast - braked > 0.03 && braked > 13.9);
        let tail = w.bodies[deck].position() * point![0., 0., -2.5];
        w.bodies[deck].apply_impulse_at_point(Vector::x() * 1500., tail, true);
        let mut peak = 0_f32;
        for _ in 0..240 {
            step(&mut w, 1);
            peak = peak.max(w.trailer_angle(h).abs());
        }
        println!(
            "14 m/s braking: stopped at z={:.2} m, peak articulation={peak:.2} deg, residual yaw rate={:.3} rad/s",
            w.bodies[h].translation().z,
            w.bodies[deck].angvel().y
        );
        assert!(peak > 0.2 && peak < 30.);
        assert!(w.trailer_stopped(h) && hitch_error(&w, h) < 0.025);
        assert!((8.0..35.0).contains(&w.bodies[h].translation().z));
    }
}

/// Long-form replay for clearance and driving review. Run with --ignored
/// --nocapture. Only throttle, brake and steering change after coupling.
#[cfg(test)]
#[test]
#[ignore = "full Harbor yard drive, 60 Hz"]
fn flatbed_drives_from_load_through_the_harbor_gate() {
    use crate::physics::SIMULATION_DT;
    let mut w = PhysicsWorld::new();
    w.select_map("harbor_loop").unwrap();
    let h = w
        .spawn_vehicle_for_player("driver".into(), [0.; 3], "sierra", "red")
        .unwrap();
    let [x, y, z] = crate::tow_yard::PICKUP;
    let height = w.vehicles["driver"].config.nominal_chassis_y(y);
    w.relocate_vehicle("driver", Isometry::translation(x, height, z));
    let truck = w.vehicles.get_mut("driver").unwrap();
    truck.powertrain.engine_requested = true;
    truck.brake = 1.;
    for _ in 0..75 {
        w.step(SIMULATION_DT);
    }
    w.attach_trailer(h).unwrap();
    let mut peak = 0_f32;
    let mut clearance = 8_f32;
    let mut passed = false;
    for tick in 0..900 {
        let b = &w.bodies[h];
        let p = b.translation();
        let f = b.rotation() * Vector::z();
        let yaw = f.x.atan2(f.z);
        let speed = b.linvel().dot(&f);
        let trailer = w.trailer_body(h).unwrap();
        let hitch = w.trailer_angle(h);
        if tick % 3 == 0 {
            let rot = b.rotation();
            let m = (rot.inverse() * trailer.rotation()).to_rotation_matrix();
            println!(
                "RIG {}",
                serde_json::json!([
                    tick,
                    p.x,
                    p.y,
                    p.z,
                    rot.i,
                    rot.j,
                    rot.k,
                    rot.w,
                    hitch,
                    (-m[(1, 2)]).clamp(-1., 1.).asin().to_degrees(),
                    m[(1, 0)].atan2(m[(1, 1)]).to_degrees(),
                    speed
                ])
            );
        }
        for shape in [b, trailer] {
            for corner in [-1.18, 1.18] {
                for end in [-2.7, 2.7] {
                    let c = shape.position() * point![corner, 0., end];
                    if (c.z + 283.).abs() < 0.5 {
                        clearance = clearance.min(8. - (c.x + 308.).abs());
                    }
                }
            }
        }
        peak = peak.max(hitch.abs());
        if trailer.translation().z > -279. {
            passed = true;
            break;
        }
        let lead = 5.0;
        let t = ((p.z + lead - z) / 27.).clamp(0., 1.);
        let target = x - 16. * t * t * (3. - 2. * t);
        let turn = (yaw - (target - p.x).atan2(lead)) * 1.6;
        let truck = w.vehicles.get_mut("driver").unwrap();
        truck.steer = if tick < 24 { 0. } else { turn.clamp(-1., 1.) };
        truck.throttle = if tick < 24 {
            0.
        } else {
            ((5.1 - speed) * 0.38).clamp(0., 0.8)
        };
        truck.brake = if tick < 24 {
            1.
        } else {
            ((speed - 5.5) * 0.4).clamp(0., 1.)
        };
        w.step(SIMULATION_DT);
    }
    println!(
        "Gate drive: max articulation {peak:.2} deg, sampled corner clearance {clearance:.2} m"
    );
    assert!(passed && clearance > 0.5 && peak < 55.);
}
