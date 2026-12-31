//! Emergency patch for a stopped, still recoverable road vehicle. This changes
//! only engine condition. Combat HP, fuel, panels and revivals are separate.
use crate::{powertrain::Powertrain, vehicle_state::Vehicle};
use rapier3d::prelude::RigidBody;

const AVAILABLE: u16 = 1 << 12;
const REPAIRING: u16 = 1 << 13;
const LIMP: u16 = 1 << 14;
const FAILED: u16 = 1 << 15;
const PATCH_SECONDS: f32 = 4.;
const THRESHOLD: f32 = 0.12;
const PATCHED_CONDITION: f32 = 0.20;
pub(crate) const LIMP_SPEED: f32 = 8.; // m/s, about 18 mph under power.

#[derive(Debug, Clone, Copy, Default)]
pub(crate) struct Roadside {
    progress: f32,
    used: bool,
}

impl Powertrain {
    pub(crate) fn limping(&self) -> bool {
        self.roadside.used
    }
    pub(crate) fn patch_mask(&self) -> u16 {
        if self.fuel_liters <= 0. {
            return 0;
        }
        if self.limping() {
            return if self.condition <= 0.05 { FAILED } else { LIMP };
        }
        if self.condition > THRESHOLD {
            0
        } else if self.roadside.progress > 0. {
            REPAIRING
        } else {
            AVAILABLE
        }
    }
    fn advance_patch(&mut self, held: bool, dt: f32) {
        if self.limping()
            || self.condition > THRESHOLD
            || self.fuel_liters <= 0.
            || !held
            || !dt.is_finite()
            || dt <= 0.
        {
            self.roadside.progress = 0.;
            return;
        }
        self.roadside.progress += dt.min(1. / 15.);
        if self.roadside.progress + 0.0001 >= PATCH_SECONDS {
            self.condition = PATCHED_CONDITION;
            self.roadside = Roadside {
                progress: 0.,
                used: true,
            };
            self.boost_requested = false;
        }
    }
    pub(crate) fn service_patch(&mut self) {
        if self.condition >= 0.75 {
            self.roadside = Roadside::default();
        }
    }
}

pub(crate) fn update(
    vehicle: &mut Vehicle,
    body: &RigidBody,
    grounded: bool,
    disabled: bool,
    dt: f32,
) {
    if !vehicle.config.wheeled_ground() {
        return;
    }
    let held = !disabled
        && grounded
        && body.is_enabled()
        && body.linvel().norm_squared() <= 0.25 * 0.25
        && body.angvel().norm_squared() <= 0.1
        && (body.rotation() * rapier3d::prelude::Vector::y()).y > 0.7
        && vehicle.handbrake >= 0.8
        && vehicle.throttle.abs() < 0.05
        && !vehicle.powertrain.boost_requested;
    vehicle.powertrain.advance_patch(held, dt);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::SIMULATION_DT;
    use crate::powertrain::ROAD_RESOURCES;
    use crate::support::tests::blank_world;
    #[test]
    fn interruption_empty_tank_and_second_failure_never_grant_a_free_repair() {
        let mut p = Powertrain::new(ROAD_RESOURCES);
        p.condition = 0.04;
        assert_eq!(p.patch_mask(), AVAILABLE);
        for _ in 0..200 {
            p.advance_patch(true, SIMULATION_DT);
        }
        assert_eq!(p.patch_mask(), REPAIRING);
        p.advance_patch(false, SIMULATION_DT);
        assert_eq!(p.patch_mask(), AVAILABLE);
        for _ in 0..100 {
            p.advance_patch(true, SIMULATION_DT);
        }
        assert_eq!(p.condition, 0.04);
        p.fuel_liters = 0.;
        for _ in 0..300 {
            p.advance_patch(true, SIMULATION_DT);
        }
        assert_eq!(p.patch_mask(), 0);
        p.fuel_liters = 1.;
        for _ in 0..240 {
            p.advance_patch(true, SIMULATION_DT);
        }
        assert_eq!(p.condition, PATCHED_CONDITION);
        assert_eq!(p.patch_mask(), LIMP);
        p.condition = 0.;
        for _ in 0..300 {
            p.advance_patch(true, SIMULATION_DT);
        }
        assert_eq!(p.condition, 0.);
        assert_eq!(p.patch_mask(), FAILED);
        p.condition = 0.6;
        p.service_patch();
        assert!(p.limping());
        p.condition = 0.76;
        p.service_patch();
        assert!(!p.limping());
    }

    #[test]
    fn grounded_road_fleet_can_patch_and_drive_slowly_without_restoring_hp_or_panels() {
        for model in crate::vehicle_setup::road_test_fleet() {
            let mut world = blank_world();
            let h = crate::road_damage::test_driver(&mut world, model);
            for _ in 0..75 {
                world.step(SIMULATION_DT);
            }
            let car = world.vehicles.get_mut("driver").unwrap();
            car.powertrain.condition = 0.04;
            car.powertrain.engine_requested = false;
            car.handbrake = 1.;
            let health = world.vehicle_health.get_mut("driver").unwrap();
            let parts = if car.config.road_hull.is_some() { 3 << 4 } else { 0 };
            health.road_parts = parts;
            health.hp = 27.;
            for _ in 0..265 {
                world.step(SIMULATION_DT);
            }
            let car = world.vehicles.get_mut("driver").unwrap();
            assert!(car.powertrain.limping(), "{model}");
            assert_eq!(car.powertrain.condition, PATCHED_CONDITION);
            assert_eq!(world.vehicle_health["driver"].hp, 27.);
            assert_eq!(world.vehicle_health["driver"].road_parts, parts);
            let nos = car.powertrain.nos_remaining_s;
            car.handbrake = 0.;
            car.throttle = 1.;
            car.powertrain.engine_requested = true;
            car.powertrain.boost_requested = true;
            let mut peak = 0.0_f32;
            for _ in 0..300 {
                world.step(SIMULATION_DT);
                peak = peak.max(world.bodies[h].linvel().norm());
            }
            assert!(
                peak > 2.0 && peak < LIMP_SPEED + 0.45,
                "{model} peak {peak}"
            );
            assert_eq!(world.vehicles["driver"].powertrain.nos_remaining_s, nos);
            world.recover_vehicle_for_player("driver").unwrap();
            assert!(!world.vehicles["driver"].powertrain.limping());
            assert_eq!(world.vehicle_health["driver"].road_parts, 0);
        }
    }
}
