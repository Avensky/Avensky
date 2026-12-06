//! Parking enforcement uses the installed layout at the car's elevation.
//! Roads are tested against their actual deck parts, including inclined spans.
use crate::{vehicle_state::VehicleConfig, world::block_colliders::BlockColliderFile};
use rapier3d::prelude::*;

#[derive(Copy, Clone, Eq, PartialEq, serde::Serialize, Debug)]
#[serde(rename_all = "snake_case")]
pub(super) enum Reason { Traffic, Hydrant, RedCurb, Breakdown, Unattended }

impl Reason {
    pub(super) fn seconds(self) -> u64 {
        match self { Self::Traffic | Self::Hydrant => 30, Self::RedCurb | Self::Breakdown => 60, Self::Unattended => 90 }
    }
    pub(super) fn priority(self) -> u8 {
        match self { Self::Traffic => 0, Self::Hydrant => 1, Self::RedCurb => 2, Self::Breakdown => 3, Self::Unattended => 4 }
    }
}

enum Use { Parking, Hydrant, Red, Lane }
struct Zone { kind: Use, pose: Isometry<f32>, half_x: f32, half_z: f32, rise_per_x: f32 }
pub(super) struct Zones(Vec<Zone>);

impl Zones {
    pub(super) fn from_map(map: &BlockColliderFile) -> Self {
        let mut zones = Vec::new();
        let [ax, az] = map.authored_anchor();
        let origin = vector![ax as f32 * map.cell[0], 0., az as f32 * map.cell[1]];
        for obj in map.authored_layout.iter().flat_map(|layout| &layout.objects) {
            let kind = match obj.piece.as_str() {
                "parking-bay" => Use::Parking,
                "harbor-forecourt" if matches!(obj.id.as_str(), "workshop-apron" | "overlook-turnout" | "tow-yard-apron") => Use::Parking,
                "stage-prop-152" => Use::Hydrant,
                "road-marking" if obj.id.starts_with("no-parking-curb-") => Use::Red,
                "excavated-road" | "exchange-ramp" => Use::Lane,
                _ => continue,
            };
            let frame = Isometry::new(Vector::from(obj.position) + origin, Vector::y() * obj.yaw.to_radians());
            let Some(part) = obj.parts.first() else { continue; };
            let [sx, sy, sz] = obj.size;
            let [width, height, length] = part.size;
            let half_x = sx * width * 0.5;
            let half_z = sz * length * 0.5;
            if half_x <= 0. || half_z <= 0. { continue; }
            let [x,y,z] = part.position;
            let top = (y + height * 0.5) * sy;
            let pose = frame * Isometry::translation(x*sx, top, z*sz);
            zones.push(Zone { kind, pose, half_x, half_z, rise_per_x: part.rise.unwrap_or(0.) * sy / (2. * half_x) });
        }
        Self(zones)
    }

    pub(super) fn reason(&self, pose: &Isometry<f32>, config: VehicleConfig, broken: bool) -> Option<Reason> {
        let shape = Cuboid::new(Vector::from(config.chassis_half_extents));
        let chassis = pose * Isometry::translation(config.chassis_com_offset[0],config.chassis_com_offset[1],config.chassis_com_offset[2]);
        let mut reason = if broken { Reason::Breakdown } else { Reason::Unattended };
        for zone in &self.0 {
            let local = zone.pose.inverse() * chassis;
            let center = local.translation.vector;
            if center.x.abs() > zone.half_x + 10. || center.z.abs() > zone.half_z + 10. { continue; }
            // Road, overpass and tunnel at the same x/z have independent rights of way.
            let relative_y = center.y - center.x.clamp(-zone.half_x, zone.half_x) * zone.rise_per_x;
            if relative_y.abs() > 2.2 { continue; }
            let b = shape.compute_aabb(&local);
            let overlaps = |x: f32, z: f32| b.mins.x < x && b.maxs.x > -x && b.mins.z < z && b.maxs.z > -z;
            let candidate = match zone.kind {
                Use::Parking if b.mins.x >= -zone.half_x-0.05 && b.maxs.x <= zone.half_x+0.05
                    && b.mins.z >= -zone.half_z-0.05 && b.maxs.z <= zone.half_z+0.05 => return None,
                Use::Hydrant => {
                    // Distance to the oriented footprint rather than the car's origin.
                    let h = chassis.inverse_transform_point(&Point::from(zone.pose.translation.vector));
                    let dx = (h.x.abs()-config.chassis_half_extents[0]).max(0.);
                    let dz = (h.z.abs()-config.chassis_half_extents[2]).max(0.);
                    if dx.hypot(dz) > 4.0 { continue; }
                    Reason::Hydrant
                }
                Use::Red if overlaps(zone.half_x, zone.half_z+1.8) => Reason::RedCurb,
                Use::Lane => {
                    // Generated excavation pieces may run along either local axis.
                    // The road catalog uses x as longitudinal on bridge spans and ramps.
                    let intersects = if zone.rise_per_x != 0. || zone.half_x > zone.half_z {
                        overlaps(zone.half_x, zone.half_z * 0.64)
                    } else { overlaps(zone.half_x * 0.64, zone.half_z) };
                    if !intersects { continue; }
                    Reason::Traffic
                }
                _ => continue,
            };
            if candidate.priority() < reason.priority() { reason = candidate; }
        }
        Some(reason)
    }
}
