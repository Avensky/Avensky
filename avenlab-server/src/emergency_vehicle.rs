//! Room-owned emergency modes. This is not a fleet or licensing admission.
use serde::{Deserialize, Serialize};

pub(crate) const AMBULANCE_ID: &str = "stage-silverado-ambulance";

// Only the original Silverado has the special fleet trial. The two vans use
// normal work-vehicle ownership, but all three have room-owned EMS signals.
pub(crate) fn has_signals(model: &str) -> bool {
    matches!(model, AMBULANCE_ID | "review-vito-ambulance" | "review-shvan-92")
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Mode {
    #[default]
    Off,
    Lights,
    Wail,
    Yelp,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
pub(crate) struct Signal {
    pub mode: Mode,
    pub changed_at_tick: u64,
}
impl Signal {
    pub fn set(&mut self, mode: Mode, tick: u64) {
        // Repeated requests must not restart the flash or audio phase.
        if self.mode != mode {
            self.mode = mode;
            self.changed_at_tick = tick;
        }
    }
}

impl crate::world_sessions::WorldRuntime {
    pub(crate) fn emergency_mode(&mut self, player: &str, world: usize, mode: Mode) -> Result<(), &'static str> {
        if world != self.game.room_id || self.round.is_some() || !self.game.clients.contains_key(player)
            || self.hub_walking(player) || self.in_taxi(player) || self.game.bus_rides.contains_key(player)
            || self.game.kayak_bows.values().any(|bow| bow == player)
            || self.physics.is_defeated(player) {
            return Err("Emergency controls require your active ambulance in this world.");
        }
        let entity = self.game.entities.get_mut(player).ok_or("No active vehicle.")?;
        if !entity.vehicle_id.as_deref().is_some_and(has_signals) || entity.awaiting_control_release
            || !self.physics.vehicles.get(player).is_some_and(|v|
                v.body == entity.body_handle && self.physics.bodies.contains(v.body)
                && !v.yard_custody && v.carried_by.is_none()) {
            return Err("Emergency controls require your active ambulance.");
        }
        entity.emergency.as_mut().ok_or("Emergency equipment unavailable.")?.set(mode, self.game.tick);
        Ok(())
    }
}
