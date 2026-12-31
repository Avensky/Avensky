//! Resolve suspension separately at every mount. Only the drivetrain uses
//! the four logical WheelId outputs from the versioned tire library.
use super::{articulation_scale, pickup_suspension};
use crate::aven_tire::{ContactPatch, Impulse, WheelId, anti_roll::apply_arb_load_transfer, v_dot};
use crate::loose_surface::Surface;
use crate::vehicle_setup::physical_axles::MAX_WHEELS;
use crate::vehicle_state::VehicleConfig;

pub(super) fn redistribute(
    config: &VehicleConfig,
    speed: f32,
    reference: f32,
    compression: &[Option<f32>; MAX_WHEELS],
    loads: &mut [f32; MAX_WHEELS],
) {
    let mut front = [loads[0], loads[1], 0., 0.];
    let stroke = [compression[0], compression[1], None, None];
    apply_arb_load_transfer(
        WheelId::FL,
        WheelId::FR,
        &mut front,
        &stroke,
        config.arb_front,
        reference,
    );
    loads[..2].copy_from_slice(&front[..2]);

    // A bar may only move load between the two ends of its own axle.
    for i in (2..config.wheels).step_by(2) {
        let share = config.support_share(i);
        let mut pair = [front[0], front[1], loads[i], loads[i + 1]];
        let stroke = [
            compression[0],
            compression[1],
            compression[i],
            compression[i + 1],
        ];
        let scale = if config.pickup.is_some_and(|p| !p.independent_rear) {
            let scale = articulation_scale(stroke, speed);
            pickup_suspension::link_loads(&mut pair, (1. - scale) / 0.8);
            scale
        } else {
            1.
        };
        apply_arb_load_transfer(
            WheelId::RL,
            WheelId::RR,
            &mut pair,
            &stroke,
            config.arb_rear * share * scale,
            reference * share,
        );
        loads[i..i + 2].copy_from_slice(&pair[2..]);
    }
}

/// Keep the existing torque, brake and differential budgets. Sum post-bar
/// capacities after local rain, sink and compound. Use a loaded tire's
/// tangent frame and return components to each tire's own frame below.
pub(super) fn driveline(patches: &[ContactPatch], drive: &mut Vec<ContactPatch>) {
    drive.clear();
    for id in [WheelId::FL, WheelId::FR, WheelId::RL, WheelId::RR] {
        let mut matching = patches
            .iter()
            .filter(|p| p.wheel == id && p.grounded && p.normal_force >= 50.);
        let Some(first) = matching.next() else {
            continue;
        };
        let mut group = *first;
        for p in matching {
            let total = group.normal_force + p.normal_force;
            let mix = |a: f32, b: f32| a + (b - a) * (p.normal_force / total);
            group.mu_lat = mix(group.mu_lat, p.mu_lat);
            group.mu_long = mix(group.mu_long, p.mu_long);
            group.v_long = mix(group.v_long, p.v_long);
            group.v_lat = mix(group.v_lat, p.v_lat);
            group.speed_planar = mix(group.speed_planar, p.speed_planar);
            group.compression_ratio = mix(group.compression_ratio, p.compression_ratio);
            group.normal_force = total;
        }
        drive.push(group);
    }
}

/// Share each force component in proportion to its own grip budget. Thus
/// every patch has the same normalized ellipse usage. Keep physical order
/// even when a ray misses, so parking anchors stay on their own supports.
pub(super) fn distribute(
    drive: &[ContactPatch],
    impulses: &mut Vec<Impulse>,
    patches: &mut [ContactPatch],
) {
    debug_assert_eq!(drive.len(), impulses.len());
    let mut outputs = [None; 4];
    for (p, j) in drive.iter().zip(impulses.iter()) {
        outputs[p.wheel.index()] = Some((p, *j));
    }
    impulses.clear();
    for p in patches
        .iter_mut()
        .filter(|p| p.grounded && p.normal_force >= 50.)
    {
        let (group, j) = outputs[p.wheel.index()].expect("loaded strut has a drive channel");
        p.tire_state = group.tire_state;
        if group.normal_force == p.normal_force {
            impulses.push(j);
            continue;
        }
        let part = |axis, mu: f32, total_mu: f32| {
            v_dot(j.impulse, axis) * (mu * p.normal_force)
                / (total_mu * group.normal_force).max(1e-6)
        };
        let longitudinal = part(group.forward, p.mu_long, group.mu_long);
        let lateral = part(group.side, p.mu_lat, group.mu_lat);
        impulses.push(Impulse {
            impulse: std::array::from_fn(|k| p.forward[k] * longitudinal + p.side[k] * lateral),
            at_point: Some(p.hit_point),
        });
    }
}

/// A shaft is on firm ground only if all its loaded tires are on firm ground.
pub(super) fn drive_surfaces(
    surfaces: &[Surface; MAX_WHEELS],
    loads: &[f32; MAX_WHEELS],
) -> [Surface; 4] {
    let mut result = [Surface::Firm; 4];
    for (i, &surface) in surfaces.iter().enumerate() {
        if loads[i] >= 50. && !matches!(surface, Surface::Firm) {
            result[if i < 2 { i } else { 2 + i % 2 }] = surface;
        }
    }
    result
}
