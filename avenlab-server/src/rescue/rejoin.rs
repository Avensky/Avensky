//! Optional Free Drive recovery to the driver's own recent stretch of road.
//! A screen tap supplies no target, lane, pose or payment.
use super::*;
use crate::world::regional_mixed_room::{palm_vehicle, paved_wheels};

const BLOCKED: &str = "Your last road position is blocked. Wait for traffic or reset to start.";
const NO_MARK: &str = "No nearby road position is available. Use Reset to start.";

impl WorldRuntime {
    pub(super) fn bay_free_drive(&self) -> bool {
        self.physics.native_mixed_ground
            && self.mixed_live.is_some()
            && self.physics.active_map_id() == Some("binational_practice")
            && !self.physics.combat_allowed()
            && self.round.is_none()
            && self.club.team_race.is_none()
    }

    // Keep a little run-up before the shoulder. Only save settled, real
    // four-wheel contacts. A new vehicle gets a new tire state.
    pub(super) fn remember_pavement(&mut self) {
        if !self.bay_free_drive() {
            return;
        }
        for id in self.game.clients.keys() {
            let world = &self.physics;
            let Some(car) = world.vehicles.get(id) else { continue };
            if !self.driver_ready(id) || self.club.trials.contains_key(id)
                || car.tires.request.is_some() || car.carried_by.is_some() || car.yard_custody
                || !world.wheels.get(&car.body).is_some_and(|w| w.len() == 4 && w.iter().all(|x| x.grounded))
            {
                continue;
            }
            let body = &world.bodies[car.body];
            let pose = *body.position();
            let now = world.simulation_time_s;
            if (pose.rotation * Vector::y()).y < 0.9
                || car.tires.road_return.is_some_and(|(last, t)| {
                    now - t < 5. && (pose.translation.vector - last.translation.vector).norm() < 3.
                })
                || paved_wheels(world, car.config, pose) != 4
            {
                continue;
            }
            self.physics.vehicles.get_mut(id).unwrap().tires.road_return = Some((pose, now));
        }
    }

    // Both kinds of staging travel count retained vehicles and spectators.
    pub(super) fn solo_bay_free_drive(&self) -> bool {
        self.bay_free_drive()
            && self.game.clients.len() == 1
            && self.game.entities.len() == 1
            && self.physics.vehicles.len() == 1
    }

    // Only the signed staging action can request a named development point.
    // Include retained bodies and spectators in the single-occupant check.
    pub(crate) fn teleport_palm(&mut self, id: &str, point: &str) -> Result<(), String> {
        if !self.solo_bay_free_drive() {
            return Err("Development points require a solo regional Free Drive.".into());
        }
        let car = self.physics.vehicles.get(id).ok_or("Get into your vehicle first.")?;
        if !self.game.entities.get(id).is_some_and(|e|
            e.vehicle_id.as_deref().is_some_and(|model| model == "brz" || palm_vehicle(model))
            && e.body_handle == car.body)
            || !self.physics.bodies.contains(car.body) || !self.ready_to_right(id)
            || self.overturned(id) || self.hub_feet(id).is_some() || self.club.trials.contains_key(id)
            || self.driver_job(id).is_some() || car.tires.request.is_some() || car.throttle.abs() > 0.05
        {
            return Err("Stop a supported vehicle and finish any job or tow first.".into());
        }
        let handle = car.body;
        let live = self.mixed_live.as_mut().ok_or("Palm Avenue is unavailable.")?;
        let pose = live.palm_destination(&mut self.physics, id, point)?;
        // Walkers were excluded above. Preserve fuel, damage, the body handle
        // and the original reset, and discard the outgoing road and tire state.
        self.finish_roadside_placement(id, pose, "The development point is blocked.")?;
        if let Some(live) = &mut self.mixed_live {
            live.hold_palm_landing(handle, pose.translation.vector);
        }
        self.send_regional_state(id);
        Ok(())
    }

    pub(super) fn rejoin_pavement(&mut self, id: &str) -> Result<Value, String> {
        // ready_to_right also excludes carried vehicles, cargo, trailers,
        // yard holds, disabled bodies, fast motion and ride jobs.
        if !self.bay_free_drive() || !self.ready_to_right(id) || self.overturned(id)
            || self.club.trials.contains_key(id) || self.driver_job(id).is_some()
        {
            return Err("Stop in Free Drive without a trailer or active job to rejoin the road.".into());
        }
        let w = &self.physics;
        let car = &w.vehicles[id];
        let body = &w.bodies[car.body];
        let config = car.config;
        if car.tires.request.is_some() || car.throttle.abs() > 0.05 {
            return Err("Release the throttle and cancel any tow first.".into());
        }
        let (pose, recorded) = car.tires.road_return.ok_or(NO_MARK)?;
        let destination = pose.translation.vector;
        let delta = destination - body.translation();
        if !(0.0..=90.0).contains(&(w.simulation_time_s - recorded))
            || delta.norm() > 24. || delta.y.abs() > 1.8
            || !self.mixed_live.as_ref().is_some_and(|live| live.recovery_ready(destination))
            || !self.regional_righting_ready(id, &config, &pose)
        {
            return Err(NO_MARK.into());
        }
        if paved_wheels(w, config, *body.position()) == 4 {
            return Err("All four wheels are on the road. Use Reset to start if stuck.".into());
        }
        // The map's 2D overview merges stacked roads. Confirm the actual
        // loaded deck, every contact and the current free space instead.
        let road = destination.y - config.nominal_chassis_y(0.);
        if paved_wheels(w, config, pose) != 4
            || !w.vehicle_recovery_support(config, pose, road)
            || !w.vehicle_pose_clear(car.body, config, pose)
            || w.coast.as_ref().is_some_and(|coast| coast.hazard(&destination, road).is_some())
            || w.vehicles.values().any(|other| {
                if other.body == car.body { return false; }
                let traffic = &w.bodies[other.body];
                let offset = destination - traffic.translation();
                let speed = traffic.linvel();
                let seconds = (offset.dot(speed) / speed.norm_squared().max(0.01)).clamp(0., 1.5);
                (offset - speed * seconds).norm() < 6.
            })
        {
            return Err(BLOCKED.into());
        }
        // Sweep the body through the gap so a narrow opening between walls
        // cannot become a route through a barrier.
        let [cx, cy, cz] = config.chassis_com_offset;
        let hull = crate::road_hulls::shape(&config);
        let centered = pose * Isometry::translation(cx, cy, cz);
        if delta.norm() > 0.01 && w.query_pipeline.cast_shape(
            &w.bodies, &w.colliders, &centered, &(-delta), &*hull,
            rapier3d::parry::query::ShapeCastOptions {
                max_time_of_impact: 1., ..Default::default()
            },
            QueryFilter::default().exclude_sensors().exclude_rigid_body(car.body)
                .groups(crate::physics::vehicle_collision_groups(false)),
        ).is_some() {
            return Err(BLOCKED.into());
        }
        self.finish_roadside_placement(id, pose, BLOCKED)?;
        Ok(json!({"rejoined":true}))
    }
}
