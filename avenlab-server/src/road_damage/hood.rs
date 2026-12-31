//! One rear hinge axis per damaged hood. The server integrates angular motion
//! and publishes whole degrees. Only the client spawns short-lived debris.
const LOOSE: u16 = 2 << 12;
const GONE: u16 = 3 << 12;
const STOP: f32 = 80.0_f32.to_radians();
const GAP: f32 = 4.0_f32.to_radians();
pub(super) const BREAK_SPEED: f32 = 13.;

#[derive(Clone, Copy, Debug, Default)]
pub(crate) enum Hood {
    #[default]
    Rest,
    Open {
        angle: f32,
        rate: f32,
        strain: f32,
        broken: bool,
    },
    Tied,
    Tossed,
}

impl Hood {
    pub(crate) fn wire(&self) -> Option<u8> {
        match *self {
            Self::Rest => None,
            Self::Open { angle, .. } => Some(angle.to_degrees().round().clamp(1., 80.) as u8),
            Self::Tied => Some(81),
            Self::Tossed => Some(82),
        }
    }

    pub(crate) fn handle(&mut self, parts: &mut u16, tie: bool) -> Result<(), &'static str> {
        if *parts & GONE != LOOSE || !matches!(self, Self::Open { broken: false, .. }) {
            return Err("Only a loose hood with working hinges can be secured or removed.");
        }
        if tie {
            *self = Self::Tied;
        } else {
            *parts |= GONE;
            *self = Self::Tossed;
        }
        Ok(())
    }

    /// `parts` already contains the solver's proposed damage state. A distinct
    /// destructive hit tears the latch first, then swings the panel up before
    /// separation. Repeated contact in one scrape cannot count as a new hit.
    pub(super) fn step(&mut self, old: u16, parts: &mut u16, impact: f32, forward: f32, dt: f32) {
        if old & GONE == GONE || *parts & GONE < LOOSE {
            return;
        }
        let release = *parts & GONE == GONE;
        let tied = matches!(self, Self::Tied);
        if tied && !release {
            return;
        }
        // A tie-down absorbs one moderate hit. A severe impact can rip
        // through both the straps and the hinges in the same collision.
        let tear = release && (!tied || impact >= BREAK_SPEED);
        let (mut angle, mut rate, mut strain, broken) = match *self {
            Self::Open { angle, rate, strain, broken } => (angle, rate, strain, broken || tear),
            _ => (GAP, 1.8, 0., tear),
        };
        let dt = dt.clamp(0., 1. / 30.);
        if broken {
            // The crumpled nose forces the hood open, even if the car stopped.
            rate = rate.max(4.8);
        } else {
            // Playtest parameters for a 13 kg panel with a 0.56 m moment
            // arm and 6 kg m² hinge inertia. Only forward flow enters the gap.
            let pressure = 0.6125 * forward.clamp(0., 90.).powi(2);
            let lift = 0.75 * pressure * (0.36 + 0.78 * angle.sin());
            let closing = 71.4 * angle.cos() + 20. * (angle - GAP);
            rate += (lift - closing - 21. * rate) / 6. * dt;
            rate = rate.clamp(-4., 6.);
            // The hinge must stay loaded against its stop. A short gust or
            // lifting off the throttle before reaching the stop is survivable.
            if angle >= STOP && lift - closing > 300. {
                strain += dt;
            } else {
                strain = (strain - 2. * dt).max(0.);
            }
        }
        angle = (angle + rate * dt).clamp(GAP, STOP);
        if angle >= STOP && (broken || strain >= 0.30) {
            *parts |= GONE;
            *self = Self::Rest;
        } else {
            if angle == STOP || angle == GAP {
                rate = 0.;
            }
            *parts = (*parts & !GONE) | LOOSE;
            *self = Self::Open { angle, rate, strain, broken };
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn drive(hood: &mut Hood, parts: &mut u16, forward: f32, ticks: usize) {
        for _ in 0..ticks {
            hood.step(*parts, parts, 0., forward, 1. / 120.);
        }
    }

    #[test]
    fn only_forward_flow_can_pull_a_loose_hood_off() {
        let mut hood = Hood::default();
        let mut parts = 3 << 4;
        drive(&mut hood, &mut parts, 70., 120);
        assert_eq!(hood.wire(), None);
        parts |= LOOSE;
        drive(&mut hood, &mut parts, -50., 120);
        assert_eq!(hood.wire(), Some(4));
        drive(&mut hood, &mut parts, 30., 45);
        assert!(hood.wire().unwrap() > 40);
        drive(&mut hood, &mut parts, 0., 240);
        assert_eq!(hood.wire(), Some(4));
        drive(&mut hood, &mut parts, 30., 120);
        assert_eq!(parts, GONE | 3 << 4);
        assert_eq!(hood.wire(), None);
    }

    #[test]
    fn hinged_rotation_precedes_impact_release_even_at_rest() {
        let mut hood = Hood::default();
        let mut parts = GONE;
        hood.step(0, &mut parts, 16., 0., 1. / 120.);
        assert_eq!(parts, LOOSE);
        assert!(hood.handle(&mut parts, true).is_err());
        drive(&mut hood, &mut parts, 0., 18);
        assert!((40..60).contains(&hood.wire().unwrap()));
        drive(&mut hood, &mut parts, 0., 30);
        assert_eq!(parts, GONE);
        assert_eq!(hood.wire(), None);
    }

    #[test]
    fn straps_hold_against_wind_and_absorb_one_moderate_strike() {
        for hit in [9., 16.] {
            let mut hood = Hood::default();
            let mut parts = LOOSE | 2;
            drive(&mut hood, &mut parts, 0., 60);
            hood.handle(&mut parts, true).unwrap();
            drive(&mut hood, &mut parts, 60., 360);
            assert_eq!(hood.wire(), Some(81));
            assert!(hood.handle(&mut parts, false).is_err());
            let old = parts;
            parts |= GONE;
            hood.step(old, &mut parts, hit, 0., 1. / 120.);
            drive(&mut hood, &mut parts, 0., 120);
            if hit < BREAK_SPEED {
                assert_eq!(parts, LOOSE | 2);
                hood.handle(&mut parts, false).unwrap();
                assert_eq!(hood.wire(), Some(82));
                assert!(hood.handle(&mut parts, true).is_err());
            } else {
                assert_eq!(hood.wire(), None);
            }
            assert_eq!(parts, GONE | 2);
        }
    }
}
