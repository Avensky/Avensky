//! Private solo test travel. The authority owns one parked body and a named
//! stop, never a second cargo car or a client-supplied spawn transform.
use super::*;
use crate::hub::travel::{Stop, VEHICLES};

impl WorldRuntime {
    fn parked_for_travel(&self, id: &str) -> Option<(&str, RigidBodyHandle)> {
        let car = self.physics.vehicles.get(id)?;
        let actor = self.game.entities.get(id)?;
        let model = actor.vehicle_id.as_deref()?;
        (self.bay_free_drive()
            && self.game.clients.len() == 1
            && self.game.entities.len() == 1
            && self.physics.vehicles.len() == 1
            && VEHICLES.contains(&model)
            && actor.body_handle == car.body
            && self.stopped_road_car(id)
            && !self.overturned(id)
            && !self.club.trials.contains_key(id)
            && self.driver_job(id).is_none()
            && car.tires.request.is_none()
            && car.throttle.abs() <= 0.05
            && self.hub_walking(id))
        .then_some((model, car.body))
    }

    pub(crate) fn travel_on_foot(&mut self, id: &str, point: &str) -> Result<(), String> {
        let (model, body) = self
            .parked_for_travel(id)
            .ok_or("Park a supported car in solo Free Drive and step out first.")?;
        let vehicle = model.to_owned();
        let hub = self.hub.as_ref().ok_or("Walking is unavailable.")?;
        if !hub.can_travel(id) || hub.visit.as_ref().is_some_and(|s| s.started.is_some()) {
            return Err("Stand still on safe ground and finish any delivery first.".into());
        }
        let live = self
            .mixed_live
            .as_mut()
            .ok_or("Palm Avenue is unavailable.")?;
        let pose = live.palm_destination(&mut self.physics, id, point)?;
        let (drop, yaw) = crate::world::regional_mixed_room::drop_pose(&self.physics, id, pose);
        if (self.physics.bodies[body].translation() - pose.translation.vector).norm() < 20. {
            return Err("Your vehicle is already near this stop.".into());
        }
        let feet = crate::hub::travel::landing(&self.physics, id, drop, yaw)
            .filter(|feet| live.walker_ready((*feet).into()))
            .ok_or("No clear place to stand beside this stop.")?;
        let stop = Stop {
            driver: id.into(),
            vehicle,
            body,
            point: point.into(),
            drop,
            yaw,
            grade: 0.,
            started: None,
        };
        let hub = self.hub.as_mut().unwrap();
        hub.begin_visit(stop, feet);
        if let Some(frame) = hub.frame(self.game.room_id, self.game.tick, |p| {
            self.game.clients.contains_key(p)
        }) {
            self.game.hub_frame = Some(frame.into());
        }
        self.send_regional_state(id);
        Ok(())
    }

    pub(crate) fn summon_parked(&mut self, id: &str) -> Result<&Stop, String> {
        let (model, body) = self
            .parked_for_travel(id)
            .ok_or("No parked vehicle is available.")?;
        let hub = self.hub.as_ref().ok_or("Walking is unavailable.")?;
        let stop = hub
            .visit
            .as_ref()
            .filter(|s| s.driver == id && s.body == body && s.vehicle == model)
            .ok_or("Travel on foot to a delivery stop first.")?;
        if stop.started.is_some() {
            return Err("Your car is already on its way.".into());
        }
        if !hub.can_travel(id)
            || !hub
                .feet(id)
                .is_some_and(|p| stop.nearby(p) && stop.clear(p))
        {
            return Err("Stand still near the stop and leave the longbed lane clear.".into());
        }
        let live = self
            .mixed_live
            .as_mut()
            .ok_or("Palm Avenue is unavailable.")?;
        let stop = self.hub.as_mut().unwrap().visit.as_mut().unwrap();
        live.palm_destination(&mut self.physics, id, &stop.point)?;
        stop.grade = live.delivery_lane(&mut self.physics, stop.drop, stop.yaw)?;
        stop.started = Some(self.game.tick);
        Ok(stop)
    }

    pub(crate) fn service_regional_delivery(&mut self) {
        let Some(stop) = self.hub.as_ref().and_then(|h| h.visit.as_ref()) else {
            return;
        };
        let id = stop.driver.as_str();
        if self.game.clients.len() != 1
            || self.game.entities.len() != 1
            || !self.game.clients.contains_key(id)
            || !self.hub_walking(id)
            || !self
                .physics
                .vehicles
                .get(id)
                .is_some_and(|car| car.body == stop.body)
        {
            self.hub.as_mut().unwrap().visit = None;
            return;
        }
        if stop.started.is_none() {
            return;
        }
        if !self
            .hub_feet(id)
            .is_some_and(|p| stop.nearby(p) && stop.clear(p))
            || self.parked_for_travel(id) != Some((stop.vehicle.as_str(), stop.body))
        {
            self.hub.as_mut().unwrap().visit.as_mut().unwrap().started = None;
            return;
        }
        if !stop.due(self.game.tick) {
            return;
        }
        let mut stop = self.hub.as_mut().unwrap().visit.take().unwrap();
        let id = &stop.driver;
        // Recheck the installed surface, vehicle footprint and standing capsule
        // at the deadline. No new car or reset is issued on failure or retry.
        let result = self
            .mixed_live
            .as_mut()
            .ok_or_else(|| "No delivery road.".to_string())
            .and_then(|live| {
                live.delivery_lane(&mut self.physics, stop.drop, stop.yaw)?;
                live.palm_destination(&mut self.physics, id, &stop.point)
            })
            .and_then(|pose| self.finish_roadside_placement(id, pose, "Delivery blocked."));
        if result.is_ok() {
            crate::hub::park(&mut self.physics, id);
            self.send_regional_state(id);
        } else {
            stop.started = None;
            self.hub.as_mut().unwrap().visit = Some(stop);
        }
    }
}
