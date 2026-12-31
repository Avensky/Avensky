//! A stopped bystander can resolve a live, unclaimed roadside call. The caller
//! chooses whether to request help. Nobody can supply a destination or pose.
use super::*;
use crate::vehicle_state::MotionClass;

const STOP: Real = 0.4;
const NO_SPACE: &str = "No room to safely flip the car here. Clear the area or wait for the tow.";

fn stopped(body: &RigidBody) -> bool {
    body.is_enabled() && body.linvel().norm() <= STOP && body.angvel().norm() <= STOP
}

impl WorldRuntime {
    pub(super) fn overturned(&self, id: &str) -> bool {
        self.physics.vehicles.get(id).is_some_and(|v| {
            v.config.wheeled_ground()
                && (self.physics.bodies[v.body].rotation() * Vector::y()).y < 0.20
        })
    }

    pub(super) fn ready_to_right(&self, id: &str) -> bool {
        !self.hub_walking(id) && self.stopped_road_car(id)
    }

    pub(super) fn stopped_road_car(&self, id: &str) -> bool {
        let Some(car) = self.physics.vehicles.get(id) else { return false };
        self.road_car_ready(id)
            && self.physics.bodies.get(car.body).is_some_and(stopped)
            && self.physics.semis.get(&car.body).is_none_or(|&h| stopped(&self.physics.bodies[h]))
            && !self.yard_held(id)
            && !self.parking_tow_loaded(id)
            && !car.yard_custody
            && car.carried_by.is_none()
            && !self.transport_busy(id)
            && !self.rideshare_busy(id)
            && self.physics.trailer_body(car.body).is_none()
            && car.freight.is_none()
            && !car.delivery_pallet
            && !self.physics.holding_construction_pallet(car.body)
    }

    fn righting_range(&self, helper: &str, owner: &str) -> Option<Real> {
        let car = self.physics.vehicles.get(owner)?;
        let call = car.tires.request.as_ref()?;
        let now = self.physics.simulation_time_s;
        if owner == helper
            || call.line.is_some()
            || call.driver().is_some()
            || now >= call.fallback
            || now < call.next_righting
            || !self.overturned(owner)
            || !self.ready_to_right(owner)
            || self.driver_job(helper).is_some()
            || self
                .physics
                .vehicles
                .get(helper)
                .is_some_and(|v| v.tires.request.is_some())
        {
            return None;
        }
        let (here, excluded, reach) = if let Some(feet) = self.hub_feet(helper) {
            if !self.hub.as_ref()?.standing_still(helper) || !self.walker_has_support(helper, feet)
            {
                return None;
            }
            (Vector::from(feet) + Vector::y() * 0.9, None, 3.5)
        } else {
            let rig = self.physics.vehicles.get(helper)?;
            let body = &self.physics.bodies[rig.body];
            if !self.driver_ready(helper)
                || rig.config.motion != MotionClass::Ground
                || !stopped(body)
                || self.overturned(helper)
                || self.transport_busy(helper)
                || self.rideshare_busy(helper)
                || self.yard_held(helper)
                || self.parking_tow_loaded(helper)
            {
                return None;
            }
            (*body.translation(), Some(rig.body), 7.)
        };
        let there = *self.physics.bodies[car.body].translation();
        let delta = here - there;
        let meters = delta.norm();
        if !(1.0..=reach).contains(&meters) || delta.y.abs() > 1.5 {
            return None;
        }
        let target_deck = self.physics.semis.get(&car.body).copied();
        let helper_deck = excluded.and_then(|h| self.physics.semis.get(&h).copied());
        let except = |_: ColliderHandle, c: &Collider| {
            c.parent().is_none_or(|h| ![excluded, target_deck, helper_deck].contains(&Some(h)))
        };
        self.physics
            .query_pipeline
            .cast_ray(
                &self.physics.bodies,
                &self.physics.colliders,
                &Ray::new(Point::from(there), delta),
                1.,
                true,
                QueryFilter::default()
                    .exclude_sensors()
                    .exclude_rigid_body(car.body)
                    .predicate(&except),
            )
            .is_none()
            .then_some(meters)
    }

    pub(crate) fn righting_offer(&self, helper: &str, selected: Option<&str>) -> Option<Value> {
        let (meters, ticket) = self
            .physics
            .vehicles
            .iter()
            .filter_map(|(id, car)| {
                let call = car.tires.request.as_ref()?;
                if selected.is_some_and(|wanted| wanted != id) {
                    return None;
                }
                Some((self.righting_range(helper, id)?, &call.ticket))
            })
            .min_by(|a, b| a.0.total_cmp(&b.0).then_with(|| a.1.cmp(b.1)))?;
        Some(json!({"ticket": ticket, "meters": meters}))
    }

    pub(crate) fn right_vehicle(&mut self, helper: &str, ticket: &str) -> Result<Value, String> {
        let owner = self
            .physics
            .vehicles
            .iter()
            .find_map(|(id, car)| {
                (car.tires.request.as_ref()?.ticket == ticket).then(|| id.clone())
            })
            .ok_or("That roadside call is no longer available.")?;
        self.righting_range(helper, &owner)
            .ok_or("Stop near the overturned car with a clear path to an open call.")?;
        // Rate-limit expensive placement queries, including failed attempts.
        let now = self.physics.simulation_time_s;
        self.physics
            .vehicles
            .get_mut(&owner)
            .unwrap()
            .tires
            .request
            .as_mut()
            .unwrap()
            .next_righting = now + 1.;
        self.right_in_place(&owner)?;
        if self.hub_walking(helper) {
            Ok(json!({"righted":true}))
        } else {
            self.roadside(helper, "status")
        }
    }

    pub(super) fn right_in_place(&mut self, id: &str) -> Result<(), String> {
        if !self.overturned(id) || !self.ready_to_right(id) {
            return Err("Wait for the overturned car to stop.".into());
        }
        let world = &self.physics;
        let car = &world.vehicles[id];
        let config = car.config;
        let body = &world.bodies[car.body];
        let position = *body.translation();
        let ray = Ray::new(Point::from(position + Vector::y() * 0.1), -Vector::y());
        let (_, hit) = world
            .query_pipeline
            .cast_ray_and_get_normal(
                &world.bodies,
                &world.colliders,
                &ray,
                2.,
                true,
                QueryFilter::only_fixed().exclude_sensors(),
            )
            .ok_or(NO_SPACE)?;
        let road = ray.origin.y - hit.time_of_impact;
        let normal = hit.normal;
        let forward = body.rotation() * Vector::z();
        let tangent = forward - normal * forward.dot(&normal);
        if hit.time_of_impact <= 0.01
            || normal.y < 0.9
            || tangent.norm_squared() < 0.1
            || !body.colliders().iter().any(|&h| {
                let c = &world.colliders[h];
                !c.is_sensor() && c.compute_aabb().mins.y <= road + 0.18
            })
        {
            return Err(NO_SPACE.into());
        }
        // Preserve X/Z and heading on the current deck. The stock ride height
        // must also clear any deeper fitted floor, measured along the normal.
        let clearance = config
            .nominal_chassis_y(0.)
            .max(0.05 - config.chassis_floor_y());
        let y = road + clearance / normal.y;
        let pose = Isometry::from_parts(
            vector![position.x, y, position.z].into(),
            Rotation::face_towards(&tangent, &normal),
        );
        let bottom = y + config.chassis_floor_y() * normal.y;
        if !self.regional_righting_ready(id, &config, &pose)
            || world
                .coast
                .as_ref()
                .is_some_and(|coast| coast.hazard(&pose.translation.vector, bottom).is_some())
            || !world.vehicle_pose_clear(car.body, config, pose)
            || !world.vehicle_recovery_support(config, pose, road)
        {
            return Err(NO_SPACE.into());
        }
        self.finish_roadside_placement(id, pose, NO_SPACE)
    }

    pub(super) fn finish_roadside_placement(
        &mut self, id: &str, pose: Isometry<f32>, blocked: &str,
    ) -> Result<(), String> {
        let config = self.physics.vehicles[id].config;
        // Walkers have no Rapier body. Protect their full standing height.
        let (half, center) = config.clearance_box();
        for feet in self
            .game
            .clients
            .keys()
            .filter_map(|player| self.hub_feet(player))
        {
            let point = Point::from(Vector::from(feet) + Vector::y() * 0.9);
            let d = pose.inverse_transform_point(&point).coords - Vector::from(center);
            if d.x.abs() < half[0] + 0.45 && d.y.abs() < half[1] + 1. && d.z.abs() < half[2] + 0.45
            {
                return Err(blocked.into());
            }
        }
        // Keep the same body, fuel, condition, damage, and broken panels.
        self.physics.relocate_vehicle(id, pose);
        let vehicle = self.physics.vehicles.get_mut(id).unwrap();
        vehicle.tires.request = None;
        vehicle.tires.road_return = None;
        vehicle.tires.depth = 0.;
        vehicle.tires.sink = Default::default();
        vehicle.rotors = Default::default();
        vehicle.throttle = 0.;
        vehicle.brake = 1.;
        vehicle.steer = 0.;
        vehicle.powertrain.boost_requested = false;
        vehicle.ram.cancel();
        if let Some(health) = self.physics.vehicle_health.get_mut(id) {
            // Discard the old sweep and scrape history. Rolling upright does
            // not change a tied, open or manually removed hood.
            let hood = health.road_wear.hood;
            health.road_wear = Default::default();
            health.road_wear.hood = hood;
        }
        if let Some(entity) = self.game.entities.get_mut(id) {
            entity.last_packet = None;
        }
        self.physics.refresh_vehicle_wheel_snapshots();
        Ok(())
    }
}
