//! Commercial braking targets and fallback handling for the existing four-contact
//! solver. These are conservative game estimates, not OEM or legal stopping
//! specifications. Do not change wheel geometry, body bounds, drivetrain,
//! registration, cargo eligibility, or emergency vehicle tuning here.
use crate::vehicle_state::VehicleConfig;

#[derive(Clone, Copy)]
struct RoadTune {
    sag: f32,
    travel: f32,
    damping: f32,
    brake_per_kg: f32,
    front_share: f32,
    rear_helper: f32,
    center_height: f32,
    arb: [f32; 2],
}
const fn tune(sag: f32, travel: f32, damping: f32, brake_per_kg: f32,
    front_share: f32, rear_helper: f32, center_height: f32, arb: [f32; 2]) -> RoadTune {
    RoadTune { sag, travel, damping, brake_per_kg, front_share, rear_helper, center_height, arb }
}
const ROAD: [(&str, RoadTune); 8] = [
    // Air-sprung city bus, smooth travel and rear-biased passenger load.
    ("stage-city-bus", tune(0.120, 0.210, 1.08, 7.20, 0.46, 0.45, 1.15, [42000., 32000.])),
    // Rear refuse load, progressive helper and bounded roll.
    ("stage-garbage-truck", tune(0.103, 0.185, 1.10, 7.00, 0.44, 0.85, 1.28, [46000., 41000.])),
    // Existing rigid aggregate semi approximation; no extra physics axles.
    ("stage-heavy-truck-01", tune(0.106, 0.190, 1.10, 6.90, 0.45, 0.80, 1.22, [46000., 36000.])),
    ("stage-heavy-truck-02", tune(0.105, 0.180, 1.05, 7.20, 0.49, 0.76, 1.19, [40000., 34000.])),
    // High-mounted bucket equipment: tighter travel, stronger damping.
    ("stage-heavy-truck-03", tune(0.095, 0.170, 1.16, 7.00, 0.46, 0.90, 1.30, [49000., 42000.])),
    ("stage-medium-truck", tune(0.095, 0.180, 1.03, 7.50, 0.50, 0.76, 1.08, [33000., 27000.])),
    ("stage-van", tune(0.085, 0.160, 1.00, 7.80, 0.55, 0.55, 0.82, [24000., 18000.])),
    ("stage-semi-truck-white-trailer", tune(0.110, 0.193, 1.12, 6.95, 0.44, 0.84, 1.28, [50000., 40000.])),
];

pub(super) fn apply(id: &str, c: &mut VehicleConfig) {
    let Some((_, p)) = ROAD.iter().find(|(name, _)| *name == id) else { return; };
    c.brake_force = c.mass * p.brake_per_kg;
    // The authoritative work-suspension catalog owns the load-aware chassis
    // configuration where available; retain the fallback for the white semi.
    if c.pickup.is_some_and(|axles| axles.work.is_some()) { return; }
    // The prior stock loaded strut length remains fixed. Change the spring
    // rate through sag and mechanical travel, never lift/drop the shell.
    let stock_loaded = c.suspension_rest_length + c.suspension_max_length - c.suspension_sag;
    c.suspension_rest_length = stock_loaded - (p.travel - p.sag);
    c.suspension_max_length = p.travel;
    c.suspension_sag = p.sag;
    c.suspension_damping_ratio = p.damping;
    c.center_of_mass_height = p.center_height;
    c.arb_front = p.arb[0];
    c.arb_rear = p.arb[1];
    // Reuse the established load-sensitive springs and mass distribution;
    // the helper engages only above static sag. Cargo permissions unchanged.
    if let Some(axles) = &mut c.pickup {
        axles.empty_front = p.front_share;
        axles.helper_rate = p.rear_helper;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vehicle_setup::{staging_fleet_config, STAGING_TEST_VEHICLES, SIERRA};

    #[test]
    fn regional_work_fleet_commercial_profiles_preserve_geometry_and_distinct_spring_rates() {
        for (id, p) in ROAD {
            let c=staging_fleet_config(id).expect("registered vehicle");
            let row=STAGING_TEST_VEHICLES.iter().find(|r| r.id==id).unwrap();
            assert_eq!(c.mass,row.mass);
            assert_eq!((c.front_axle_z,c.rear_axle_z,c.wheel_radius),(row.front_axle,row.rear_axle,row.wheel_radius));
            assert_eq!((c.front_track_width,c.rear_track_width),(row.front_track,row.rear_track));
            assert!((c.nominal_chassis_y(0.)-row.origin_y).abs()<1e-5,"{id}");
            let loaded=c.suspension_rest_length+c.suspension_max_length-c.suspension_sag;
            let stock=SIERRA.suspension_rest_length+SIERRA.suspension_max_length-SIERRA.suspension_sag;
            let axles=c.pickup.unwrap();
            if axles.work.is_none() {
                assert!((loaded-stock).abs()<1e-5,"{id}");
                assert_eq!(c.suspension_damping_ratio,p.damping);
                assert_eq!((c.arb_front,c.arb_rear),(p.arb[0],p.arb[1]));
                assert_eq!((axles.empty_front,axles.helper_rate),(p.front_share,p.rear_helper));
            }
            assert_eq!(axles.work.is_some(), id != "stage-semi-truck-white-trailer", "{id}");
            assert!(c.suspension_max_length-c.suspension_sag>=0.06);
            assert_eq!(c.brake_force,c.mass*p.brake_per_kg);
            assert!(c.brake_force/c.mass>=6.8 && c.brake_force/c.mass<=8.);

            assert!(c.resources.nos_seconds==0.);
            assert!(!c.all_terrain_tires);
        }
        let bus=staging_fleet_config("stage-city-bus").unwrap();
        let bucket=staging_fleet_config("stage-heavy-truck-03").unwrap();
        assert!(bus.suspension_sag>bucket.suspension_sag);
        assert!(bucket.suspension_damping_ratio>bus.suspension_damping_ratio);
        assert_eq!(staging_fleet_config("stage-silverado-ambulance").unwrap().brake_force,35280.);
        for id in ["stage-forklift","stage-tatra-815","stage-zbl-excavator"] {
            let c=staging_fleet_config(id).unwrap();
            assert_eq!(c.suspension_sag,SIERRA.suspension_sag);
            assert_eq!(c.brake_force,c.mass*8.4);
        }
    }
}
