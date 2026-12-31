//! Veyrite is a crafting material. Each milestone already has a durable,
//! server-authored proof on this character. Reading those proofs also works
//! for older careers without replaying a quest or minting a second reward.
use super::progression::Progression;
use crate::{harbor_delivery, rookie_cup};

/// Lifetime yield. The garage deducts committed uses from this total.
pub(crate) fn veyrite_earned(p: &Progression) -> u64 {
    let delivery = p.harbor_delivery.receipt.as_ref().is_some_and(|receipt| {
        receipt.key == harbor_delivery::REWARD_KEY && !receipt.attempt.is_empty()
    });
    // The diagnostic unlocks One More Lap. Daily and practice laps do not
    // complete the introduction, and repeat shifts replace the last receipt.
    let club = p.driving_jobs.diagnostic_done && p.driving_jobs.lap_done;
    let cup = p.rookie_cup_title.as_ref().is_some_and(|title| {
        title.vehicle_id == rookie_cup::VEHICLE_ID && !title.heat_id.is_empty()
    });
    u64::from(delivery) + u64::from(club) + 2 * u64::from(cup)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::career_jobs::{Activity, Daily, Gig};

    #[test]
    fn old_delivery_and_first_cup_win_count_once_per_character() {
        let mut p: Progression = serde_json::from_value(serde_json::json!({
            "cash": 500,
            "harbor_delivery": {"receipt": {
                "key": harbor_delivery::REWARD_KEY, "attempt": "inez-1",
                "world_id": 2, "revision": "prior-map", "generation": 7,
                "amount": 500, "committed_at": 25
            }}
        })).unwrap();
        assert_eq!(veyrite_earned(&p), 1);
        assert!(rookie_cup::award(&mut p, "heat-1", 60_000, 81).is_some());
        assert_eq!(veyrite_earned(&p), 3);
        let mut restored: Progression =
            serde_json::from_value(serde_json::to_value(p).unwrap()).unwrap();
        assert!(rookie_cup::award(&mut restored, "heat-2", 55_000, 161).is_none());
        assert_eq!(veyrite_earned(&restored), 3);
        assert_eq!(restored.cash, 500 + rookie_cup::FIRST_WIN_AVB);
        assert_eq!(veyrite_earned(&Progression::default()), 0);
        restored.harbor_delivery.receipt.as_mut().unwrap().key = "unrelated".into();
        restored.rookie_cup_title.as_mut().unwrap().vehicle_id = "brz".into();
        assert_eq!(veyrite_earned(&restored), 0);
    }

    #[test]
    fn one_more_lap_tracks_completion_even_after_a_new_job_receipt() {
        let mut p = Progression::default();
        p.driving_jobs.select(Gig::Racing).unwrap();
        let mut daily = Daily::default();
        for (id, activity, expected) in [
            ("daily", Activity::DailyLap, 0),
            ("log", Activity::Diagnostic, 0),
            ("intro", Activity::Familiarization, 1),
            ("timed", Activity::TimeTrial, 1),
        ] {
            p.cash = p.driving_jobs.settle(
                activity, id.into(), Some(61_000), p.cash, &mut daily, 1,
            ).unwrap();
            assert_eq!(veyrite_earned(&p), expected);
        }
        let restored: Progression =
            serde_json::from_value(serde_json::to_value(p).unwrap()).unwrap();
        assert_eq!(veyrite_earned(&restored), 1);
    }
}
