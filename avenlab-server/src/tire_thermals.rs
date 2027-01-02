//! Select the tire model and reset its wheel state when a world changes mode.
mod condition;
#[cfg(test)]
mod drive;
#[cfg(test)]
mod multi_terrain;
pub(crate) use condition::{Condition, Contact};
pub use crate::aven_tire::thermal::TireThermal;
use crate::vehicle_setup::physical_axles::MAX_WHEELS;
use crate::physics::PhysicsWorld;
// New rooms and standalone physics share a default. Once a room has been
// saved, its own switch takes precedence when loading the runtime.
fn default_from_setting(setting: Option<&str>) -> bool {
    setting.is_none_or(|s| matches!(s.trim().to_ascii_lowercase().as_str(), "1" | "true" | "on"))
}

pub fn server_default() -> bool {
    default_from_setting(std::env::var("AVENLAB_TIRE_THERMALS").ok().as_deref())
}

#[test]
fn tire_heat_is_standard_with_an_operator_opt_out() {
    assert!(default_from_setting(None));
    for value in ["1", "true", " ON "] {
        assert!(default_from_setting(Some(value)));
    }
    for value in ["0", "false", "Off", "", "unknown"] {
        assert!(!default_from_setting(Some(value)));
    }
}
impl PhysicsWorld {
    pub fn set_tire_thermals(&mut self, enabled:bool) {
        if self.tire_thermals==enabled {return;}
        self.tire_thermals=enabled;
        for health in self.vehicle_health.values_mut() {
            health.road_wear.tires = Default::default();
        }
        for parked in self.parked_semis.values_mut() {
            for wheel in &mut parked.wheels { wheel.thermal = TireThermal::default(); }
        }
        for wheel in self.wheels.values_mut().flatten() { wheel.thermal=TireThermal::default(); }
    }
}
// Keep the 10 Hz owner lane copyable. Only fitted mounts are serialized.
// Parked semi wheels remain in the scene but no longer act on the tractor.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Readings {
    pub(crate) mounted: usize,
    values: [[i16; 2]; MAX_WHEELS],
}

impl serde::Serialize for Readings {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serde::Serialize::serialize(&self.values[..self.mounted], serializer)
    }
}

impl Readings {
    pub(crate) fn sample(tires: &[Condition; MAX_WHEELS], mounted: usize) -> Option<Self> {
        if !(4..=MAX_WHEELS).contains(&mounted) || mounted % 2 != 0 { return None; }
        let mut values = [[0; 2]; MAX_WHEELS];
        for (row, tire) in values.iter_mut().zip(tires).take(mounted) {
            *row = [tire.temperature().round() as i16, ((1. - tire.wear()) * 100.).round() as i16];
        }
        Some(Self { mounted, values })
    }
}

#[cfg(test)]
mod integration {
    use crate::{physics::{PhysicsWorld,SIMULATION_DT}, tire_thermals::TireThermal};
    use rapier3d::prelude::*;
    #[test]
    fn wheeled_contacts_heat_but_tracks_and_disabled_worlds_bypass_the_model() {
        let mut world=PhysicsWorld::new();
        world.select_map("road_precision").unwrap();
        let car=world.spawn_vehicle_for_player("car".into(),[0.0;3],"brz","red").unwrap();
        let tank=world.spawn_vehicle_for_player("tank".into(),[0.0;3],"tank","blue").unwrap();
        assert_eq!(world.tire_thermals, super::server_default());
        world.set_tire_thermals(true);
        world.bodies[car].set_linvel(vector![8.0,0.0,15.0],true);
        for _ in 0..120 {world.step(SIMULATION_DT);}
        assert!(world.wheels[&car].iter().any(|w|w.thermal.temp_c>25.001));
        assert!(world.wheels[&tank].iter().all(|w|w.thermal.temp_c==25.0));
        assert!(world.vehicle_health["car"].road_wear.tires.iter().any(|t| t.wear() > 0.));
        world.set_tire_thermals(false);
        assert!(world.vehicle_health["car"].road_wear.tires.iter().all(|t| t.wear() == 0.));
        for _ in 0..30 {world.step(SIMULATION_DT);}
        assert!(world.wheels[&car].iter().all(|w|w.thermal.temp_c==TireThermal::default().temp_c));
    }
}
