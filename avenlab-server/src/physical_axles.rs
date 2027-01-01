//! Additional axle stations from the same measured hubs used by the wheel rig.
use super::{STAGING_TEST_VEHICLES, StagingTestVehicle, WORKSHOP_TRUCKS};
use crate::vehicle_state::VehicleConfig;
use std::{collections::BTreeMap, sync::LazyLock};

/// The two five-axle semis are the largest registered rigs.
pub(crate) const MAX_WHEELS: usize = 10;
const PACKED_SEMI: &str = "stage-semi-truck-white-trailer";

#[derive(serde::Deserialize)]
pub(super) struct Hub {
    center: [f32; 3],
    steers: bool,
}

#[derive(Debug)]
pub(crate) struct Axle {
    pub(crate) z: f32,
    pub(crate) half_track: f32,
    /// Fraction of the original front or rear group's spring, damper and bar.
    pub(crate) share: f32,
    trailer_pin_y: Option<f32>,
}

// Resolve once from immutable catalog data. Config copies and solver steps
// share the layout, while each spawned wheel keeps its own contact state.
static LAYOUTS: LazyLock<BTreeMap<&'static str, Vec<Axle>>> = LazyLock::new(|| {
    STAGING_TEST_VEHICLES
        .iter()
        .chain(WORKSHOP_TRUCKS.iter())
        .filter(|entry| entry.wheels.len() > 4 || entry.id == PACKED_SEMI)
        .map(|entry| (entry.id.as_str(), stations(entry)))
        .filter(|(_, axles)| axles.len() > 2)
        .collect()
});

fn stations(entry: &StagingTestVehicle) -> Vec<Axle> {
    let id = &entry.id;
    let scale = entry.model_scale.unwrap_or(1.);
    // Road bands fitted from both sides of the packed tire primitive.
    // Average the dual drive hubs and exclude the horizontal spares.
    let mut axles = if id == PACKED_SEMI && entry.wheels.is_empty() {
        [(6.195, 1.057), (2.827, 0.9964), (-2.833, 1.014), (-4.049, 1.014), (-5.265, 1.014)]
            .into_iter()
            .map(|(z, half_track)| Axle {
                half_track,
                z,
                share: 1.,
                trailer_pin_y: None,
            })
            .collect::<Vec<_>>()
    } else {
        measured_stations(entry, scale)
    };
    if matches!(id.as_str(), "stage-heavy-truck-01" | PACKED_SEMI) {
        assert_eq!(axles.len(), 5, "{id}: verify fifth-wheel attachment");
        // Preserve this body-local offset when a saved suspension raises
        // the entire truck. Both render and physics rotate about the same pin.
        for axle in &mut axles[2..] { axle.trailer_pin_y = Some(1.20 - entry.origin_y); }
    }
    balance(entry, &mut axles);
    axles
}

fn measured_stations(entry: &StagingTestVehicle, scale: f32) -> Vec<Axle> {
    let id = &entry.id;
    let mut hubs: Vec<_> = entry.wheels.iter().collect();
    hubs.sort_by(|a, b| b.center[2].total_cmp(&a.center[2]));
    let mut axles = Vec::new();
    // Group by station, never by mesh suffix, sign of Z or source order.
    // Coaxial dual tires share a suspension mount on their side.
    for row in hubs.chunk_by(|a, b| (a.center[2] - b.center[2]).abs() * scale < 0.02) {
        let mut track = [0.; 2];
        let mut count = [0; 2];
        let mut z = 0.;
        for hub in row {
            let [x, _, station] = hub.center;
            assert_eq!(
                hub.steers,
                axles.is_empty(),
                "{id}: expected one steering axle"
            );
            let side = usize::from(x > 0.);
            track[side] += x * scale;
            count[side] += 1;
            z += station * scale;
        }
        assert!(count[0] > 0 && count[0] == count[1], "{id}: unpaired hubs");
        axles.push(Axle {
            z: z / row.len() as f32,
            half_track: (track[1] - track[0]) / row.len() as f32,
            share: 1.,
            trailer_pin_y: None,
        });
    }
    axles
}

fn balance(entry: &StagingTestVehicle, axles: &mut [Axle]) {
    let id = &entry.id;
    assert!(
        axles.len() * 2 <= MAX_WHEELS,
        "{id}: increase physical wheel capacity"
    );
    if axles.len() <= 2 {
        return;
    }
    if id != PACKED_SEMI {
        assert!((axles[0].z - entry.front_axle).abs() < 0.001, "{id}: front station");
        axles[0].z = entry.front_axle;
    }
    let rear = &mut axles[1..];
    let n = rear.len() as f32;
    let mean = rear.iter().map(|a| a.z).sum::<f32>() / n;
    // Smallest adjustment to equal sharing that preserves both total force
    // and the original pitch moment: sum(share) = 1, sum(share*z) = rear_axle.
    let spread = rear.iter().map(|a| (a.z - mean).powi(2)).sum::<f32>();
    let correction = (entry.rear_axle - mean) / spread;
    for axle in rear {
        axle.share = 1. / n + correction * (axle.z - mean);
        assert!(axle.share > 0., "{id}: invalid rear load split");
    }
}

pub(super) fn fit(id: &str, config: &mut VehicleConfig) {
    if let Some(axles) = LAYOUTS.get(id) {
        if id == PACKED_SEMI {
            // A pickup's 54% steer load and high box centroid can lift
            // the drive axle under braking once the box can pitch separately.
            // Use a curb target for the tractor and unladen van together.
            if let Some(p) = &mut config.pickup {
                p.empty_front = 0.32;
            }
            config.center_of_mass_height = 1.20;
            config.front_axle_z = axles[0].z;
            config.front_track_width = 2. * axles[0].half_track;
            config.rear_track_width = 2. * axles[1].half_track;
        }
        config.axles = Some(axles);
        config.wheels = 2 * axles.len();
    }
}

impl VehicleConfig {
    #[inline]
    pub(crate) fn trailer_mount(&self, index: usize) -> bool {
        self.axles.and_then(|rows| rows.get(index / 2)).is_some_and(|a| a.trailer_pin_y.is_some())
    }

    /// The tractor pivot is over its powered rear axle, 1.20 m above level ground.
    pub(crate) fn kingpin(&self) -> Option<rapier3d::prelude::Point<f32>> {
        let rows = self.axles?;
        Some(rapier3d::prelude::Point::new(0., rows.last()?.trailer_pin_y?, rows[1].z))
    }

    #[inline]
    pub(crate) fn support_share(&self, index: usize) -> f32 {
        self.axles
            .and_then(|axles| axles.get(index / 2))
            .map_or(1., |axle| axle.share)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vehicle_setup::staging_fleet_config;

    #[test]
    fn measured_stations_preserve_group_load_and_pitch_moment() {
        for (id, count) in [
            ("stage-garbage-truck", 6),
            ("stage-heavy-truck-01", 10),
            ("stage-heavy-truck-03", 6),
            ("stage-tatra-815", 6),
        ] {
            let config = staging_fleet_config(id).unwrap();
            let axles = config.axles.unwrap();
            let entry = STAGING_TEST_VEHICLES.iter().find(|e| e.id == id).unwrap();
            assert_eq!(config.wheels, count, "{id}");
            assert_eq!(2 * axles.len(), count);
            assert!(axles.windows(2).all(|a| a[0].z > a[1].z));
            for (i, axle) in axles.iter().enumerate() {
                for side in 0..2 {
                    let x = if side == 0 {
                        -axle.half_track
                    } else {
                        axle.half_track
                    };
                    assert!(
                        entry.wheels.iter().any(|hub| {
                            hub.steers == (i == 0)
                                && (hub.center[2] - axle.z).abs() < 0.001
                                && (hub.center[0] - x).abs() < 0.001
                        }),
                        "{id} axle {i} side {side}"
                    );
                    assert_eq!(config.support_share(2 * i + side), axle.share);
                }
            }
            assert_eq!(axles[0].share, 1.);
            assert_eq!(axles[0].z, config.front_axle_z);
            let rear = &axles[1..];
            let share = rear.iter().map(|a| a.share).sum::<f32>();
            let moment = rear.iter().map(|a| a.share * a.z).sum::<f32>();
            assert!((share - 1.).abs() < 1e-6, "{id}");
            assert!((moment - config.rear_axle_z).abs() < 1e-5, "{id}");
        }
    }

    #[test]
    fn packed_semi_has_five_road_axles_and_no_spare_contact() {
        let config = staging_fleet_config(PACKED_SEMI).unwrap();
        let axles = config.axles.unwrap();
        assert_eq!(config.wheels, 10);
        for (a, target) in axles.iter().zip([6.195, 2.827, -2.833, -4.049, -5.265]) {
            assert!((a.z - target).abs() < 0.001);
        }
        let rear = &axles[1..];
        assert!((rear.iter().map(|a| a.share).sum::<f32>() - 1.).abs() < 1e-6);
        assert!(
            (rear.iter().map(|a| a.share * a.z).sum::<f32>() - config.rear_axle_z).abs() < 1e-5
        );
    }

    #[test]
    fn two_axles_keep_their_existing_supports() {
        for id in ["stage-city-bus", "stage-heavy-truck-02", "stage-forklift"] {
            let config = staging_fleet_config(id).unwrap();
            assert!(config.axles.is_none());
            assert_eq!(config.wheels, 4);
            assert!((0..4).all(|i| config.support_share(i) == 1.));
        }
    }
}
