//! Commercial service brake targets in N/kg, gameplay estimates only.
//! The work suspension and articulated axle systems own all geometry,
//! load response, springs, damping, torque and trailer behavior.
use crate::vehicle_state::VehicleConfig;
const ROAD: [(&str, f32); 8] = [
    ("stage-city-bus", 7.20),
    ("stage-garbage-truck", 7.00),
    ("stage-heavy-truck-01", 6.90),
    ("stage-heavy-truck-02", 7.20),
    ("stage-heavy-truck-03", 7.00),
    ("stage-medium-truck", 7.50),
    ("stage-van", 7.80),
    ("stage-semi-truck-white-trailer", 6.95),
];
pub(super) fn apply(id: &str, c: &mut VehicleConfig) {
    if let Some((_, brake_per_kg)) = ROAD.iter().find(|(name, _)| *name == id) {
        c.brake_force = c.mass * brake_per_kg;
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::vehicle_setup::{staging_fleet_config, STAGING_TEST_VEHICLES};
    #[test]
    fn regional_work_fleet_commercial_profiles_preserve_geometry_and_distinct_spring_rates() {
        for (id, target) in ROAD {
            let c = staging_fleet_config(id).unwrap();
            let row = STAGING_TEST_VEHICLES.iter().find(|r| r.id == id).unwrap();
            assert_eq!(c.mass, row.mass);
            assert_eq!(c.wheel_radius, row.wheel_radius);
            assert!((c.nominal_chassis_y(0.) - row.origin_y).abs() < 1e-5, "{id}");
            assert_eq!(c.brake_force, c.mass * target);
            assert!(c.suspension_max_length - c.suspension_sag >= 0.06);
            assert_eq!(c.pickup.unwrap().work.is_some(), id != "stage-semi-truck-white-trailer");
            assert_eq!(c.kingpin().is_some(), matches!(id, "stage-heavy-truck-01" | "stage-semi-truck-white-trailer"));
            assert_eq!(c.resources.nos_seconds, 0.);
            assert!(!c.all_terrain_tires);
        }
        assert_eq!(staging_fleet_config("stage-silverado-ambulance").unwrap().brake_force, 35280.);
        for id in ["stage-forklift", "stage-tatra-815", "stage-zbl-excavator"] {
            let c = staging_fleet_config(id).unwrap();
            assert_eq!(c.brake_force, c.mass * 8.4);
        }
    }
}
