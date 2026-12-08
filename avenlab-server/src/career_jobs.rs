use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Gig {
    Coder,
    Racing,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Activity {
    Diagnostic,
    Familiarization,
    TimeTrial,
    DailyLap,
    TeamRace,
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum DailyKind {
    Login,
    Lap,
    Casual,
    Competitive,
}

pub(crate) const DAY_SECONDS: u64 = 86_400;
pub(crate) const LAP_DAILY: u64 = 60;
pub(crate) const CASUAL_DAILY: u64 = 50;
pub(crate) const COMPETITIVE_DAILY: u64 = 90;

#[derive(Clone, Default, Deserialize, Serialize)]
#[serde(default)]
pub(crate) struct Daily {
    pub day: u64,
    pub streak: u32,
    pub last_login: u64,
    pub login: bool,
    pub lap: bool,
    pub casual: bool,
    pub competitive: bool,
}

impl Daily {
    pub fn visit(&mut self, day: u64) -> bool {
        if day <= self.last_login {
            return false;
        }
        self.roll(day);
        self.streak = if self.last_login.checked_add(1) == Some(day) {
            self.streak.saturating_add(1)
        } else {
            1
        };
        self.last_login = day;
        true
    }

    pub fn roll(&mut self, day: u64) {
        if self.day >= day {
            return;
        }
        self.day = day;
        self.login = false;
        self.lap = false;
        self.casual = false;
        self.competitive = false;
    }

    pub fn login_amount(&self) -> u64 {
        match self.streak {
            0 | 1 => 25,
            2 => 35,
            3 => 50,
            4 => 60,
            5 => 75,
            6 => 90,
            _ => 120,
        }
    }

    pub fn award(&mut self, kind: DailyKind, day: u64, balance: u64) -> Option<(u64, u64)> {
        if day < self.day {
            return None;
        }
        self.roll(day);
        let login_amount = self.login_amount();
        let (earned, amount) = match kind {
            DailyKind::Login if self.last_login == day => (&mut self.login, login_amount),
            DailyKind::Login => return None,
            DailyKind::Lap => (&mut self.lap, LAP_DAILY),
            DailyKind::Casual => (&mut self.casual, CASUAL_DAILY),
            DailyKind::Competitive => (&mut self.competitive, COMPETITIVE_DAILY),
        };
        if *earned {
            return None;
        }
        let next = balance.checked_add(amount)?;
        *earned = true;
        Some((next, amount))
    }

    pub fn view(&self, timestamp: u64) -> serde_json::Value {
        let day = timestamp / DAY_SECONDS;
        let mut daily = self.clone();
        daily.roll(day);
        if daily.last_login.saturating_add(1) < day {
            daily.streak = 0;
        }
        serde_json::json!({
            "day": daily.day, "streak": daily.streak, "last_login": daily.last_login,
            "login": daily.login, "lap": daily.lap, "casual": daily.casual, "competitive": daily.competitive,
            "login_amount": daily.login_amount(), "lap_amount": LAP_DAILY,
            "casual_amount": CASUAL_DAILY, "competitive_amount": COMPETITIVE_DAILY,
            "reset_at": (day + 1) * DAY_SECONDS
        })
    }
}

#[derive(Clone, Default, Deserialize, Serialize)]
#[serde(default)]
pub(crate) struct Career {
    pub gig: Option<Gig>,
    pub diagnostic_done: bool,
    pub lap_done: bool,
    pub diagnostics: u32,
    pub time_trials: u32,
    pub best_lap_ms: Option<u32>,
    pub last_receipt: Option<Receipt>,
}

#[derive(Clone, Deserialize, Serialize)]
pub(crate) struct Receipt {
    pub attempt: String,
    pub activity: Activity,
    pub avb: u64,
    pub bonus: u64,
    pub lap_ms: Option<u32>,
}

impl Career {
    pub fn is_empty(&self) -> bool {
        self.gig.is_none() && self.last_receipt.is_none()
    }

    pub fn select(&mut self, gig: Gig) -> Result<bool, &'static str> {
        match self.gig {
            Some(current) if current == gig => Ok(false),
            Some(_) => Err("This character has already chosen a side gig."),
            None => {
                self.gig = Some(gig);
                Ok(true)
            }
        }
    }

    pub fn permits(&self, activity: Activity) -> bool {
        match activity {
            Activity::Diagnostic => !self.diagnostic_done || self.gig == Some(Gig::Coder),
            Activity::Familiarization => self.diagnostic_done && !self.lap_done,
            Activity::TimeTrial => self.lap_done && self.gig == Some(Gig::Racing),
            Activity::DailyLap => true,
            Activity::TeamRace => false,
        }
    }

    pub fn racing_bonus(&self) -> u64 {
        match self.time_trials {
            0..=1 => 15,
            2..=4 => 30,
            _ => 50,
        }
    }

    pub fn settle(
        &mut self,
        activity: Activity,
        attempt: String,
        lap_ms: Option<u32>,
        cash: u64,
        daily: &mut Daily,
        day: u64,
    ) -> Option<u64> {
        if !self.permits(activity)
            || self
                .last_receipt
                .as_ref()
                .is_some_and(|r| r.attempt == attempt)
        {
            return None;
        }
        let (base, bonus) = match activity {
            Activity::Diagnostic if self.diagnostic_done => (45, 15),
            Activity::Diagnostic => (45, 0),
            Activity::Familiarization => (30, 0),
            Activity::TimeTrial => (70, self.racing_bonus()),
            Activity::DailyLap => (LAP_DAILY, 0),
            Activity::TeamRace => return None,
        };
        let balance = if activity == Activity::DailyLap {
            daily.award(DailyKind::Lap, day, cash)?.0
        } else {
            cash.checked_add(base + bonus)?
        };
        match activity {
            Activity::Diagnostic => {
                self.diagnostic_done = true;
                self.diagnostics = self.diagnostics.saturating_add(1);
            }
            Activity::Familiarization => self.lap_done = true,
            Activity::TimeTrial => self.time_trials = self.time_trials.saturating_add(1),
            Activity::DailyLap => {}
            Activity::TeamRace => return None,
        }
        if let Some(time) = lap_ms {
            self.best_lap_ms = Some(self.best_lap_ms.map_or(time, |best| best.min(time)));
        }
        self.last_receipt = Some(Receipt {
            attempt,
            activity,
            avb: base + bonus,
            bonus,
            lap_ms,
        });
        Some(balance)
    }

    pub fn view(&self) -> serde_json::Value {
        let mut data = serde_json::to_value(self).expect("serializable career jobs");
        data["racing_bonus"] = self.racing_bonus().into();
        data
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn career_jobs_keep_one_gig_and_pay_racing_promotions() {
        let mut career = Career::default();
        let mut daily = Daily::default();
        assert!(career.select(Gig::Racing).unwrap());
        assert!(!career.select(Gig::Racing).unwrap());
        assert!(career.select(Gig::Coder).is_err());
        assert_eq!(
            career.settle(
                Activity::TimeTrial,
                "early".into(),
                Some(10000),
                0,
                &mut daily,
                20
            ),
            None
        );
        assert_eq!(
            career.settle(Activity::Diagnostic, "fix".into(), None, 0, &mut daily, 20),
            Some(45)
        );
        assert_eq!(
            career.settle(
                Activity::Familiarization,
                "lap".into(),
                Some(14000),
                45,
                &mut daily,
                20
            ),
            Some(75)
        );
        for (i, bonus) in [15, 15, 30, 30, 30, 50].into_iter().enumerate() {
            let id = format!("trial-{i}");
            assert_eq!(
                career.settle(
                    Activity::TimeTrial,
                    id.clone(),
                    Some(12000),
                    0,
                    &mut daily,
                    20
                ),
                Some(70 + bonus)
            );
            assert_eq!(
                career.settle(Activity::TimeTrial, id, Some(11000), 0, &mut daily, 20),
                None
            );
        }
        assert_eq!(career.best_lap_ms, Some(12000));
    }

    #[test]
    fn career_jobs_daily_rollover_preserves_streak_and_blocks_duplicate_categories() {
        let mut daily = Daily::default();
        assert!(daily.visit(20));
        assert_eq!(daily.award(DailyKind::Login, 20, 0), Some((25, 25)));
        assert!(!daily.visit(20));
        assert_eq!(daily.award(DailyKind::Login, 20, 25), None);
        assert_eq!(daily.award(DailyKind::Casual, 20, 25), Some((75, 50)));
        assert_eq!(daily.award(DailyKind::Competitive, 20, 75), Some((165, 90)));
        assert!(daily.visit(21));
        assert_eq!(daily.award(DailyKind::Login, 21, 165), Some((200, 35)));
        assert_eq!(daily.award(DailyKind::Casual, 20, 0), None);
        assert!(daily.visit(23));
        assert_eq!(daily.streak, 1);
    }
}
