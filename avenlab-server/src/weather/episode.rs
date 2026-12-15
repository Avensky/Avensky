//! A hurricane crossing is a window into the installed weather field. There is
//! no second wind generator and no client-supplied clock or enrollment list.
use super::{CYCLE, escape::Escape};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

pub(crate) const ROAD: &str = "bin-barrio-approach-0";
pub(crate) const ANCHOR: [f32; 3] = [87.8852, 2.9051, 134.74215];
const WARNING: f64 = 20.;
const CLEAR: f64 = 8.;
pub(crate) const TURN: [f32; 3] = [249.44323, 4.83529, 245.50030];
pub(crate) const BAYS: [[f32; 3]; 2] = [
    [227.18012, 4.83574, 252.20350],
    [247.31498, 4.83574, 268.65304],
];
pub(crate) const RADIUS: f32 = 4.;
pub(crate) const HOLD: u32 = 2;

#[derive(Clone, Debug, Serialize)]
pub struct Refuge {
    pub turn: [f32; 3],
    pub bays: [[f32; 3]; 2],
    pub radius: f32,
    pub hold_seconds: u32,
    pub secure_by: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Outcome { Survived, Missed, Disabled, Left }

#[derive(Clone, Serialize, Deserialize)]
pub(crate) struct Ledger {
    pub world_id: usize,
    pub map_revision: String,
    pub epoch: String,
    pub started_ms: u64,
    pub registration: String,
    pub careers: BTreeSet<String>,
    #[serde(default)]
    pub results: BTreeMap<String, Outcome>,
    #[serde(default, skip_serializing_if="Vec::is_empty")]
    pub debris: Vec<crate::physics::storm_debris::Record>,
}

impl Ledger {
    pub fn clock(&self, now_ms: u64) -> Clock {
        Clock {
            world_id: self.world_id,
            map_revision: self.map_revision.clone(),
            epoch: self.epoch.clone(),
            refuge: false, hurricane: true, escape: None,
            offset_s: now_ms.saturating_sub(self.started_ms) as f64 / 1000.,
        }
    }
}

pub(crate) struct Clock {
    pub world_id: usize,
    pub map_revision: String,
    pub epoch: String,
    pub offset_s: f64,
    pub refuge: bool,
    pub hurricane: bool,
    pub escape: Option<Escape>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Event {
    pub event_id: String,
    pub world_id: usize,
    pub map_revision: String,
    pub kind: &'static str,
    pub route_id: &'static str,
    pub anchor: [f32; 3],
    pub phase: &'static str,
    pub starts_at: f64,
    pub registration_ends_at: f64,
    pub phase_ends_at: f64,
    pub ends_at: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub refuge: Option<Refuge>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub escape: Option<Escape>,
}

impl Clock {
    pub fn at(&self, seconds: f64) -> Option<Event> {
        let c = &CYCLE.cyclone;
        let period = CYCLE.phase_seconds * CYCLE.phases.len() as f64 * c.cycles as f64;
        let ordinal = (seconds / period).floor();
        if let Some(escape) = self.escape
            && let Some(event) = escape.event(self, seconds, ordinal, period, CLEAR) {
            return Some(event);
        }
        if !self.hurricane { return None; }
        let pass = ordinal * period + c.pass_seconds;
        if seconds < pass - c.before_seconds - WARNING || seconds >= pass + c.after_seconds + CLEAR {
            return None;
        }
        // Project the road onto the linear cyclone track, then intersect the
        // three circles with that track. A glancing pass has no trial here.
        let dx = f64::from(ANCHOR[0]) - c.x;
        let dz = f64::from(ANCHOR[2]) - c.z;
        let speed2 = c.vx * c.vx + c.vz * c.vz;
        let t = (dx * c.vx + dz * c.vz) / speed2;
        let miss2 = (dx - c.vx * t).powi(2) + (dz - c.vz * t).powi(2);
        if !miss2.is_finite() || miss2 >= c.eye_radius.powi(2) { return None; }
        let half = |radius: f64| ((radius * radius - miss2) / speed2).sqrt();
        let closest = pass + t;
        let first = closest - half(c.outer_wall_radius);
        let eye = closest - half(c.eye_radius);
        let second = closest + half(c.eye_radius);
        let tail = closest + half(c.outer_wall_radius);
        let mut clear = closest + half(c.outer_radius);
        // The park-and-ride is downstream of the crossing. Use the last exit
        // of the outer wind field over either entire bay, including its rim.
        if self.refuge {
            for [x, _, z] in BAYS {
                let (x, z) = (f64::from(x) - c.x, f64::from(z) - c.z);
                let near = (x * c.vx + z * c.vz) / speed2;
                let d2 = (x - c.vx * near).powi(2) + (z - c.vz * near).powi(2);
                let span = (c.outer_radius + f64::from(RADIUS)).powi(2) - d2;
                if span > 0. { clear = clear.max(pass + near + (span / speed2).sqrt()); }
            }
        }
        let clear = clear.min(pass + c.after_seconds);
        let starts_at = first - WARNING;
        let ends_at = clear + CLEAR;
        if first <= pass - c.before_seconds || tail >= clear || seconds < starts_at || seconds >= ends_at {
            return None;
        }
        let (phase, phase_ends_at) = if seconds < first {
            ("warning", first)
        } else if seconds < eye {
            ("first_wall", eye)
        } else if seconds < second {
            ("eye", second)
        } else if seconds < tail {
            ("second_wall", tail)
        } else if seconds < clear {
            ("receding", clear)
        } else {
            ("all_clear", ends_at)
        };
        Some(Event {
            event_id: format!("hurricane-{ROAD}-{}-{}", self.epoch, ordinal as u64),
            world_id: self.world_id, map_revision: self.map_revision.clone(),
            kind: "hurricane", route_id: ROAD, anchor: ANCHOR, phase,
            starts_at, registration_ends_at: first, phase_ends_at, ends_at,
            escape: None,
            refuge: self.refuge.then_some(Refuge {
                turn: TURN, bays: BAYS, radius: RADIUS, hold_seconds: HOLD, secure_by: second,
            }),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn barrio_tracks_the_actual_wind_field_and_persists_across_wrap() {
        let ledger = Ledger {
            world_id: 9, map_revision: "a".repeat(64), epoch: "test".into(),
            started_ms: 1000, registration: String::new(), careers: BTreeSet::new(), results: BTreeMap::new(), debris: Vec::new(),
        };
        let clock = ledger.clock(1000);
        let warning = clock.at(625.).unwrap();
        assert!(clock.at(warning.starts_at - 0.001).is_none());
        assert_eq!(clock.at(warning.starts_at).unwrap().phase, "warning");
        assert_eq!(clock.at(warning.registration_ends_at).unwrap().phase, "first_wall");
        let sample = |s| super::super::cyclone_at(s, ANCHOR[0], ANCHOR[2]);
        for (s, phase) in [(641., "first_wall"), (656., "eye"), (671., "second_wall"), (680., "receding")] {
            let event = clock.at(s).unwrap();
            assert_eq!(event.event_id, warning.event_id);
            assert_eq!(event.phase, phase);
            assert_eq!(sample(s).unwrap().wall == 0., phase == "eye");
        }
        let clear = clock.at(warning.ends_at - 1.).unwrap();
        assert_eq!(clear.phase, "all_clear");
        assert!(sample(clear.ends_at - 1.).is_none());
        assert!(clock.at(clear.ends_at).is_none());
        let saved: Ledger = serde_json::from_slice(&serde_json::to_vec(&ledger).unwrap()).unwrap();
        let restored = saved.clock(657000);
        assert_eq!(restored.at(restored.offset_s).unwrap().event_id, warning.event_id);
        assert_ne!(restored.at(1856.).unwrap().event_id, warning.event_id);
    }
}
