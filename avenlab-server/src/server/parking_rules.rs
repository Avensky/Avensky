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
    pub(super) fn unattended_distance(self) -> f32 {
        if self == Self::Unattended { 60. } else { 8. }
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
            if obj.id == "tow-yard-apron" {
                // Keep the signposted recovery bays legal. The painted central
                // approach still has to stay clear for a loaded truck to enter.
                for [x,y,z] in crate::tow_yard::BAYS {
                    zones.push(Zone {kind: Use::Parking, pose:Isometry::translation(x,y,z),
                        half_x:2.67, half_z:5.15, rise_per_x:0.});
                }
                let [cx,_,cz] = obj.position;
                let half_length = obj.size[2] * 0.25;
                zones.push(Zone {kind: Use::Lane, pose:Isometry::translation(cx, 0., cz+half_length),
                    half_x:7.55, half_z:half_length+2., rise_per_x:0.});
                continue;
            }
            let kind = match obj.piece.as_str() {
                "parking-bay" => Use::Parking,
                "harbor-forecourt" if matches!(obj.id.as_str(), "workshop-apron" | "overlook-turnout") => Use::Parking,
                "stage-prop-152" => Use::Hydrant,
                "road-marking" if obj.id.starts_with("no-parking-curb-") => Use::Red,
                "excavated-road" | "exchange-ramp" => Use::Lane,
                _ => continue,
            };
            let frame = Isometry::new(Vector::from(obj.position) + origin, Vector::y() * obj.yaw.to_radians());
            // End stripes are decorative. Match the same full bay and
            // pivot the reservation service uses for a parked chassis.
            if super::parking::eligible_marker(obj) {
                zones.push(Zone { kind: Use::Parking, pose:frame,
                    half_x:obj.size[0]*0.5, half_z:obj.size[2]*0.5, rise_per_x:0. });
                continue;
            }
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
                    let intersects = if zone.rise_per_x != 0. {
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::PhysicsWorld;
    #[test]
    fn regional_curb_parking_respects_the_whole_bay_and_adjacent_lane() {
        let mut w = PhysicsWorld::new();
        w.select_map("binational_practice").unwrap();
        w.spawn_vehicle_for_player("owner".into(), [0.;3], "brz", "blue").unwrap();
        let config = w.vehicles["owner"].config;
        let map = w.active_map_definition().unwrap();
        let zones = Zones::from_map(map);
        let mut n = 0;
        for bay in map.authored_layout.as_ref().unwrap().objects.iter()
            .filter(|o| o.id.starts_with("curb-park-")) {
            let [x,y,z] = bay.position;
            let pose = Isometry::new(vector![x,config.nominal_chassis_y(y),z],
                Vector::y()*bay.yaw.to_radians());
            assert_eq!(zones.reason(&pose, config, false), None, "{}", bay.id);
            let encroaching = pose * Isometry::translation(1.25,0.,0.);
            assert_eq!(zones.reason(&encroaching, config, false), Some(Reason::Traffic), "{}", bay.id);
            n += 1;
        }
        assert_eq!(n, 20);
    }

    #[test]
    fn installed_harbor_distinguishes_parking_traffic_red_curbs_hydrants_and_breakdowns_by_level() {
        let mut w = PhysicsWorld::new();
        w.select_map("harbor_loop").unwrap();
        let map = w.active_map_definition().unwrap();
        if let Some(path) = std::env::var_os("AVENSKY_TOW_MAP_FIXTURE") {
            std::fs::write(path, serde_json::to_vec(map).unwrap()).unwrap();
        }
        let zones = Zones::from_map(map);
        w.spawn_vehicle_for_player("owner".into(), [0.;3], "brz", "blue").unwrap();
        let config = w.vehicles["owner"].config;
        let classify = |x,y,z,broken| zones.reason(&Isometry::new(vector![x,config.nominal_chassis_y(y),z],
            Vector::y()*std::f32::consts::FRAC_PI_2), config, broken);
        assert_eq!(classify(-393.,0.12,-299.,true),None,"marked workshop lot");
        assert_eq!(classify(-328.,0.,-316.,false),None,"marked recovery bay");
        assert_eq!(classify(-308.,0.,-299.,false),Some(Reason::Traffic),"yard entrance lane");
        assert_eq!(classify(-355.,0.,-270.,false),Some(Reason::Traffic));
        assert_eq!(classify(-356.,0.,-280.3,false),Some(Reason::RedCurb));
        assert_eq!(classify(-347.7,0.,-280.3,false),Some(Reason::Hydrant));
        assert_eq!(classify(108.,0.,-290.,true),Some(Reason::Breakdown));
        assert_eq!(classify(108.,0.,-290.,false),Some(Reason::Unattended));
        assert_ne!(classify(-347.7,9.,-280.3,false),Some(Reason::Hydrant));
        assert_ne!(classify(-355.,9.,-270.,false),Some(Reason::Traffic));
        assert!(Reason::Traffic.priority() < Reason::Unattended.priority());
    }
}
