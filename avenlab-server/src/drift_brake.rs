//! Momentary road cable. Only the fixed physics clock measures a pull.
//! A tap transfers load through contact forces. No yaw or velocity is injected.
#[derive(Clone, Debug, Default)]
pub(crate) struct DriftBrake {
    held: f32,
    armed: bool,
    remaining: f32,
    cooldown: f32,
    pub pressure: f32,
    pub pitch: f32,
}

// Match the moving HUD lever. At 120 Hz, summing 24 substeps rounds
// slightly above 200 ms. A real extra substep must still count as a hold.
const TAP_SECONDS: f32 = 0.20;
const PULL_SECONDS: f32 = 0.60;

impl DriftBrake {
    pub fn advance(&mut self, dt: f32, demand: f32, corner: bool, ready: bool) {
        self.cooldown = (self.cooldown - dt).max(0.);
        self.pitch = 0.;
        if demand > 0.001 {
            if self.held == 0. {
                self.armed = ready && self.cooldown == 0.;
            }
            self.held = (self.held + dt).min(1.);
            self.armed &= ready && demand >= 0.95 && self.held <= TAP_SECONDS + f32::EPSILON;
            self.remaining = 0.;
            self.pressure = if self.held + 1e-6 >= PULL_SECONDS {
                demand
            } else {
                (self.held / PULL_SECONDS).min(demand)
            };
            return;
        }
        if self.armed && corner && ready && self.held >= 0.015 {
            self.remaining = 0.40;
            self.cooldown = 0.75;
        }
        self.held = 0.;
        self.armed = false;
        if !ready {
            self.remaining = 0.;
        }
        let elapsed = 0.40 - self.remaining;
        // Brief service-brake bite, then let the loaded fronts steer while
        // the rear cable uses up the rear tires' friction budget.
        self.pitch = 0.32 * (1. - elapsed / 0.16).clamp(0., 1.);
        self.pressure = ((elapsed + 0.025) / 0.07)
            .min(self.remaining / 0.12)
            .clamp(0., 1.);
        self.remaining = (self.remaining - dt).max(0.);
    }
}

#[test]
fn drift_brake_ramp_saturation_release_and_rearm() {
    let mut brake = DriftBrake::default();
    let dt = 1. / 120.;
    for i in 1..=180 {
        brake.advance(dt, 1., true, true);
        assert!((brake.pressure - (i as f32 / 72.).min(1.)).abs() < 0.00001);
        assert_eq!(brake.pitch, 0.);
    }
    brake.advance(dt, 0., true, true);
    assert_eq!(brake.pressure, 0.);
    for (corner, ready, demand) in [(false, true, 1.), (true, false, 1.), (true, true, 0.5)] {
        for _ in 0..10 {
            brake.advance(dt, demand, corner, ready);
        }
        brake.advance(dt, 0., corner, ready);
        assert_eq!(brake.pressure, 0.);
    }
    for _ in 0..10 {
        brake.advance(dt, 1., true, true);
    }
    brake.advance(dt, 0., true, true);
    assert!(brake.pitch > 0.3);
    brake.advance(dt, 0., true, false);
    assert_eq!(brake.pressure, 0.);
    for _ in 0..8 {
        brake.advance(dt, 1., true, true);
    }
    brake.advance(dt, 0., true, true);
    assert_eq!(brake.pressure, 0.);
}

#[test]
fn drift_pad_moving_tap_boundary_and_hold_are_substep_independent() {
    for hz in [60, 120] {
        let dt = 1. / hz as f32;
        for steps in [hz / 5 - 1, hz / 5, hz / 5 + 1, hz * 3 / 5] {
            let mut brake = DriftBrake::default();
            for step in 1..=steps {
                brake.advance(dt, 1., true, true);
                let expected = step as f32 / (hz as f32 * 0.6);
                assert!((brake.pressure - expected).abs() < 1e-5);
                assert_eq!(brake.pitch, 0.);
            }
            if steps == hz * 3 / 5 { assert_eq!(brake.pressure, 1.); }
            let tap = steps <= hz / 5;
            brake.advance(dt, 0., true, true);
            assert_eq!(brake.pitch > 0., tap, "{steps} steps at {hz} Hz");
            assert_eq!(brake.pressure > 0., tap);
            for _ in 0..hz / 2 {
                brake.advance(dt, 0., true, true);
            }
            assert_eq!(brake.pressure, 0.);
            assert_eq!(brake.pitch, 0.);
        }
    }
}
