//! A real vehicle travels on its own body. Only the recovery deck and joints
//! are temporary. Rebinding a player connection never changes either handle.
use super::*;
use crate::vehicle_state::{MotionClass, VehicleConfig};
use rapier3d::math::Rotation;
use rapier3d::parry::query::{RayCast, ShapeCastOptions};

const LOAD_REACH: f32 = 16.;
const WALKER_RADIUS: f32 = 0.36;
const WALKER_HALF_HEIGHT: f32 = 0.95;

fn car_box(config: VehicleConfig, pose: Isometry<f32>) -> (Isometry<f32>, Cuboid) {
    let offset = config.chassis_com_offset;
    (pose * Isometry::translation(offset[0], offset[1], offset[2]),
        Cuboid::new(Vector::from(config.chassis_half_extents)))
}

// Walkers have no Rapier body. Sweep the car/deck footprint past their actual
// room positions, allowing for the capsule's height above its foot position.
fn feet_clear(feet: &[[f32; 3]], pose: Isometry<f32>, half: Vector<f32>, travel: Vector<f32>) -> bool {
    if feet.is_empty() { return true; }
    let up = pose.rotation.inverse() * Vector::y() * WALKER_HALF_HEIGHT;
    let inflated = half + up.abs() + Vector::repeat(WALKER_RADIUS);
    let box_shape = Cuboid::new(inflated);
    let local_travel = -(pose.rotation.inverse() * travel);
    feet.iter().all(|&p| {
        let center = pose.inverse_transform_point(&(Point::from(p) + Vector::y() * WALKER_HALF_HEIGHT));
        if (0..3).all(|axis| center[axis].abs() <= inflated[axis]) { return false; }
        local_travel.norm_squared() < 1e-8 ||
            box_shape.cast_local_ray(&Ray::new(center, local_travel), 1., true).is_none()
    })
}

impl PhysicsWorld {
    pub(crate) fn friend_cargo(&self, truck: RigidBodyHandle) -> Option<RigidBodyHandle> {
        self.trailers.get(&truck)?.player_cargo
    }

    pub(crate) fn friend_carrier(&self, cargo: RigidBodyHandle) -> Option<RigidBodyHandle> {
        self.vehicles.get(self.body_to_player.get(&cargo)?)?.carried_by
    }

    pub(crate) fn friend_cargo_fits(&self, cargo: RigidBodyHandle) -> bool {
        let Some(car) = self.body_to_player.get(&cargo).and_then(|id| self.vehicles.get(id)) else { return false };
        let c = car.config;
        c.motion == MotionClass::Ground && !c.tracked && c.wheels == 4 && c.pickup.is_none()
            && c.mass <= 1850.
            && c.chassis_half_extents[0] + c.chassis_com_offset[0].abs() <= 1.18
            && c.chassis_half_extents[2] + c.chassis_com_offset[2].abs() <= 2.70
            && self.bodies.get(cargo).is_some_and(|body| body.mass() <= 1850.)
    }

    fn refresh_tow_queries(&mut self) {
        self.bodies.propagate_modified_body_positions_to_colliders(&mut self.colliders);
        self.query_pipeline.update(&self.colliders);
    }

    fn clear_cargo_path(&self, cargo: RigidBodyHandle, ignore: Option<RigidBodyHandle>,
        config: VehicleConfig, destination: Isometry<f32>, feet: &[[f32; 3]]) -> bool {
        let (start, shape) = car_box(config, *self.bodies[cargo].position());
        let (end, _) = car_box(config, destination);
        let travel = end.translation.vector - start.translation.vector;
        let keep = |_: ColliderHandle, collider: &Collider| ignore.is_none() || collider.parent() != ignore;
        let filter = QueryFilter::default().exclude_sensors().exclude_rigid_body(cargo).predicate(&keep);
        self.query_pipeline.intersection_with_shape(&self.bodies, &self.colliders, &end, &shape, filter).is_none()
            && self.query_pipeline.cast_shape(&self.bodies, &self.colliders, &start, &travel, &shape,
                ShapeCastOptions { max_time_of_impact: 1., stop_at_penetration: false, ..Default::default() }, filter).is_none()
            && feet_clear(feet, start, shape.half_extents, travel)
            && feet_clear(feet, end, shape.half_extents, Vector::zeros())
    }

    pub(crate) fn attach_friend_vehicle(&mut self, truck: RigidBodyHandle, cargo: RigidBodyHandle,
        feet: &[[f32; 3]]) -> Result<(), String> {
        self.refresh_tow_queries();
        let helper = self.body_to_player.get(&truck).and_then(|id| self.vehicles.get(id))
            .ok_or("The Sierra is unavailable.")?;
        if helper.config.pickup.is_none() || helper.carried_by.is_some() || helper.delivery_pallet
            || helper.freight.is_some() || helper.tires.request.is_some() || self.trailers.contains_key(&truck) {
            return Err("An unladen Sierra with a free hitch is required.".into());
        }
        if !self.friend_cargo_fits(cargo) { return Err("This vehicle exceeds the flatbed's size or load limit.".into()); }
        let owner = self.body_to_player[&cargo].clone();
        let vehicle = &self.vehicles[&owner];
        if vehicle.carried_by.is_some() || vehicle.delivery_pallet || vehicle.freight.is_some()
            || vehicle.tires.request.is_some() || self.trailers.contains_key(&cargo) {
            return Err("Finish the vehicle's current job or tow first.".into());
        }
        let config = vehicle.config;
        let car = &self.bodies[cargo];
        let tractor = &self.bodies[truck];
        if (car.translation() - tractor.translation()).norm() > LOAD_REACH ||
            car.linvel().norm() >= 0.5 || car.angvel().norm() >= 0.5 ||
            (car.rotation() * Vector::y()).y < 0.85 {
            return Err("Stop within 16 m of an upright vehicle.".into());
        }
        let road_y = tractor.translation().y - helper.config.nominal_chassis_y(0.);
        let ray = Ray::new(Point::from(*car.translation()), -Vector::y());
        if (car.translation().y - config.nominal_chassis_y(road_y)).abs() > 1.5
            || !self.query_pipeline.cast_ray_and_get_normal(&self.bodies, &self.colliders, &ray,
                config.nominal_chassis_y(0.) + 0.65, true, QueryFilter::only_fixed().exclude_sensors())
                .is_some_and(|(_,hit)| hit.normal.y > 0.55 && hit.time_of_impact > 0.01) {
            return Err("Pull alongside the vehicle on the same road level.".into());
        }
        if !self.trailer_space_clear(truck, Some(cargo)) {
            return Err("Stop the Sierra on level ground with 11 m clear behind the hitch.".into());
        }
        let deck_pose = spawn_pose(tractor);
        let envelope = deck_pose * Isometry::translation(0., 0.54, 0.72);
        let mount = Isometry::translation(0., config.nominal_chassis_y(0.10), 0.);
        let destination = deck_pose * mount;
        if !feet_clear(feet, envelope, vector![1.24, 0.99, 3.48], Vector::zeros())
            || !self.clear_cargo_path(cargo, None, config, destination, feet) {
            return Err("Clear the path between the vehicle and the recovery deck.".into());
        }

        let deck = self.spawn_trailer(truck, Some(cargo));
        let body = &mut self.bodies[cargo];
        body.set_position(destination, true);
        body.set_linvel(Vector::zeros(), true);
        body.set_angvel(Vector::zeros(), true);
        body.reset_forces(true);
        body.reset_torques(true);
        self.joints.insert(deck, cargo, FixedJointBuilder::new().local_frame1(mount).contacts_enabled(false), true);
        let vehicle = self.vehicles.get_mut(&owner).unwrap();
        vehicle.carried_by = Some(truck);
        vehicle.throttle = 0.;
        vehicle.steer = 0.;
        vehicle.brake = 0.;
        vehicle.handbrake = 1.;
        vehicle.powertrain.engine_requested = false;
        vehicle.powertrain.running = false;
        vehicle.powertrain.rpm = 0.;
        vehicle.powertrain.engine_torque_nm = 0.;
        vehicle.powertrain.boost_requested = false;
        vehicle.powertrain.boost_active = false;
        vehicle.vehicle_flags.remove(crate::vehicle_state::VehicleStateFlags::ENGINE_ON | crate::vehicle_state::VehicleStateFlags::BOOST);
        vehicle.steer_angle = 0.;
        vehicle.steer_rate = 0.;
        vehicle.parking_tires = Default::default();
        vehicle.rotors = Default::default();
        vehicle.windup = Default::default();
        vehicle.tires.depth = 0.;
        vehicle.tires.sink = [0.; 4];
        self.refresh_tow_queries();
        self.refresh_vehicle_wheel_snapshots();
        Ok(())
    }

    /// Pick a supported, reachable patch of road on the same level. Authority
    /// can also inspect the chosen pose against its yard boundary under lock.
    pub(crate) fn friend_unload_pose(&mut self, truck: RigidBodyHandle, feet: &[[f32; 3]]) -> Result<Isometry<f32>, String> {
        self.refresh_tow_queries();
        let cargo = self.friend_cargo(truck).ok_or("No player vehicle is secured.")?;
        if !self.trailer_stopped(truck) || self.bodies[truck].linvel().norm() >= 0.35 {
            return Err("Stop the Sierra and straighten the flatbed on level ground to unload.".into());
        }
        let cfg = self.vehicles[&self.body_to_player[&cargo]].config;
        let deck = &self.bodies[self.trailers[&truck].body];
        let dir = deck.rotation() * Vector::z();
        let rotation = Rotation::from_axis_angle(&Vector::y_axis(), dir.x.atan2(dir.z));
        let half = cfg.chassis_half_extents;
        for offset in [vector![0., 0., -2.70-half[2]-0.65],
                        vector![-1.18-half[0]-0.70, 0., 0.], vector![1.18+half[0]+0.70, 0., 0.]] {
            let center = *deck.translation() + rotation * offset;
            let ray = Ray::new(Point::from(center + Vector::y() * 1.30), -Vector::y());
            let filter = QueryFilter::only_fixed().exclude_sensors();
            let Some((_,hit)) = self.query_pipeline.cast_ray_and_get_normal(&self.bodies, &self.colliders, &ray, 3.2, true, filter) else { continue };
            if hit.time_of_impact < 0.10 || hit.normal.y < 0.94 { continue; }
            let road = ray.origin.y - hit.time_of_impact;
            let y = cfg.nominal_chassis_y(road).max(road + half[1] - cfg.chassis_com_offset[1] + 0.05);
            let at = Isometry::from_parts(Translation::new(center.x, y, center.z), rotation);
            let supported = [(cfg.front_track_width, cfg.front_axle_z), (cfg.rear_track_width, cfg.rear_axle_z)]
                .into_iter().all(|(track,z)| [-0.5,0.5].into_iter().all(|side| {
                    let p = at * point![side*track, 0., z];
                    let ray = Ray::new(point![p.x, road + 0.60, p.z], -Vector::y());
                    self.query_pipeline.cast_ray_and_get_normal(&self.bodies, &self.colliders, &ray, 1., true, filter)
                        .is_some_and(|(_,hit)| (0.42..=0.78).contains(&hit.time_of_impact) && hit.normal.y >= 0.94)
                }));
            if supported && self.clear_cargo_path(cargo, Some(self.trailers[&truck].body), cfg, at, feet) {
                return Ok(at);
            }
        }
        Err("Clear a supported space behind or beside the stopped flatbed.".into())
    }

    pub(crate) fn release_friend_vehicle(&mut self, truck: RigidBodyHandle, feet: &[[f32; 3]]) -> Result<(), String> {
        let at = self.friend_unload_pose(truck, feet)?;
        self.place_friend_vehicle_at(truck, at, feet)
    }

    /// Used for a checked legal impound bay as well as curbside release. The
    /// room owns the bay reservation and checks road support under the same lock.
    pub(crate) fn place_friend_vehicle_at(&mut self, truck: RigidBodyHandle, at: Isometry<f32>, feet: &[[f32; 3]]) -> Result<(), String> {
        self.refresh_tow_queries();
        let cargo = self.friend_cargo(truck).ok_or("No player vehicle is secured.")?;
        if !self.trailer_stopped(truck) || self.bodies[truck].linvel().norm() >= 0.35 {
            return Err("Stop the Sierra and flatbed before unloading.".into());
        }
        let config = self.vehicles[&self.body_to_player[&cargo]].config;
        let (pose, shape) = car_box(config, at);
        if !feet_clear(feet, pose, shape.half_extents, Vector::zeros())
            || self.query_pipeline.intersection_with_shape(&self.bodies, &self.colliders, &pose, &shape,
                QueryFilter::default().exclude_sensors().exclude_rigid_body(cargo)).is_some() {
            return Err("The unloading space is occupied.".into());
        }
        self.detach_trailer(truck);
        let body = &mut self.bodies[cargo];
        body.set_position(at, true);
        body.set_linvel(Vector::zeros(), true);
        body.set_angvel(Vector::zeros(), true);
        self.refresh_tow_queries();
        self.refresh_vehicle_wheel_snapshots();
        Ok(())
    }
}
