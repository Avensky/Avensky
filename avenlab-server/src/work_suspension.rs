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

pub(super) fn has_profile(id: &str) -> bool {
    PROFILES.contains_key(id)
}

pub(super) fn fit(id: &str, c: &mut VehicleConfig) {
    let Some(p) = PROFILES.get(id) else { return };
    c.pickup = Some(Pickup {
        empty_front: p.front,
        helper_rate: p.helper,
        independent_rear: false,
        baja_skid_plate: false,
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
        self.work_payload(kg).map_or(empty, |payload| empty + payload)
    }

    pub(crate) fn work_payload(&self, kg: f32) -> Option<MassProperties> {
        let p = self.pickup.and_then(|axle| axle.work)?;
        if !kg.is_finite() || kg <= 0. { return None; }
        // The front support of a semitrailer payload is the kingpin. Its
        // vertical reaction is carried by the tractor drive axle.
        let z = if let Some(pin) = self.kingpin() {
            let rows = &self.axles.unwrap()[2..];
            let bogie = rows.iter().map(|r| r.z * r.share).sum::<f32>()
                / rows.iter().map(|r| r.share).sum::<f32>();
            bogie + p.load_front * (pin.z - bogie)
        } else {
            self.rear_axle_z + p.load_front * self.wheelbase()
        };
        let center = point![
            0.,
            p.load_height - self.nominal_chassis_y(0.),
            z
        ];
        let width = 1.6 * self.chassis_half_extents[0];
        let height = 0.8_f32;
        let length = p.load_length;
        let inertia = vector![
            height * height + length * length,
            width * width + length * length,
            width * width + height * height
        ] * (kg / 12.);
        Some(MassProperties::new(center, kg, inertia))
    }

    /// Maintain damping ratio as the sprung mass changes. Bias follows
    /// static load split before the tire solver applies weight transfer.
    pub(crate) fn work_response(&self, mass: f32) -> ([f32; 2], f32) {
        let Some(p) = self.pickup.and_then(|axle| axle.work) else {
            // The packed semi has a permanent dry box and no cargo contract.
            // Use the same steer-load allowance as the delivery rig.
            let bias = match (self.kingpin(), self.pickup) {
                (Some(_), Some(axle)) => (axle.empty_front + 0.10).clamp(0.42, 0.69),
                _ => 0.66,
            };
            return ([1., 1.], bias);
        };
        let extra = (mass / self.mass - 1.).clamp(0., 1.);
        let steer_share = if self.kingpin().is_some() { 0. } else { p.load_front };
        let front = (p.front + extra * steer_share) / (1. + extra);
        let damping = [
            (1. + extra * steer_share / p.front).sqrt(),
            (1. + extra * (1. - steer_share) / (1. - p.front)).sqrt(),
        ];
        (damping, (front + 0.10).clamp(0.42, 0.69))
    }
}

#[cfg(test)]
#[path = "work_suspension_test.rs"]
mod tests;
