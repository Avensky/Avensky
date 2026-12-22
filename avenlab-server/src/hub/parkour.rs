//! Airborne parkour uses the normal walker capsule, gravity and impact path.
//! A packet may request a direction or jump, never a wall, destination or clock.
use super::*;

const WALL_TICKS: u8 = 30;
const KICK_TICKS: u8 = 19;
const GAP_TICKS: u8 = 28;
const GAP_DISTANCE: f32 = 1.75;
const GAP_COST: f32 = 3.0;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum Kind {
    WallRun,
    WallKick,
    LedgeLeap,
}

#[derive(Clone, Copy, Debug)]
pub(super) struct Action {
    kind: Kind,
    side: i8,
    ticks: u8,
    facing: Vector<f32>,
    distance: Option<f32>,
}

#[derive(Serialize)]
pub(super) struct Frame {
    kind: Kind,
    side: i8,
    progress: f32,
    #[serde(skip_serializing_if = "Option::is_none")]
    distance: Option<f32>,
}

impl Action {
    fn duration(self) -> u8 {
        match self.kind {
            Kind::WallRun => WALL_TICKS,
            Kind::WallKick => KICK_TICKS,
            Kind::LedgeLeap => GAP_TICKS,
        }
    }
    pub(super) fn frame(self) -> Frame {
        Frame {
            kind: self.kind,
            side: self.side,
            progress: self.ticks as f32 / self.duration() as f32,
            distance: self.distance,
        }
    }
    fn lateral(self) -> Vector<f32> {
        Vector::new(self.facing.z, 0., -self.facing.x) * self.side as f32
    }
    fn velocity(self) -> Vector<f32> {
        match self.kind {
            Kind::WallRun => self.facing * RUN,
            Kind::WallKick => self.facing * 3.4 - self.lateral() * 3.0,
            Kind::LedgeLeap => self.lateral() * (GAP_DISTANCE / (GAP_TICKS as f32 * SIMULATION_DT)),
        }
    }
    fn wall(self, physics: &PhysicsWorld, id: &str, feet: Vector<f32>) -> Option<f32> {
        let side = self.lateral();
        let normal = climbing::contact(physics, id, feet, side)?;
        if normal.dot(&side) > -0.985 {
            return None;
        }
        let distance = climbing::hand_distance(physics, id, feet, normal)?;
        (0.29..=0.54).contains(&distance).then_some(distance)
    }
}

// Only called on a grounded jump after a forward run and the low-rail check.
// A read-only preview lets the inactive door fixture use the actual
// controller predicate without consuming stamina or changing pose.
pub(super) fn takeoff_preview(w: &Walker, physics: &PhysicsWorld, id: &str, direction: Vector<f32>) -> Option<Action> {
    if !w.motion.run || w.speed < 3.5 || w.grip_reserve < 1.0 {
        return None;
    }
    let facing = Vector::new(w.yaw.sin(), 0., w.yaw.cos());
    if direction.dot(&facing) < 0.85 {
        return None;
    }
    for side in [1, -1] {
        let run = Action {
            kind: Kind::WallRun,
            side,
            ticks: 0,
            facing,
            distance: None,
        };
        if run.wall(physics, id, w.feet).is_some()
            && run.wall(physics, id, w.feet + facing * 0.45).is_some()
        {
            return Some(run);
        }
    }
    None
}

pub(super) fn takeoff(w: &mut Walker, physics: &PhysicsWorld, id: &str, direction: Vector<f32>) {
    if let Some(run) = takeoff_preview(w, physics, id, direction) {
        w.parkour = Some(run);
        w.grip_reserve -= 1.;
    }
}

// A deliberate sideways sprint from an established hang. Require a break
// between two supported ledges and a clear arc before committing either hand.
pub(super) fn try_leap(
    w: &mut Walker,
    physics: &PhysicsWorld,
    id: &str,
    shape: &Capsule,
    controller: &KinematicCharacterController,
) {
    let Some(grip) = w.grip else { return };
    if !w.motion.run
        || !w.motion.climb
        || w.motion.climb_lateral.abs() < 0.75
        || w.motion.climb_vertical.abs() > 0.2
        || grip.mode != climbing::GripMode::Hanging
        || grip.hang_ticks < 12
        || grip.remaining < GAP_COST + 1.0
        || grip.handhold.and_then(|h| h.height).is_none()
    {
        return;
    }
    let flat = Vector::new(-grip.normal.x, 0., -grip.normal.z);
    let Some(facing) = flat.try_normalize(0.9) else {
        return;
    };
    let action = Action {
        kind: Kind::LedgeLeap,
        side: w.motion.climb_lateral.signum() as i8,
        ticks: 0,
        facing,
        distance: None,
    };
    let side = action.lateral();
    if [0.74, 1.01]
        .into_iter()
        .any(|d| climbing::hand_distance(physics, id, w.feet + side * d, -facing).is_some())
    {
        return;
    }
    if ledge_catch::nearby_ledge(physics, id, w.feet, facing, shape).is_none() {
        return;
    }
    let end = w.feet + side * GAP_DISTANCE;
    let Some((normal, _)) = ledge_catch::nearby_ledge(physics, id, end, facing, shape) else {
        return;
    };
    if normal.dot(&facing) > -0.95 {
        return;
    }
    // Match the semi-implicit Euler step below, including gravity on tick one.
    let dt = SIMULATION_DT;
    let launch = GRAVITY * dt * (GAP_TICKS as f32 + 1.) * 0.5;
    let mut at = w.feet;
    let mut vertical = launch;
    for _ in 0..GAP_TICKS {
        vertical -= GRAVITY * dt;
        let delta = (action.velocity() + Vector::y() * vertical) * dt;
        let step = controller.move_shape(
            dt,
            &physics.bodies,
            &physics.colliders,
            &physics.query_pipeline,
            shape,
            &Isometry::translation(at.x, at.y + CENTER, at.z),
            delta,
            QueryFilter::default().exclude_sensors(),
            |_| {},
        );
        if step.grounded || (step.translation - delta).norm() > 0.002 {
            return;
        }
        at += step.translation;
    }
    w.grip = None;
    w.grip_reserve = grip.remaining - GAP_COST;
    w.parkour = Some(action);
    w.catch_grace_until = None;
    w.caught_this_fall = true;
    w.safe_stand_ticks = 0;
    w.vertical = launch;
    w.jump = w.motion.jump;
}

pub(super) const GRAVITY: f32 = 14.5;

/// Consume one fresh jump edge for a kick. An expired input or a lost
/// contact cannot sustain a wall run. A released leap cannot auto-catch.
pub(super) fn advance(
    w: &mut Walker,
    physics: &PhysicsWorld,
    id: &str,
    fresh: bool,
    jump: bool,
    direction: Vector<f32>,
) -> Option<(Vector<f32>, f32)> {
    let mut action = w.parkour.take()?;
    if !fresh {
        return None;
    }
    if action.kind == Kind::WallRun {
        let distance = action.wall(physics, id, w.feet)?;
        action.distance = Some(distance);
        if jump && action.ticks >= 4 {
            action.kind = Kind::WallKick;
            action.distance = None;
            action.ticks = 0;
            w.vertical = 4.25;
        } else if !w.motion.run || direction.dot(&action.facing) < 0.55 {
            return None;
        }
    } else if action.kind == Kind::LedgeLeap && !w.motion.climb {
        return None;
    }
    action.ticks += 1;
    w.parkour = Some(action);
    let gravity = if action.kind == Kind::WallRun {
        9.5
    } else {
        GRAVITY
    };
    Some((action.velocity(), gravity))
}

pub(super) fn finish_step(
    w: &mut Walker,
    physics: &PhysicsWorld,
    id: &str,
    shape: &Capsule,
    actual: Vector<f32>,
    wanted: Vector<f32>,
) {
    let Some(action) = w.parkour.take() else {
        return;
    };
    if w.grounded || w.swimming || w.dead_until.is_some() || (actual - wanted).norm() > 0.003 {
        return;
    }
    w.yaw = action.facing.x.atan2(action.facing.z);
    if action.ticks < action.duration() {
        w.parkour = Some(action);
        return;
    }
    if action.kind != Kind::LedgeLeap {
        return;
    }
    // Never snap back to the preview. Test the current world at the actual
    // capsule position, including a roof removed while the actor was airborne.
    let Some((normal, hold)) = ledge_catch::nearby_ledge(physics, id, w.feet, action.facing, shape)
    else {
        return;
    };
    if normal.dot(&action.facing) > -0.95 {
        return;
    }
    w.grip = Some(climbing::Grip {
        normal,
        remaining: w.grip_reserve,
        mode: climbing::GripMode::Hanging,
        hang_ticks: 0,
        lateral: 0.,
        corner: None,
        inner: None,
        corner_retry: 0,
        handhold: Some(hold),
    });
    w.yaw = (-normal.x).atan2(-normal.z);
    w.speed = 0.;
    w.vertical = 0.;
    w.fall_ticks = 0;
}

#[cfg(test)]
mod tests {
    use super::*;

    fn runway(side: f32, wall: bool) -> PhysicsWorld {
        let mut world = PhysicsWorld::new();
        world.colliders.insert(
            ColliderBuilder::cuboid(15., 0.2, 15.)
                .translation(Vector::new(0., -0.2, 0.))
                .build(),
        );
        if wall {
            world.colliders.insert(
                ColliderBuilder::cuboid(0.15, 3., 10.)
                    .translation(Vector::new(side * 0.58, 2.9, 0.))
                    .build(),
            );
        }
        world.query_pipeline.update(&world.colliders);
        world
    }
    fn forward(jump: u32) -> Motion {
        Motion {
            run: true,
            z: 1.,
            jump,
            yaw: Some(0.),
            ..Motion::default()
        }
    }
    fn launch(world: &PhysicsWorld) -> Hub {
        let mut hub = Hub::default();
        hub.place_test_walker("a", [0., 0.016, 0.], true);
        for tick in 0..10 {
            hub.input("a", forward(u32::from(tick >= 4)), tick);
            hub.step(world, tick);
        }
        hub
    }

    #[test]
    fn ge02_door_frozen_sprint_jump_admits_only_ordinary_takeoff() {
        // Reuse the native wall-run scene, including both actual side walls.
        for (side, wall, speed, reserve, z, expect_wall_run) in [
            (1.0, false, RUN, climbing::GRIP_SECONDS, 1.0, false),
            (1.0, true, RUN, climbing::GRIP_SECONDS, 1.0, true),
            (-1.0, true, RUN, climbing::GRIP_SECONDS, 1.0, true),
            (1.0, true, 0.0, climbing::GRIP_SECONDS, 1.0, false),
            (1.0, true, RUN, 0.5, 1.0, false),
            (1.0, true, RUN, climbing::GRIP_SECONDS, -1.0, false),
        ] {
            let world = runway(side, wall);
            for allowed in 0..4 {
                let mut h = Hub::default();
                h.place_test_walker("a", [0., 0.016, 0.], true);
                {
                    let w = h.walkers.get_mut("a").unwrap();
                    w.speed = speed;
                    w.grip_reserve = reserve;
                }
                h.input("a", Motion { run: true, z, jump: 1, ..Motion::default() }, 10);
                let before = h.walkers["a"].feet;
                let bound = h.ge02_test_frozen_walker_bounds(&world, 10);
                assert_eq!(bound.is_err(), expect_wall_run);
                assert_eq!(h.walkers["a"].grip_reserve, reserve);
                assert_eq!(h.walkers["a"].feet, before);
                assert_eq!(h.walkers["a"].jump, 0);
                assert!(h.walkers["a"].parkour.is_none());
                if expect_wall_run {
                    // Positive native control: the same scene with both
                    // readiness decisions allowed actually produces a run.
                    if allowed == 3 {
                        h.step(&world, 10);
                        let action = h.walkers["a"].parkour.unwrap();
                        assert_eq!(action.kind, Kind::WallRun);
                        assert_eq!(action.side, side as i8);
                    }
                } else {
                    let bound = bound.unwrap()[0].1;
                    let mut calls = 0;
                    h.step_with_readiness(&world, 10, |_, _, _, _| {
                        let yes = allowed & (1 << calls) != 0;
                        calls += 1;
                        yes
                    });
                    let w = &h.walkers["a"];
                    assert!(w.parkour.is_none() && w.vault.is_none());
                    assert!(w.vertical > 4.0 && !w.grounded);
                    assert!((w.feet - before).norm() <= bound);
                    assert!(h.ge02_test_frozen_walker_bounds(&world, 11).is_err());
                }
            }
        }
    }

    #[test]
    fn sprint_jump_uses_only_the_verified_side_and_one_new_kick() {
        for side in [-1, 1] {
            let world = runway(side as f32, true);
            let mut hub = launch(&world);
            let run = hub.walkers["a"].parkour.unwrap();
            assert_eq!(run.side, side);
            assert_eq!(run.kind, Kind::WallRun);
            let frame: serde_json::Value =
                serde_json::from_str(&hub.frame(1, 9, |_| true).unwrap()).unwrap();
            assert_eq!(frame["actors"][0]["parkour"]["kind"], "wall_run");
            for tick in 10..24 {
                hub.input("a", forward(tick as u32), tick);
                hub.step(&world, tick);
                let w = &hub.walkers["a"];
                assert_eq!(w.parkour.unwrap().kind, Kind::WallKick);
                assert_eq!(w.parkour.unwrap().ticks, (tick - 9) as u8);
                assert!(w.vertical < 4.25);
            }
            assert!(hub.walkers["a"].feet.x * (side as f32) < -0.6);
            for tick in 24..95 {
                hub.input("a", forward(23), tick);
                hub.step(&world, tick);
            }
            let w = &hub.walkers["a"];
            assert!(w.grounded && w.parkour.is_none() && w.health == 100);
        }
    }

    #[test]
    fn wall_run_expires_and_loses_support_on_missing_wall_or_input() {
        let empty = runway(1., false);
        assert!(launch(&empty).walkers["a"].parkour.is_none());
        let world = runway(1., true);
        let mut h = launch(&world);
        h.step(&empty, 10);
        assert!(h.walkers["a"].parkour.is_none());
        let mut h = launch(&world);
        h.step(&world, 10 + INPUT_TICKS);
        assert!(h.walkers["a"].parkour.is_none());
        let mut h = launch(&world);
        for tick in 10..36 {
            h.input("a", forward(1), tick);
            h.step(&world, tick);
        }
        assert!(h.walkers["a"].parkour.is_none() && !h.walkers["a"].grounded);
        let mut h = launch(&world);
        h.suspend("a");
        assert!(h.walkers["a"].parkour.is_none());
    }

    fn gap(side: f32, target: bool, blocked: bool) -> PhysicsWorld {
        let mut world = PhysicsWorld::new();
        for center in [-0.55, 2.3] {
            if center > 0. && !target {
                continue;
            }
            world.colliders.insert(
                ColliderBuilder::cuboid(1., 4., 1.5)
                    .translation(Vector::new(side * center, 3.8, 2.1))
                    .build(),
            );
        }
        if blocked {
            world.colliders.insert(
                ColliderBuilder::cuboid(0.055, 0.4, 0.4)
                    .translation(Vector::new(side * 0.87, 7.5, 0.))
                    .build(),
            );
        }
        world.query_pipeline.update(&world.colliders);
        world
    }
    fn reach(side: f32) -> Motion {
        Motion {
            climb: true,
            run: true,
            climb_lateral: side,
            ..Motion::default()
        }
    }
    fn poised(world: &PhysicsWorld) -> Hub {
        let mut h = Hub::default();
        h.place_test_walker("a", [0., 6.45, 0.], false);
        for tick in 0..15 {
            let up = if tick == 0 { 1. } else { 0. };
            h.input(
                "a",
                Motion {
                    z: up,
                    climb: true,
                    climb_vertical: up,
                    ..Motion::default()
                },
                tick,
            );
            h.step(world, tick);
        }
        assert_eq!(
            h.walkers["a"].grip.unwrap().mode,
            climbing::GripMode::Hanging
        );
        h
    }
    #[test]
    fn gap_leap_sweeps_every_tick_and_catches_both_directions() {
        for side in [-1., 1.] {
            let world = gap(side, true, false);
            let mut h = poised(&world);
            let start = h.walkers["a"].feet;
            let reserve = h.walkers["a"].grip_reserve;
            let mut prev = start;
            for i in 0..GAP_TICKS {
                let tick = 15 + i as u64;
                h.input("a", reach(side), tick);
                h.step(&world, tick);
                let w = &h.walkers["a"];
                assert!((w.feet - prev).norm() < 0.095);
                prev = w.feet;
                if i < GAP_TICKS - 1 {
                    assert_eq!(w.parkour.unwrap().kind, Kind::LedgeLeap);
                    assert!(w.grip.is_none() && w.feet.y > start.y);
                }
            }
            let w = &h.walkers["a"];
            assert_eq!(w.grip.unwrap().mode, climbing::GripMode::Hanging);
            assert!(w.grip.unwrap().handhold.unwrap().height.is_some());
            assert!(w.parkour.is_none() && w.caught_this_fall);
            assert!((w.feet.x - side * GAP_DISTANCE).abs() < 0.001);
            assert!((w.grip_reserve - reserve + GAP_COST).abs() < 0.001);
        }
    }
    #[test]
    fn unsupported_blocked_and_exhausted_leaps_cannot_launch() {
        for (target, blocked, tired) in [
            (false, false, false),
            (true, true, false),
            (true, false, true),
        ] {
            let world = gap(1., target, blocked);
            let mut h = poised(&world);
            if tired {
                h.walkers
                    .get_mut("a")
                    .unwrap()
                    .grip
                    .as_mut()
                    .unwrap()
                    .remaining = 1.;
            }
            h.input("a", reach(1.), 15);
            h.step(&world, 15);
            let w = &h.walkers["a"];
            assert!(w.parkour.is_none() && w.grip.is_some() && w.feet.x < 0.02);
        }
    }
    #[test]
    fn release_and_changes_in_flight_never_materialize_a_grip() {
        for (target, blocked, held) in [
            (false, false, true),
            (true, true, true),
            (true, false, false),
        ] {
            let world = gap(1., true, false);
            let mut h = poised(&world);
            let changed = gap(1., target, blocked);
            for tick in 15..60 {
                h.input(
                    "a",
                    if tick < 21 || held {
                        reach(1.)
                    } else {
                        Motion::default()
                    },
                    tick,
                );
                h.step(if tick < 21 { &world } else { &changed }, tick);
                if tick == 16 {
                    assert!(h.walkers["a"].parkour.is_some())
                }
            }
            let w = &h.walkers["a"];
            assert!(
                w.parkour.is_none() && w.grip.is_none() && w.vertical < 0. && w.caught_this_fall
            );
            if blocked {
                assert!(w.feet.x < 0.60);
            }
        }
    }
}
