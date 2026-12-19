//! Inactive furnished-route harness. Public test uses only synthetic boxes.
//! Private test must be invoked explicitly on an authorized native runner;
//! no commercial geometry, receipt bytes, or runtime registration are included.
use super::*;
use crate::{hub::Hub, physics::PhysicsWorld};
use std::path::Path;

const ASSEMBLY_SHA: &str = "4495ec23257cbc329e6e41a2845e7df4293f8067d40f9b918ddc7e5a3155c17a";
const RESOURCE_SHA: &str = "8cd6e9728bba706b3d39a7a99c26b0e477eec1e1b4de5183113a29e479ac4395";
const MANIFEST_SHA: &str = "69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29";
const CATALOG_SHA: &str = "104629aeef4eaada2c6d6fce5d84d4553dfd82437f1eafd73b791bb88b67c10d";

fn checked_file(path: &Path, expected: &str) -> Vec<u8> {
    let bytes = std::fs::read(path).expect("explicit private test input unavailable");
    assert_eq!(digest(&bytes), expected, "private test digest mismatch");
    bytes
}
fn scene() -> PhysicsWorld {
    let mut p = PhysicsWorld::new();
    p.bodies = RigidBodySet::new();
    p.colliders = ColliderSet::new();
    p
}
fn queries(p: &mut PhysicsWorld) {
    p.bodies.propagate_modified_body_positions_to_colliders(&mut p.colliders);
    p.query_pipeline.update(&p.colliders);
}
fn solid(p: &mut PhysicsWorld, mall: &Isometry<Real>, center: [Real;3], size: [Real;3]) {
    assert!(center.iter().all(|v| v.is_finite()));
    assert!(size.iter().all(|v| v.is_finite() && *v > 0.0));
    p.colliders.insert(ColliderBuilder::cuboid(size[0]/2.0,size[1]/2.0,size[2]/2.0)
        .position(*mall * Isometry::translation(center[0],center[1],center[2])).build());
}
fn local_feet(hub: &Hub, mall: &Isometry<Real>) -> Point<Real> {
    let feet = hub.feet("route-walker").unwrap();
    mall.inverse_transform_point(&point![feet[0],feet[1],feet[2]])
}

/// Drive the production Hub controller, never place the walker again after
/// the initial station. Check every tick for off-level movement, recovery
/// jumps, or large route deviation; stop at the first unreachable waypoint.
#[derive(Default)]
struct WalkReport {
    completed_legs: usize,
    ticks: u64,
    hub_step_ns: u64,
    max_tick_ns: u64,
    unsupported_ticks: u64,
    max_unsupported_streak: u64,
    max_step_m: Real,
    max_lateral_m: Real,
    min_feet_y: Real,
    max_feet_y: Real,
}

impl WalkReport {
    // Aggregate only: no licensed vertices, source positions or asset bytes.
    fn emit(&self, case: &str, yaw: Real, expected_legs: usize, bodies: usize, colliders: usize) {
        println!("GE02_NATIVE_ROUTE {}", serde_json::json!({
            "case": case, "yaw": yaw,
            "expectedLegs": expected_legs, "completedLegs": self.completed_legs,
            "ticks": self.ticks, "hubStepNs": self.hub_step_ns,
            "maxHubStepNs": self.max_tick_ns,
            "unsupportedTicks": self.unsupported_ticks,
            "maxUnsupportedStreak": self.max_unsupported_streak,
            "maxStepM": self.max_step_m, "maxLateralM": self.max_lateral_m,
            "minFeetY": self.min_feet_y, "maxFeetY": self.max_feet_y,
            "bodies": bodies, "colliders": colliders,
            "evidence": "isolated Hub controller fixture; not installed or staging"
        }));
    }
}

fn walk_report(p: &PhysicsWorld, mall: &Isometry<Real>, route: &[[Real;2]]) -> WalkReport {
    assert!(route.len() >= 2);
    let start = *mall * point![route[0][0],0.025,route[0][1]];
    let mut hub = Hub::default();
    hub.place_test_walker("route-walker",[start.x,start.y,start.z],true);
    let mut tick = 0_u64;
    let mut report = WalkReport { min_feet_y: 0.025, max_feet_y: 0.025, ..Default::default() };
    let mut unsupported_streak = 0_u64;
    for (leg_index,leg) in route.windows(2).enumerate() {
        let a = point![leg[0][0],0.025,leg[0][1]];
        let b = point![leg[1][0],0.025,leg[1][1]];
        let mut axis = b-a;
        let length = axis.norm();
        assert!(length > 0.0 && length < 20.0);
        axis /= length;
        let target = *mall * b;
        let mut reached = false;
        for _ in 0..((length * 100.0).ceil() as usize + 180) {
            let prior = local_feet(&hub,mall);
            let world = *mall * prior;
            let delta = target-world;
            let remaining = delta.x.hypot(delta.z);
            if remaining <= 0.075 {
                reached = true;
                break;
            }
            let divisor = remaining.max(0.10);
            hub.input("route-walker",serde_json::from_value(serde_json::json!({
                "x":delta.x/divisor,"z":delta.z/divisor,"run":false
            })).unwrap(),tick);
            let started = std::time::Instant::now();
            hub.step(p,tick);
            let elapsed = started.elapsed().as_nanos().min(u64::MAX as u128) as u64;
            report.hub_step_ns = report.hub_step_ns.saturating_add(elapsed);
            report.max_tick_ns = report.max_tick_ns.max(elapsed);
            tick += 1;
            report.ticks = tick;
            assert!(hub.feet("route-walker").is_some(), "walker disappeared");
            if hub.regional_recovery("route-walker").is_some() {
                report.unsupported_ticks += 1;
                unsupported_streak += 1;
                report.max_unsupported_streak = report.max_unsupported_streak.max(unsupported_streak);
            } else {
                unsupported_streak = 0;
            }
            let next = local_feet(&hub,mall);
            assert!(next.coords.iter().all(|v| v.is_finite()));
            let step = (next-prior).norm();
            report.max_step_m = report.max_step_m.max(step);
            report.min_feet_y = report.min_feet_y.min(next.y);
            report.max_feet_y = report.max_feet_y.max(next.y);
            assert!(step < 0.20,"walker discontinuity");
            assert!((-0.04..=0.16).contains(&next.y),"floor/threshold lost: {:?}",next);
            let along = (next-a).dot(&axis).clamp(0.0,length);
            let nearest = a+axis*along;
            let lateral = (next.x-nearest.x).hypot(next.z-nearest.z);
            report.max_lateral_m = report.max_lateral_m.max(lateral);
            assert!(lateral <= 0.20, "walker left the declared route");
        }
        if !reached { return report; }
        let packet: serde_json::Value = serde_json::from_str(
            &hub.frame(1,tick,|_|true).unwrap()).unwrap();
        assert_eq!(packet["actors"][0]["grounded"],serde_json::json!(true),
            "waypoint not supported");
        report.completed_legs = leg_index + 1;
    }
    report
}
fn walk(p: &PhysicsWorld, mall: &Isometry<Real>, route: &[[Real;2]]) -> usize {
    walk_report(p,mall,route).completed_legs
}
fn reverse(route: &[[Real;2]]) -> Vec<[Real;2]> {
    route.iter().rev().copied().collect()
}

#[test]
fn ge02_door_furnished_route_harness_synthetic() {
    // Invented floor, doorway and shelves, not licensed asset dimensions.
    let route = [[-1.4,0.0],[1.4,0.0],[2.3,0.0],[2.3,1.3],[3.3,1.3]];
    for yaw in [0.0,0.71,-1.2] {
        let mall = Isometry::new(vector![24.0,5.0,-36.0],vector![0.0,yaw,0.0]);
        let mut p = scene();
        solid(&mut p,&mall,[1.0,-0.2,0.0],[12.0,0.4,12.0]);
        solid(&mut p,&mall,[0.0,1.2,-2.0],[0.1,2.4,3.0]);
        solid(&mut p,&mall,[0.0,1.2,2.0],[0.1,2.4,3.0]);
        solid(&mut p,&mall,[3.3,0.5,0.2],[0.7,1.0,0.7]);
        let hinge = mall * Isometry::translation(0.0,0.0,0.5);
        let body = p.bodies.insert(RigidBodyBuilder::kinematic_position_based().position(hinge).build());
        p.colliders.insert_with_parent(ColliderBuilder::cuboid(0.015,1.0,0.5)
            .translation(vector![0.0,1.0,-0.5]).build(),body,&mut p.bodies);
        queries(&mut p);
        assert_eq!(walk(&p,&mall,&route[..2]),0,"closed leaf must block entry");
        assert_eq!(walk(&p,&mall,&reverse(&route[..2])),0,"closed leaf must block exit");
        // This route harness checks synchronized endpoint geometry. The
        // existing native sweep tests separately exercise angular motion.
        p.bodies[body].set_position(hinge * Isometry::new(Vector::zeros(),
            vector![0.0,OPEN_ANGLE,0.0]),true);
        queries(&mut p);
        for (case, waypoints) in [("synthetic-forward",route.to_vec()),("synthetic-reverse",reverse(&route))] {
            let report = walk_report(&p,&mall,&waypoints);
            report.emit(case,yaw,waypoints.len()-1,p.bodies.len(),p.colliders.len());
            assert_eq!(report.completed_legs,waypoints.len()-1);
            assert!(report.ticks > 0);
            assert!(report.unsupported_ticks <= report.ticks);
            assert!(report.max_unsupported_streak <= report.unsupported_ticks);
            assert!(report.max_tick_ns <= report.hub_step_ns);
            assert!(report.min_feet_y <= report.max_feet_y);
            assert!(report.max_step_m > 0.0 && report.max_step_m < 0.20);
            assert!(report.max_lateral_m <= 0.20);
        }
        solid(&mut p,&mall,[1.9,0.8,0.0],[0.6,1.6,1.2]);
        queries(&mut p);
        assert!(walk(&p,&mall,&route)<route.len()-1,"furniture obstruction must block");
    }
}

#[derive(Deserialize)]
struct Proxy { id: String, center: [Real;3], size: [Real;3] }

/// Authorized runner only. Run with --ignored, exact archive extracted into
/// AVENSKY_GE02_PRIVATE_ROOT and exact prior receipts supplied by path.
/// Never fetch or upload private inputs from CI. Missing input fails closed.
#[test]
#[ignore = "requires explicit private archive and exact furnished receipts on authorized native runner"]
fn ge02_door_private_furnished_routes() {
    let env_path = |name: &str| std::path::PathBuf::from(std::env::var_os(name)
        .expect("explicit private runner input required"));
    let root = env_path("AVENSKY_GE02_PRIVATE_ROOT");
    let assembly_bytes = checked_file(&env_path("AVENSKY_GE02_ASSEMBLY_RECEIPT"),ASSEMBLY_SHA);
    let runtime_bytes = checked_file(&env_path("AVENSKY_GE02_RUNTIME_MANIFEST"),RESOURCE_SHA);
    let assembly: serde_json::Value = serde_json::from_slice(&assembly_bytes).unwrap();
    let runtime: serde_json::Value = serde_json::from_slice(&runtime_bytes).unwrap();
    assert_eq!(assembly["activation"],serde_json::json!(false));
    assert_eq!(runtime["admission"]["active"],serde_json::json!(false));
    assert_eq!(runtime["admission"]["nativeAccepted"],serde_json::json!(false));
    assert_eq!(runtime["admission"]["registered"],serde_json::json!(false));
    let proxies: Vec<Proxy> = serde_json::from_value(assembly["collisionProposals"].clone()).unwrap();
    assert_eq!(proxies.len(),8);
    let ids: std::collections::HashSet<_> = proxies.iter().map(|p|p.id.as_str()).collect();
    assert_eq!(ids.len(),8);
    assert!(ids.iter().all(|id|id.starts_with("sd-plaza-bonita/GE02/fixture-")));
    let out = root.join("output");
    let original = root.join("source/prepared/models/world/shopping-mall");
    let read = |p: &Path| std::fs::read(p).expect("private source artifact unavailable");
    let manifest = checked_file(&out.join("GE02-Door-Manifest.json"),MANIFEST_SHA);
    let catalog = checked_file(&root.join("source/prepared/shopping-mall-catalog.json"),CATALOG_SHA);
    let old_unit = read(&original.join("unit-ge02.v1.glb"));
    let old_collision = read(&original.join("shopping-mall-colliders.v1.bin"));
    let static_collision = read(&out.join("Mall-Static-Without-GE02-Leaf.bin"));
    let leaf_collision = read(&out.join("GE02-Hinged-Leaf-Collision.json"));
    let static_art = read(&out.join("GE02-Static.v1.glb"));
    let leaf_art = read(&out.join("GE02-Hinged-Leaf.v1.glb"));
    let prepared = PreparedInstallation::prepare(
        &Expected{candidate:"shopping-mall-ge02-hinged-door-pilot-v1",
            door:GE02_STABLE_DOOR_ID,manifest_sha:MANIFEST_SHA},
        &Bundle{manifest:&manifest,original_unit:&old_unit,original_collision:&old_collision,
            static_collision:&static_collision,leaf_collision:&leaf_collision,
            static_art:&static_art,leaf_art:&leaf_art},&catalog).unwrap();
    let raw: serde_json::Value = serde_json::from_slice(&manifest).unwrap();
    let opening = &raw["frame"]["clearFrameOpeningYZ"];
    let z = ((opening["zMin"].as_f64().unwrap()+opening["zMax"].as_f64().unwrap())/2.0) as Real;
    let entry = [prepared.leaf.hinge[0]-1.35,z];
    let inside = [prepared.leaf.hinge[0]+1.35,z];
    // Frozen prior continuous-preflight routes, source-local metres.
    let routes = [
        ("checkout",vec![entry,inside,[9.8,z],[9.8,41.67],[11.9,41.67]]),
        ("stock-shelf",vec![entry,inside,[9.8,z],[9.8,43.07],[12.5,43.07]]),
        ("art-display",vec![entry,inside,[9.8,z],[9.8,44.85],[11.7,44.85]]),
        ("stock-cabinet",vec![entry,inside,[14.66,z],[14.66,44.45]]),
        ("rear-aisle",vec![entry,inside,[19.0,z],[19.0,40.85]]),
    ];
    for yaw in [0.0,0.71,-1.2] {
        let mall = Isometry::new(vector![24.0,5.0,-36.0],vector![0.0,yaw,0.0]);
        let mut p = scene();
        let installed = prepared.install(&prepared.manifest_sha,&prepared.static_sha,&mall,
            &mut p.bodies,&mut p.colliders,InteractionGroups::all()).unwrap();
        for proxy in &proxies { solid(&mut p,&mall,proxy.center,proxy.size); }
        assert_eq!(p.bodies.len(),2);
        assert_eq!(p.colliders.len(),12);
        queries(&mut p);
        for (case, waypoints) in [("closed-entry",[entry,inside]),("closed-exit",[inside,entry])] {
            let report = walk_report(&p,&mall,&waypoints);
            report.emit(case,yaw,0,p.bodies.len(),p.colliders.len());
            assert_eq!(report.completed_legs,0,"closed real leaf must block {case}");
            assert!(report.ticks > 0);
        }
        let hinge = prepared.leaf.hinge_pose(&mall);
        p.bodies[installed.leaf_body].set_position(hinge * Isometry::new(Vector::zeros(),
            vector![0.0,OPEN_ANGLE,0.0]),true);
        queries(&mut p);
        for (name,route) in &routes {
            for (direction, waypoints) in [("forward",route.clone()),("reverse",reverse(route))] {
                let report = walk_report(&p,&mall,&waypoints);
                report.emit(&format!("{name}-{direction}"),yaw,waypoints.len()-1,p.bodies.len(),p.colliders.len());
                assert_eq!(report.completed_legs,waypoints.len()-1,"{name} {direction} yaw={yaw}");
            }
        }
        solid(&mut p,&mall,[9.8,0.8,45.5],[0.6,1.6,0.6]);
        queries(&mut p);
        let report = walk_report(&p,&mall,&routes[0].1);
        report.emit("blocked-checkout-aisle",yaw,2,p.bodies.len(),p.colliders.len());
        // The inserted box intersects leg 2. A stall at the entrance or an
        // unrelated leg does not establish that the aisle obstruction worked.
        assert_eq!(report.completed_legs,2,"blocker must stop the intended aisle leg");
    }
    // No receipt or acceptance mutation here: a passing local test is not an
    // authenticated room, dynamic door swing, installed revision or staging gate.
}
