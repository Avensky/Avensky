//! The one-time Borrowed Keys prize, stored on the character who drove the heat.
use serde::{Deserialize, Serialize};

pub(crate) const VEHICLE_ID: &str = "ae86";
pub(crate) const LOANER_ID: &str = "brz";
pub(crate) const FIRST_WIN_AVB: u64 = 200;

#[derive(Clone, Serialize, Deserialize)]
pub(crate) struct Title {
    pub heat_id: String,
    pub vehicle_id: String,
    pub issued_at: u64,
    pub lap_ms: u32,
    pub avb: u64,
}

pub(crate) fn award(
    career: &mut crate::alpha::progression::Progression,
    heat_id: &str,
    lap_ms: u32,
    now: u64,
) -> Option<u64> {
    if career.rookie_cup_title.is_some() {
        return None;
    }
    let cash = career.cash.saturating_add(FIRST_WIN_AVB);
    let avb = cash - career.cash;
    career.cash = cash;
    career.rookie_cup_title = Some(Title {
        heat_id: heat_id.into(),
        vehicle_id: VEHICLE_ID.into(),
        issued_at: now,
        lap_ms,
        avb,
    });
    Some(avb)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::alpha::progression::Progression;

    #[test]
    fn title_and_first_win_cash_survive_reload_without_a_second_grant() {
        let mut career: Progression = serde_json::from_str(r#"{"cash":90}"#).unwrap();
        assert!(career.rookie_cup_title.is_none());
        assert_eq!(award(&mut career, "first-heat", 24_000, 1), Some(FIRST_WIN_AVB));

        let mut restored: Progression =
            serde_json::from_value(serde_json::to_value(career).unwrap()).unwrap();
        assert_eq!(award(&mut restored, "second-heat", 23_000, 2), None);
        assert_eq!(restored.cash, 90 + FIRST_WIN_AVB);
        let title = restored.rookie_cup_title.unwrap();
        assert_eq!(title.heat_id, "first-heat");
        assert_eq!(title.vehicle_id, VEHICLE_ID);
        assert_eq!(title.lap_ms, 24_000);
    }
}
