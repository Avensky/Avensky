//! Assisted flight for the staging fleet and World Builder prototypes.
//! Aircraft share the server's contact world and the existing controls packet.
use rapier3d::prelude::*;

use crate::physics::{vehicle_collision_groups, PhysicsWorld};
use crate::vehicle_state::{MotionClass, Vehicle, VehicleConfig, VehicleStateFlags};

impl PhysicsWorld {
    pub(crate) fn flight_spawn_pose(
        &self,
        config: VehicleConfig,
        exclude: Option<RigidBodyHandle>,
        runway_id: Option<&str>,
    ) -> Result<(f32, f32, f32, f32), String> {
        let map = self.active_map_definition().ok_or("No map selected")?;
        let layout = map
            .authored_layout
            .as_ref()
            .filter(|layout| !layout.repeat)
            .ok_or(
                "Use the Harbor Flight & Marina draft or add an aircraft launch area to your map.",
            )?;
        let [gx, gz] = map.authored_anchor();
        let [hx, hy, hz] = config.chassis_half_extents;
        let shape = SharedShape::cuboid(hx, hy, hz);
        let transport = if config.motion != MotionClass::Plane {
            ["harbor-helipad", "runway"].as_slice()
        } else {
            ["runway"].as_slice()
        };
        for kind in transport {
            for pad in layout
                .objects
                .iter()
                .filter(|o| o.solid && o.piece == *kind && runway_id.is_none_or(|id| o.piece == "runway" && o.id == id))
            {
                let yaw = pad.yaw.to_radians();
                let (sin, cos) = yaw.sin_cos();
                let runway = config.motion == MotionClass::Plane;
                if pad.size[0] < 2.0 * hx + 2.0
                    || pad.size[2] < if runway { 170.0 } else { 2.0 * hz + 4.0 }
                {
                    continue;
                }
                let offset = if runway {
                    pad.size[2] * 0.5 - hz - 8.0
                } else {
                    0.0
                };
                let x = pad.position[0] + gx as f32 * map.cell[0] - sin * offset;
                let z = pad.position[2] + gz as f32 * map.cell[1] - cos * offset;
                let top = pad.position[1] + pad.size[1];
                let pose = Isometry::new(
                    vector![x, config.spawn_height(top), z],
                    vector![0.0, yaw, 0.0],
                );
                let mut filter = QueryFilter::default().exclude_sensors().groups(vehicle_collision_groups(false));
                if let Some(body) = exclude { filter = filter.exclude_rigid_body(body); }
                let clear = self
                    .query_pipeline
                    .intersection_with_shape(
                        &self.bodies,
                        &self.colliders,
                        &pose,
                        &*shape,
                        filter,
                    )
                    .is_none();
                if !clear {
                    continue;
                }
                let supported = [-0.85, 0.85].into_iter().all(|side| {
                    [-0.9, 0.9].into_iter().all(|station| {
                        let sample =
                            pose * point![side * hx, top + 0.5 - pose.translation.y, station * hz];
                        self.query_pipeline
                            .cast_ray_and_get_normal(
                                &self.bodies,
                                &self.colliders,
                                &Ray::new(sample, -Vector::y()),
                                0.8,
                                true,
                                QueryFilter::only_fixed().exclude_sensors(),
                            )
                            .is_some_and(|(_, hit)| {
                                hit.normal.y > 0.95 && (hit.time_of_impact - 0.5).abs() < 0.18
                            })
                    })
                });
                if supported {
                    return Ok((x, z, yaw, top));
                }
            }
        }
        if runway_id.is_some() {
            return Err("The selected runway is missing, blocked, or too small for this aircraft.".into());
        }
        Err(if config.motion == MotionClass::Plane {
            "This aircraft needs a clear, level runway. Try the Harbor Flight & Marina draft."
        } else if config.motion == MotionClass::Drone {
            "This drone needs a clear helipad or runway. Try the Harbor Flight & Marina draft."
        } else {
            "This helicopter needs a clear helipad or runway. Try the Harbor Flight & Marina draft."
        }
        .into())
    }

    pub(crate) fn apply_flight_forces(&mut self, dt: Real) {
        let ceiling = self
            .active_map_definition()
            .map_or(0.0, |map| map.surface.road_y)
            + 230.0;
        let gravity = -self.gravity.y;
        for (id, craft) in &mut self.vehicles {
            let cfg = craft.config;
            if !cfg.is_aircraft()
                || self
                    .vehicle_health
                    .get(id)
                    .is_some_and(|health| health.defeated)
            {
                continue;
            }
            let Some(body) = self.bodies.get(craft.body) else {
                continue;
            };
            let rotor = cfg.motion != MotionClass::Plane;
            let contact = rotor
                && self
                    .query_pipeline
                    .cast_ray(
                        &self.bodies,
                        &self.colliders,
                        &Ray::new(Point::from(*body.translation()), -Vector::y()),
                        cfg.chassis_half_extents[1] + 0.22,
                        true,
                        QueryFilter::default()
                            .exclude_sensors()
                            .exclude_rigid_body(craft.body),
                    )
                    .is_some();

            if cfg.motion == MotionClass::Drone {
                apply_drone_assist(&mut self.bodies[craft.body], craft, contact, ceiling, gravity, dt);
                continue;
            }

            let nose = body.rotation() * Vector::z();
            let forward = vector![nose.x, 0.0, nose.z]
                .try_normalize(0.01)
                .unwrap_or_else(Vector::z);
            let velocity = *body.linvel();
            let horizontal = vector![velocity.x, 0.0, velocity.z];
            let speed = horizontal.dot(&forward);
            let throttle = craft.throttle.max(0.0);
            let descent = craft.brake.max(-craft.throttle);
            let lift = craft.handbrake;
            let steer = craft.steer;
            let lift_speed = cfg.max_speed * 0.43;
            let lift_share = if rotor {
                if !contact || lift > 0.02 {
                    1.0
                } else {
                    0.0
                }
            } else {
                ((speed - lift_speed * 0.73) / (lift_speed * 0.27)).clamp(0.0, 1.0)
            };
            let climb_rate = if rotor { 6.5 } else { 11.0 };
            let vertical_speed = (lift * climb_rate - descent * if rotor { 2.6 } else { 5.0 })
                .min((ceiling - body.translation().y).clamp(-8.0, climb_rate));
            let vertical =
                lift_share * (gravity + ((vertical_speed - velocity.y) * 1.8).clamp(-7.0, 11.0));

            let forward_accel = if rotor {
                ((throttle * cfg.max_speed * lift_share - speed) * (1.4 + descent)).clamp(-8.0, 6.5)
            } else {
                let drag = (speed / cfg.max_speed).abs().powi(2) * 6.0 + speed * 0.013;
                let braking = (descent * 6.0).min(speed.max(0.0) * 4.0);
                throttle * 7.2 - drag - braking
            };
            let side = horizontal - forward * speed;
            let side_drag = (side * if rotor { 1.9 } else { 2.3 }).cap_magnitude(14.0);
            let desired_yaw_rate = if rotor {
                0.85 * lift_share
            } else {
                (speed / 12.0).clamp(0.0, 1.0) * (0.75 - lift_share * 0.22)
            };
            let yaw = forward.x.atan2(forward.z) - steer * desired_yaw_rate * 0.40;
            let pitch = lift_share
                * if rotor {
                    -throttle * 0.11 + descent * 0.09
                } else {
                    lift * 0.12 - descent * 0.06
                };
            let bank = steer * lift_share * if rotor { 0.14 } else { 0.29 };
            let target = Rotation::from_euler_angles(0.0, yaw, 0.0)
                * Rotation::from_euler_angles(-pitch, 0.0, bank);
            let rotation_error = (target * body.rotation().inverse()).scaled_axis();
            let angular_accel = (rotation_error * 5.0 - body.angvel()) * 5.0;
            let torque = body.mass_properties().effective_angular_inertia()
                * angular_accel.cap_magnitude(9.0);
            let body = &mut self.bodies[craft.body];
            let acceleration = forward * forward_accel - side_drag + Vector::y() * vertical;
            body.apply_impulse(acceleration * (cfg.mass * dt), true);
            body.apply_torque_impulse(torque * dt, true);
            craft.vehicle_flags.set(
                VehicleStateFlags::ENGINE_ON,
                throttle > 0.02 || lift_share > 0.02,
            );
            craft
                .vehicle_flags
                .remove(VehicleStateFlags::BOOST | VehicleStateFlags::DECK_HOLD);
        }
    }
}

/// Tilt the local lift axis to accelerate or arrest drift. The same rigid body
/// used for pad and obstacle contact supplies the orientation and velocity.
fn apply_drone_assist(
    body: &mut RigidBody,
    craft: &mut Vehicle,
    contact: bool,
    ceiling: Real,
    gravity: Real,
    dt: Real,
) {
    let motors = !contact || craft.handbrake > 0.02;
    craft.vehicle_flags.set(VehicleStateFlags::ENGINE_ON, motors);
    craft.vehicle_flags.remove(VehicleStateFlags::BOOST | VehicleStateFlags::DECK_HOLD);
    if !motors { return; }

    let nose = body.rotation() * Vector::z();
    let heading = Rotation::from_axis_angle(&Vector::y_axis(), nose.x.atan2(nose.z));
    let local_velocity = heading.inverse() * body.linvel();
    let forward_speed = craft.throttle.max(0.0) * craft.config.max_speed;
    let error = vector![-local_velocity.x, 0.0, forward_speed - local_velocity.z];
    let horizontal_accel = (error * 1.6).cap_magnitude(4.0);
    let target = heading * Rotation::from_euler_angles(
        (horizontal_accel.z / gravity).atan(),
        -craft.steer * 0.42,
        -(horizontal_accel.x / gravity).atan(),
    );
    let angular_error = (target * body.rotation().inverse()).scaled_axis();
    let angular_accel = (angular_error * 34.0 - body.angvel() * 9.0).cap_magnitude(16.0);
    let torque = body.mass_properties().effective_angular_inertia() * angular_accel;

    let up = body.rotation() * Vector::y();
    let descent = craft.brake.max(-craft.throttle);
    let climb = (craft.handbrake * 3.5 - descent * 2.2)
        .min((ceiling - body.translation().y).clamp(-3.5, 3.5));
    let vertical_accel = ((climb - body.linvel().y) * 3.5).clamp(-5.0, 5.0);
    let thrust = ((gravity + vertical_accel) / up.y.max(0.55)).min(gravity * 1.6);
    body.apply_impulse(up * (thrust * craft.config.mass * dt), true);
    body.apply_torque_impulse(torque * dt, true);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::SIMULATION_DT;
    use crate::vehicle_setup::{config_for_vehicle, staging_test_config};
    use crate::world::block_colliders::BlockColliderFile;

    fn harbor_test_draft() -> BlockColliderFile {
        let mut map: BlockColliderFile =
            serde_json::from_str(include_str!("assets/blocks/harbor_loop_colliders.json")).unwrap();
        let layout = map.authored_layout.as_mut().unwrap();
        let mut runway = layout
            .objects
            .iter()
            .find(|object| object.piece == "harbor-helipad")
            .unwrap()
            .clone();
        runway.id = "flight-test-runway".into();
        runway.piece = "runway".into();
        runway.position = [1090.0, -13.5, -485.0];
        runway.size = [68.0, 14.0, 506.0];
        // Preserve the authored launch surfaces and water without advancing the
        // whole Harbor district for every control profile on each PR run.
        layout.objects.retain(|object| {
            matches!(
                object.piece.as_str(),
                "coastal-water-visual"
                    | "coastal-land"
                    | "harbor-seabed"
                    | "naval-berth"
                    | "harbor-helipad"
            )
        });
        layout.groups = None;
        layout.objects.push(runway);
        map
    }

    fn fly_or_drive(
        world: &mut PhysicsWorld,
        seconds: u32,
        throttle: f32,
        steer: f32,
        lift: f32,
        brake: f32,
    ) {
        let vehicle = world.vehicles.get_mut("tester").unwrap();
        vehicle.throttle = throttle;
        vehicle.steer = steer;
        vehicle.handbrake = lift;
        vehicle.brake = brake;
        vehicle.powertrain.engine_requested = vehicle.config.propulsion == crate::vehicle_state::BoatPropulsion::Motor;
        let packet: Option<crate::state::InputPacket> = (vehicle.config.motion == MotionClass::Drone)
            .then(|| serde_json::from_value(serde_json::json!({
                "type":"input", "seq":1, "dt":SIMULATION_DT, "throttle":throttle, "steer":steer,
                "handbrake":lift, "brake":brake, "vehicleMask":1, "playerMask":0
            })).unwrap());
        for _ in 0..seconds * 60 {
            if let Some(packet) = &packet { world.apply_player_input_packet("tester", packet); }
            world.step(SIMULATION_DT);
        }
    }

    #[test]
    fn staging_binational_runways_accept_a_737_and_the_shortest_strip_supports_rotation() {
        let map: BlockColliderFile = serde_json::from_str(include_str!(
            "assets/blocks/binational_practice_colliders.json"
        )).unwrap();
        let mut world = PhysicsWorld::from_editor_document(map).unwrap();
        let cfg = staging_test_config("stage-southwest-737").unwrap();
        // Exercise a fresh launch and successive transfers through the player entry point.
        // It publishes fixed colliders to Rapier's query pipeline before checking clearance.
        for id in ["san", "sdm", "tij", "myf"] {
            let strip = format!("regional-runway-{id}");
            world.launch_staging_craft("tester", "stage-southwest-737", "red", cfg, Some(&strip))
                .unwrap_or_else(|error| panic!("{strip}: {error}"));
        }
        let body = world.vehicles["tester"].body;
        let start = *world.bodies[body].translation();
        assert!(world.launch_staging_craft("tester", "stage-southwest-737", "red", cfg,
            Some("missing-runway")).is_err());
        assert_eq!(*world.bodies[body].translation(),start);
        fly_or_drive(&mut world, 7, 1.0, 0.0, 1.0, 0.0);
        let air = *world.bodies[body].translation();
        assert!(air.y > start.y + 7.0 && (air-start).xz().norm() > 45.0,
            "MYF rotation: {start:?} → {air:?}");
    }

    #[test]
    fn staging_binational_airliner_circuits_and_lands_at_tijuana_after_brown_field_departure() {
        let map: BlockColliderFile = serde_json::from_str(include_str!(
            "assets/blocks/binational_practice_colliders.json"
        )).unwrap();
        let [ax, az] = map.authored_anchor();
        let arrival = map.authored_layout.as_ref().unwrap().objects.iter()
            .find(|o| o.id == "regional-runway-tij").unwrap();
        let cfg = staging_test_config("stage-southwest-737").unwrap();
        let cx = arrival.position[0] + ax as f32 * map.cell[0];
        let cz = arrival.position[2] + az as f32 * map.cell[1];
        let finish_y = cfg.spawn_height(arrival.position[1] + arrival.size[1]);
        let half_run = arrival.size[2] * 0.5;
        let (sin,cos) = arrival.yaw.to_radians().sin_cos();
        let runway_point = |u: f32, v: f32| (cx + u*cos + v*sin, cz - u*sin + v*cos);
        // Two fly-by fixes in the game frame set up a reciprocal final approach.
        let fixes = [runway_point(280.0,550.0),runway_point(0.0,340.0)];
        let mut world = PhysicsWorld::from_editor_document(map).unwrap();
        let body = world.spawn_vehicle_at_runway("tester".into(),"stage-southwest-737","red",cfg,
            Some("regional-runway-sdm")).unwrap();
        let start = *world.bodies[body].translation();
        let departure = world.bodies[body].rotation() * Vector::z();
        let cruise = start.y.max(finish_y) + 42.0;
        let mut phase = 0;
        let mut settled = 0;
        for _ in 0..(110*60) {
            let plane = &world.bodies[body];
            let p = *plane.translation();
            let nose = plane.rotation() * Vector::z();
            let yaw = nose.x.atan2(nose.z);
            let speed = plane.linvel().x*yaw.sin() + plane.linvel().z*yaw.cos();
            let along = (p.x-cx)*sin + (p.z-cz)*cos;
            let cross = (p.x-cx)*cos - (p.z-cz)*sin;
            if phase==0 && p.y>start.y+10.0 { phase=1; }
            if phase==1 || phase==2 {
                let (x,z) = fixes[phase-1];
                if (p.x-x).hypot(p.z-z)<52.0 { phase+=1; }
            }
            let (x,z) = match phase {
                0 => (p.x+departure.x*100.0, p.z+departure.z*100.0),
                1|2 => fixes[phase-1],
                _ => runway_point(0.0,along-90.0),
            };
            let error = ((x-p.x).atan2(z-p.z)-yaw+std::f32::consts::PI)
                .rem_euclid(std::f32::consts::TAU)-std::f32::consts::PI;
            let desired_y = if phase==3 {
                finish_y+((along-35.0)*0.115).clamp(0.0,cruise-finish_y)
            } else { cruise };
            let height_error=desired_y-p.y;
            let rollout=phase==3 && along<55.0;
            let v=world.vehicles.get_mut("tester").unwrap();
            v.steer=if phase==0 {0.0} else {(-1.9*error).clamp(-1.0,1.0)};
            v.handbrake=if rollout {0.0} else {(height_error*0.23).clamp(0.0,1.0)};
            v.brake=if rollout {1.0} else {(-height_error*0.32).clamp(0.0,1.0)};
            let drag=(speed/cfg.max_speed).powi(2)*6.0 + speed*0.038;
            v.throttle=if phase==0 {1.0} else if rollout {0.0} else {
                ((drag + v.brake*6.0 + (35.0-speed)*0.65)/7.2).clamp(0.0,1.0)
            };
            v.powertrain.engine_requested=true;
            if rollout && cross.abs()<18.0 && along.abs()<half_run-15.0 &&
                (p.y-finish_y).abs()<0.35 && plane.linvel().norm()<1.0 {
                settled+=1;
                if settled>=60 { return; }
            } else { settled=0; }
            world.step(SIMULATION_DT);
        }
        panic!("737 final at {:?}, target ({cx}, {finish_y}, {cz}), stage {phase}",
            world.bodies[body].translation());
    }

    #[test]
    fn staging_binational_rescue_helicopter_flies_from_brown_field_to_tijuana() {
        let map: BlockColliderFile = serde_json::from_str(include_str!(
            "assets/blocks/binational_practice_colliders.json"
        )).unwrap();
        let [ax, az] = map.authored_anchor();
        let arrival = map.authored_layout.as_ref().unwrap().objects.iter()
            .find(|o| o.id == "regional-runway-tij").unwrap();
        let cfg = staging_test_config("stage-rescue-helicopter").unwrap();
        let target = vector![
            arrival.position[0] + ax as f32 * map.cell[0],
            cfg.spawn_height(arrival.position[1] + arrival.size[1]),
            arrival.position[2] + az as f32 * map.cell[1]
        ];
        let mut world = PhysicsWorld::from_editor_document(map).unwrap();
        let body = world.spawn_vehicle_at_runway("tester".into(), "stage-rescue-helicopter", "red",
            cfg, Some("regional-runway-sdm")).unwrap();
        let start = *world.bodies[body].translation();
        let cruise = start.y.max(target.y) + 45.0;
        let mut cleared = false;
        let mut landing = false;
        let mut settled = 0;
        // Fly the installed World Builder geometry with the real force and contact solver.
        // Only pilot inputs change from tick to tick. No body teleports, interpolation or pose writes.
        for _ in 0..(120 * 60) {
            let p = *world.bodies[body].translation();
            let d = target - p;
            let distance = d.x.hypot(d.z);
            let nose = world.bodies[body].rotation() * Vector::z();
            let heading_error = (d.x.atan2(d.z)-nose.x.atan2(nose.z)+std::f32::consts::PI)
                .rem_euclid(std::f32::consts::TAU)-std::f32::consts::PI;
            cleared |= p.y > cruise - 2.0;
            landing |= cleared && distance < 4.0;
            let v = world.vehicles.get_mut("tester").unwrap();
            v.throttle = if cleared && !landing {
                (distance / 40.0).min(0.8) * heading_error.cos().max(0.0).powi(4)
            } else { 0.0 };
            v.steer = if landing { 0.0 } else { (-1.8*heading_error).clamp(-1.0,1.0) };
            v.handbrake = if landing { 0.0 } else { ((cruise-p.y)*0.35).clamp(0.0,1.0) };
            v.brake = if landing { 1.0 } else { 0.0 };
            v.powertrain.engine_requested = true;
            world.step(SIMULATION_DT);
            if landing && distance < 12.0 && d.y.abs()<0.3 && world.bodies[body].linvel().norm()<1.0 {
                settled += 1;
                if settled >= 60 { return; }
            } else { settled = 0; }
        }
        panic!("SDM to TIJ actual final position {:?}, planned {:?}, airborne {cleared}",
            world.bodies[body].translation(), target);
    }

    #[test]
    fn staging_air_water_profiles_launch_and_respond_on_harbor_draft() {
        let mut rows: Vec<serde_json::Value> =
            serde_json::from_str(include_str!("assets/staging-air-water-controls.json")).unwrap();
        let drones: Vec<serde_json::Value> =
            serde_json::from_str(include_str!("assets/staging-drone-controls.json")).unwrap();
        rows.extend(drones);
        assert_eq!(rows.len(), 35);
        for row in rows {
            let id = row["id"].as_str().unwrap();
            assert!(
                config_for_vehicle(id).is_none(),
                "{id} must stay out of the public roster"
            );
            let cfg = staging_test_config(id).unwrap();
            let mut world = PhysicsWorld::from_editor_document(harbor_test_draft()).unwrap();
            world.set_combat_allowed(false);
            let body = world
                .spawn_vehicle_with_config("tester".into(), id, "red", cfg)
                .unwrap_or_else(|error| panic!("{id}: {error}"));
            let start = *world.bodies[body].translation();
            assert!(world.wheels[&body].is_empty(), "{id}");
            match cfg.motion {
                MotionClass::Plane => {
                    fly_or_drive(&mut world, 7, 1.0, 0.0, 1.0, 0.0);
                    let air = *world.bodies[body].translation();
                    assert!(
                        air.y > start.y + 7.0 && air.z > start.z + 45.0,
                        "{id}: {start:?} → {air:?}"
                    );
                    fly_or_drive(&mut world, 11, 0.0, 0.0, 0.0, 0.7);
                    let landed = *world.bodies[body].translation();
                    assert!(
                        (landed.y - start.y).abs() < 0.45,
                        "{id}: landed at {landed:?}, launch {start:?}"
                    );
                }
                MotionClass::Helicopter => {
                    fly_or_drive(&mut world, 4, 0.0, 0.0, 1.0, 0.0);
                    let hover = *world.bodies[body].translation();
                    assert!(
                        hover.y > start.y + 12.0 && (hover.z - start.z).abs() < 0.2,
                        "{id}: {hover:?}"
                    );
                    fly_or_drive(&mut world, 3, 0.55, 0.55, 0.0, 0.0);
                    let pose = world.bodies[body].position();
                    assert!((pose.translation.y - hover.y).abs() < 4.0, "{id}: {pose:?}");
                    assert!(
                        (pose.translation.vector - hover).norm() > 14.0
                            && pose.rotation.angle() > 0.35,
                        "{id}: {pose:?}"
                    );
                    world.recover_vehicle_for_player("tester").unwrap();
                    assert!(
                        (world.bodies[body].translation() - start).norm() < 0.001,
                        "{id}"
                    );
                    fly_or_drive(&mut world, 3, 0.0, 0.0, 1.0, 0.0);
                    fly_or_drive(&mut world, 9, 0.0, 0.0, 0.0, 1.0);
                    assert!(
                        (world.bodies[body].translation().y - start.y).abs() < 0.45,
                        "{id}: failed to return to the pad"
                    );
                }
                MotionClass::Drone => {
                    fly_or_drive(&mut world, 3, 0.0, 0.0, 1.0, 0.0);
                    let hover = *world.bodies[body].translation();
                    assert!(hover.y > start.y + 7.0 && (hover.z - start.z).abs() < 0.2, "{id}: {hover:?}");
                    fly_or_drive(&mut world, 3, 0.8, 0.4, 0.0, 0.0);
                    let transit = *world.bodies[body].translation();
                    assert!((transit - hover).xz().norm() > 5.0, "{id}: {transit:?}");
                    assert!(world.bodies[body].rotation().angle() > 0.35, "{id}: yaw");
                    fly_or_drive(&mut world, 5, 0.0, 0.0, 0.0, 0.0);
                    let resting = world.bodies[body].position();
                    assert!((resting.translation.y - hover.y).abs() < 2.0, "{id}: hover altitude");
                    assert!(world.bodies[body].linvel().norm() < 0.45, "{id}: hover speed {:?}", world.bodies[body].linvel());
                    assert!((resting.rotation * Vector::y()).y > 0.99, "{id}: level hover");
                    world.recover_vehicle_for_player("tester").unwrap();
                    assert!((world.bodies[body].translation() - start).norm() < 0.001, "{id}: reset");
                    fly_or_drive(&mut world, 2, 0.0, 0.0, 1.0, 0.0);
                    fly_or_drive(&mut world, 5, 0.0, 0.0, 0.0, 1.0);
                    assert!((world.bodies[body].translation().y - start.y).abs() < 0.12, "{id}: pad landing");
                }
                MotionClass::Boat if cfg.propulsion != crate::vehicle_state::BoatPropulsion::Motor => {
                    use crate::vehicle_state::{BoatPropulsion, VehicleStateFlags};
                    if cfg.propulsion == BoatPropulsion::Sail {
                        // Establish a beam reach for a deterministic sailing test
                        // regardless of the actual wind heading at the team's berth.
                        let wind = crate::weather::wind(world.simulation_time_s, start.x, start.z);
                        let yaw = wind.x.atan2(wind.z) + std::f32::consts::FRAC_PI_2;
                        world.bodies[body].set_rotation(Rotation::from_axis_angle(&Vector::y_axis(), yaw), true);
                    }
                    fly_or_drive(&mut world, 12, 1.0, 0.0, 0.0, 0.0);
                    let moving = *world.bodies[body].translation();
                    assert!((moving - start).xz().norm() > 0.6, "{id} stayed at the berth: {start:?} {moving:?}");
                    assert!((world.bodies[body].rotation() * Vector::y()).y > 0.65, "{id} capsized");
                    let craft = &world.vehicles["tester"];
                    assert_eq!(craft.powertrain.fuel_liters, 0.0);
                    assert!(!craft.powertrain.running && !craft.vehicle_flags.contains(VehicleStateFlags::ENGINE_ON));
                    assert_eq!(craft.powertrain.resource_mask(cfg.resources), 0);
                    if cfg.propulsion == BoatPropulsion::Paddle {
                        fly_or_drive(&mut world, 1, 0.0, 0.0, 0.0, 0.0);
                        assert!((world.bodies[body].translation() - moving).xz().norm() > 0.1, "{id} lost all momentum on release");
                        fly_or_drive(&mut world, 12, -1.0, 0.0, 0.0, 0.0);
                        let hull = &world.bodies[body];
                        assert!(hull.linvel().dot(&(hull.rotation() * Vector::z())) < -0.12, "{id} backstroke");
                    }
                    let rib = staging_test_config("stage-harbor-rib").unwrap();
                    let same = world.launch_staging_craft("tester", "stage-harbor-rib", "red", rib, None).unwrap();
                    assert_eq!(same, body);
                    let fuel = world.vehicles["tester"].powertrain.fuel_liters;
                    assert!(fuel.is_finite() && fuel > 0.0, "{id} -> motor launch fuel {fuel}");
                }
                MotionClass::Boat => {
                    // A small launch can complete much of a circle in ten seconds of helm.
                    // Measure ahead travel on a straight leg, then check the powered turn.
                    fly_or_drive(&mut world, 10, 1.0, 0.0, 0.0, 0.0);
                    let straight = *world.bodies[body].position();
                    assert!(straight.translation.z > start.z + 5.0, "{id}: {straight:?}");
                    fly_or_drive(&mut world, 10, 1.0, 0.55, 0.0, 0.0);
                    let pose = world.bodies[body].position();
                    let coast = world.coast.as_ref().unwrap();
                    let waterline = [-0.72, 0.0, 0.72]
                        .into_iter()
                        .map(|station| {
                            let hull =
                                pose * point![0.0, 0.0, station * cfg.chassis_half_extents[2]];
                            coast
                                .sample_water(hull.x, hull.z, world.simulation_time_s)
                                .unwrap()
                                .height
                        })
                        .sum::<f32>()
                        / 3.0;
                    assert!(
                        (pose.translation.y - waterline - cfg.waterline_offset).abs() < 1.5,
                        "{id}: {pose:?} at waterline {waterline}"
                    );
                    assert!(
                        (pose.rotation * Vector::y()).y > 0.7,
                        "{id}: excessive heel {pose:?}"
                    );
                    assert!(
                        (pose.rotation * Vector::z()).xz().angle(&(straight.rotation * Vector::z()).xz()) > 0.02,
                        "{id} should respond to the helm"
                    );
                }
                MotionClass::Ground => panic!("{id} must be an aircraft or a boat"),
            }
            assert!(!world.vehicle_health["tester"].defeated, "{id}");
        }
    }
}
