//! Persistable, server-owned character checkpoint. Not a client teleport API.
//! A caller must validate ground contact, garage access and world membership before writing.
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct WorldResume {
    pub world_id: usize,
    pub world_map: String,
    pub district_id: String,
    pub position: [f32; 3],
    pub yaw: f32,
    pub garage_id: Option<String>,
    pub kind: ResumeKind,
    pub revision: u64,
    /// Only the simulation records a trip. Existing bay and title records
    /// have no trip and are still resolved against installed markers.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub trip: Option<Trip>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Trip {
    pub vehicle: String,
    pub copy: u32,
    /// When walking, position/yaw are the person's. Preserve the actual
    /// parked car separately so returning on foot never summons it.
    pub parked: Option<[f32; 4]>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ResumeKind { Street, Garage, Parking, Recovery }

fn identifier(s: &str) -> bool {
    !s.is_empty() && s.len() <= 80 &&
        s.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'_' || c == b'-')
}

impl WorldResume {
    /// Strict schema check; do not accept untrusted XYZ as spawn authority.
    pub fn valid(&self) -> bool {
        self.world_id > 0 && identifier(&self.world_map) &&
        identifier(&self.district_id) && self.position.iter().all(|n| n.is_finite() && n.abs() < 1_000_000.0) &&
        self.yaw.is_finite() && self.garage_id.as_deref().is_none_or(identifier) &&
            self.trip.as_ref().is_none_or(|trip| self.kind == ResumeKind::Street &&
                identifier(&trip.vehicle) &&
                trip.parked.is_none_or(|p| p.iter().all(|v| v.is_finite() && v.abs() < 1_000_000.)))
    }

    /// Recheck the live main-world assignment before ever exposing a saved spot.
    pub fn for_world(&self, world_id: usize, map_id: &str) -> bool {
        self.valid() && self.world_id == world_id && self.world_map == map_id
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn checkpoint() -> WorldResume {
        WorldResume { world_id: 7, world_map: "binational_practice".into(),
            district_id: "downtown".into(), position: [15.0, 0.8, 8.0],
            yaw: 0.4, garage_id: Some("downtown_home".into()),
            kind: ResumeKind::Garage, revision: 1, trip: None }
    }
    #[test]
    fn rejects_untrusted_positions_or_other_worlds() {
        let good = checkpoint();
        assert!(good.for_world(7, "binational_practice"));
        assert!(!good.for_world(8, "binational_practice"));
        assert!(!good.for_world(7, "harbor_loop"));
        let mut bad = good.clone();
        bad.position[0] = f32::NAN;
        assert!(!bad.valid());
        bad = good.clone();
        bad.garage_id = Some("../../other".into());
        assert!(!bad.valid());
    }
    #[test]
    fn walking_keeps_the_parked_car_and_checks_both_poses() {
        let mut saved = checkpoint();
        saved.kind = ResumeKind::Street;
        saved.garage_id = None;
        saved.trip = Some(Trip { vehicle: "brz".into(), copy: 2, parked: Some([5., 1., 2., 0.5]) });
        let bytes = serde_json::to_vec(&saved).unwrap();
        let mut restored: WorldResume = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(restored, saved);
        assert!(restored.valid());
        restored.trip.as_mut().unwrap().parked.as_mut().unwrap()[0] = f32::INFINITY;
        assert!(!restored.valid());
    }

    #[test]
    fn serde_round_trip_and_legacy_optional_fields() {
        let saved = checkpoint();
        let json = serde_json::to_value(&saved).unwrap();
        assert_eq!(serde_json::from_value::<WorldResume>(json).unwrap(), saved);
    }
}
