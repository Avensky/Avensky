//! Practice-only hydraulic perches. The existing ray springs remain the only
//! source of wheel support. Neither commands nor hops move the rigid body.
use crate::{physics::PhysicsWorld, vehicle_state::Wheel};
use rapier3d::prelude::*;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

const STOPPED: f32 = 0.5;
const ROAD_SPEED: f32 = 10. * 0.44704;
pub(crate) const MIN_STROKE: f32 = -0.020;
pub(crate) const MAX_STROKE: f32 = 0.155;
const SLEW: f32 = 0.19;
const COOLDOWN: f32 = 2.0;

// The server chooses the travel from measured wheel openings. Saved modes
// stay portable across versions and cannot supply their own actuator limits.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Travel { Standard, Short, Compact }

impl Travel {
    pub(crate) fn min_stroke(self) -> f32 {
        match self { Self::Standard => MIN_STROKE, Self::Short | Self::Compact => -0.005 }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Mode {
    Level,
    Front,
    Rear,
    Left,
    Right,
}

impl Mode {
    // Strokes are in metres relative to the installed -10 mm road height.
    // +X is driver left, regardless of the solver's internal wheel IDs.
    fn target(self, front: bool, left: bool, travel: Travel) -> f32 {
        if travel != Travel::Standard {
            let raised = if travel == Travel::Compact { 0.045 } else { 0.065 };
            return match self {
                Self::Level => 0.,
                Self::Front | Self::Rear => if (self == Self::Front) == front { raised } else { 0. },
                Self::Left | Self::Right => if (self == Self::Left) == left { travel.min_stroke() } else { raised },
            };
        }
        match self {
            Self::Level => 0.,
            Self::Front => {
                if front {
                    MAX_STROKE
                } else {
                    -0.005
                }
            }
            Self::Rear => {
                if front {
                    -0.005
                } else {
                    0.136
                }
            }
            Self::Left | Self::Right => {
                if (self == Self::Left) == left {
                    MIN_STROKE
                } else {
                    0.116
                }
            }
        }
    }
}

pub(crate) struct Controller {
    mode: Option<Mode>,
    stroke: [f32; 4],
    hop: Option<f32>,
    cooldown: f32,
}

impl Controller {
    pub(crate) fn new(mode: Option<Mode>) -> Self {
        Self {
            mode,
            stroke: [0.; 4],
            hop: None,
            cooldown: 0.,
        }
    }

    pub(crate) fn cancel_hop(&mut self) {
        self.hop = None;
    }

    pub(crate) fn recenter(&mut self) {
        self.cancel_hop();
        self.stroke = [0.; 4];
    }

    fn status(&self) -> Value {
        json!({"mode":self.mode, "cooldown":self.cooldown})
    }

    pub(crate) fn step(
        &mut self,
        dt: f32,
        body: &RigidBody,
        wheels: &mut [Wheel],
        config: &crate::vehicle_state::VehicleConfig,
        disabled: bool,
        throttle: f32,
    ) {
        let Some(mode) = self.mode else { return };
        let Some(travel) = config.suspension_fit.and_then(|fit| fit.hydraulics) else { return };
        let road = config.suspension_rest_length;
        self.cooldown = (self.cooldown - dt).max(0.);
        let v = body.linvel();
        let speed = v.x.hypot(v.z);
        let upright = (body.rotation() * Vector::y()).y > 0.94;
        let blend = if disabled || !upright {
            0.
        } else {
            ((ROAD_SPEED - speed) / (ROAD_SPEED - STOPPED)).clamp(0., 1.)
        };
        if travel == Travel::Compact || disabled || !upright || speed > STOPPED || throttle.abs() > 0.05 {
            self.cancel_hop();
        }

        // Extend under load, then retract the front perches quickly enough
        // for the wheels to clear the road. Gravity and the normal damper
        // determine the landing. A cancelled cycle cannot fire on a later stop.
        let mut targets = [0.; 4];
        let mut rate = SLEW;
        if let Some(elapsed) = self.hop {
            let t = elapsed + dt;
            self.hop = (t < 1.08).then_some(t);
            if t >= 1.0 {
                rate = 3.1;
            }
            for (wheel, target) in wheels.iter().zip(&mut targets) {
                if wheel.steer && t < 1.0 {
                    *target = MAX_STROKE;
                }
            }
        } else {
            for (wheel, target) in wheels.iter().zip(&mut targets) {
                *target = mode.target(wheel.steer, wheel.offset.x > 0., travel) * blend;
            }
        }
        // A common interpolation factor keeps all four corners on a plane
        // even while the driver switches directly between opposing poses.
        let span = targets
            .iter()
            .zip(self.stroke)
            .map(|(end, start)| (end - start).abs())
            .fold(0_f32, f32::max);
        let scale = if span > rate * dt {
            rate * dt / span
        } else {
            1.
        };
        for ((wheel, stroke), target) in wheels.iter_mut().zip(&mut self.stroke).zip(targets) {
            *stroke = (*stroke + (target - *stroke) * scale).clamp(travel.min_stroke(), MAX_STROKE);
            wheel.rest_length = road + *stroke;
        }
    }
}

impl PhysicsWorld {
    pub(crate) fn hydraulic_action(
        &mut self,
        player: &str,
        command: &str,
    ) -> Result<Value, String> {
        let disabled = self.is_defeated(player);
        let car = self
            .vehicles
            .get_mut(player)
            .ok_or("Spawn a vehicle first.")?;
        let control = &mut car.hydraulics;
        if command == "status" {
            return Ok(control.status());
        }
        if car.config.hydraulic_preset.is_none() || control.mode.is_none() {
            return Err("Fit hydraulics before starting practice.".into());
        }
        if disabled || car.carried_by.is_some() || car.yard_custody {
            return Err("Hydraulics are unavailable during recovery or transport.".into());
        }
        if self.trailers.contains_key(&car.body) {
            return Err("Detach the trailer to adjust hydraulics.".into());
        }
        let body = self
            .bodies
            .get_mut(car.body)
            .ok_or("Vehicle body unavailable.")?;
        let v = body.linvel();
        if v.x.hypot(v.z) > STOPPED || car.throttle.abs() > 0.05 {
            return Err("Stop and release the throttle to adjust hydraulics.".into());
        }
        if control.hop.is_some()
            || v.y.abs() > 0.20
            || body.angvel().norm() > 0.30
            || (body.rotation() * Vector::y()).y < 0.98
            || !self
                .wheels
                .get(&car.body)
                .is_some_and(|ws| ws.len() == 4 && ws.iter().all(|w| w.grounded))
        {
            return Err("Let all four wheels settle on level ground.".into());
        }
        if command == "hop" {
            if car.config.suspension_fit.and_then(|fit| fit.hydraulics) == Some(Travel::Compact) {
                return Err("Front hop is unavailable on this suspension.".into());
            }
            if control.mode != Some(Mode::Level) || control.stroke.iter().any(|x| x.abs() > 0.001) {
                return Err("Select Level and let the suspension settle first.".into());
            }
            if control.cooldown > 0. {
                return Err("Wait for the pump to recharge.".into());
            }
            control.hop = Some(0.);
            control.cooldown = COOLDOWN;
        } else {
            let mode = serde_json::from_value::<Mode>(Value::String(command.to_owned()))
                .map_err(|_| "Choose a hydraulic setting.")?;
            control.mode = Some(mode);
        }
        body.wake_up(true);
        Ok(control.status())
    }
}
