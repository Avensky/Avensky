//! Measure motion on the road plane. No entry button, wheelspin flag, or
//! assist setting is required, so weight transfer and power entries count too.
use super::{Handle, PhysicsWorld, Vector};

#[derive(Default)]
pub(super) struct Slide {
    previous: Option<Vector<f32>>,
    side: f32,
    held: f64,
    counter: f64,
    exiting: f64,
    stable: f64,
}

impl Slide {
    pub(super) fn active(&self) -> bool {
        self.held > 0.
    }

    pub(super) fn tenths(&self) -> u8 {
        (self.held * 10.).min(20.) as u8
    }

    pub(super) fn pending(&self) -> u8 {
        if self.counter < 0.15 || self.held < 1. {
            0
        } else if self.held >= 2. {
            100
        } else {
            50
        }
    }

    fn finish(&mut self, points: u8) -> u8 {
        *self = Self::default();
        points
    }

    pub(super) fn sample(&mut self, world: &PhysicsWorld, h: Handle, dt: f32) -> u8 {
        let Some(v) = world.body_to_player.get(&h).and_then(|id| world.vehicles.get(id)) else {
            return self.finish(0);
        };
        let Some(body) = world.bodies.get(h) else { return self.finish(0) };
        let pos = *body.translation();
        let speed = *body.linvel();
        let nose = body.rotation() * Vector::z();
        let len = nose.x.hypot(nose.z);
        if !body.is_enabled() || (body.rotation() * Vector::y()).y < 0.85
            || v.yard_custody || v.carried_by.is_some()
            || v.handbrake > 0. || v.cockpit.drift.pressure > 0. || v.cockpit.drift.pitch > 0.
            || !pos.iter().all(|x| x.is_finite())
            || self.previous.is_some_and(|p| (pos - p - speed * dt).norm() > 0.65)
            || !world.wheels.get(&h).is_some_and(|w| w.len() == 4 && w.iter().all(|t| t.grounded))
        {
            return self.finish(0);
        }
        let forward = (speed.x * nose.x + speed.z * nose.z) / len;
        let lateral = (speed.x * nose.z - speed.z * nose.x) / len;
        if !forward.is_finite() || forward < super::DRIFT_MIN_SPEED || !lateral.is_finite() {
            return self.finish(0);
        }
        // Ordinary cornering needs neither a trigonometric solve nor a receipt.
        if !self.active() && lateral.abs() < 0.17 * forward {
            return 0;
        }
        self.previous = Some(pos);
        self.observe(lateral.atan2(forward).to_degrees(), body.angvel().y, v.steer_angle, f64::from(dt))
    }

    fn observe(&mut self, slip: f32, yaw: f32, steering: f32, dt: f64) -> u8 {
        if !slip.is_finite() || !yaw.is_finite() || !steering.is_finite()
            || slip.abs() > 25. || yaw.abs() > 1.5
        {
            return self.finish(0);
        }
        if slip.abs() >= 10. {
            // A change of direction or a new slide starts a fresh streak.
            if self.exiting > 0. || self.side * slip < 0. {
                self.held = 0.;
                self.counter = 0.;
                self.stable = 0.;
                self.exiting = 0.;
            }
            self.side = slip.signum();
            self.held += dt;
            if steering * self.side < -0.001 {
                self.counter += dt;
            }
            return 0;
        }
        let reward = self.pending();
        self.exiting += dt;
        if reward == 0 || self.exiting > 3. || self.side * slip < -3. {
            return self.finish(0);
        }
        if slip.abs() <= 3. && yaw.abs() <= 0.15 {
            self.stable += dt;
            if self.stable >= 0.5 {
                return self.finish(reward);
            }
        } else {
            self.stable = 0.;
        }
        0
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const DT: f64 = (1.0_f32 / 60.) as f64;

    fn turn(n: usize, steer: f32) -> Slide {
        let mut slide = Slide::default();
        for _ in 0..n {
            assert_eq!(slide.observe(15., 0.4, steer, DT), 0);
        }
        slide
    }

    fn settle(s: &mut Slide) -> u32 {
        (0..90).map(|_| u32::from(s.observe(0., 0., 0., DT))).sum()
    }

    #[test]
    fn drafting_drift_banks_only_one_clean_exit() {
        for (frames, points) in [(59, 0), (60, 50), (119, 50), (120, 100), (300, 100)] {
            let mut slide = turn(frames, -0.1);
            for _ in 0..29 {
                assert_eq!(slide.observe(1., 0., 0., DT), 0);
            }
            assert_eq!(settle(&mut slide), points);
            assert_eq!(settle(&mut slide), 0);
        }
    }

    #[test]
    fn drafting_drift_rejects_uncaught_slides_spins_and_broken_streaks() {
        assert_eq!(settle(&mut turn(160, 0.1)), 0);
        for (slip, yaw) in [(29., 0.4), (15., 2.), (-6., 0.2), (f32::NAN, 0.)] {
            let mut slide = turn(155, -0.1);
            assert_eq!(slide.observe(slip, yaw, 0., DT), 0);
            assert_eq!(settle(&mut slide), 0);
        }
        let mut late = turn(140, -0.1);
        for _ in 0..190 {
            assert_eq!(late.observe(6., 0.3, 0., DT), 0);
        }
        assert_eq!(settle(&mut late), 0);
        let mut split = turn(50, -0.1);
        for _ in 0..50 {
            assert_eq!(split.observe(-15., -0.4, 0.1, DT), 0);
        }
        assert_eq!(settle(&mut split), 0);
    }
}
