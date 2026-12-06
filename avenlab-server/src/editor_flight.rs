//! Assisted flight for the isolated World Builder prototypes. All three motion
//! classes share the server's contact world and the existing controls packet.
use rapier3d::prelude::*;

use crate::physics::{vehicle_collision_groups, PhysicsWorld};
use crate::vehicle_state::{MotionClass, VehicleConfig, VehicleStateFlags};

impl PhysicsWorld {
    pub(crate) fn flight_spawn_pose(
        &self,
        config: VehicleConfig,
        exclude: Option<RigidBodyHandle>,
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
        let transport = if config.motion == MotionClass::Helicopter {
            ["harbor-helipad", "runway"].as_slice()
        } else {
            ["runway"].as_slice()
        };
        for kind in transport {
            for pad in layout
                .objects
                .iter()
                .filter(|o| o.solid && o.piece == *kind)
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
        Err(if config.motion == MotionClass::Plane {
            "This aircraft needs a clear, level runway. Try the Harbor Flight & Marina draft."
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
            let rotor = cfg.motion == MotionClass::Helicopter;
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
        vehicle.powertrain.engine_requested = true;
        for _ in 0..seconds * 60 {
            world.step(SIMULATION_DT);
        }
    }

    #[test]
    fn staging_air_water_profiles_launch_and_respond_on_harbor_draft() {
        let rows: Vec<serde_json::Value> =
            serde_json::from_str(include_str!("assets/staging-air-water-controls.json")).unwrap();
        assert_eq!(rows.len(), 13);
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
                MotionClass::Boat => {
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
                    assert!(pose.translation.z > start.z + 5.0, "{id}: {pose:?}");
                    assert!(
                        (pose.rotation * Vector::y()).y > 0.7,
                        "{id}: excessive heel {pose:?}"
                    );
                    assert!(
                        pose.rotation.angle() > 0.02,
                        "{id} should respond to the helm"
                    );
                }
                MotionClass::Ground => panic!("{id} must be an aircraft or a boat"),
            }
            assert!(!world.vehicle_health["tester"].defeated, "{id}");
        }
    }
}
