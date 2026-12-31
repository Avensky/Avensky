use crate::career_course::Owner;
use crate::physics::SIMULATION_HZ;
use serde_json::{Value, json};

const COUNTDOWN: u64 = 3 * SIMULATION_HZ as u64;

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Format {
    Teams(usize),
    RookieCup,
}

impl Format {
    fn team_size(self) -> usize {
        match self {
            Self::Teams(size) => size,
            Self::RookieCup => 1,
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Phase {
    Lobby,
    Countdown(u64),
    Running { deadline: u64 },
    Settling(u64),
    Results,
}

#[derive(Clone)]
pub(crate) struct Racer {
    pub player: String,
    pub name: String,
    pub owner: Owner,
    pub slot: usize,
    pub place: Option<usize>,
    pub lap_ms: Option<u32>,
    pub withdrawn: bool,
    pub payout: Option<u64>,
}

impl Racer {
    pub fn new(player: &str, name: String, owner: Owner, slot: usize) -> Self {
        Self {
            player: player.into(),
            name,
            owner,
            slot,
            place: None,
            lap_ms: None,
            withdrawn: false,
            payout: None,
        }
    }

    pub fn team(&self) -> usize {
        self.slot % 2
    }
}

pub(crate) struct Heat {
    pub id: String,
    pub format: Format,
    pub phase: Phase,
    pub racers: Vec<Racer>,
    pub invite: Option<RookieInvite>,
    duration: u64,
}

pub(crate) struct RookieInvite {
    pub guest_player: String,
    pub guest_profile: String,
    pub guest_name: String,
    pub expires_at: u64,
}

impl Heat {
    pub fn new(id: String, format: Format, deadline_seconds: u32) -> Self {
        Self {
            id,
            format,
            phase: Phase::Lobby,
            racers: Vec::new(),
            invite: None,
            duration: u64::from(deadline_seconds) * SIMULATION_HZ as u64,
        }
    }

    pub fn next_slot(&self) -> Option<usize> {
        (0..self.format.team_size() * 2)
            .find(|slot| !self.racers.iter().any(|racer| racer.slot == *slot))
    }

    pub fn add(&mut self, racer: Racer, tick: u64) {
        self.racers.push(racer);
        if self.racers.len() == self.format.team_size() * 2 {
            self.phase = Phase::Countdown(tick + COUNTDOWN);
        }
    }

    pub fn holds_grid(&self, player: &str) -> bool {
        matches!(self.phase, Phase::Lobby | Phase::Countdown(_))
            && self.racers.iter().any(|racer| racer.player == player)
    }

    pub fn driving(&self, player: &str) -> bool {
        matches!(self.phase, Phase::Running { .. })
            && self
                .racers
                .iter()
                .any(|racer| racer.player == player && !racer.withdrawn && racer.place.is_none())
    }

    pub fn withdraw(&mut self, player: &str) -> bool {
        if matches!(self.phase, Phase::Lobby | Phase::Countdown(_)) {
            if let Some(invite) = &self.invite {
                if player != invite.guest_player && !self.holds_grid(player) {
                    return false;
                }
                self.racers.clear();
                self.invite = None;
                self.phase = Phase::Lobby;
                return true;
            }
            let before = self.racers.len();
            self.racers.retain(|racer| racer.player != player);
            if self.racers.len() == before {
                return false;
            }
            self.phase = Phase::Lobby;
            return true;
        }
        if !self.driving(player) {
            return false;
        }
        self.racers
            .iter_mut()
            .find(|racer| racer.player == player)
            .unwrap()
            .withdrawn = true;
        true
    }

    pub fn resume(&mut self, old: &str, new: &str) {
        if let Some(racer) = self.racers.iter_mut().find(|racer| racer.player == old) {
            racer.player = new.into();
        }
    }

    pub fn pending_invite(&self) -> Option<&RookieInvite> {
        self.invite.as_ref().filter(|_| self.phase == Phase::Lobby)
    }

    pub fn start(&mut self, tick: u64) -> Option<u64> {
        let Phase::Countdown(started) = self.phase else {
            return None;
        };
        if tick < started {
            return None;
        }
        self.invite = None;
        self.phase = Phase::Running {
            deadline: started + self.duration,
        };
        Some(started)
    }

    pub fn finish(&mut self, player: &str, lap_ms: u32) {
        if !self.driving(player) {
            return;
        }
        let place = self
            .racers
            .iter()
            .filter(|racer| racer.place.is_some())
            .count()
            + 1;
        let racer = self
            .racers
            .iter_mut()
            .find(|racer| racer.player == player)
            .unwrap();
        racer.place = Some(place);
        racer.lap_ms = Some(lap_ms);
    }

    pub fn close(&mut self, tick: u64, day: u64) -> bool {
        let Phase::Running { deadline, .. } = self.phase else {
            return false;
        };
        if tick < deadline
            && self
                .racers
                .iter()
                .any(|racer| racer.place.is_none() && !racer.withdrawn)
        {
            return false;
        }
        for racer in &mut self.racers {
            if racer.place.is_none() {
                racer.withdrawn = true;
            }
        }
        self.phase = Phase::Settling(day);
        true
    }

    fn scores(&self) -> [usize; 2] {
        let mut scores = [0; 2];
        for racer in &self.racers {
            if let Some(place) = racer.place {
                scores[racer.team()] += self.format.team_size() * 2 + 1 - place;
            }
        }
        scores
    }

    pub fn view(&self, player: &str, tick: u64) -> Value {
        let (phase, seconds) = match self.phase {
            Phase::Lobby => ("lobby", None),
            Phase::Countdown(start) => (
                "countdown",
                Some(start.saturating_sub(tick).div_ceil(SIMULATION_HZ as u64)),
            ),
            Phase::Running { deadline, .. } => (
                "running",
                Some(deadline.saturating_sub(tick).div_ceil(SIMULATION_HZ as u64)),
            ),
            Phase::Settling(_) => ("settling", None),
            Phase::Results => ("results", None),
        };
        let scores = self.scores();
        let winner = if phase == "results" {
            Some(match scores[0].cmp(&scores[1]) {
                std::cmp::Ordering::Greater => "red",
                std::cmp::Ordering::Less => "blue",
                std::cmp::Ordering::Equal => "draw",
            })
        } else {
            None
        };
        let racers: Vec<_> = self.racers.iter().map(|racer| json!({
            "slot":racer.slot, "name":racer.name, "team":if racer.team() == 0 { "red" } else { "blue" },
            "place":racer.place, "lap_ms":racer.lap_ms, "withdrawn":racer.withdrawn,
        })).collect();
        let invite = self.pending_invite().map(|invite| {
            if player == invite.guest_player {
                json!({"state":"received"})
            } else if self.holds_grid(player) {
                json!({"state":"sent","name":invite.guest_name})
            } else {
                json!({"state":"reserved"})
            }
        });
        json!({"id":self.id, "size":self.format.team_size(), "rookie_cup":self.format == Format::RookieCup,
            "phase":phase, "seconds":seconds, "scores":scores,
            "winner":winner, "racers":racers, "invite":invite,
            "you":self.racers.iter().find(|racer| racer.player == player)
                .map(|racer| json!({"slot":racer.slot,"payout":racer.payout}))})
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn racer(slot: usize) -> Racer {
        Racer::new(
            &slot.to_string(),
            format!("Driver {slot}"),
            Owner {
                profile: slot.to_string(),
                career: "career".into(),
            },
            slot,
        )
    }

    #[test]
    fn rookie_invite_is_personal_and_releases_both_grid_slots_on_decline() {
        let mut heat = Heat::new("heat".into(), Format::RookieCup, 120);
        heat.add(racer(0), 10);
        heat.invite = Some(RookieInvite {
            guest_player: "1".into(),
            guest_profile: "1".into(),
            guest_name: "Driver 1".into(),
            expires_at: 120,
        });
        assert_eq!(heat.view("0", 10)["invite"], json!({"state":"sent","name":"Driver 1"}));
        assert_eq!(heat.view("1", 10)["invite"], json!({"state":"received"}));
        assert_eq!(heat.view("2", 10)["invite"], json!({"state":"reserved"}));
        assert!(!heat.withdraw("2"));
        assert!(heat.withdraw("1"));
        assert!(heat.racers.is_empty());
        assert!(heat.pending_invite().is_none());
    }

    #[test]
    fn casual_team_race_uses_balanced_full_grids_and_only_pays_finishers() {
        for size in [3, 5] {
            let mut heat = Heat::new("heat".into(), Format::Teams(size), 120);
            for slot in 0..size * 2 {
                assert_eq!(heat.next_slot(), Some(slot));
                heat.add(racer(slot), 10);
            }
            assert_eq!(heat.racers.iter().filter(|r| r.team() == 0).count(), size);
            assert!(heat.holds_grid("0"));
            assert_eq!(heat.start(10 + COUNTDOWN - 1), None);
            assert!(heat.withdraw("0"));
            assert_eq!(heat.next_slot(), Some(0));
            heat.add(racer(0), 20);
            let kick = 20 + COUNTDOWN;
            assert_eq!(heat.start(kick), Some(kick));
            heat.finish("0", 20_000);
            heat.finish("0", 21_000);
            heat.finish("1", 22_000);
            assert_eq!(heat.scores(), [size * 2, size * 2 - 1]);
            assert!(!heat.close(kick + 1, 20));
            assert!(heat.close(kick + heat.duration, 20));
            assert!(
                heat.racers
                    .iter()
                    .filter(|r| r.place.is_none())
                    .all(|r| r.withdrawn)
            );
        }
    }
}
