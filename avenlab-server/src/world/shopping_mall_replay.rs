//! Opt-in native replay of the purchased mall; no private geometry is compiled in.
//!
//! Run the ignored test with AVENSKY_MALL_COLLISION_PATH pointing at the exact
//! descriptor-bound object and AVENSKY_MALL_REVIEW_PATH at the locally generated
//! shopping-mall.review.json. AVENSKY_MALL_REPLAY_REPORT_PATH may select a report
//! outside the repository. This exercises the server's Rapier version and shape
//! preparation, but is not a browser, networked-player, or device acceptance test.
//! The separate private_mall_native_site_review test consumes the public site
//! generator's map/review via AVENSKY_MALL_SITE_MAP_PATH and
//! AVENSKY_MALL_SITE_REVIEW_PATH, and writes AVENSKY_MALL_SITE_REPORT_PATH.

use std::{collections::HashMap, path::PathBuf, time::Instant};
use anyhow::{Context, ensure};
use rapier3d::{control::KinematicCharacterController, prelude::*};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use super::super::road_colliders::{RoadAsset, RoadMesh, prepared_shapes};

// The hub's walking capsule and movement constants (hub.rs). The simulation
// timestep is imported directly. Use the native default controller unchanged.
const RADIUS: Real = 0.29;
const HALF_SEGMENT: Real = 0.52;
const CENTER: Real = RADIUS + HALF_SEGMENT;
const WALK: Real = 2.45;
const GRAVITY: Real = 14.5;
const TERMINAL_SPEED: Real = 24.0;
const HORIZONTAL_TOLERANCE: Real = 0.035;
const VERTICAL_TOLERANCE: Real = 0.18;
const DT: Real = crate::physics::SIMULATION_DT;

#[derive(Clone, Deserialize)]
struct Waypoint { id: String, position: [Real; 3] }
#[derive(Deserialize)]
struct Route { id: String, waypoints: Vec<Waypoint> }
#[derive(Deserialize)]
struct ReviewPlacement { position: [Real; 3], size: [Real; 3], yaw: Real }
#[derive(Deserialize)]
struct ReviewObject { sha256: String, size: u64 }
#[derive(Deserialize)]
struct Review {
    format: String,
    version: u32,
    source_sha256: String,
    collision: ReviewObject,
    placement: ReviewPlacement,
    routes: Vec<Route>,
}

fn xyz(v: &Vector<Real>) -> [Real; 3] { [v.x, v.y, v.z] }
fn distance_xz(a: &Vector<Real>, b: &Vector<Real>) -> Real {
    (a.x - b.x).hypot(a.z - b.z)
}

struct Placement {
    name: &'static str,
    position: [Real; 3],
    yaw: Real,
    size: [Real; 3],
    scale: Vector<Real>,
    transform: Isometry<Real>,
}
impl Placement {
    fn new(name: &'static str, position: [Real; 3], yaw: Real, size: [Real; 3], asset: &RoadAsset) -> Self {
        Self {
            name, position, yaw, size,
            scale: vector![size[0] / asset.size[0], size[1] / asset.size[1], size[2] / asset.size[2]],
            transform: Isometry::new(vector![position[0], position[1], position[2]], vector![0.0, yaw.to_radians(), 0.0]),
        }
    }
    fn point(&self, p: [Real; 3]) -> Vector<Real> {
        self.transform.transform_point(&point![p[0] * self.scale.x, p[1] * self.scale.y, p[2] * self.scale.z]).coords
    }
    fn inverse(&self, p: &Vector<Real>) -> Vector<Real> {
        self.transform.inverse_transform_point(&Point::from(*p)).coords.component_div(&self.scale)
    }
    fn json(&self) -> Value {
        json!({"name": self.name, "position": self.position, "yaw": self.yaw,
            "size": self.size, "scale": xyz(&self.scale)})
    }
}

struct Scene {
    placement: Placement,
    bodies: RigidBodySet,
    colliders: ColliderSet,
    queries: QueryPipeline,
    roles: HashMap<ColliderHandle, String>,
    controller: KinematicCharacterController,
    capsule: Capsule,
}
struct Walker {
    feet: Vector<Real>,
    vertical: Real,
    frame: usize,
    grounded: bool,
    contacts: Vec<Value>,
}
impl Scene {
    fn new(asset: &RoadAsset, placement: Placement) -> Self {
        let mut bodies = RigidBodySet::new();
        let mut colliders = ColliderSet::new();
        let body = bodies.insert(RigidBodyBuilder::fixed()
            .translation(vector![placement.position[0], placement.position[1], placement.position[2]])
            .rotation(vector![0.0, placement.yaw.to_radians(), 0.0]).build());
        let mut roles = HashMap::new();
        // The production helper scales canonical vertices and cooks every mesh
        // with FIX_INTERNAL_EDGES. The fixed body applies yaw/translation once.
        for (role, shape) in prepared_shapes(asset, placement.size) {
            let handle = colliders.insert_with_parent(ColliderBuilder::new(shape)
                .friction(1.2).restitution(0.0).build(), body, &mut bodies);
            roles.insert(handle, role);
        }
        let mut queries = QueryPipeline::new();
        queries.update(&colliders);
        Self { placement, bodies, colliders, queries, roles,
            controller: KinematicCharacterController::default(), capsule: Capsule::new_y(HALF_SEGMENT, RADIUS) }
    }

    fn step(&self, walker: &mut Walker, horizontal_velocity: Vector<Real>) -> Vector<Real> {
        walker.vertical = (walker.vertical - GRAVITY * DT).max(-TERMINAL_SPEED);
        let position = Isometry::translation(walker.feet.x, walker.feet.y + CENTER, walker.feet.z);
        let desired = (horizontal_velocity + Vector::y() * walker.vertical) * DT;
        let mut contacts = Vec::new();
        let movement = self.controller.move_shape(DT, &self.bodies, &self.colliders, &self.queries,
            &self.capsule, &position, desired, QueryFilter::default().exclude_sensors(), |collision| {
                if contacts.len() < 8 {
                    contacts.push(json!({
                        "role": self.roles.get(&collision.handle),
                        "normal1": [collision.hit.normal1.x, collision.hit.normal1.y, collision.hit.normal1.z],
                        "witness1": [collision.hit.witness1.x, collision.hit.witness1.y, collision.hit.witness1.z],
                        "translationApplied": xyz(&collision.translation_applied),
                        "translationRemaining": xyz(&collision.translation_remaining),
                    }));
                }
            });
        walker.feet += movement.translation;
        walker.grounded = movement.grounded;
        walker.contacts = contacts;
        walker.frame += 1;
        if walker.grounded && walker.vertical < 0.0 { walker.vertical = 0.0; }
        else if walker.vertical > 0.0 && movement.translation.y < walker.vertical * DT * 0.55 {
            walker.vertical = 0.0;
        }
        movement.translation
    }

    fn spawn(&self, local_feet: [Real; 3], settle: bool) -> Walker {
        let mut walker = Walker { feet: self.placement.point(local_feet) + vector![0.0, 0.05, 0.0],
            vertical: 0.0, frame: 0, grounded: false, contacts: Vec::new() };
        if settle { for _ in 0..60 { self.step(&mut walker, Vector::zeros()); } }
        walker
    }

    fn walk_route(&self, name: &str, waypoints: &[Waypoint]) -> Value {
        let mut walker = self.spawn(waypoints[0].position, true);
        let mut trace = vec![json!({"frame": walker.frame, "feet": xyz(&self.placement.inverse(&walker.feet))})];
        let mut legs = Vec::new();
        let mut walked_frames = 0usize;
        let mut grounded_frames = 0usize;
        let mut horizontal_distance = 0.0;
        let mut minimum_y = Real::INFINITY;
        let mut maximum_y = Real::NEG_INFINITY;
        for waypoint in &waypoints[1..] {
            let target = self.placement.point(waypoint.position);
            let first_frame = walker.frame;
            let mut previous_distance = distance_xz(&walker.feet, &target);
            let maximum_frames = (previous_distance / (WALK * DT) * 2.2).ceil() as usize + 180;
            let mut stalled = 0;
            for _ in 0..maximum_frames {
                if previous_distance <= HORIZONTAL_TOLERANCE { break; }
                let delta = vector![target.x - walker.feet.x, 0.0, target.z - walker.feet.z];
                let distance = delta.norm();
                let velocity = delta / distance * WALK * (distance / (WALK * DT)).min(1.0);
                let translation = self.step(&mut walker, velocity);
                horizontal_distance += translation.x.hypot(translation.z);
                walked_frames += 1;
                if walker.grounded { grounded_frames += 1; }
                let local = self.placement.inverse(&walker.feet);
                minimum_y = minimum_y.min(local.y);
                maximum_y = maximum_y.max(local.y);
                let next_distance = distance_xz(&walker.feet, &target);
                stalled = if previous_distance - next_distance < WALK * DT * 0.01 { stalled + 1 } else { 0 };
                previous_distance = next_distance;
                if walker.frame % 60 == 0 {
                    trace.push(json!({"frame": walker.frame, "feet": xyz(&local), "grounded": walker.grounded}));
                }
                if stalled >= 120 || local.y < -5.0 { break; }
            }
            let horizontal_error = distance_xz(&walker.feet, &target);
            let vertical_error = (walker.feet.y - target.y).abs();
            let passed = horizontal_error <= HORIZONTAL_TOLERANCE && vertical_error <= VERTICAL_TOLERANCE;
            let mut leg = json!({"waypoint": waypoint.id, "targetLocalFeet": waypoint.position,
                "actualLocalFeet": xyz(&self.placement.inverse(&walker.feet)), "frames": walker.frame - first_frame,
                "horizontalErrorMetres": horizontal_error, "verticalErrorMetres": vertical_error, "passed": passed});
            if !passed { leg["contacts"] = json!(walker.contacts); }
            legs.push(leg);
            if !passed { break; }
        }
        let reached = 1 + legs.iter().filter(|leg| leg["passed"] == true).count();
        json!({"check": name, "passed": reached == waypoints.len(), "waypointsExpected": waypoints.len(),
            "waypointsReached": reached, "simulatedSeconds": walked_frames as Real * DT,
            "horizontalDistanceMetres": horizontal_distance,
            "groundedFrameFraction": grounded_frames as Real / walked_frames.max(1) as Real,
            "minimumLocalFeetY": minimum_y, "maximumLocalFeetY": maximum_y, "legs": legs, "trace": trace})
    }

    fn barrier(&self, sign: Real) -> Value {
        let start = [sign * 5.5, 5.5, 10.0];
        let target = self.placement.point([0.0, 5.5, 10.0]);
        let mut walker = self.spawn(start, true);
        let mut contacts = 0usize;
        for _ in 0..240 {
            let delta = vector![target.x - walker.feet.x, 0.0, target.z - walker.feet.z];
            let velocity = delta.try_normalize(1.0e-6).unwrap_or_else(Vector::zeros) * WALK;
            self.step(&mut walker, velocity);
            contacts += walker.contacts.len();
        }
        let local = self.placement.inverse(&walker.feet);
        json!({"check": if sign > 0.0 { "east upper gallery glass stops a walking capsule" }
            else { "west upper gallery glass stops a walking capsule" },
            "passed": sign * local.x > 4.2 && (local.y - 5.5).abs() < 0.12 && contacts > 0,
            "startLocalFeet": start, "finalLocalFeet": xyz(&local), "contacts": contacts,
            "finalContacts": walker.contacts})
    }

    fn atrium_drop(&self) -> Value {
        let start = [0.0, 6.0, 10.0];
        let mut walker = self.spawn(start, false);
        let mut reached_ground = None;
        let mut trace = Vec::new();
        for i in 0..240 {
            self.step(&mut walker, Vector::zeros());
            let local = self.placement.inverse(&walker.feet);
            if i % 15 == 0 { trace.push(json!({"seconds": i as Real * DT, "feet": xyz(&local), "grounded": walker.grounded})); }
            if local.y < 0.12 && walker.grounded && reached_ground.is_none() {
                reached_ground = Some((i + 1) as Real * DT);
            }
        }
        let local = self.placement.inverse(&walker.feet);
        json!({"check": "atrium void permits a fall to the authored ground floor",
            "passed": reached_ground.is_some() && local.y.abs() < 0.12,
            "startLocalFeet": start, "finalLocalFeet": xyz(&local),
            "reachedGroundAtSeconds": reached_ground, "trace": trace})
    }

    fn support(&self) -> Value {
        let origins = [[4.0, 2.0, 70.0], [4.0, 2.0, -70.0], [5.5, 7.0, 10.0],
            [-5.5, 7.0, 10.0], [0.0, 7.0, 10.0]];
        let mut supports = Vec::new();
        let mut passed = true;
        for origin in origins {
            let world_origin = self.placement.point(origin);
            let ray = Ray::new(Point::from(world_origin), -Vector::y());
            let hit = self.colliders.iter().filter_map(|(handle, collider)| {
                collider.shape().cast_ray(collider.position(), &ray, 30.0, true).map(|distance| (handle, distance))
            }).min_by(|a, b| a.1.total_cmp(&b.1));
            if let Some((handle, distance)) = hit {
                let local = self.placement.inverse(&(world_origin - Vector::y() * distance));
                let expected_y = if origin[0].abs() == 5.5 { 5.5 } else { 0.0 };
                let role = self.roles.get(&handle).map(String::as_str);
                let matched = role == Some("floor") && (local.y - expected_y).abs() < 0.002;
                passed &= matched;
                supports.push(json!({"origin": origin, "point": xyz(&local), "role": role, "passed": matched}));
            } else {
                passed = false;
                supports.push(json!({"origin": origin, "point": null, "passed": false}));
            }
        }
        json!({"check": "placement transforms keep apron galleries and atrium support aligned", "passed": passed, "supports": supports})
    }
}

fn route<'a>(review: &'a Review, id: &str) -> anyhow::Result<&'a [Waypoint]> {
    let value = review.routes.iter().find(|route| route.id == id).with_context(|| format!("Review lacks route {id}"))?;
    ensure!(value.waypoints.len() >= 2 && value.waypoints.iter().all(|waypoint| waypoint.position.iter().all(|v| v.is_finite())),
        "Invalid review waypoints");
    Ok(&value.waypoints)
}

fn placements(review: &Review, asset: &RoadAsset) -> Vec<Placement> {
    vec![
        Placement::new("review placement", review.placement.position, review.placement.yaw, review.placement.size, asset),
        Placement::new("translated and rotated placement", [123.5, 3.25, -211.75], 37.0, review.placement.size, asset),
        Placement::new("translated rotated and nonuniformly scaled placement", [123.5, 3.25, -211.75], 37.0,
            [review.placement.size[0] * 1.08, review.placement.size[1] * 1.03, review.placement.size[2] * 0.96], asset),
    ]
}

#[test]
#[ignore = "requires the exact private mall collision object and generated review itinerary"]
fn private_mall_native_controller_review() -> anyhow::Result<()> {
    let collision_path = PathBuf::from(std::env::var_os("AVENSKY_MALL_COLLISION_PATH")
        .context("Set AVENSKY_MALL_COLLISION_PATH to the exact private mall object")?);
    let review_path = PathBuf::from(std::env::var_os("AVENSKY_MALL_REVIEW_PATH")
        .context("Set AVENSKY_MALL_REVIEW_PATH to generated shopping-mall.review.json")?);
    let expected = super::descriptor(include_bytes!("../assets/models/shopping-mall.json"))?;
    let collision_bytes = std::fs::read(&collision_path).context("Read private mall collision object")?;
    let assets = super::decode(&collision_bytes, &expected)?;
    let asset = &assets[0];
    let review_bytes = std::fs::read(&review_path).context("Read generated mall review itinerary")?;
    let review: Review = serde_json::from_slice(&review_bytes).context("Decode mall review itinerary")?;
    let object = expected.collision.as_ref().context("Expected pinned collision object")?;
    ensure!(review.format == "avensky-shopping-mall-review" && review.version == 1
        && review.source_sha256 == asset.lods[0].sha256
        && review.collision.sha256 == object.sha256 && review.collision.size == object.size,
        "Review itinerary does not identify the pinned mall revision");
    ensure!(review.placement.position.iter().all(|v| v.is_finite()) && review.placement.yaw.is_finite()
        && review.placement.size.iter().all(|v| v.is_finite() && *v > 0.0), "Invalid review placement");
    let entry = route(&review, "south-entry")?;
    let ascent = route(&review, "south-ascent")?;
    let galleries = route(&review, "upper-gallery")?;
    let north = route(&review, "north-entry")?;
    ensure!(entry.last().unwrap().position == ascent[0].position
        && ascent.last().unwrap().position == galleries[0].position
        && galleries.last().unwrap().position == galleries[0].position,
        "South review routes must form one continuous joined walk");
    let mut round_trip = entry.to_vec();
    round_trip.extend_from_slice(&ascent[1..]);
    round_trip.extend_from_slice(&galleries[1..]);
    round_trip.extend(ascent[..ascent.len() - 1].iter().rev().cloned().map(|mut point| { point.id = format!("return-{}", point.id); point }));
    round_trip.extend(entry[..entry.len() - 1].iter().rev().cloned().map(|mut point| { point.id = format!("return-{}", point.id); point }));
    let mut results = Vec::new();
    for placement in placements(&review, asset) {
        let start = Instant::now();
        let scene = Scene::new(asset, placement);
        let built = Instant::now();
        let checks = vec![
            scene.walk_route("south entry ascent galleries bridges descent and exit without teleporting", &round_trip),
            scene.walk_route("north entry through both door lines", north),
            scene.barrier(1.0), scene.barrier(-1.0), scene.atrium_drop(), scene.support(),
        ];
        results.push(json!({"placement": scene.placement.json(), "sceneBuildSeconds": (built - start).as_secs_f64(),
            "replayWallClockSeconds": built.elapsed().as_secs_f64(), "checks": checks}));
    }

    // This two-triangle control exposed stalls in the old installed JS engine.
    // It diagnoses native controller behavior without changing mall geometry.
    let plane = RoadAsset { id: "shopping-mall-replay-planar-control".into(), size: asset.size,
        lods: asset.lods.clone(), pavement: false,
        colliders: vec![RoadMesh { role: "floor".into(),
            vertices: vec![[-23.0, 5.5, -64.0], [-23.0, 5.5, 64.0], [23.0, 5.5, 64.0], [23.0, 5.5, -64.0]],
            indices: vec![[0, 1, 2], [0, 2, 3]] }] };
    let mut controls = Vec::new();
    for placement in placements(&review, &plane) {
        let scene = Scene::new(&plane, placement);
        controls.push(json!({"placement": scene.placement.json(),
            "check": scene.walk_route("procedural planar floor control", galleries)}));
    }
    let checks: Vec<&Value> = results.iter().flat_map(|result| result["checks"].as_array().unwrap()).collect();
    let checks_passed = checks.iter().filter(|check| check["passed"] == true).count();
    let controls_passed = controls.iter().filter(|control| control["check"]["passed"] == true).count();
    let passed = checks_passed == checks.len() && controls_passed == controls.len();
    let report = json!({
        "format": "avensky-shopping-mall-native-rapier-verification", "version": 1, "passed": passed,
        "verificationLevel": "Native server Rapier 0.22 capsule/controller replay using the production prepared_shapes helper and FIX_INTERNAL_EDGES. This is not a browser, networked-player, staging, or device acceptance test.",
        "collisionSha256": object.sha256, "collisionBytes": object.size,
        "reviewSha256": format!("{:x}", Sha256::digest(&review_bytes)), "assetId": asset.id,
        "meshShapes": asset.colliders.len(), "vertices": asset.colliders.iter().map(|mesh| mesh.vertices.len()).sum::<usize>(),
        "triangles": asset.colliders.iter().map(|mesh| mesh.indices.len()).sum::<usize>(),
        "checksPassed": checks_passed, "checksTotal": checks.len(),
        "diagnosticControlsPassed": controls_passed, "diagnosticControlsTotal": controls.len(),
        "settings": {"controller": "KinematicCharacterController::default()", "controllerDebug": format!("{:?}", KinematicCharacterController::default()),
            "statePrecision": "native Rapier Real (f32)", "timestepSeconds": DT, "capsuleRadiusMetres": RADIUS,
            "capsuleHalfSegmentMetres": HALF_SEGMENT, "walkingSpeedMetresPerSecond": WALK,
            "gravityMetresPerSecondSquared": GRAVITY, "terminalSpeedMetresPerSecond": TERMINAL_SPEED,
            "jumpInput": false, "waypointHorizontalToleranceMetres": HORIZONTAL_TOLERANCE,
            "waypointVerticalToleranceMetres": VERTICAL_TOLERANCE},
        "limitations": ["Each independent check spawns once; all waypoints within a route use continuous native controller movement.",
            "No upward input, jumps, authored-route teleports, substituted floor boxes, or mesh changes are used to pass the review.",
            "This test does not instantiate Hub network state, vehicle transitions, map streaming, rendered visuals, or multiplayer sessions."],
        "results": results, "diagnosticControls": controls,
    });
    let report_path = std::env::var_os("AVENSKY_MALL_REPLAY_REPORT_PATH").map(PathBuf::from)
        .unwrap_or_else(|| std::env::temp_dir().join("shopping-mall-native-replay.json"));
    if let Some(parent) = report_path.parent() { std::fs::create_dir_all(parent)?; }
    let parent = report_path.parent().context("Report needs an output directory")?.canonicalize()?;
    let repository = PathBuf::from(env!("CARGO_MANIFEST_DIR")).parent().unwrap().canonicalize()?;
    ensure!(!parent.starts_with(repository), "Keep private replay reports outside the public repository");
    std::fs::write(&report_path, serde_json::to_vec_pretty(&report)?)?;
    println!("Native mall replay: {checks_passed}/{} checks, {controls_passed}/{} planar controls; report {}",
        checks.len(), controls.len(), report_path.display());
    for result in &report["results"].as_array().unwrap()[..] {
        for check in result["checks"].as_array().unwrap() {
            if check["passed"] != true { println!("FAILED {}: {}", result["placement"]["name"], check); }
        }
    }
    ensure!(passed, "Native mall controller review failed; inspect {}", report_path.display());
    Ok(())
}

// The draft is generated from public authored primitives and an asset reference.
// Pin the reviewed complete map and itinerary, not a hand-built subset of its
// colliders. A future source-map edit requires deliberate regeneration/review.
const SITE_MAP_SHA: &str = "81645565777336d68257ff0b7935945829464558700bcb635f23cf042bf71251";
const SITE_BASE_SHA: &str = "14916d563c6a057e4226b72fc7626862b97835c465564841ae125cccb1e5d0de";
const SITE_REVIEW_SHA: &str = "85a794600e03a4058a12c36a21a63d799cafd266d9c6dce705d60d85938ce426";

#[derive(Deserialize)]
struct SiteMapIdentity { sha256: String, size: u64, objects: usize }
#[derive(Deserialize)]
struct SiteSupport { id: String, position: [Real; 3], expected_object: String }
#[derive(Deserialize)]
struct SiteDraft {
    base: SiteMapIdentity,
    map: SiteMapIdentity,
    route_id: String,
    support_points: Vec<SiteSupport>,
}
#[derive(Deserialize)]
struct SiteReview {
    #[serde(flatten)]
    review: Review,
    site: SiteDraft,
}

#[test]
#[ignore = "requires the exact private mall collision object and generated complete Palm Avenue site candidate"]
fn private_mall_native_site_review() -> anyhow::Result<()> {
    use crate::world::{block_colliders::BlockColliderFile, rails};

    let map_path = PathBuf::from(std::env::var_os("AVENSKY_MALL_SITE_MAP_PATH")
        .context("Set AVENSKY_MALL_SITE_MAP_PATH to generated shopping-mall-site.map.json")?);
    let review_path = PathBuf::from(std::env::var_os("AVENSKY_MALL_SITE_REVIEW_PATH")
        .context("Set AVENSKY_MALL_SITE_REVIEW_PATH to generated shopping-mall-site.review.json")?);
    std::env::var_os("AVENSKY_MALL_COLLISION_PATH")
        .context("Set AVENSKY_MALL_COLLISION_PATH to the descriptor-bound private object")?;
    let map_bytes = std::fs::read(&map_path).context("Read complete site candidate")?;
    ensure!(map_bytes.len() == 1_043_350 && format!("{:x}", Sha256::digest(&map_bytes)) == SITE_MAP_SHA,
        "Site candidate differs from the reviewed four-object addition");
    let base_bytes = include_bytes!("../assets/blocks/binational_practice_colliders.json");
    ensure!(base_bytes.len() == 1_040_480 && format!("{:x}", Sha256::digest(base_bytes)) == SITE_BASE_SHA,
        "Current source map changed; regenerate and review the site candidate");
    let review_bytes = std::fs::read(&review_path).context("Read site review itinerary")?;
    ensure!(review_bytes.len() == 15_313 && format!("{:x}", Sha256::digest(&review_bytes)) == SITE_REVIEW_SHA,
        "Site itinerary differs from the reviewed seam and paving-step checkpoints");
    let site_review: SiteReview = serde_json::from_slice(&review_bytes).context("Decode site review itinerary")?;
    let review = &site_review.review;
    let site = &site_review.site;
    ensure!(review.format == "avensky-shopping-mall-site-review" && review.version == 1
        && site.map.sha256 == SITE_MAP_SHA && site.map.size == map_bytes.len() as u64 && site.map.objects == 2_034
        && site.base.sha256 == SITE_BASE_SHA && site.base.size == base_bytes.len() as u64 && site.base.objects == 2_030,
        "Site review is not bound to the exact source and candidate maps");

    // This is the normal catalog initialization path, including byte count,
    // digest, source identity and geometry validation. Explicit input requires
    // the exact object even when the public descriptor is still ready:false.
    // Run this ignored test separately from other tests that initialize ASSETS.
    let expected = super::descriptor(crate::SHOPPING_MALL_DESCRIPTOR)?;
    let object = expected.collision.as_ref().context("Expected pinned mall collision identity")?;
    super::initialize()?;
    let asset = super::definition("shopping-mall-galleria").context("Private mall catalog was not installed")?;
    ensure!(review.source_sha256 == asset.lods[0].sha256 && review.collision.sha256 == object.sha256
        && review.collision.size == object.size && asset.colliders.len() == 3,
        "Site review does not identify the installed private mall revision");
    ensure!(review.placement.position == [720.0, 2.5, 2030.0] && review.placement.yaw == 0.0
        && review.placement.size == asset.size, "Site review must retain the measured native-scale placement");

    let map: BlockColliderFile = serde_json::from_slice(&map_bytes).context("Decode complete authored site map")?;
    let layout = map.authored_layout.as_ref().context("Site map needs its authored layout")?;
    ensure!(map.map_id == "binational_practice" && layout.objects.len() == site.map.objects
        && !layout.ground && !layout.repeat && map.regional_manifest.is_none(), "Unexpected site map contract");
    let mut expanded = layout.clone();
    // install_map applies this exact expansion. active_map_definition returns
    // the pre-expansion editor source, so it must not index runtime user_data.
    if rails::needs_expansion(&expanded) { rails::expand(&mut expanded); }
    let mut expected_tiles = map.initial_chunks();
    expected_tiles.sort_unstable();
    ensure!(expected_tiles == vec![(0, 0)], "Expected the existing single authored map tile");
    let start = Instant::now();
    let mut world = crate::physics::PhysicsWorld::from_editor_document(map)
        .context("Production editor-document validation and full-map installation failed")?;
    world.bodies.propagate_modified_body_positions_to_colliders(&mut world.colliders);
    world.query_pipeline.update(&world.colliders);
    let built = Instant::now();
    let mut loaded_tiles: Vec<_> = world.block_world.loaded.keys().copied().collect();
    loaded_tiles.sort_unstable();
    let loaded_body_count = world.block_world.loaded.values().map(Vec::len).sum::<usize>();
    ensure!(loaded_tiles == expected_tiles && world.vehicles.is_empty() && !world.colliders.is_empty()
        && loaded_body_count == world.bodies.len() && world.block_world.loaded.values().flatten().all(|h| world.bodies.contains(*h)),
        "Full site map did not load all expected authored bodies");
    ensure!(world.active_map_id() == Some("binational_practice"), "Wrong map was installed");
    let map_revision = world.map_revision().context("Installed map has no revision")?.to_owned();
    let mut roles = HashMap::new();
    for (_, body) in world.bodies.iter() {
        if let Some(authored) = body.user_data.checked_sub(1).and_then(|i| expanded.objects.get(i as usize)) {
            for handle in body.colliders() { roles.insert(*handle, authored.id.clone()); }
        }
    }
    let critical_ids = ["bin-ib-palm-3", "bin-ib-mall-palm-walk", "bin-ib-shopping-mall",
        "bin-ib-mall-perimeter-grade", "bin-ib-mall-approach-grade", "binational-land-14-36",
        "binational-land-16-36", "binational-land-14-38", "binational-land-16-38"];
    let mut critical_objects = Vec::new();
    for id in critical_ids {
        let index = expanded.objects.iter().position(|o| o.id == id).with_context(|| format!("Missing site object {id}"))?;
        let bodies: Vec<_> = world.bodies.iter().filter(|(_, body)| body.user_data == (index + 1) as u128).collect();
        ensure!(bodies.len() == 1, "Expected exactly one loaded body for {id}");
        let body = bodies[0].1;
        let authored = &expanded.objects[index];
        ensure!(body.is_fixed() && !body.colliders().is_empty() && (0..3).all(|i|
            (body.translation()[i] - authored.position[i]).abs() < 0.001), "Incorrect installed site body {id}");
        ensure!(body.colliders().iter().all(|h| world.colliders[*h].is_enabled() && !world.colliders[*h].is_sensor()),
            "A required site surface is disabled or only a sensor: {id}");
        let triangle_meshes = body.colliders().iter().filter(|h| world.colliders[**h].shape().as_trimesh().is_some()).count();
        if id == "bin-ib-shopping-mall" {
            ensure!(body.colliders().len() == 3 && triangle_meshes == 3, "Mall must retain all three real structural meshes");
        } else if authored.terrain.is_some() {
            ensure!(triangle_meshes == 1, "Terrain must use its authored triangle surface: {id}");
        }
        critical_objects.push(json!({"id": id, "position": xyz(body.translation()),
            "colliders": body.colliders().len(), "triangleMeshes": triangle_meshes}));
    }
    let body_count = world.bodies.len();
    let collider_count = world.colliders.len();
    // Site targets already contain world metres. Identity prevents applying the
    // mall's [720,2.5,2030] placement a second time to the complete map.
    let scene = Scene { placement: Placement::new("complete authored site in world metres", [0.0; 3], 0.0, asset.size, asset),
        bodies: world.bodies, colliders: world.colliders, queries: world.query_pipeline, roles,
        controller: KinematicCharacterController::default(), capsule: Capsule::new_y(HALF_SEGMENT, RADIUS) };
    let mut supports = Vec::new();
    ensure!(site.support_points.len() == 21, "Missing site seam or usable-width support probes");
    for probe in &site.support_points {
        let [x, y, z] = probe.position;
        let ray = Ray::new(point![x, y + 0.75, z], -Vector::y());
        let hit = scene.queries.cast_ray_and_get_normal(&scene.bodies, &scene.colliders, &ray, 2.0, true,
            QueryFilter::default().exclude_sensors());
        supports.push(if let Some((handle, hit)) = hit {
            let actual_y = ray.origin.y - hit.time_of_impact;
            let actual_object = scene.roles.get(&handle).map(String::as_str);
            let passed = (actual_y - y).abs() < 0.005 && hit.normal.y > 0.98
                && actual_object == Some(probe.expected_object.as_str());
            json!({"id": probe.id, "expectedFeet": probe.position, "expectedObject": probe.expected_object,
                "actualSurfaceY": actual_y, "actualObject": actual_object, "normal": xyz(&hit.normal), "passed": passed})
        } else { json!({"id": probe.id, "expectedFeet": probe.position, "passed": false, "error": "no native support"}) });
    }
    let waypoints = route(review, &site.route_id)?;
    ensure!(site.route_id == "palm-north-entry-roundtrip" && waypoints.len() == 25
        && waypoints.first().unwrap().position == waypoints.last().unwrap().position,
        "Site route must include the complete street-to-concourse return walk");
    let walking = scene.walk_route("Palm street footway apron paving step north entrance and return without respawning", waypoints);
    let supports_passed = supports.iter().filter(|p| p["passed"] == true).count();
    let passed = supports_passed == supports.len() && walking["passed"] == true;
    let mut report = json!({
        "format": "avensky-shopping-mall-native-site-verification", "version": 1, "passed": passed,
        "verificationLevel": "Full authored map admitted by PhysicsWorld::from_editor_document; normal private catalog initialization, native Rapier 0.22 and unchanged walking capsule/controller. Isolated native review, not a deployed editor save or shared-world activation.",
        "baseMapSha256": SITE_BASE_SHA, "candidateSha256": SITE_MAP_SHA, "candidateBytes": map_bytes.len(),
        "reviewSha256": SITE_REVIEW_SHA, "collisionSha256": object.sha256, "collisionBytes": object.size,
        "assetId": asset.id, "mapId": "binational_practice", "installedMapRevision": map_revision,
    });
    let measurements = json!({
        "fullMapAccepted": true, "authoredObjects": site.map.objects, "expandedObjects": expanded.objects.len(),
        "originalObjectsPreserved": site.base.objects, "addedObjects": 4, "ground": false,
        "loadedTiles": loaded_tiles, "loadedBodies": body_count, "loadedColliders": collider_count,
        "criticalObjects": critical_objects, "sceneBuildSeconds": (built - start).as_secs_f64(),
        "replayWallClockSeconds": built.elapsed().as_secs_f64(),
        "supportChecksPassed": supports_passed, "supportChecksTotal": supports.len(),
        "walkingChecksPassed": usize::from(walking["passed"] == true), "walkingChecksTotal": 1,
    });
    report.as_object_mut().unwrap().extend(measurements.as_object().unwrap().clone());
    report["settings"] = json!({"controller": "KinematicCharacterController::default()", "statePrecision": "native Rapier Real (f32)",
            "timestepSeconds": DT, "capsuleRadiusMetres": RADIUS, "capsuleHalfSegmentMetres": HALF_SEGMENT,
            "walkingSpeedMetresPerSecond": WALK, "gravityMetresPerSecondSquared": GRAVITY, "terminalSpeedMetresPerSecond": TERMINAL_SPEED,
            "jumpInput": false, "spawnsWithinRoute": 1, "waypointHorizontalToleranceMetres": HORIZONTAL_TOLERANCE,
            "waypointVerticalToleranceMetres": VERTICAL_TOLERANCE, "supportToleranceMetres": 0.005});
    report["limitations"] = json!(["The original map objects, spawns and metadata are retained by the pinned candidate; no world state is written.",
            "The entire map is loaded, but movement checks cover the measured Palm approach and north entrance only.",
            "Contact role strings identify authored object IDs after production rail expansion.",
            "This does not prove editor ownership/save/readback, deployed gateway delivery, vehicles, renderer, multiplayer sessions or physical-device acceptance."]);
    report["supports"] = json!(supports);
    report["walking"] = json!(walking);
    let report_path = std::env::var_os("AVENSKY_MALL_SITE_REPORT_PATH").map(PathBuf::from)
        .unwrap_or_else(|| std::env::temp_dir().join("mall-site-native-replay.json"));
    if let Some(parent) = report_path.parent() { std::fs::create_dir_all(parent)?; }
    let parent = report_path.parent().context("Site report needs an output directory")?.canonicalize()?;
    let repository = PathBuf::from(env!("CARGO_MANIFEST_DIR")).parent().unwrap().canonicalize()?;
    ensure!(!parent.starts_with(repository), "Keep native site reports outside the public repository");
    std::fs::write(&report_path, serde_json::to_vec_pretty(&report)?)?;
    println!("Native full-map mall site: {supports_passed}/{} supports, walking {}; report {}",
        supports.len(), report["walking"]["passed"], report_path.display());
    ensure!(passed, "Native complete-site controller review failed; inspect {}", report_path.display());
    Ok(())
}
