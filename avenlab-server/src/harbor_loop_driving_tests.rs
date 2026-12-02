//! A complete lap on the installed Harbor geometry. The test driver supplies
//! ordinary input packets; only the production vehicle/controller/solver moves
//! the BRZ. No authored colliders, vehicle tuning, poses or velocities are
//! replaced, and no recovery or motion writes occur after spawning.
use crate::{
    physics::{PhysicsWorld, SIMULATION_DT},
    state::InputPacket,
    suspension_contact::cast_wheel_ground,
    world::block_colliders::BlockColliderFile,
};
use rapier3d::prelude::*;

const DRIVER: &str = "harbor-lap-driver";
const COURSE: [&str; 9] = [
    "south-avenue", "high-bridge", "river-viaduct", "north-avenue",
    "north-bend", "west-north", "headland-tunnel", "west-south", "south-bend",
];

struct Route {
    points: Vec<Vector<Real>>,
    sections: Vec<usize>,
    distances: Vec<Real>,
}

#[derive(Clone, Copy)]
struct Located {
    progress: Real,
    point: Vector<Real>,
    section: usize,
    lateral: Real,
}

impl Route {
    /// Bind the ordered course to the saved left/right road stations. This is
    /// the actual installed surface, not a second idealized route fixture.
    fn installed(map: &BlockColliderFile) -> Self {
        let layout = map.authored_layout.as_ref().expect("Harbor has an authored layout");
        let mut points: Vec<Vector<Real>> = Vec::new();
        let mut sections = Vec::new();
        for (section, prefix) in COURSE.iter().enumerate() {
            let prefix = format!("{prefix}-");
            let mut chunks: Vec<_> = layout.objects.iter().filter_map(|object| {
                let index = object.id.strip_prefix(prefix.as_str())?.parse::<usize>().ok()?;
                object.road_surface.as_ref().map(|surface| (index, object, surface))
            }).collect();
            chunks.sort_by_key(|(index, _, _)| *index);
            assert!(!chunks.is_empty(), "missing installed road section {prefix}");
            for (expected, (index, object, surface)) in chunks.into_iter().enumerate() {
                assert_eq!(index, expected, "road chunks must not skip a piece");
                let yaw = object.yaw.to_radians();
                let transform = Isometry::new(Vector::from(object.position), vector![0.0, yaw, 0.0]);
                for [left, right] in &surface.sections {
                    let world = |p: [f32; 3]| transform * point![
                        p[0] * object.size[0], p[1] * object.size[1], p[2] * object.size[2],
                    ];
                    let left = world(*left).coords;
                    let right = world(*right).coords;
                    // A normal right-hand traffic lane, 2.5 m from the center.
                    let point = (left + right) * 0.5 + (right - left).normalize() * 2.5;
                    if points.last().is_some_and(|previous| (point - previous).norm() < 0.001) {
                        continue;
                    }
                    points.push(point);
                    sections.push(section);
                }
            }
        }
        assert!((points[0] - points.last().unwrap()).norm() < 0.01, "the actual saved course closes");
        *points.last_mut().unwrap() = points[0];
        let mut distances = vec![0.0];
        for pair in points.windows(2) {
            let length = (pair[1] - pair[0]).norm();
            assert!(length > 0.1 && length < 3.0, "installed route station gap: {length} m");
            distances.push(distances.last().unwrap() + length);
        }
        Self { points, sections, distances }
    }

    fn length(&self) -> Real { *self.distances.last().unwrap() }

    fn at(&self, progress: Real) -> (Vector<Real>, usize) {
        let local = progress.rem_euclid(self.length());
        let index = self.distances.partition_point(|distance| *distance <= local)
            .saturating_sub(1).min(self.points.len() - 2);
        let fraction = (local - self.distances[index]) / (self.distances[index + 1] - self.distances[index]);
        (self.points[index] + (self.points[index + 1] - self.points[index]) * fraction, self.sections[index])
    }

    /// Track only adjacent forward route stations once the driver is admitted.
    /// A teleport, shortcut across land or return to spawn cannot count as a lap.
    fn locate(&self, position: Vector<Real>, prior: Option<Real>) -> Located {
        let segments = self.points.len() - 1;
        let (lap, start, end) = if let Some(progress) = prior {
            let lap = (progress / self.length()).floor() as isize;
            let local = progress.rem_euclid(self.length());
            let index = self.distances.partition_point(|distance| *distance <= local)
                .saturating_sub(1).min(segments - 1) as isize;
            (lap, index - 6, index + 40)
        } else { (0, 0, segments as isize) };
        let mut best = Located { progress: 0.0, point: self.points[0], section: 0, lateral: Real::INFINITY };
        for unwrapped in start..end {
            let index = unwrapped.rem_euclid(segments as isize) as usize;
            let lap = lap + unwrapped.div_euclid(segments as isize);
            let a = self.points[index];
            let delta = self.points[index + 1] - a;
            let fraction = (((position.x-a.x)*delta.x + (position.z-a.z)*delta.z)
                / (delta.x*delta.x + delta.z*delta.z)).clamp(0.0, 1.0);
            let point = a + delta * fraction;
            let lateral = ((position.x-point.x).powi(2) + (position.z-point.z).powi(2)).sqrt();
            let progress = lap as Real * self.length() + self.distances[index]
                + (self.distances[index + 1] - self.distances[index]) * fraction;
            if lateral < best.lateral {
                best = Located { progress, point, section: self.sections[index], lateral };
            }
        }
        best
    }
}

fn input(seq: u32, throttle: f32, steer: f32, brake: f32) -> InputPacket {
    InputPacket {
        r#type: "input".into(), seq, dt: SIMULATION_DT,
        throttle, steer, brake, handbrake: 0.0,
        cockpit_mask: None, parking_brake: Some(0.0), cabin_mask: None,
        // Engine on, normal ABS and TCS; no boost, recovery or special handling.
        vehicleMask: 97, playerMask: 0, debug_mask: Some(0), combat: None,
    }
}

#[test]
#[ignore = "full-map 6.2 km endurance simulation; run explicitly with --ignored --nocapture"]
fn installed_harbor_loop_completes_a_supported_lap_with_normal_vehicle_inputs() {
    let map: BlockColliderFile = serde_json::from_str(include_str!("assets/blocks/harbor_loop_colliders.json")).unwrap();
    let route = Route::installed(&map);
    assert!((6_190.0..6_250.0).contains(&route.length()), "the entire Harbor course is present");
    let mut world = PhysicsWorld::from_editor_document(map).unwrap();
    let handle = world.spawn_vehicle_for_player(DRIVER.into(), [0.0; 3], "brz", "red").unwrap();
    let config = world.vehicles[DRIVER].config;
    // Start and settle through the same ignition/brake input path as a player.
    for frame in 0..180 {
        world.apply_player_input_packet(DRIVER, input(frame, 0.0, 0.0, 1.0));
        world.step(SIMULATION_DT);
    }
    assert!(world.vehicles[DRIVER].powertrain.running);
    assert!(world.wheels[&handle].iter().all(|wheel| wheel.grounded));
    let initial = *world.bodies[handle].translation();
    let start = route.locate(initial, None).progress;
    let mut progress = start;
    let mut visited = [false; COURSE.len()];
    let mut max_lateral = 0.0_f32;
    let mut max_height = 0.0_f32;
    let mut min_clearance = 0.0_f32;
    let mut min_load = 1.0_f32;
    let mut unsupported_frames = 0_u32;
    let mut unsupported_run = 0_u32;
    let mut longest_unsupported_run = 0_u32;
    let mut steering_frames = 0_u32;
    let mut tunnel_frames = 0_u32;
    let mut moving_frames = 0_u32;
    let mut elapsed = 0.0_f32;
    let mut checkpoint_progress = progress;
    let mut complete = false;

    for frame in 0..(400.0 / SIMULATION_DT) as u32 {
        let body = &world.bodies[handle];
        let position = *body.translation();
        let located = route.locate(position, Some(progress));
        assert!(located.lateral < 3.5,
            "left {} at progress {:.1} m: lateral={:.3}, position={position:?}", COURSE[located.section], progress-start, located.lateral);
        progress = progress.max(located.progress);
        visited[located.section] = true;
        max_lateral = max_lateral.max(located.lateral);
        max_height = max_height.max(position.y);
        let speed = body.linvel().dot(&(body.rotation() * Vector::z()));
        if speed >= 18.0 { moving_frames += 1; }
        assert!((body.rotation() * Vector::y()).y > 0.90, "chassis rolled off the course");
        assert!(!world.is_defeated(DRIVER), "a clean course lap must not defeat the car");
        if located.section == 6 {
            tunnel_frames += 1;
            assert!(position.y - located.point.y > 0.15 && position.y - located.point.y < 2.0,
                "the car must pass through the bore, not over its roof: {position:?}");
        }

        let (_, ahead_section) = route.at(progress + 65.0);
        let target_speed = if [located.section, ahead_section].iter().any(|section| [4, 8].contains(section)) {
            20.0
        } else if [5, 6, 7].contains(&located.section) { 22.0 } else { 24.0 };
        let (target, _) = route.at(progress + (8.0 + speed.max(0.0) * 0.55).clamp(12.0, 24.0));
        let local = body.rotation().inverse() * (target - position);
        let curvature = 2.0 * local.x / (local.x*local.x + local.z*local.z).max(1.0);
        let steer = (-(curvature * config.wheelbase()).atan() / config.max_steer_angle).clamp(-1.0, 1.0);
        // The 650 m bridge needs only a small steering input; count it as
        // sustained steering as well as the tighter 160 m headland bends.
        if steer.abs() > 0.003 { steering_frames += 1; }
        let brake = ((speed-target_speed-0.3) * 0.25).clamp(0.0, 0.6);
        let throttle = if brake > 0.0 { 0.0 } else { (0.28 + (target_speed-speed) * 0.30).clamp(0.0, 1.0) };
        world.apply_player_input_packet(DRIVER, input(frame + 180, throttle, steer, brake));
        world.step(SIMULATION_DT);
        elapsed += SIMULATION_DT;

        let wheels = &world.wheels[&handle];
        if wheels.iter().any(|wheel| !wheel.grounded) {
            unsupported_frames += 1;
            unsupported_run += 1;
            longest_unsupported_run = longest_unsupported_run.max(unsupported_run);
        } else { unsupported_run = 0; }
        let load = wheels.iter().map(|wheel| wheel.normal_force).sum::<f32>() / (config.mass * 9.81);
        min_load = min_load.min(load);
        assert!(unsupported_run <= 8, "lost contact for {} frames in {} at {:.1} m", unsupported_run, COURSE[located.section], progress-start);
        for wheel in wheels {
            if let Some(hit) = cast_wheel_ground(wheel, &world.bodies[handle], &world.query_pipeline,
                &world.bodies, &world.colliders, handle, crate::physics::vehicle_collision_groups(false)) {
                let clearance = (Point::from(wheel.world_center)-hit.hit_point).dot(&hit.ground_normal)-wheel.radius;
                min_clearance = min_clearance.min(clearance);
                assert!(clearance > -0.025, "{} tire penetrated {} by {:.4} m at {:.1} m",
                    wheel.debug_id, COURSE[located.section], -clearance, progress-start);
            }
        }
        if frame > 0 && frame % 600 == 0 {
            eprintln!("HARBOR LAP progress: section={}, completed={:.1}/{:.1} m, simulated={elapsed:.1}s, speed={speed:.2}m/s, lateral={:.3}m",
                COURSE[located.section], progress-start, route.length(), located.lateral);
            assert!(progress-checkpoint_progress > 80.0, "driver stalled in {} after {:.1} m", COURSE[located.section], progress-start);
            checkpoint_progress = progress;
        }
        if progress-start >= route.length() {
            complete = true;
            break;
        }
    }
    println!("HARBOR LAP: complete={complete}, distance={:.2}m, time={elapsed:.2}s, mean={:.2}m/s, lateral={max_lateral:.3}m, max-y={max_height:.3}m, unsupported={unsupported_frames} frames (run {longest_unsupported_run}), tire clearance={min_clearance:.4}m, minimum support={min_load:.3} weight",
        progress-start, (progress-start)/elapsed);
    assert!(complete, "did not finish the installed course: progress={:.1} m, last={:?}", progress-start, world.bodies[handle].translation());
    assert!(visited.into_iter().all(|section| section), "the lap must traverse every authored section");
    assert!(max_height > 51.5, "the actual car must climb the high bridge crown");
    assert!(tunnel_frames > 500, "the complete tunnel must be driven");
    assert!(steering_frames > 3_000, "the route must exercise real sustained steering");
    assert!(moving_frames as f32 * SIMULATION_DT / elapsed > 0.90, "a crawling lap cannot hide the reported speed-dependent failure");
    assert!((progress-start)/elapsed > 20.0, "ordinary test speed must be maintained around the course");
    assert!(unsupported_frames < 60, "unexpected suspension contact interruptions on a continuous course");
    assert!(min_load > 0.35, "travel speed must not erase support and steering load");
    let finish = world.bodies[handle].translation();
    assert!(((finish.x-initial.x).powi(2) + (finish.z-initial.z).powi(2)).sqrt() < 6.0,
        "a complete lap returns to the actual starting section");
    assert!(world.vehicles[DRIVER].powertrain.condition > 0.98, "the clean lap must not rely on impacts");
}
