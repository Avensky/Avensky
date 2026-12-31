//! One shared, request-operated rail shuttle. A departure changes only the
//! room timetable. It never repositions a player, grants a fare or spawns a car.
use super::*;

const TRAVEL: f64 = 50.;
const DWELL: f64 = 8.;

#[derive(Clone, Copy, Debug, serde::Serialize)]
pub(crate) struct Departure {
    pub start: f64,
    pub outbound: bool,
}

fn dispatch(previous: Option<Departure>, expected: Option<f64>, now: f64) -> Result<Departure, String> {
    if previous.map(|trip| trip.start) != expected {
        return Err("The trolley has already been dispatched.".into());
    }
    if previous.is_some_and(|trip| now < trip.start + TRAVEL + DWELL) {
        return Err("Wait for the trolley to finish boarding.".into());
    }
    Ok(Departure { start: now, outbound: previous.is_none_or(|trip| !trip.outbound) })
}

impl Server {
    pub(super) async fn depart_trolley(&self, player: &str, request: &Value) -> Result<Value, String> {
        if !self.private_staging || request.as_object().is_none_or(|fields| fields.keys().any(|key|
            !matches!(key.as_str(), "type" | "action" | "request_id" | "world_id" | "previous")))
        {
            return Err("Invalid regional trolley request.".into());
        }
        let expected = match request.get("previous") {
            Some(Value::Null) => None,
            Some(Value::Number(n)) => Some(n.as_f64().ok_or("Invalid timetable.")?),
            _ => return Err("Missing timetable.".into()),
        };
        // Reuse the signed installation check under Server's social operation
        // lock. Never accept a map, station, clock or direction from a client.
        let receipt = self.regional_installation(player, request).await?;
        if receipt["world_id"] != receipt["main_world_id"] || receipt["native"]["palm_west"] != 1 {
            return Err("Enter the current San Diego–Baja Free Drive room.".into());
        }
        let runtime = self.runtime(player).await?;
        let mut room = runtime.lock().await;
        if room.mixed_live.as_ref().is_none_or(|live| live.installation()["halted"] != false)
            || request["world_id"].as_u64() != Some(room.game.room_id as u64)
            || !room.game.clients.contains_key(player)
            || !room.physics.vehicles.get(player).and_then(|v| room.physics.bodies.get(v.body))
                .is_some_and(|b| b.linvel().norm() < 0.5)
        {
            return Err("Stop your vehicle before dispatching the trolley.".into());
        }
        let now = room.game.tick as f64 / crate::physics::SIMULATION_HZ;
        let trip = dispatch(room.physics.logan_trolley, expected, now)?;
        room.physics.logan_trolley = Some(trip);
        Ok(json!({"departure":trip, "world_id":room.game.room_id}))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn regional_trolley_serializes_departures_and_holds_both_terminals() {
        let a = dispatch(None, None, 0.).unwrap();
        assert!(a.outbound);
        for t in [0., 34., 50., 57.999] {
            assert!(dispatch(Some(a), Some(a.start), t).is_err());
        }
        assert!(dispatch(Some(a), None, 58.).is_err());
        let b = dispatch(Some(a), Some(a.start), 58.).unwrap();
        assert!(!b.outbound);
        assert!(dispatch(Some(b), Some(a.start), 120.).is_err());
        assert!(dispatch(Some(b), Some(b.start), 120.).unwrap().outbound);
    }
}
