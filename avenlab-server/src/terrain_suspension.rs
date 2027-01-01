//! Surface response belongs to one physical strut. Change the load at the
//! measured stroke without moving the wheel, altering travel or adding grip.
use crate::{
    loose_surface::Surface, suspension_contact::SuspensionContact, vehicle_state::VehicleConfig,
};

#[derive(Clone, Copy, Default)]
pub(crate) struct Response(f32);

impl Response {
    pub(crate) fn update(&mut self, surface: Surface, all_terrain: bool, aired: bool, dt: f32) {
        let terrain = match surface {
            Surface::Firm => 0.,
            Surface::Grass => 0.35,
            Surface::Dirt => 0.6,
            Surface::Mud => 0.8,
            Surface::Sand => 1.,
        };
        // Aired-down sidewalls already absorb some of the short bumps.
        let fitted = if all_terrain { 1. } else { 0.75 };
        let target = terrain * fitted * if aired { 0.75 } else { 1. };
        if target == self.0 || !dt.is_finite() || dt <= 0. {
            return;
        }
        // A 90 ms time constant rejects single-tick changes on a mesh seam.
        // Snap the last fraction so firm ground returns to the exact road tune.
        self.0 += (target - self.0) * -(-dt / 0.09).exp_m1();
        if (target - self.0).abs() < 0.0001 {
            self.0 = target;
        }
    }

    pub(crate) fn airborne(&mut self, dt: f32) {
        self.update(Surface::Firm, false, false, dt);
    }

    pub(super) fn tune(
        self,
        config: &VehicleConfig,
        contact: &SuspensionContact,
        scale: f32,
    ) -> (f32, f32) {
        let (stroke, factor) = self.adjust(
            config.suspension_sag,
            config.suspension_max_length,
            contact.compression,
            contact.suspension_vel,
        );
        (config.spring_compression(stroke), scale * factor)
    }

    pub(crate) fn adjust(self, sag: f32, travel: f32, stroke: f32, velocity: f32) -> (f32, f32) {
        if self.0 == 0. {
            return (stroke, 1.);
        }
        // Reduce the incremental rate about the fitted sag. Taper the
        // correction to zero at both stops, including a preloaded pickup.
        let delta = stroke - sag;
        let range = if delta > 0. { travel - sag } else { sag };
        let x = (delta.abs() / range.max(0.0001)).min(1.);
        let blend = self.0 * (1. - x * x);
        let spring = stroke - 0.10 * blend * delta;
        // Let the hub extend more quickly over depressions. Preserve the
        // fitted impact damping and the separate Baja landing valve.
        let relief = if velocity > 0. { 0.18 } else { 0.14 };
        let low_speed = ((2. - velocity.abs()) / 1.5).clamp(0., 1.);
        (spring, 1. - relief * blend * low_speed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn terrain_suspension_keeps_sag_stops_and_positive_rate() {
        for (sag, travel) in [(0.045, 0.11), (0.125, 0.32), (0.22, 0.6)] {
            let sand = Response(1.);
            for stroke in [0., sag, travel] {
                assert_eq!(sand.adjust(sag, travel, stroke, 0.).0, stroke);
                assert_eq!(sand.adjust(sag, travel, stroke, -3.).1, 1.);
            }
            let mut previous = 0.;
            for i in 1..=1000 {
                let stroke = travel * i as f32 / 1000.;
                let (spring, factor) = sand.adjust(sag, travel, stroke, -0.25);
                assert!(spring > previous && spring <= travel);
                assert!((0.85..=1.).contains(&factor));
                previous = spring;
                assert_eq!(
                    Response::default().adjust(sag, travel, stroke, 0.5),
                    (stroke, 1.)
                );
            }
        }
    }

    #[test]
    fn terrain_suspension_filters_seams_in_seconds_and_relaxes_in_air() {
        let response = |surface, fitted, aired, hz| {
            let mut r = Response::default();
            for _ in 0..hz / 4 {
                r.update(surface, fitted, aired, 1. / hz as f32);
            }
            r
        };
        let mut sand = response(Surface::Sand, true, false, 120);
        assert!((sand.0 - response(Surface::Sand, true, false, 60).0).abs() < 1e-5);
        assert!(response(Surface::Sand, false, false, 120).0 < sand.0);
        assert!(response(Surface::Sand, true, true, 120).0 < sand.0);
        let mut last = -1.;
        for tag in [
            Surface::Firm,
            Surface::Grass,
            Surface::Dirt,
            Surface::Mud,
            Surface::Sand,
        ] {
            let gain = response(tag, true, false, 120).0;
            assert!(gain > last);
            last = gain;
        }
        for _ in 0..120 {
            sand.airborne(1. / 120.);
        }
        assert_eq!(sand.0, 0.);
        for i in 0..120 {
            let prior = sand.0;
            let surface = if i % 2 == 0 {
                Surface::Sand
            } else {
                Surface::Firm
            };
            sand.update(surface, true, false, 1. / 120.);
            assert!((sand.0 - prior).abs() < 0.09);
        }
        assert!((0.47..0.5).contains(&sand.0));
    }

    #[test]
    fn terrain_suspension_isolates_one_rear_mount_on_a_tandem() {
        use crate::{physics::SIMULATION_DT, vehicle_setup::staging_fleet_config};
        use rapier3d::prelude::*;

        // Prescribe identical motion on six pads. Only the last hub crosses
        // onto dirt, so the neighboring axle and opposite hub stay on-road.
        let mut w = crate::support::tests::blank_world();
        let id = "stage-garbage-truck";
        let c = staging_fleet_config(id).unwrap();
        let h = w
            .spawn_vehicle_with_config("driver".into(), id, "red", c)
            .unwrap();
        let mut pads = Vec::new();
        for wheel in &w.wheels[&h] {
            let p = wheel.offset;
            let pad = ColliderBuilder::cuboid(0.24, 0.25, 0.24)
                .translation(vector![p.x, 29.75, p.z])
                .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2))
                .build();
            pads.push(w.colliders.insert(pad));
        }
        assert_eq!(pads.len(), 6);
        let mut loads = |surface: Surface, bump: f32, speed: f32| {
            w.colliders[pads[5]].user_data = surface as u128;
            w.bodies[h].set_position(
                Isometry::translation(0., c.nominal_chassis_y(30.) - bump, 0.),
                true,
            );
            w.bodies
                .propagate_modified_body_positions_to_colliders(&mut w.colliders);
            w.query_pipeline.update(&w.colliders);
            w.bodies[h].set_linvel(vector![0., speed, 0.], true);
            w.bodies[h].set_angvel(Vector::zeros(), true);
            w.apply_vehicle_forces(SIMULATION_DT / 2.);
            w.wheels[&h]
                .iter()
                .map(|wheel| wheel.normal_force)
                .collect::<Vec<_>>()
        };
        let flat = loads(Surface::Firm, 0., 0.);
        let cases = [(0.02, 0.), (0., -0.2), (0., 0.2)];
        let road = cases.map(|(bump, speed)| loads(Surface::Firm, bump, speed));
        for _ in 0..120 {
            let rest = loads(Surface::Dirt, 0., 0.);
            assert!((rest[5] - flat[5]).abs() < 1.);
        }
        for ((bump, speed), expected) in cases.into_iter().zip(&road) {
            let dirt = loads(Surface::Dirt, bump, speed);
            for i in 0..5 {
                assert!((dirt[i] - expected[i]).abs() < 1.);
            }
            let base = expected[5] - flat[5];
            let tuned = dirt[5] - flat[5];
            assert!(base.abs() > 10. && (0.80..0.995).contains(&(tuned / base)));
        }
        for _ in 0..120 {
            loads(Surface::Firm, 0., 0.);
        }
        assert_eq!(loads(Surface::Firm, 0., -0.2), road[1]);
    }
}
