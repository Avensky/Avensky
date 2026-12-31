//! A seat belongs to the walker in this room. The client names a slot,
//! never a location or an occupant. Dropping the walker frees its slot.
use super::*;
use std::sync::LazyLock;

#[derive(Deserialize)]
struct Slot {
    id: String,
    feet: [f32; 3],
    yaw: f32,
    #[cfg(test)]
    height: f32,
}

static PALM: LazyLock<Vec<Slot>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../world/palmBenches.json")).expect("Palm bench slots")
});

const CLEARANCE: f32 = 0.025;

impl Walker {
    pub(super) fn release_bench(&mut self) {
        if self.bench.take().is_some() {
            // While sitting, replicate the supported ground height so both
            // rigs use the same cushion. Restore normal capsule clearance.
            self.feet.y += CLEARANCE;
            self.grounded_at = self.feet;
        }
    }
}

fn clear_stance(physics: &PhysicsWorld, floor: Vector<f32>) -> bool {
    let pose = Isometry::translation(floor.x, floor.y + CENTER + CLEARANCE, floor.z);
    physics.query_pipeline.intersection_with_shape(
        &physics.bodies, &physics.colliders, &pose,
        &Capsule::new_y(HALF_SEGMENT, RADIUS), QueryFilter::default().exclude_sensors(),
    ).is_none()
}

// Include the player's own parked car and low railings in the sweep.
// Only fixed, dry ground near the authored level may support a bench.
fn approach(
    physics: &PhysicsWorld, id: &str, from: Vector<f32>, slot: &Slot,
) -> Option<Vector<f32>> {
    let mut floor = Vector::from(slot.feet);
    let delta = from - floor;
    let (s, c) = slot.yaw.sin_cos();
    if delta.x.hypot(delta.z) > 1.5 || delta.y.abs() > 0.35 || delta.x * s + delta.z * c < -0.30 {
        return None;
    }
    let (_, hit) = physics.query_pipeline.cast_ray_and_get_normal(
        &physics.bodies, &physics.colliders,
        &Ray::new(Point::from(floor + Vector::y() * 0.3), -Vector::y()),
        0.45, true, QueryFilter::only_fixed().exclude_sensors(),
    )?;
    if hit.normal.y < 0.9 || (hit.time_of_impact - 0.3).abs() > 0.12 {
        return None;
    }
    floor.y += 0.3 - hit.time_of_impact;
    if !fall_damage::checkpoint_safe(physics, id, floor) || !clear_stance(physics, floor) {
        return None;
    }
    let path = floor + Vector::y() * CLEARANCE - from;
    if path.norm_squared() > 0.000001 && physics.query_pipeline.cast_shape(
        &physics.bodies, &physics.colliders,
        &Isometry::translation(from.x, from.y + CENTER, from.z),
        &path, &Capsule::new_y(HALF_SEGMENT, RADIUS),
        ShapeCastOptions { max_time_of_impact: 1.0, stop_at_penetration: false, ..Default::default() },
        QueryFilter::default().exclude_sensors(),
    ).is_some() {
        return None;
    }
    Some(floor)
}

impl Hub {
    pub(super) fn bench_interaction(
        &mut self, id: &str, target: &str, physics: &PhysicsWorld,
        mut permitted: impl FnMut([f32; 3], [f32; 3], f32) -> bool,
    ) -> Result<(), &'static str> {
        let actor = self.walkers.get(id).ok_or("Step out and approach the bench on foot.")?;
        if target == "stand" {
            if actor.bench.is_none() { return Err("You are not sitting on a bench."); }
            if !clear_stance(physics, actor.feet) {
                return Err("Wait for the space in front of the bench to clear.");
            }
            self.walkers.get_mut(id).unwrap().release_bench();
            return Ok(());
        }
        if !self.can_travel(id) || physics.is_defeated(id) {
            return Err("Stand still on dry ground to sit down.");
        }
        let slot = PALM.iter().find(|s| s.id == target).ok_or("Unknown bench seat.")?;
        if self.walkers.values().any(|a| a.bench == Some(slot.id.as_str())) {
            return Err("Someone is already sitting there.");
        }
        if !permitted(actor.feet.into(), slot.feet, RADIUS) {
            return Err("Wait for this area to finish loading.");
        }
        let floor = approach(physics, id, actor.feet, slot)
            .ok_or("Move closer to the clear side of the bench.")?;
        self.greetings.clear_actor(id);
        let actor = self.walkers.get_mut(id).unwrap();
        actor.bench = Some(slot.id.as_str());
        actor.feet = floor;
        actor.grounded_at = floor;
        actor.yaw = slot.yaw;
        actor.speed = 0.;
        actor.vertical = 0.;
        actor.motion = Motion::default();
        actor.jump = 0;
        actor.last_input = None;
        actor.safe_stand_ticks = 0;
        Ok(())
    }
}

#[cfg(test)]
impl Hub {
    pub(crate) fn test_bench_slots() -> impl Iterator<Item = (&'static str, [f32; 3], f32)> {
        PALM.iter().map(|s| (s.id.as_str(), s.feet, s.yaw))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> (PhysicsWorld, Hub, &'static Slot, String) {
        let seat = &PALM[0];
        let [x, y, z] = seat.feet;
        let mut world = PhysicsWorld::new();
        world.colliders.insert(ColliderBuilder::cuboid(4., 0.2, 4.)
            .translation(Vector::new(x, y - 0.2, z)).build());
        world.query_pipeline.update(&world.colliders);
        let mut hub = Hub::default();
        hub.place_test_walker("a", offset(seat, 1.), true);
        (world, hub, seat, format!("bench:{}", seat.id))
    }

    fn offset(seat: &Slot, ahead: f32) -> [f32; 3] {
        let [x, y, z] = seat.feet;
        [x + ahead * seat.yaw.sin(), y + CLEARANCE, z + ahead * seat.yaw.cos()]
    }

    fn frame(hub: &mut Hub) -> serde_json::Value {
        let raw = hub.frame(1, 100, |id| id == "a").unwrap();
        let packet: serde_json::Value = serde_json::from_str(&raw).unwrap();
        packet["actors"][0].clone()
    }

    #[test]
    fn palm_bench_slots_have_unique_names_and_finite_poses() {
        let mut ids = std::collections::HashSet::new();
        assert!(!PALM.is_empty());
        for seat in PALM.iter() {
            assert!(seat.id.starts_with("palm-") && ids.insert(&seat.id));
            assert!(seat.feet.iter().all(|v| v.is_finite()) && seat.yaw.is_finite());
            assert!((0.25..=0.75).contains(&seat.height));
        }
    }

    #[test]
    fn palm_bench_holds_a_walker_and_releases_without_replaying_input() {
        let (mut world, mut hub, seat, target) = fixture();
        assert!(frame(&mut hub).get("bench").is_none());
        hub.interact("a", Some(&target), "brz", 1, &mut world).unwrap();
        assert!(hub.walking("a") && !hub.can_travel("a") && !hub.ready_for_kayak("a"));
        assert!(hub.validate_reach("a", seat.feet, &world, 1.).is_err());
        for tick in 2..90 {
            hub.input("a", Motion { x: 1., run: true, jump: 1, climb: true,
                yaw: Some(1.7), ..Default::default() }, tick);
            hub.step(&world, tick);
        }
        let actor = frame(&mut hub);
        assert_eq!(actor["bench"], seat.id.as_str());
        assert_eq!(actor["grounded"], true);
        assert_eq!(actor["speed"], 0.);
        assert_eq!(hub.walkers["a"].yaw, seat.yaw);
        assert!((hub.walkers["a"].feet - Vector::from(seat.feet)).norm() < 0.002);
        for target in ["a", "hood_tie", "hood_toss"] {
            assert_eq!(hub.interact("a", Some(target), "brz", 91, &mut world),
                Err("Stand up from the bench first."));
        }
        hub.interact("a", Some("bench:stand"), "brz", 92, &mut world).unwrap();
        assert!(frame(&mut hub).get("bench").is_none());
        hub.step(&world, 93);
        assert!(hub.can_travel("a"));
        assert!(hub.interact("a", Some("bench:stand"), "brz", 94, &mut world).is_err());
        hub.input("a", Motion { x: 1., ..Default::default() }, 95);
        hub.step(&world, 95);
        assert!(hub.walkers["a"].feet.x > seat.feet[0]);
    }

    #[test]
    fn palm_bench_clears_greetings_and_checks_the_exit() {
        let (mut world, mut hub, seat, target) = fixture();
        hub.place_test_walker("b", offset(seat, 1.8), true);
        let greet = || serde_json::from_str::<Motion>(
            r#"{"x":0,"z":0,"greeting":{"peer":"a","kind":"handshake"}}"#
        ).unwrap();
        hub.input("b", greet(), 1);
        assert!(hub.greetings.frame("b", 1).is_some());
        hub.interact("a", Some(&target), "brz", 2, &mut world).unwrap();
        assert!(hub.greetings.frame("b", 2).is_none());
        hub.input("b", greet(), 3);
        assert!(hub.greetings.frame("b", 3).is_none());
        let [x, y, z] = seat.feet;
        world.colliders.insert(ColliderBuilder::cuboid(0.3, 0.4, 0.3)
            .translation(Vector::new(x, y + 1., z)).build());
        world.query_pipeline.update(&world.colliders);
        assert!(hub.interact("a", Some("bench:stand"), "brz", 4, &mut world).is_err());
        assert_eq!(hub.walkers["a"].bench, Some(seat.id.as_str()));
    }

    #[test]
    fn palm_bench_claims_are_room_local_and_follow_walker_lifetime() {
        let (mut world, mut hub, seat, target) = fixture();
        let mut other = Hub::default();
        other.place_test_walker("b", offset(seat, 1.), true);
        hub.place_test_walker("b", offset(seat, 1.), true);
        let sit = |hub: &mut Hub, id: &str, world: &mut PhysicsWorld| {
            hub.interact(id, Some(&target), "brz", 1, world)
        };
        sit(&mut hub, "a", &mut world).unwrap();
        assert!(sit(&mut hub, "b", &mut world).is_err());
        sit(&mut other, "b", &mut world).unwrap();
        hub.suspend("a");
        sit(&mut hub, "b", &mut world).unwrap();
        hub.resume("b", "c");
        assert!(hub.can_travel("c"));
        sit(&mut hub, "c", &mut world).unwrap();
        hub.remove("c");
        sit(&mut hub, "a", &mut world).unwrap();
    }

    #[test]
    fn palm_bench_rejects_remote_unready_airborne_or_obstructed_approaches() {
        let (mut world, mut hub, seat, target) = fixture();
        assert!(hub.interact("a", Some("bench:forged"), "brz", 1, &mut world).is_err());
        assert!(hub.interact("driver", Some(&target), "brz", 1, &mut world).is_err());
        assert!(hub.interact_with_readiness("a", Some(&target), "brz", 1, &mut world,
            |_, _, _| false).is_err());
        let mut raised = offset(seat, 1.);
        raised[1] += 0.5;
        for (feet, grounded, speed) in [
            (offset(seat, 1.7), true, 0.), (offset(seat, -0.5), true, 0.),
            (offset(seat, 1.), false, 0.), (offset(seat, 1.), true, 1.), (raised, true, 0.),
        ] {
            hub.place_test_walker("a", feet, grounded);
            hub.walkers.get_mut("a").unwrap().speed = speed;
            assert!(hub.interact("a", Some(&target), "brz", 2, &mut world).is_err());
            assert_eq!(hub.feet("a"), Some(feet));
        }
        hub.place_test_walker("a", offset(seat, 1.4), true);
        assert!(hub.interact("a", Some(&target), "brz", 3, &mut PhysicsWorld::new()).is_err());
        let [x, y, z] = offset(seat, 0.7);
        world.colliders.insert(ColliderBuilder::cuboid(0.1, 0.2, 0.1)
            .translation(Vector::new(x, y + 0.35, z)).build());
        world.query_pipeline.update(&world.colliders);
        assert!(hub.interact("a", Some(&target), "brz", 4, &mut world).is_err());
        assert!(hub.can_travel("a"));
    }
}
