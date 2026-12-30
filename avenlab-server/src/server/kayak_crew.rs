//! The rear paddler owns the hull. A second connected player may board its bow voluntarily.
use crate::world_sessions::WorldRuntime;
use rapier3d::prelude::*;

const TANDEM: &str = "stage-marina-tandem-wood-kayak";
const BOARD_REACH: f32 = 3.2;
const MAX_BOARD_SPEED: f32 = 1.0;
const INPUT_TIMEOUT: u64 = 18;

impl WorldRuntime {
    fn available_kayak_actor(&self, player: &str) -> bool {
        self.game.clients.contains_key(player) && self.game.entities.contains_key(player)
            && self.physics.vehicles.contains_key(player) && !self.physics.is_defeated(player)
            && !self.transport_busy(player) && !self.rideshare_busy(player)
            && !self.yard_held(player) && !self.parking_tow_loaded(player)
            && self.driver_job(player).is_none() && !self.in_taxi(player)
    }

    pub(crate) fn board_kayak(&mut self, guest: &str, helm: &str) -> Result<(), String> {
        if guest == helm || !self.available_kayak_actor(guest) || !self.available_kayak_actor(helm)
            || self.hub_walking(helm)
            || self.game.entities.get(helm).and_then(|e| e.vehicle_id.as_deref()) != Some(TANDEM)
        { return Err("Choose a nearby occupied tandem kayak.".into()); }
        if let Some(bow) = self.game.kayak_bows.get(helm) {
            return if bow == guest { Ok(()) } else { Err("The bow seat is occupied.".into()) };
        }
        if self.game.kayak_bows.contains_key(guest)
            || self.game.kayak_bows.values().any(|id| id == guest || id == helm)
        { return Err("Leave your current crew before changing seats.".into()); }
        let hull_handle = self.physics.vehicles[helm].body;
        let source_handle = self.physics.vehicles[guest].body;
        let hull = &self.physics.bodies[hull_handle];
        let source = &self.physics.bodies[source_handle];
        let from = self.hub_feet(guest).map(Vector::from).unwrap_or(*source.translation());
        let body_speed = hull.linvel().norm();
        if body_speed > MAX_BOARD_SPEED || hull.angvel().norm() > 0.55
            || (!self.hub_walking(guest) && source.linvel().norm() > MAX_BOARD_SPEED)
        { return Err("Come to a stop alongside the tandem kayak.".into()); }
        let pan = crate::vehicle_setup::staging_paddle_bow_offset(TANDEM)
            .ok_or("This kayak has no configured bow seat.")?;
        let bow = hull.position() * Point::from(pan);
        let delta = from - bow.coords;
        if delta.x.hypot(delta.z) > BOARD_REACH || delta.y.abs() > 1.6 {
            return Err("Move alongside the tandem kayak's bow.".into());
        }
        let distance = delta.norm();
        let obstacle = |_: ColliderHandle, collider: &Collider| {
            collider.parent() != Some(hull_handle) && collider.parent() != Some(source_handle)
        };
        if distance > 0.15 && self.physics.query_pipeline.cast_ray(&self.physics.bodies,
            &self.physics.colliders, &Ray::new(Point::from(from + Vector::y() * 0.8), -delta / distance),
            distance - 0.1, true, QueryFilter::default().exclude_sensors().predicate(&obstacle)).is_some()
        { return Err("Approach the clear side of the kayak.".into()); }
        if self.hub.as_ref().is_some_and(|hub| !hub.ready_for_kayak(guest)) {
            return Err("Finish your current movement before boarding.".into());
        }
        self.game.collect_input_packets();
        if let Some(entity) = self.game.entities.get_mut(guest) {
            entity.last_packet = None;
            entity.awaiting_control_release = false;
        }
        if let Some(hub) = self.hub.as_mut() { hub.remove(guest); }
        crate::hub::park(&mut self.physics, guest);
        self.physics.vehicles.get_mut(helm).unwrap().small_craft.front = Some(Default::default());
        self.game.kayak_bows.insert(helm.to_owned(), guest.to_owned());
        Ok(())
    }

    pub(crate) fn clear_kayak_seat(&mut self, player: &str) {
        if self.game.kayak_bows.is_empty() { return; }
        let Some(helm) = self.game.kayak_bows.iter().find_map(|(helm, bow)|
            (helm == player || bow == player).then(|| helm.clone())) else { return; };
        let guest = self.game.kayak_bows.remove(&helm).unwrap();
        if let Some(hull) = self.physics.vehicles.get_mut(&helm) { hull.small_craft.front = None; }
        // A held stroke must never accelerate the guest's own vehicle on return.
        self.game.collect_input_packets();
        if let Some(entity) = self.game.entities.get_mut(&guest) {
            entity.last_packet = None;
            entity.awaiting_control_release = true;
        }
    }

    pub(crate) fn service_kayak_bows(&mut self) {
        if self.game.kayak_bows.is_empty() { return; }
        let mut invalid = Vec::new();
        for (helm, guest) in &self.game.kayak_bows {
            if !self.available_kayak_actor(helm) || !self.available_kayak_actor(guest)
                || self.game.entities.get(helm).and_then(|e| e.vehicle_id.as_deref()) != Some(TANDEM)
                || self.hub_walking(helm) || self.hub_walking(guest)
            { invalid.push(helm.clone()); continue; }
            let guest_state = &self.game.entities[guest];
            let fresh = self.game.tick.saturating_sub(guest_state.last_input_tick) < INPUT_TIMEOUT;
            let (effort, steer) = guest_state.last_packet.as_ref().filter(|_| fresh)
                .map(|packet| (paddle_input(packet.throttle), paddle_input(packet.steer))).unwrap_or((0.0, 0.0));
            let hull = self.physics.vehicles.get_mut(helm).unwrap();
            if let Some(front) = hull.small_craft.front.as_mut() {
                front.input = effort;
                front.steer = steer;
            } else { invalid.push(helm.clone()); }
            crate::hub::park(&mut self.physics, guest);
        }
        for helm in invalid { self.clear_kayak_seat(&helm); }
    }
}

fn paddle_input(value: f32) -> f32 {
    if value.is_finite() { value.clamp(-1.0, 1.0) } else { 0.0 }
}
