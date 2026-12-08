//! Authoritative, bounded NPC Ride Share boarding and exit transitions.
//! The server alone decides when a stopped car can transfer passengers;
//! animation samples cannot assign seats, complete fares or alter room state.
use serde::Serialize;

pub(super) const APPROACH_SECONDS: f32 = 1.4;
pub(super) const BOARD_SECONDS_PER_PERSON: f32 = 1.05;
pub(super) const EXIT_SECONDS: f32 = 2.4;
const MAX_PARTY: usize = 6;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum Phase {
    Waiting,
    Approaching,
    Boarding,
    Onboard,
    Exiting,
}

#[derive(Clone, Debug, Serialize)]
pub(super) struct NpcParty {
    pub(super) phase: Phase,
    pub(super) elapsed: f32,
    pub(super) boarded: usize,
    #[serde(skip)]
    total: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) exit_origin: Option<[f32; 3]>,
}

#[derive(Debug, PartialEq, Eq)]
pub(super) enum Advance {
    NoChange,
    ReadyToRide,
    ExitComplete,
    ResetAtCurb,
}

impl NpcParty {
    pub(super) fn new(total: usize) -> Option<Self> {
        (1..=MAX_PARTY).contains(&total).then_some(Self {
            phase: Phase::Waiting,
            elapsed: 0.,
            boarded: 0,
            total,
            exit_origin: None,
        })
    }

    pub(super) fn request_pickup(&mut self) -> Result<(), &'static str> {
        match self.phase {
            Phase::Waiting => {
                self.phase = Phase::Approaching;
                self.elapsed = 0.;
                Ok(())
            }
            Phase::Approaching | Phase::Boarding | Phase::Onboard => Ok(()),
            Phase::Exiting => Err("Allow passengers to finish exiting before starting another pickup."),
        }
    }

    pub(super) fn exit_at(&mut self, position: [f32; 3]) {
        self.phase = Phase::Exiting;
        self.elapsed = 0.;
        self.exit_origin = Some(position);
        self.boarded = 0;
    }

    /// Only a grounded, stopped vehicle still at the authorized curb advances
    /// boarding. Leaving too soon returns the not-yet-seated group to the curb;
    /// a cancellation never accidentally earns a fare.
    pub(super) fn advance(&mut self, dt: f32, safe_pickup: bool) -> Advance {
        let dt = if dt.is_finite() { dt.clamp(0., 0.1) } else { 0. };
        match self.phase {
            Phase::Waiting | Phase::Onboard => Advance::NoChange,
            Phase::Approaching | Phase::Boarding if !safe_pickup => {
                self.phase = Phase::Waiting;
                self.elapsed = 0.;
                self.boarded = 0;
                Advance::ResetAtCurb
            }
            Phase::Approaching => {
                self.elapsed += dt;
                if self.elapsed + 0.0001 >= APPROACH_SECONDS {
                    self.elapsed = (self.elapsed - APPROACH_SECONDS).max(0.);
                    self.phase = Phase::Boarding;
                }
                Advance::NoChange
            }
            Phase::Boarding => {
                self.elapsed += dt;
                self.boarded = ((self.elapsed / BOARD_SECONDS_PER_PERSON).floor() as usize).min(self.total);
                if self.boarded == self.total {
                    self.phase = Phase::Onboard;
                    self.elapsed = 0.;
                    Advance::ReadyToRide
                } else {
                    Advance::NoChange
                }
            }
            Phase::Exiting => {
                self.elapsed += dt;
                if self.elapsed + 0.0001 >= EXIT_SECONDS {
                    Advance::ExitComplete
                } else {
                    Advance::NoChange
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn entire_group_boards_only_while_driver_holds_at_registered_pickup() {
        let mut party = NpcParty::new(4).unwrap();
        assert_eq!(party.phase,Phase::Waiting);
        party.request_pickup().unwrap();
        for _ in 0..15 { party.advance(0.1,true); }
        assert_eq!(party.phase,Phase::Boarding);
        assert_eq!(party.boarded,0);
        let mut ready = false;
        for _ in 0..45 {
            ready |= party.advance(0.1,true)==Advance::ReadyToRide;
        }
        assert!(ready);
        assert_eq!(party.phase,Phase::Onboard);
        assert_eq!(party.boarded,4);
        assert_eq!(party.advance(1.,false),Advance::NoChange);
        assert_eq!(party.request_pickup(),Ok(()));
    }

    #[test]
    fn moving_before_the_last_passenger_resets_to_waiting_without_seats() {
        let mut party=NpcParty::new(3).unwrap();
        party.request_pickup().unwrap();
        for _ in 0..30 {party.advance(0.1,true);}
        assert!(party.boarded>0);
        assert_eq!(party.advance(0.1,false),Advance::ResetAtCurb);
        assert_eq!(party.phase,Phase::Waiting);
        assert_eq!(party.boarded,0);
        party.request_pickup().unwrap();
        assert_eq!(party.phase,Phase::Approaching);
    }

    #[test]
    fn exiting_is_bounded_and_does_not_require_car_to_remain_at_curb() {
        let mut party=NpcParty::new(6).unwrap();
        party.request_pickup().unwrap();
        for _ in 0..90 {party.advance(0.1,true);}
        assert_eq!(party.phase,Phase::Onboard);
        party.exit_at([140.,2.,-90.]);
        assert_eq!(party.phase,Phase::Exiting);
        assert_eq!(party.boarded,0);
        assert_eq!(party.exit_origin,Some([140.,2.,-90.]));
        for _ in 0..23 {
            assert_eq!(party.advance(0.1,false),Advance::NoChange);
        }
        assert_eq!(party.advance(0.1,false),Advance::ExitComplete);
        assert!(party.request_pickup().is_err());
    }

    #[test]
    fn invalid_party_sizes_and_invalid_ticks_cannot_advance_transitions() {
        assert!(NpcParty::new(0).is_none());
        assert!(NpcParty::new(7).is_none());
        let mut party=NpcParty::new(1).unwrap();
        party.request_pickup().unwrap();
        assert_eq!(party.advance(f32::NAN,true),Advance::NoChange);
        assert_eq!(party.elapsed,0.);
        assert_eq!(party.advance(f32::INFINITY,true),Advance::NoChange);
        assert_eq!(party.elapsed,0.);
        assert_eq!(party.advance(1000.,true),Advance::NoChange);
        assert_eq!(party.elapsed,0.1);
    }
}
