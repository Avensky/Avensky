//! Driver-operated hardware. Hinge poses are visual only. The independent
//! pickup latch also signals a mass change on completed transfers.
use crate::physics::SIMULATION_HZ;

pub(crate) const CENTENNIAL: &str = "review-silverado-centennial";

pub(super) const RESET: u16 = 1 << 5;
pub(super) const DEPLOY: u16 = 1 << 6;
pub(super) const RETURN: u16 = 1 << 7;
const FLOOR: u8 = 158;

pub(super) const GRIP: u16 = 1 << 12;
const LOAD_TICKS: u8 = 90;

/// A yard practice pallet belongs to this chassis. A transfer is reversible
/// until the final latch. Only the latched endpoint changes the sprung mass.
#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct BedLoad {
    position: u8,
    secured: bool,
    armed: bool,
    pub(super) assisted: bool,
}

impl BedLoad {
    pub(crate) fn secured(&self) -> bool { self.secured }

    pub(crate) fn moving(&self) -> bool {
        self.position != 0 && self.position != LOAD_TICKS
    }

    pub(crate) fn reading(&self) -> u8 {
        (u16::from(self.position) * 255 / u16::from(LOAD_TICKS)) as u8
    }

    pub(crate) fn cancel(&mut self) {
        self.assisted = false;
        self.position = if self.secured { LOAD_TICKS } else { 0 };
        self.armed = false;
    }

    /// Return true exactly once for each completed load or unload.
    pub(crate) fn advance(&mut self, mask: Option<u16>, ready: bool) -> bool {
        if mask.is_some_and(|bits| bits & RESET != 0) {
            self.cancel();
            return false;
        }
        let held = mask.is_some_and(|bits| bits & GRIP != 0);
        let valid = ready && mask.is_some_and(|bits| bits & (DEPLOY | RETURN) == 0);
        let transferring = valid && held && self.armed;
        // Retrace the unfinished transfer before letting the gate move.
        if transferring || self.moving() {
            if transferring != self.secured { self.position += 1; } else { self.position -= 1; }
        }
        if !transferring {
            self.armed = !held && mask.is_some() && !self.moving();
            return false;
        }
        if self.moving() { return false; }
        self.secured = !self.secured;
        self.armed = false;
        true
    }
}

#[derive(Clone, Debug)]
pub(crate) struct Equipment {
    travel: u16,
    end: u16,
    floor: Option<u16>,
    held_at_floor: u16,
    drive_locked: bool,
}

impl Equipment {
    pub(crate) fn for_model(id: &str) -> Option<Self> {
        let seconds = match id {
            CENTENNIAL => 2.2,
            "stage-medium-truck" => 8.,
            "stage-heavy-truck-03" => 6.,
            "stage-garbage-truck" => 4.,
            "stage-heavy-truck-01" | "review-sprinter-2006" => 1.7,
            _ => return None,
        };
        let end = (seconds * SIMULATION_HZ).round() as u16;
        Some(Self {
            travel: 0,
            end,
            floor: (id == "stage-medium-truck").then_some((end as f64 * 0.62).round() as u16),
            held_at_floor: 0,
            drive_locked: false,
        })
    }

    pub(crate) fn reset(&mut self) {
        self.travel = 0;
        self.held_at_floor = 0;
        self.drive_locked = false;
    }

    pub(crate) fn pose(&self) -> u8 {
        // Reserve exact stop bytes for the corresponding physical positions.
        if self.travel == 0 {
            return 0;
        }
        if self.travel == self.end {
            return 255;
        }
        let t = (u32::from(self.travel) * 255 + u32::from(self.end) / 2) / u32::from(self.end);
        let pose = (t as u8).clamp(1, 254);
        match self.floor {
            Some(floor) if self.travel < floor => pose.min(FLOOR - 1),
            Some(floor) if self.travel > floor => pose.max(FLOOR + 1),
            Some(_) => FLOOR,
            None => pose,
        }
    }

    /// One fixed world tick. None is a stale/missing sample, not a release.
    /// Return true while the service brake must override driver demand.
    pub(crate) fn advance(
        &mut self,
        mask: Option<u16>,
        parked: bool,
        supported: bool,
        throttle: f32,
    ) -> bool {
        let neutral = throttle.abs() < 0.05;
        if !parked {
            // Leaving park returns straight through the intermediate stop.
            self.travel = self.travel.saturating_sub(1);
            self.held_at_floor = 0;
        } else if let Some(mask) = mask {
            if mask & self.held_at_floor == 0 {
                self.held_at_floor = 0;
            }
            let command = mask & (DEPLOY | RETURN);
            let before = self.travel;
            if command != self.held_at_floor {
                match command {
                    DEPLOY if neutral && supported => self.travel = (self.travel + 1).min(self.end),
                    // Retract even if wheel support or level ground was lost.
                    RETURN => self.travel = self.travel.saturating_sub(1),
                    _ => {}
                }
            }
            if before != self.travel && self.floor == Some(self.travel) {
                self.held_at_floor = command;
            }
        }
        if mask.is_some_and(|bits| bits & RESET != 0) {
            self.travel = 0;
            self.held_at_floor = 0;
        }
        // Never release the brake onto a held or disconnected accelerator.
        self.drive_locked = self.travel > 0 || (self.drive_locked && !(mask.is_some() && neutral));
        self.drive_locked
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(tool: &mut Equipment, mask: u16, ticks: u16) {
        for _ in 0..ticks {
            tool.advance(Some(mask), true, true, 0.);
        }
    }

    #[test]
    fn bed_requires_a_fresh_hold_through_the_latch_and_a_release_to_reverse() {
        let mut load = BedLoad::default();
        for _ in 0..150 { assert!(!load.advance(Some(GRIP), true)); }
        assert_eq!(load.reading(), 0);
        for loaded in [false, true] {
            let start = if loaded { 255 } else { 0 };
            for interrupt in [None, Some(0), Some(GRIP | DEPLOY), Some(GRIP | RETURN), Some(GRIP | RESET)] {
                load.advance(Some(0), true);
                for _ in 0..40 { assert!(!load.advance(Some(GRIP), true)); }
                assert!(load.moving());
                assert!(!load.advance(interrupt, true));
                for _ in 0..100 { assert!(!load.advance(Some(GRIP), true)); }
                assert_eq!(load.reading(), start);
                assert_eq!(load.secured(), loaded);
            }
            load.advance(Some(0), true);
            assert!(!load.advance(Some(GRIP), false));
            assert!(!load.advance(Some(GRIP), true));
            assert_eq!(load.reading(), start);
            load.advance(Some(0), true);
            for _ in 1..LOAD_TICKS { assert!(!load.advance(Some(GRIP), true)); }
            assert!(load.moving());
            assert_eq!(load.secured(), loaded);
            assert!(load.advance(Some(GRIP), true));
            assert_eq!(load.secured(), !loaded);
            for _ in 0..180 { assert!(!load.advance(Some(GRIP), true)); }
            load.cancel();
            assert_eq!(load.reading(), 255 - start);
        }
    }

    #[test]
    fn per_model_durations_are_bounded_and_independent() {
        assert!(Equipment::for_model("stage-van").is_none());
        assert!(Equipment::for_model("stage-forklift").is_none());
        for (id, ticks) in [
            (CENTENNIAL, 132),
            ("stage-heavy-truck-03", 360),
            ("stage-garbage-truck", 240),
            ("stage-heavy-truck-01", 102),
            ("review-sprinter-2006", 102),
        ] {
            let mut tool = Equipment::for_model(id).unwrap();
            run(&mut tool, DEPLOY, ticks - 1);
            assert!((1..255).contains(&tool.pose()));
            run(&mut tool, DEPLOY, 1);
            assert_eq!(tool.pose(), 255);
            run(&mut tool, DEPLOY, 60);
            run(&mut tool, RETURN, ticks - 1);
            assert!(tool.pose() > 0);
            run(&mut tool, RETURN, 2);
            assert_eq!(tool.pose(), 0);
        }
    }

    #[test]
    fn floor_stops_both_ways_until_release_or_reverse() {
        let mut tool = Equipment::for_model("stage-medium-truck").unwrap();
        assert_eq!(tool.end, 480);
        run(&mut tool, DEPLOY, 480);
        assert_eq!(tool.pose(), FLOOR);
        tool.advance(None, true, true, 0.);
        run(&mut tool, DEPLOY | RETURN, 1);
        run(&mut tool, DEPLOY, 10);
        assert_eq!(tool.pose(), FLOOR);
        run(&mut tool, 0, 1);
        run(&mut tool, DEPLOY, 480);
        assert_eq!(tool.pose(), 255);
        run(&mut tool, RETURN, 480);
        assert_eq!(tool.pose(), FLOOR);
        run(&mut tool, DEPLOY, 1);
        assert!(tool.pose() > FLOOR);
        run(&mut tool, RETURN, 4);
        assert_eq!(tool.pose(), FLOOR);
        run(&mut tool, 0, 1);
        run(&mut tool, RETURN, 480);
        assert_eq!(tool.pose(), 0);
    }

    #[test]
    fn deployment_needs_fresh_parked_stable_input_but_return_is_always_available() {
        let mut tool = Equipment::for_model("stage-heavy-truck-03").unwrap();
        assert!(!tool.advance(Some(DEPLOY), false, true, 0.));
        assert!(!tool.advance(Some(DEPLOY), true, false, 0.));
        assert!(!tool.advance(Some(DEPLOY), true, true, 0.25));
        assert!(tool.advance(Some(DEPLOY), true, true, 0.));
        let pose = tool.pose();
        assert!(tool.advance(None, true, true, 0.));
        run(&mut tool, DEPLOY | RETURN, 7);
        assert_eq!(tool.pose(), pose);
        assert!(!tool.advance(Some(RETURN), true, false, 0.));
        assert_eq!(tool.pose(), 0);
        run(&mut tool, DEPLOY, 28);
        run(&mut tool, RESET | DEPLOY, 1);
        assert_eq!(tool.pose(), 0);
    }

    #[test]
    fn unpark_stows_through_floor_and_waits_for_neutral() {
        let mut tool = Equipment::for_model("stage-medium-truck").unwrap();
        run(&mut tool, DEPLOY, 480);
        run(&mut tool, 0, 1);
        run(&mut tool, DEPLOY, 480);
        for _ in 0..480 {
            assert!(tool.advance(Some(DEPLOY), false, true, 1.));
        }
        assert_eq!(tool.pose(), 0);
        assert!(tool.advance(None, false, true, 0.));
        assert!(tool.advance(Some(0), false, true, 1.));
        assert!(!tool.advance(Some(0), false, true, 0.));
        assert!(!tool.advance(Some(0), false, true, 1.));
        tool.reset();
        assert_eq!(tool.pose(), 0);
    }
}
