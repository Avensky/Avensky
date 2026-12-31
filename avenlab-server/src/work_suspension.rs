//! Server-owned chassis calibration, in metres, kilograms and seconds unless marked.
use crate::vehicle_state::{Pickup, VehicleConfig};
use rapier3d::prelude::*;
use std::{collections::BTreeMap, sync::LazyLock};

#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Profile {
    front: f32,
    sag_mm: f32,
    bump_mm: f32,
    damping: f32,
    cg_height: f32,
    front_bar: f32,
    rear_bar: f32,
    helper: f32,
    load_front: f32,
    load_height: f32,
    load_length: f32,
}

static PROFILES: LazyLock<BTreeMap<String, Profile>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("assets/work-suspension.json"))
        .expect("valid work suspension profiles")
});

pub(super) fn fit(id: &str, c: &mut VehicleConfig) {
    let Some(p) = PROFILES.get(id) else { return };
    c.pickup = Some(Pickup {
        empty_front: p.front,
        helper_rate: p.helper,
        independent_rear: false,
        landing_damper: false,
        droop_limit: None,
        droop_offset: 0.,
        work: Some(p),
    });
    c.center_of_mass_height = p.cg_height;
    c.suspension_sag = p.sag_mm * 0.001;
    c.suspension_max_length = (p.bump_mm + p.sag_mm) * 0.001;
    c.suspension_damping_ratio = p.damping;
    c.arb_front = p.front_bar;
    c.arb_rear = p.rear_bar;
}

impl VehicleConfig {
    /// Replace the total manifest on top of a single curb body.
    pub(crate) fn work_load_mass(&self, kg: f32) -> MassProperties {
        let empty = self.mass_properties();
        let Some(p) = self.pickup.and_then(|axle| axle.work) else {
            return empty;
        };
        if !kg.is_finite() || kg <= 0. {
            return empty;
        }
        let center = point![
            0.,
            p.load_height - self.nominal_chassis_y(0.),
            self.rear_axle_z + p.load_front * self.wheelbase()
        ];
        let width = 1.6 * self.chassis_half_extents[0];
        let height = 0.8_f32;
        let length = p.load_length;
        let inertia = vector![
            height * height + length * length,
            width * width + length * length,
            width * width + height * height
        ] * (kg / 12.);
        empty + MassProperties::new(center, kg, inertia)
    }

    /// Maintain damping ratio as the sprung mass changes. Bias follows
    /// static load split before the tire solver applies weight transfer.
    pub(crate) fn work_response(&self, mass: f32) -> ([f32; 2], f32) {
        let Some(p) = self.pickup.and_then(|axle| axle.work) else {
            return ([1., 1.], 0.66);
        };
        let extra = (mass / self.mass - 1.).clamp(0., 1.);
        let front = (p.front + extra * p.load_front) / (1. + extra);
        let damping = [
            (1. + extra * p.load_front / p.front).sqrt(),
            (1. + extra * (1. - p.load_front) / (1. - p.front)).sqrt(),
        ];
        (damping, (front + 0.10).clamp(0.42, 0.69))
    }
}

#[cfg(test)]
#[path = "work_suspension_test.rs"]
mod tests;
