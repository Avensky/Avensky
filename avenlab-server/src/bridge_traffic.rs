//! Automatic control for the shared pair of bascule leaves. The same motion
//! snapshot drives road routing, the kinematic decks and the client animation.
use super::{PhysicsWorld, SIMULATION_HZ};
use crate::harbor::{BRIDGE_HOLD_TICKS, RAMP_ANGLE, TRAVEL_TICKS};
use rapier3d::prelude::*;

const WARNING_TICKS: u64 = SIMULATION_HZ as u64;
const LOOKAHEAD: f32 = (WARNING_TICKS + TRAVEL_TICKS) as f32 / SIMULATION_HZ as f32 + 2.0;
const CLEARANCE: f32 = 0.5;

/// Intersect the time intervals when the hull and deck overlap on both
/// horizontal axes. A moored vessel beside the channel never requests a lift,
/// while a stopped vessel with its stern under the deck keeps the span up.
fn crosses_deck(delta: Vector<Real>, limit: Vector<Real>, velocity: Vector<Real>) -> bool {
    let (mut enter, mut exit) = (0.0_f32, LOOKAHEAD);
    for i in [0, 2] {
        if velocity[i].abs() < 0.001 {
            if delta[i].abs() > limit[i] {
                return false;
            }
            continue;
        }
        let a = (-limit[i] - delta[i]) / velocity[i];
        let b = (limit[i] - delta[i]) / velocity[i];
        enter = enter.max(a.min(b));
        exit = exit.min(a.max(b));
    }
    enter <= exit
}

#[derive(Default)]
struct Traffic {
    needs_lift: bool,
    deck_occupied: bool,
}

impl PhysicsWorld {
    fn bridge_traffic(&self) -> Traffic {
        let mut traffic = Traffic::default();
        let Some(layout) = self.active_map.as_ref().and_then(|map| map.authored_layout.as_ref()) else {
            return traffic;
        };
        for (handle, base) in &self.drawbridges {
            let Some(leaf) = self.bodies.get(*handle)
                .and_then(|body| body.user_data.checked_sub(1))
                .and_then(|id| layout.objects.get(id as usize)) else {
                continue;
            };
            // The first solid part is the road slab. Always measure in its
            // closed hinge frame, including the map offset and authored yaw.
            let Some(deck) = leaf.parts.iter().find(|p| p.solid) else { continue };
            let scale = Vector::from(leaf.size);
            let center = scale.component_mul(&Vector::from(deck.position));
            let half = scale.component_mul(&Vector::from(deck.size)) * 0.5;
            let inverse = base.inverse();
            for vehicle in self.vehicles.values() {
                let Some(body) = self.bodies.get(vehicle.body) else { continue };
                let cfg = &vehicle.config;
                let ship = cfg.wheels == 0;
                let [hx, hy, hz] = cfg.chassis_half_extents;
                let [cx, cy, cz] = cfg.chassis_com_offset;
                let bottom = cy - hy;
                // Rapier models the lower hull. Include artwork above the
                // waterline and conservatively project yaw, pitch and roll.
                let mut top = cy + hy;
                if ship {
                    top = top.max(cfg.air_draft - crate::naval::ORIGIN_ABOVE_WATER);
                }
                let local = inverse * body.position();
                let delta = (local * point![cx, (top + bottom) * 0.5, cz]).coords - center;
                let extent = local.rotation.to_rotation_matrix().matrix().abs()
                    * vector![hx, (top - bottom) * 0.5, hz];
                let limit = half + extent;
                if ship {
                    traffic.needs_lift |= delta.y + limit.y + CLEARANCE > 0.0
                        && delta.y <= limit.y
                        && crosses_deck(delta, limit, inverse * body.linvel());
                } else {
                    // Allow a chassis riding above the pavement on suspension.
                    traffic.deck_occupied |= delta.x.abs() <= limit.x
                        && delta.z.abs() <= limit.z
                        && delta.y >= -limit.y
                        && delta.y <= limit.y + 1.5;
                }
                if traffic.needs_lift && traffic.deck_occupied {
                    return traffic;
                }
            }
        }
        traffic
    }

    pub(super) fn update_bridge_traffic(&mut self, tick: u64) {
        if self.bridge_motion.as_ref().is_none_or(|b| b.broken.is_some()) {
            self.automatic_lift = false;
            return;
        }
        if !self.automatic_lift && !self.vehicles.values().any(|v| v.config.wheels == 0) {
            return;
        }
        let traffic = self.bridge_traffic();
        let motion = self.bridge_motion.as_mut().unwrap();
        if traffic.needs_lift && motion.target_angle == 0.0 {
            // Target closes the road route immediately. Reverse a descending
            // span at its current angle without replaying the warning delay.
            motion.select(tick, RAMP_ANGLE);
            self.automatic_lift = true;
            if motion.start_angle == 0.0 {
                motion.start_tick += WARNING_TICKS;
            }
        }
        if self.automatic_lift && motion.start_angle == 0.0 && tick <= motion.start_tick {
            if !traffic.needs_lift {
                motion.select(tick, 0.0);
                motion.next_available_tick = tick;
                self.automatic_lift = false;
                return;
            }
            if traffic.deck_occupied {
                motion.start_tick = tick + WARNING_TICKS;
            }
        }
        if traffic.needs_lift {
            // Lock manual lowering through the last stern and the hold window.
            motion.next_available_tick = motion.next_available_tick
                .max(tick.max(motion.start_tick + TRAVEL_TICKS) + BRIDGE_HOLD_TICKS);
        } else if self.automatic_lift && tick >= motion.next_available_tick {
            motion.select(tick, 0.0);
            self.automatic_lift = false;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::naval::RESCUE_SHIP_ID;

    fn crossing() -> (PhysicsWorld, RigidBodyHandle) {
        let mut world = PhysicsWorld::for_harbor_room(2, "harbor_canal_fleet").unwrap();
        let ship = world
            .spawn_vehicle_for_player("captain".into(), [0.; 3], RESCUE_SHIP_ID, "red")
            .unwrap();
        world.bodies[ship].set_rotation(Rotation::identity(), true);
        (world, ship)
    }

    fn sail(world: &mut PhysicsWorld, ship: RigidBodyHandle, x: f32, z: f32, speed: f32) {
        world.bodies[ship].set_translation(vector![x, -6., z], true);
        world.bodies[ship].set_linvel(vector![0., 0., speed], true);
    }

    #[test]
    fn only_impending_crossings_without_vertical_clearance_request_a_lift() {
        let (mut world, ship) = crossing();
        for (x, z, speed) in [
            (0., -300., 10.), // Too far away.
            (0., -150., -10.), // Leaving the crossing.
            (64., -150., 10.), // Misses the channel.
            (0., 150., 0.), // Stopped short of the bridge.
        ] {
            sail(&mut world, ship, x, z, speed);
            assert!(!world.bridge_traffic().needs_lift);
        }
        // The closed deck underside is 7.4 m above water. Compare the
        // superstructure independently of a small hull's collision shape.
        sail(&mut world, ship, 0., 30., -10.);
        let cfg = &mut world.vehicles.get_mut("captain").unwrap().config;
        cfg.chassis_half_extents = [2., 1., 6.];
        cfg.air_draft = 6.8;
        world.move_drawbridges(10);
        assert_eq!(world.bridge_motion.as_ref().unwrap().target_angle, 0.);
        world.vehicles.get_mut("captain").unwrap().config.air_draft = 7.;
        world.move_drawbridges(11);
        assert_eq!(world.bridge_motion.as_ref().unwrap().target_angle, RAMP_ANGLE);
    }

    #[test]
    fn lift_waits_for_the_stern_then_closes_and_can_reverse_for_another_pass() {
        let (mut world, ship) = crossing();
        sail(&mut world, ship, 0., -150., 10.);
        world.move_drawbridges(1);
        let motion = world.bridge_motion.as_ref().unwrap();
        assert_eq!(motion.target_angle, RAMP_ANGLE);
        assert_eq!(motion.angle(1 + WARNING_TICKS), 0.);
        assert_eq!(motion.angle(1 + WARNING_TICKS + TRAVEL_TICKS), RAMP_ANGLE);

        sail(&mut world, ship, 0., 80., 0.); // Center clear, stern still underneath.
        world.move_drawbridges(1000);
        assert!(world.bridge_motion.as_mut().unwrap().request(1001, 0.).is_err());
        sail(&mut world, ship, 0., 100., 10.);
        let close = 1000 + BRIDGE_HOLD_TICKS;
        world.move_drawbridges(close - 1);
        assert_eq!(world.bridge_motion.as_ref().unwrap().target_angle, RAMP_ANGLE);
        world.move_drawbridges(close);
        assert_eq!(world.bridge_motion.as_ref().unwrap().target_angle, 0.);
        let midway = close + TRAVEL_TICKS / 2;
        let angle = world.bridge_motion.as_ref().unwrap().angle(midway);
        assert!(angle > 0. && angle < RAMP_ANGLE);
        sail(&mut world, ship, 0., 150., -10.);
        world.move_drawbridges(midway);
        let motion = world.bridge_motion.as_ref().unwrap();
        assert_eq!(motion.angle(midway), angle);
        assert_eq!(motion.target_angle, RAMP_ANGLE);
        sail(&mut world, ship, 0., -200., -10.);
        world.move_drawbridges(midway + TRAVEL_TICKS + BRIDGE_HOLD_TICKS);
        assert_eq!(world.bridge_motion.as_ref().unwrap().angle(midway + 2 * TRAVEL_TICKS + BRIDGE_HOLD_TICKS), 0.);
    }

    #[test]
    fn road_traffic_can_clear_the_deck_before_automatic_motion() {
        let (mut world, ship) = crossing();
        let car = world.spawn_vehicle_for_player("driver".into(), [0.; 3], "brz", "blue").unwrap();
        world.bodies[car].set_translation(vector![-12., 1., 0.], true);
        sail(&mut world, ship, 0., -150., 10.);
        for tick in 1..=120 {
            world.move_drawbridges(tick);
        }
        let motion = world.bridge_motion.as_ref().unwrap();
        assert_eq!(motion.target_angle, RAMP_ANGLE);
        assert_eq!(motion.angle(120), 0.);
        world.bodies[car].set_translation(vector![-50., 1., 0.], true);
        world.move_drawbridges(121);
        assert!(world.bridge_motion.as_ref().unwrap().angle(121 + WARNING_TICKS) > 0.);
    }

    #[test]
    fn a_manually_raised_bridge_stays_up_when_traffic_leaves() {
        let (mut world, ship) = crossing();
        world.bridge_motion.as_mut().unwrap().request(0, RAMP_ANGLE).unwrap();
        sail(&mut world, ship, 0., 0., 0.);
        world.move_drawbridges(800);
        assert!(world.bridge_motion.as_mut().unwrap().request(801, 0.).is_err());
        sail(&mut world, ship, 0., 200., 10.);
        world.move_drawbridges(2000);
        assert_eq!(world.bridge_motion.as_ref().unwrap().target_angle, RAMP_ANGLE);
        assert!(world.bridge_motion.as_mut().unwrap().request(2000, 0.).is_ok());
    }

    #[test]
    fn nonrepeating_authored_leaves_work_without_a_lever() {
        let mut map: crate::world::block_colliders::BlockColliderFile = serde_json::from_str(
            include_str!("assets/blocks/harbor_canal_fleet_colliders.json")).unwrap();
        let objects = &mut map.authored_layout.as_mut().unwrap().objects;
        objects.retain(|o| o.piece != "bridge-lever");
        for o in objects.iter_mut().filter(|o| o.piece == "canal-lift") {
            o.position = [100., 0., 200. - o.position[0]];
            o.yaw += 90.;
        }
        let mut world = PhysicsWorld::from_editor_document(map).unwrap();
        let ship = world
            .spawn_vehicle_for_player("captain".into(), [0.; 3], RESCUE_SHIP_ID, "red")
            .unwrap();
        world.bodies[ship].set_position(
            Isometry::new(vector![-50., -6., 200.], vector![0., std::f32::consts::FRAC_PI_2, 0.]),
            true,
        );
        world.bodies[ship].set_linvel(vector![10., 0., 0.], true);
        world.move_drawbridges(1);
        assert_eq!(world.bridge_motion.as_ref().unwrap().target_angle, RAMP_ANGLE);
    }
}
