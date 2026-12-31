use super::*;
use std::{alloc::{GlobalAlloc, Layout, System}, cell::Cell};

struct TestAllocationCounter;

#[global_allocator]
static TEST_ALLOCATOR: TestAllocationCounter = TestAllocationCounter;

thread_local! {
    static TRACK_ALLOCATIONS: Cell<bool> = const { Cell::new(false) };
    static ALLOCATED_BYTES: Cell<usize> = const { Cell::new(0) };
    static DEALLOCATED_BYTES: Cell<usize> = const { Cell::new(0) };
    static PEAK_LIVE_BYTES: Cell<usize> = const { Cell::new(0) };
    static ALLOCATION_CALLS: Cell<usize> = const { Cell::new(0) };
}

fn account_allocation(bytes: usize) {
    if !TRACK_ALLOCATIONS.try_with(Cell::get).unwrap_or(false) { return; }
    ALLOCATED_BYTES.with(|allocated| allocated.set(allocated.get() + bytes));
    ALLOCATION_CALLS.with(|calls| calls.set(calls.get() + 1));
    let live = ALLOCATED_BYTES.with(Cell::get)
        .saturating_sub(DEALLOCATED_BYTES.with(Cell::get));
    PEAK_LIVE_BYTES.with(|peak| peak.set(peak.get().max(live)));
}

fn account_deallocation(bytes: usize) {
    if !TRACK_ALLOCATIONS.try_with(Cell::get).unwrap_or(false) { return; }
    DEALLOCATED_BYTES.with(|deallocated| deallocated.set(deallocated.get() + bytes));
}

unsafe impl GlobalAlloc for TestAllocationCounter {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let pointer = unsafe { System.alloc(layout) };
        if !pointer.is_null() { account_allocation(layout.size()); }
        pointer
    }

    unsafe fn dealloc(&self, pointer: *mut u8, layout: Layout) {
        account_deallocation(layout.size());
        unsafe { System.dealloc(pointer, layout); }
    }

    unsafe fn realloc(&self, pointer: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        let replacement = unsafe { System.realloc(pointer, layout, new_size) };
        if !replacement.is_null() {
            account_deallocation(layout.size());
            account_allocation(new_size);
        }
        replacement
    }
}

#[derive(Debug, PartialEq)]
struct AllocationReceipt {
    allocated_bytes: usize,
    deallocated_bytes: usize,
    live_bytes: usize,
    peak_live_bytes: usize,
    allocation_calls: usize,
}

fn start_allocation_receipt() {
    TRACK_ALLOCATIONS.with(|tracking| assert!(!tracking.replace(true)));
    ALLOCATED_BYTES.with(|value| value.set(0));
    DEALLOCATED_BYTES.with(|value| value.set(0));
    PEAK_LIVE_BYTES.with(|value| value.set(0));
    ALLOCATION_CALLS.with(|value| value.set(0));
}

fn finish_allocation_receipt() -> AllocationReceipt {
    TRACK_ALLOCATIONS.with(|tracking| assert!(tracking.replace(false)));
    let allocated_bytes = ALLOCATED_BYTES.with(Cell::get);
    let deallocated_bytes = DEALLOCATED_BYTES.with(Cell::get);
    AllocationReceipt {
        allocated_bytes,
        deallocated_bytes,
        live_bytes: allocated_bytes.saturating_sub(deallocated_bytes),
        peak_live_bytes: PEAK_LIVE_BYTES.with(Cell::get),
        allocation_calls: ALLOCATION_CALLS.with(Cell::get),
    }
}

#[test]
fn regional_readiness_allocation_receipt_balances_thread_local_requests() {
    start_allocation_receipt();
    let tracked = Vec::<u8>::with_capacity(257);
    std::hint::black_box(&tracked);
    drop(tracked);
    assert_eq!(finish_allocation_receipt(), AllocationReceipt {
        allocated_bytes: 257,
        deallocated_bytes: 257,
        live_bytes: 0,
        peak_live_bytes: 257,
        allocation_calls: 1,
    });
}
use crate::{outbox, server::Connection, spawn::Team, state::SharedGameState,
    world::block_colliders::AuthoredCollisionIndex};
use std::sync::Arc;
use tokio::sync::watch;

#[test]
fn regional_hydraulic_footprint_includes_full_travel_during_lean() {
    let kit = json!({"hydraulic_preset":"left","height":-1,"spring":1,
        "compression":2,"rebound":1,"front":-1,"rear":-1});
    for id in ["brz", "camaro"] {
        let base = crate::vehicle_setup::config_for_vehicle(id).unwrap();
        let rest = base.suspension_rest_length;
        assert_eq!(wheel_travel(&base), [rest, rest + base.suspension_max_length]);
        let c = crate::vehicle_tuning::practice_ride(id, base, &kit).unwrap();
        let travel = [c.suspension_rest_length - 0.020,
            c.suspension_rest_length + c.suspension_max_length + 0.155];
        assert_eq!(wheel_travel(&c), travel);
        for roll in [-0.10_f32, 0.10] {
            let pose = Isometry::new(Vector::zeros(), Vector::z() * roll);
            let [xmin, zmin, xmax, zmax] = footprint(&c, &pose).0;
            let native = vehicle_interest_bounds(&c, &pose).unwrap();
            let r = c.wheel_radius + SKIN - 1e-5;
            let native_r = c.wheel_radius - 1e-5;
            for (track, axle) in [(c.front_track_width, c.front_axle_z), (c.rear_track_width, c.rear_axle_z)] {
                for side in [-0.5, 0.5] { for length in travel {
                    let p = pose * point![side * track, c.wheel_y - length, axle];
                    assert!(xmin <= p.x - r && xmax >= p.x + r, "{id} roll {roll}");
                    assert!(zmin <= p.z - r && zmax >= p.z + r, "{id} roll {roll}");
                    for axis in 0..3 {
                        assert!(native.min[axis] <= p[axis] - native_r
                            && native.max[axis] >= p[axis] + native_r,
                            "{id} roll {roll} native axis {axis}");
                    }
                } }
            }
        }
    }
}

fn socket() -> (Connection, outbox::Receiver) {
    let (tx, rx) = outbox::channel();
    let (frame, _) = watch::channel::<Option<Arc<crate::state::PhysicsFrame>>>(None);
    let (social, _) = watch::channel(None);
    let (input_tx, input) = watch::channel(None);
    (Connection { tx, frame: frame.into(), social, input_tx, input, profile_id: None,
        staging_session: None, world_id: Some(7), garage_departure: None, team: Team::Red }, rx)
}
fn world() -> WorldRuntime {
    let physics = PhysicsWorld::from_editor_document(crate::world::regional_manifest::fixture()).unwrap();
    let mut game = SharedGameState::new(); game.room_id = 7;
    WorldRuntime::from_parts(game, physics)
}
fn join(world: &mut WorldRuntime, id: &str, connection: &Connection, team: Team) {
    world.join(id, connection.tx.clone(), connection.frame.clone(), connection.input.clone(), Some(team), 10);
    world.spawn(id, "brz").unwrap();
}
fn request(world: &WorldRuntime, id: &str, seq: u64, ready: &[&str]) -> Value {
    let scope = world.regional.scope.as_ref().unwrap();
    json!({"type":"regional_ready", "world_id":world.game.room_id, "map_revision":scope.revision,
        "source_hash":scope.manifest.source_hash,
        "collision_index_digest":scope.collision_index_digest,
        "epoch":world.regional.clients[id].epoch, "seq":seq,
        "ready":ready.iter().map(|id| {
            let sector = scope.manifest.sectors.iter().find(|s| s.id == *id).unwrap();
            json!({"id":id, "source_hash":sector.source_hash})
        }).collect::<Vec<_>>()})
}
fn exchange(world: &mut WorldRuntime, id: &str, rx: &mut outbox::Receiver, value: &Value) -> Value {
    while rx.try_recv().is_ok() {}
    world.regional_ready(id, value, true);
    let mut receipt = None;
    while let Ok(packet) = rx.try_recv() {
        let packet: Value = serde_json::from_str(&packet).unwrap();
        if packet["type"] == "regional_receipt" { receipt = Some(packet); }
    }
    receipt.expect("every bounded readiness request receives a receipt")
}
fn ready(world: &mut WorldRuntime, id: &str, rx: &mut outbox::Receiver, seq: u64, sectors: &[&str]) -> Value {
    let value = request(world, id, seq, sectors);
    exchange(world, id, rx, &value)
}
fn place(world: &mut WorldRuntime, id: &str, x: f32, z: f32, yaw: f32) {
    let vehicle = &world.physics.vehicles[id];
    let handle = vehicle.body;
    let pose = Isometry::from_parts(Translation::new(x, vehicle.config.nominal_chassis_y(6.0 + 0.04 * x), z),
        UnitQuaternion::from_axis_angle(&Vector::y_axis(), yaw.to_radians()));
    world.physics.bodies[handle].set_position(pose, true);
    world.physics.bodies[handle].set_linvel(Vector::zeros(), true);
    world.physics.bodies[handle].set_angvel(Vector::zeros(), true);
    world.physics.bodies.propagate_modified_body_positions_to_colliders(&mut world.physics.colliders);
    world.physics.query_pipeline.update(&world.physics.colliders);
}

#[test]
fn regional_scope_sequences_and_entire_replacements_are_fenced() {
    let mut world = world(); let (connection, mut rx) = socket();
    join(&mut world, "driver", &connection, Team::Red);
    assert_eq!(ready(&mut world, "driver", &mut rx, 1, &["u4-west"])["ok"], true);
    let valid = request(&world, "driver", 2, &["u4-west", "u4-east"]);
    let mut bad = Vec::new();
    for (field, value) in [("world_id", json!(8)), ("map_revision", json!("old")),
        ("source_hash", json!("0".repeat(64))), ("epoch", json!("prior-connection")),
        ("collision_index_digest", json!("f".repeat(64))),
        ("seq", json!(0)), ("seq", json!(1)), ("seq", json!(MAX_SAFE_SEQUENCE + 1)),
        ("seq", json!(1.5)), ("unknown", json!(true))] {
        let mut invalid = valid.clone(); invalid[field] = value; bad.push(invalid);
    }
    let mut wrong_hash = valid.clone(); wrong_hash["ready"][1]["source_hash"] = json!("f".repeat(64)); bad.push(wrong_hash);
    let mut unknown = valid.clone(); unknown["ready"][1]["id"] = json!("unadmitted-sector"); bad.push(unknown);
    let mut duplicate = valid.clone(); duplicate["ready"][1] = duplicate["ready"][0].clone(); bad.push(duplicate);
    let mut excessive = valid.clone(); excessive["ready"] = json!(vec![valid["ready"][0].clone(); 65]); bad.push(excessive);
    for invalid in bad {
        let receipt = exchange(&mut world, "driver", &mut rx, &invalid);
        assert_eq!(receipt["ok"], false, "{invalid}");
        assert_eq!(receipt["accepted_seq"], 1);
        assert_eq!(receipt["ready"], json!(["u4-west"]));
    }
    world.regional_ready("driver", &valid, false);
    assert_eq!(world.regional.clients["driver"].seq, 1);
    assert_eq!(exchange(&mut world, "driver", &mut rx, &valid)["ok"], true);
    assert_eq!(exchange(&mut world, "driver", &mut rx, &valid)["ok"], false);
}

#[test]
fn regional_release_requires_receipt_and_suspension_withdraws_presentation() {
    let mut world = world(); let (connection, mut rx) = socket();
    join(&mut world, "driver", &connection, Team::Red);
    let handle = world.physics.vehicles["driver"].body;
    assert_eq!(ready(&mut world, "driver", &mut rx, 1, &["u4-west", "u4-east"])["ok"], true);
    let rejected = ready(&mut world, "driver", &mut rx, 2, &["u4-east"]);
    assert_eq!(rejected["ok"], false); assert_eq!(rejected["accepted_seq"], 1);
    assert_eq!(rejected["ready"], json!(["u4-east", "u4-west"]));
    assert_eq!(ready(&mut world, "driver", &mut rx, 2, &["u4-west"])["ok"], true);
    let mut suspended = request(&world, "driver", 3, &["u4-west"]); suspended["suspended"] = json!(true);
    assert_eq!(exchange(&mut world, "driver", &mut rx, &suspended)["ok"], false);
    suspended["ready"] = json!([]);
    let receipt = exchange(&mut world, "driver", &mut rx, &suspended);
    assert_eq!(receipt["ok"], true); assert_eq!(receipt["ready"], json!([])); assert_eq!(receipt["held"], true);
    let x = world.physics.bodies[handle].translation().x;
    for _ in 0..120 {
        world.physics.bodies[handle].set_linvel(vector![30.0, 0.0, 0.0], true);
        world.tick(0.0);
        assert!((world.physics.bodies[handle].translation().x - x).abs() < 1e-5);
        while rx.try_recv().is_ok() {}
    }
    assert_eq!(world.physics.vehicles["driver"].body, handle);
    assert_eq!(world.physics.wheels[&handle].iter().filter(|wheel| wheel.grounded).count(), 4,
        "a presentation hold still settles the real suspension");
    assert_eq!(ready(&mut world, "driver", &mut rx, 4, &["u4-west"])["held"], false);
}

#[test]
fn regional_full_footprint_stops_drift_reverse_and_external_post_step_push() {
    let mut world = world(); let (driver, mut rx) = socket(); let (peer, mut peer_rx) = socket();
    join(&mut world, "driver", &driver, Team::Red); join(&mut world, "peer", &peer, Team::Blue);
    ready(&mut world, "driver", &mut rx, 1, &["u4-west"]);
    ready(&mut world, "peer", &mut peer_rx, 1, &["u4-west", "u4-east"]);
    let handle = world.physics.vehicles["driver"].body; let peer_handle = world.physics.vehicles["peer"].body;
    for yaw in [90.0, -90.0, 0.0] {
        place(&mut world, "driver", -3.2, -2.0, yaw); place(&mut world, "peer", 8.0, 2.0, -90.0);
        for _ in 0..35 {
            world.physics.bodies[handle].set_linvel(vector![36.0, 0.0, 0.0], true);
            world.physics.bodies[peer_handle].set_linvel(vector![-36.0, 0.0, 0.0], true);
            world.tick(0.0);
            let car = &world.physics.vehicles["driver"];
            assert!(footprint(&car.config, world.physics.bodies[handle].position()).0[2] <= 0.0001,
                "leading chassis and wheel footprint crossed with yaw {yaw}");
            while rx.try_recv().is_ok() {} while peer_rx.try_recv().is_ok() {}
        }
        assert!(world.regional.clients["driver"].held);
        assert!(world.regional.clients["driver"].required.contains("u4-east"));
        assert!(world.physics.bodies[peer_handle].translation().x < -3.0, "ready peer must continue in the same room");
    }
    place(&mut world, "driver", -4.0, -2.0, 90.0);
    world.regional_before_step();
    let before = *world.physics.bodies[handle].position();
    world.physics.bodies[handle].set_translation(vector![4.0, before.translation.y, -2.0], true);
    world.regional_after_step();
    assert_eq!(*world.physics.bodies[handle].position(), before, "post-step pushes cannot bypass the gate");
    assert_eq!(ready(&mut world, "driver", &mut rx, 2, &["u4-west", "u4-east"])["ok"], true);
    for _ in 0..30 { world.physics.bodies[handle].set_linvel(vector![25.0, 0.0, 0.0], true); world.tick(0.0); }
    assert!(world.physics.bodies[handle].translation().x > 4.0);
    assert_eq!(world.physics.vehicles["driver"].body, handle);
}

#[test]
fn regional_held_rotation_cannot_sweep_an_unready_sector_between_ready_endpoints() {
    let mut world = world(); let (connection, mut rx) = socket();
    join(&mut world, "driver", &connection, Team::Red);
    ready(&mut world, "driver", &mut rx, 1, &["u4-west"]);
    place(&mut world, "driver", -1.8, -2.0, 0.0);
    world.regional_before_step();
    let mut suspend = request(&world, "driver", 2, &[]); suspend["suspended"] = json!(true);
    exchange(&mut world, "driver", &mut rx, &suspend);
    world.regional_before_step();
    let car = &world.physics.vehicles["driver"]; let handle = car.body;
    let before = *world.physics.bodies[handle].position();
    let mut after = before; after.rotation = UnitQuaternion::from_axis_angle(&Vector::y_axis(), std::f32::consts::PI);
    let west = BTreeSet::from(["u4-west".into()]);
    let scope = world.regional.scope.as_ref().unwrap();
    assert!(scope.covered(footprint(&car.config, &before), &west));
    assert!(scope.covered(footprint(&car.config, &after), &west));
    assert!(!scope.covered(swept(&car.config, &before, &after), &west));
    world.physics.bodies[handle].set_position(after, true);
    world.regional_after_step();
    assert_eq!(world.physics.bodies[handle].position().rotation, before.rotation);
}

#[test]
fn regional_walking_sweep_and_parked_car_share_readiness() {
    let mut world = world(); world.enable_hub(); let (connection, mut rx) = socket();
    join(&mut world, "driver", &connection, Team::Red);
    ready(&mut world, "driver", &mut rx, 1, &["u4-west"]);
    world.place_test_walker("driver", [-0.45, 6.0 - 0.45 * 0.04 + 0.025, -2.0], true);
    for _ in 0..30 {
        world.hub_input("driver", 7, serde_json::from_value(json!({"x":1.0,"z":0.0,"run":true})).unwrap());
        world.tick(0.0);
        assert!(world.hub_feet("driver").unwrap()[0] + crate::hub::REGIONAL_RADIUS + SKIN <= 0.0001);
        while rx.try_recv().is_ok() {}
    }
    assert!(world.regional.clients["driver"].held);
    assert!(world.regional.clients["driver"].required.contains("u4-east"));
    ready(&mut world, "driver", &mut rx, 2, &["u4-west", "u4-east"]);
    for _ in 0..40 {
        world.hub_input("driver", 7, serde_json::from_value(json!({"x":1.0,"z":0.0,"run":true})).unwrap());
        world.tick(0.0); while rx.try_recv().is_ok() {}
    }
    assert!(world.hub_feet("driver").unwrap()[0] > 1.5);
    assert_eq!(ready(&mut world, "driver", &mut rx, 3, &["u4-east"])["ok"], false,
        "the parked own car still needs west presentation");
    let mut suspend = request(&world, "driver", 3, &[]); suspend["suspended"] = json!(true);
    exchange(&mut world, "driver", &mut rx, &suspend);
    let x = world.hub_feet("driver").unwrap()[0];
    for _ in 0..20 {
        world.hub_input("driver", 7, serde_json::from_value(json!({"x":1.0,"z":0.0,"run":true})).unwrap());
        world.tick(0.0);
        assert!((world.hub_feet("driver").unwrap()[0] - x).abs() < 1e-5);
    }
}

#[test]
fn regional_fall_recovery_retains_support_and_cannot_teleport_into_released_sector() {
    let mut world = world(); world.enable_hub(); let (connection, mut rx) = socket();
    join(&mut world, "driver", &connection, Team::Red);
    ready(&mut world, "driver", &mut rx, 1, &["u4-west", "u4-east"]);
    place(&mut world, "driver", 20.0, 2.0, 90.0);
    world.place_test_walker("driver", [5.0, -20.0, -2.0], false);
    world.hub.as_mut().unwrap().set_test_walker_recovery("driver", [-10.0, 5.625, -2.0]);
    let release = ready(&mut world, "driver", &mut rx, 2, &["u4-east"]);
    assert_eq!(release["ok"], false, "airborne recovery support cannot be released normally");
    assert!(release["required"].as_array().unwrap().contains(&json!("u4-west")));
    let mut suspend = request(&world, "driver", 2, &[]); suspend["suspended"] = json!(true);
    assert_eq!(exchange(&mut world, "driver", &mut rx, &suspend)["ok"], true);
    assert_eq!(ready(&mut world, "driver", &mut rx, 3, &["u4-east"])["ok"], true);
    world.tick(0.0);
    assert_eq!(world.hub_feet("driver").unwrap(), [5.0, -20.0, -2.0], "unready recovery must hold, not teleport west");
    assert!(world.regional.clients["driver"].held);
    assert!(world.regional.clients["driver"].required.contains("u4-west"));
    ready(&mut world, "driver", &mut rx, 4, &["u4-west", "u4-east"]);
    world.tick(0.0);
    assert_eq!(world.hub_feet("driver").unwrap(), [-10.0, 5.625, -2.0]);
}

#[test]
fn regional_resume_and_editor_replacement_issue_new_scope_without_replacing_body() {
    let mut world = world(); let (old, mut old_rx) = socket();
    join(&mut world, "old", &old, Team::Red);
    ready(&mut world, "old", &mut old_rx, 1, &["u4-west", "u4-east"]);
    let stale = request(&world, "old", 2, &["u4-west", "u4-east"]);
    let handle = world.physics.vehicles["old"].body; let pose = *world.physics.bodies[handle].position();
    world.detach("old");
    let (new, mut new_rx) = socket();
    world.join("new", new.tx.clone(), new.frame.clone(), new.input.clone(), Some(Team::Red), 10);
    assert!(world.resume("old", "new", &new));
    world.spawn("new", "brz").unwrap();
    assert_eq!(world.physics.vehicles["new"].body, handle); assert_eq!(*world.physics.bodies[handle].position(), pose);
    let scope = world.regional_packet("new").unwrap();
    assert_ne!(scope["epoch"], stale["epoch"]); assert_eq!(scope["accepted_seq"], 0);
    assert_eq!(scope["ready"], json!([])); assert_eq!(scope["held"], true);
    assert_eq!(exchange(&mut world, "new", &mut new_rx, &stale)["ok"], false);
    assert_eq!(ready(&mut world, "new", &mut new_rx, 1, &["u4-west"])["ok"], true);

    let prior_epoch = world.regional.clients["new"].epoch.clone();
    let mut replacement = WorldRuntime::from_parts(world.game, world.physics);
    replacement.send_regional_state("new");
    assert_ne!(replacement.regional.clients["new"].epoch, prior_epoch);
    assert_eq!(replacement.regional.clients["new"].seq, 0);
    assert!(replacement.regional.clients["new"].held);
    assert_eq!(replacement.physics.vehicles["new"].body, handle);
}

#[test]
fn regional_coverage_rejects_gaps_and_unready_interior_even_when_endpoints_are_ready() {
    let mut scope = Scope { revision: "test".into(),
        manifest: crate::world::regional_manifest::fixture().regional_manifest.unwrap(),
        collision_index_digest: "0".repeat(64) };
    let all = BTreeSet::from(["u4-west".into(), "u4-east".into()]);
    assert!(scope.covered(Bounds([-4.0, -2.0, 4.0, 2.0]), &all));
    assert!(!scope.covered(Bounds([-4.0, -2.0, 4.0, 2.0]), &BTreeSet::from(["u4-west".into()])));
    scope.manifest.sectors[0].bounds[2] = -0.01; scope.manifest.sectors[1].bounds[0] = 0.01;
    assert!(!scope.covered(Bounds([-4.0, -2.0, 4.0, 2.0]), &all), "a narrow uncovered gap is not traversable");
    assert!(!scope.covered(Bounds([-129.0, -2.0, -124.0, 2.0]), &all), "finite world perimeter stays bounded");
}

#[test]
fn regional_legacy_maps_do_not_require_readiness() {
    let mut world = WorldRuntime::new(7, "road_precision").unwrap(); let (connection, _rx) = socket();
    join(&mut world, "driver", &connection, Team::Red);
    assert!(world.regional.scope.is_none()); assert!(world.regional.clients.is_empty());
    let handle = world.physics.vehicles["driver"].body;
    let start = *world.physics.bodies[handle].translation();
    world.physics.bodies[handle].set_linvel(vector![10.0, 0.0, 0.0], true);
    world.tick(0.0);
    assert!((world.physics.bodies[handle].translation().x - start.x).abs() > 0.01);
}

#[test]
fn regional_readiness_adapts_two_vehicle_sweeps_to_native_collision_readers() {
    let mut world = world();
    let (driver, mut driver_rx) = socket();
    let (peer, mut peer_rx) = socket();
    join(&mut world, "driver", &driver, Team::Red);
    join(&mut world, "peer", &peer, Team::Blue);
    place(&mut world, "driver", -8.0, -2.0, 90.0);
    place(&mut world, "peer", 8.0, 2.0, -90.0);
    assert_eq!(ready(&mut world, "driver", &mut driver_rx, 1, &["u4-west"])["ok"], true);
    assert_eq!(ready(&mut world, "peer", &mut peer_rx, 1, &["u4-east"])["ok"], true);

    let readers = world.regional_collision_lifecycle_readers().unwrap();
    assert_eq!(readers.iter().map(|reader| reader.id.as_str()).collect::<Vec<_>>(),
        vec!["driver", "peer"]);
    assert_eq!(readers[0].sector_ids, vec!["u4-west"]);
    assert_eq!(readers[1].sector_ids, vec!["u4-east"]);
    for reader in &readers {
        let sweep = reader.actor_sweep.expect("spawned vehicles have authoritative sweeps");
        assert!(sweep.occupied.min[1] < sweep.occupied.max[1]);
        assert!(sweep.projected.min[1] < sweep.projected.max[1]);
        assert!(sweep.padding.iter().all(|value| value.is_finite() && *value >= 0.01));
    }

    let (index, manifest) = {
        let map = world.physics.active_map_definition().unwrap();
        let layout = map.authored_layout.as_ref().unwrap();
        let manifest = map.regional_manifest.as_ref().unwrap().clone();
        let spawned: Vec<_> = world.physics.bodies.iter().filter_map(|(handle, body)|
            (body.is_fixed() && body.user_data > 0
                && body.user_data <= layout.objects.len() as u128).then_some(handle)).collect();
        (AuthoredCollisionIndex::capture(layout, &spawned,
            &world.physics.bodies, &world.physics.colliders).unwrap(), manifest)
    };
    let selected = index.lifecycle_readers(&manifest, readers).unwrap();
    assert!(selected[0].1.contains(&6) && selected[1].1.contains(&6),
        "both readiness readers retain the one shared bridge body");
    assert!(selected[0].1.contains(&1) && selected[1].1.contains(&4),
        "each reader retains its own road support");

    place(&mut world, "driver", -3.2, -2.0, 90.0);
    let driver_body = world.physics.vehicles["driver"].body;
    world.physics.bodies[driver_body].set_linvel(vector![72.0, 0.0, 0.0], true);
    let approaching = world.regional_collision_lifecycle_readers().unwrap();
    let driver_reader = approaching.iter().find(|reader| reader.id == "driver").unwrap();
    assert_eq!(driver_reader.sector_ids, vec!["u4-west"],
        "native collision prewarm must not depend on client presentation claims");
    let approaching_selected = index.lifecycle_readers(&manifest, approaching.clone()).unwrap();
    assert!(approaching_selected.iter().find(|(id, _)| id == "driver").unwrap().1.contains(&4),
        "the authoritative vehicle sweep prewarms east collision before presentation admission");

    let rejected = ready(&mut world, "driver", &mut driver_rx, 2, &["u4-east"]);
    assert_eq!(rejected["ok"], false);
    let rejected_selected = index.lifecycle_readers(&manifest,
        world.regional_collision_lifecycle_readers().unwrap()).unwrap();
    assert_eq!(rejected_selected, approaching_selected,
        "a rejected presentation release cannot drop native lifecycle support");

    world.detach("peer");
    let detached = world.regional_collision_lifecycle_readers().unwrap();
    let peer_reader = detached.iter().find(|reader| reader.id == "peer").unwrap();
    assert!(peer_reader.sector_ids.is_empty() && peer_reader.actor_sweep.is_some(),
        "a disconnected leased vehicle remains a bounds-owned collision reader");
    world.leave("peer");
    assert!(world.regional_collision_lifecycle_readers().unwrap().iter()
        .all(|reader| reader.id != "peer"),
        "final leave releases the disconnected actor reader");
}

#[test]
fn regional_versioned_snapshot_tracks_connected_vehicle_disconnect_and_resume() {
    let mut world = world();
    let (driver, mut driver_rx) = socket();
    let (peer, mut peer_rx) = socket();
    join(&mut world, "driver", &driver, Team::Red);
    join(&mut world, "peer", &peer, Team::Blue);
    place(&mut world, "driver", -3.2, -2.0, 90.0);
    place(&mut world, "peer", 8.0, 2.0, -90.0);
    assert_eq!(ready(&mut world, "driver", &mut driver_rx, 1, &["u4-west"])["ok"], true);
    assert_eq!(ready(&mut world, "peer", &mut peer_rx, 1, &["u4-east"])["ok"], true);
    let actor = world.physics.vehicles["driver"].body;
    world.physics.bodies[actor].set_linvel(vector![72.0, 0.0, 0.0], true);

    let snapshot = |runtime: &WorldRuntime| runtime
        .regional_versioned_collision_snapshot_from_readiness(
            "u4-connected-vehicles-v1".into(), "u4-collision-v1".into(),
            "u4-navigation-v1".into()).unwrap();
    let initial = snapshot(&world);
    assert_eq!(initial.readers.iter().map(|reader| reader.id.as_str())
        .collect::<Vec<_>>(), vec!["driver", "peer"]);
    let initial_driver = initial.readers.iter().find(|reader|
        reader.id == "driver").unwrap();
    assert!(initial_driver.object_ids.iter().any(|id| id == "u4-road-east"),
        "the connected vehicle's projected sweep must prewarm east-road collision");
    assert!(initial_driver.object_ids.iter().any(|id| id == "u4-bridge-deck"));

    let layout = world.physics.active_map_definition().unwrap()
        .authored_layout.as_ref().unwrap().clone();
    let indexed_handles: Vec<_> = world.physics.bodies.iter()
        .filter_map(|(handle, body)| (body.is_fixed() && body.user_data > 0
            && body.user_data <= layout.objects.len() as u128).then_some(handle))
        .collect();
    let index = AuthoredCollisionIndex::capture(&layout, &indexed_handles,
        &world.physics.bodies, &world.physics.colliders).unwrap();
    assert_eq!(initial.collision_index_digest, index.release_digest());

    let mut residency = AuthoredObjectResidency::default();
    let mut pending = RegionalCollisionPending::default();
    let mut bodies = RigidBodySet::new();
    let mut colliders = ColliderSet::new();
    let mut islands = IslandManager::new();
    let mut joints = ImpulseJointSet::new();
    let mut multibody = MultibodyJointSet::new();
    let mut queries = QueryPipeline::new();
    pending.prepare_versioned(initial.clone(), &index, &layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let admitted = pending.commit_versioned(&initial, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((admitted.final_bodies, admitted.final_colliders), (6, 6));
    let east_support = residency.handle(4).expect("east road is admitted");
    let bridge_support = residency.handle(6).expect("shared bridge is admitted");
    assert_eq!((residency.references(4), residency.references(6)), (2, 2));

    world.detach("driver");
    assert_eq!(world.physics.vehicles["driver"].body, actor);
    let detached = snapshot(&world);
    let detached_driver = detached.readers.iter().find(|reader|
        reader.id == "driver").unwrap();
    assert_ne!(detached_driver.epoch, initial_driver.epoch);
    assert_eq!(detached_driver.seq, 0);
    assert!(detached_driver.object_ids.iter().any(|id| id == "u4-road-east"),
        "a disconnected leased vehicle remains an authoritative swept reader");
    pending.prepare_versioned(detached, &index, &layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();

    let (replacement, _replacement_rx) = socket();
    world.join("driver-return", replacement.tx.clone(), replacement.frame.clone(),
        replacement.input.clone(), Some(Team::Red), 10);
    assert!(world.resume("driver", "driver-return", &replacement));
    world.spawn("driver-return", "brz").unwrap();
    assert_eq!(world.physics.vehicles["driver-return"].body, actor,
        "resume preserves the connected vehicle's authoritative body handle");
    let resumed = snapshot(&world);
    assert_eq!(resumed.readers.iter().map(|reader| reader.id.as_str())
        .collect::<Vec<_>>(), vec!["driver-return", "peer"]);
    assert!(pending.abort_if_versioned_stale(&resumed, &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap(),
        "the replacement connection invalidates its predecessor's pending snapshot");
    assert_eq!((residency.handle(4), residency.handle(6)),
        (Some(east_support), Some(bridge_support)),
        "stale snapshot rollback preserves the admitted shared road handles");

    pending.prepare_versioned(resumed.clone(), &index, &layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let returned = pending.commit_versioned(&resumed, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert!(returned.added.is_empty() && returned.removed.is_empty());
    assert_eq!((residency.handle(4), residency.handle(6)),
        (Some(east_support), Some(bridge_support)));
    assert_eq!((residency.references(4), residency.references(6)), (2, 2));
}

#[test]
fn regional_versioned_snapshot_retains_active_recovery_pair_across_sector_ownership() {
    let mut world = world();
    let (target, mut target_rx) = socket();
    let (helper, mut helper_rx) = socket();
    join(&mut world, "target", &target, Team::Red);
    world.join("helper", helper.tx.clone(), helper.frame.clone(), helper.input.clone(),
        Some(Team::Blue), 10);
    world.spawn("helper", "sierra").unwrap();
    place(&mut world, "target", -6.0, -2.0, 90.0);
    place(&mut world, "helper", 12.0, 2.0, -90.0);
    assert_eq!(ready(&mut world, "target", &mut target_rx, 1, &["u4-west"])["ok"], true);
    assert_eq!(ready(&mut world, "helper", &mut helper_rx, 1, &["u4-east"])["ok"], true);

    world.physics.vehicles.get_mut("target").unwrap().tires.depth = 0.8;
    assert_eq!(world.roadside("target", "call").unwrap()["phase"], "waiting");
    assert_eq!(world.roadside("helper", "assist").unwrap()["phase"], "helping");

    let snapshot = world.regional_versioned_collision_snapshot_from_readiness(
        "u4-active-recovery-pair-v1".into(), "u4-collision-v1".into(),
        "u4-navigation-v1".into()).unwrap();
    assert_eq!(snapshot.readers.iter().map(|reader| reader.id.as_str())
        .collect::<Vec<_>>(), vec!["helper", "target"]);
    let helper_reader = snapshot.readers.iter().find(|reader|
        reader.id == "helper").unwrap();
    let target_reader = snapshot.readers.iter().find(|reader|
        reader.id == "target").unwrap();
    assert!(helper_reader.object_ids.iter().any(|id| id == "u4-road-east"));
    assert!(target_reader.object_ids.iter().any(|id| id == "u4-road-west"));
    assert!(snapshot.readers.iter().all(|reader|
        reader.object_ids.iter().any(|id| id == "u4-bridge-deck")),
        "both occupied recovery bodies retain the shared cross-sector bridge");

    let layout = world.physics.active_map_definition().unwrap()
        .authored_layout.as_ref().unwrap().clone();
    let indexed_handles: Vec<_> = world.physics.bodies.iter()
        .filter_map(|(handle, body)| (body.is_fixed() && body.user_data > 0
            && body.user_data <= layout.objects.len() as u128).then_some(handle))
        .collect();
    let index = AuthoredCollisionIndex::capture(&layout, &indexed_handles,
        &world.physics.bodies, &world.physics.colliders).unwrap();
    let mut residency = AuthoredObjectResidency::default();
    let mut pending = RegionalCollisionPending::default();
    let mut bodies = RigidBodySet::new();
    let mut colliders = ColliderSet::new();
    let mut islands = IslandManager::new();
    let mut joints = ImpulseJointSet::new();
    let mut multibody = MultibodyJointSet::new();
    let mut queries = QueryPipeline::new();
    pending.prepare_versioned(snapshot.clone(), &index, &layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let admitted = pending.commit_versioned(&snapshot, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((admitted.final_bodies, admitted.final_colliders), (6, 6));
    assert_eq!((residency.references(1), residency.references(4),
        residency.references(6)), (1, 1, 2));
    assert_eq!(world.roadside("helper", "status").unwrap()["phase"], "helping",
        "native prewarm cannot end or replace the authoritative recovery link");

    let helper_body = world.physics.vehicles["helper"].body;
    let west_support = residency.handle(1).expect("west road is admitted");
    let east_support = residency.handle(4).expect("east road is admitted");
    let bridge_support = residency.handle(6).expect("shared bridge is admitted");
    world.detach("helper");
    assert_eq!(world.physics.vehicles["helper"].body, helper_body);
    let detached = world.regional_versioned_collision_snapshot_from_readiness(
        "u4-active-recovery-pair-v1".into(), "u4-collision-v1".into(),
        "u4-navigation-v1".into()).unwrap();
    assert_eq!(detached.readers.iter().map(|reader| reader.id.as_str())
        .collect::<Vec<_>>(), vec!["helper", "target"]);
    pending.prepare_versioned(detached, &index, &layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();

    let (replacement, _replacement_rx) = socket();
    world.join("helper-return", replacement.tx.clone(), replacement.frame.clone(),
        replacement.input.clone(), Some(Team::Blue), 10);
    assert!(world.resume("helper", "helper-return", &replacement));
    world.spawn("helper-return", "sierra").unwrap();
    assert_eq!(world.physics.vehicles["helper-return"].body, helper_body);
    let resumed = world.regional_versioned_collision_snapshot_from_readiness(
        "u4-active-recovery-pair-v1".into(), "u4-collision-v1".into(),
        "u4-navigation-v1".into()).unwrap();
    assert_eq!(resumed.readers.iter().map(|reader| reader.id.as_str())
        .collect::<Vec<_>>(), vec!["helper-return", "target"]);
    assert!(pending.abort_if_versioned_stale(&resumed, &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap());
    assert_eq!((residency.handle(1), residency.handle(4), residency.handle(6)),
        (Some(west_support), Some(east_support), Some(bridge_support)));
    pending.prepare_versioned(resumed.clone(), &index, &layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let returned = pending.commit_versioned(&resumed, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert!(returned.added.is_empty() && returned.removed.is_empty());
    assert_eq!((residency.references(1), residency.references(4),
        residency.references(6)), (1, 1, 2));
    assert_eq!(world.roadside("helper-return", "status").unwrap()["phase"], "helping",
        "reconnect must rebind the authoritative recovery relationship");

    // Grow the authored source outside both active readers. The release digest
    // changes, but stable source slots and the bounded native working set do not.
    let mut grown_layout = layout.clone();
    let distant_template = grown_layout.objects.iter().find(|object|
        object.solid && object.vehicle.is_none()).unwrap().clone();
    for index in 0..32 {
        let mut object = distant_template.clone();
        object.id = format!("u4-distant-sector-{index}");
        object.position[0] = 10_000.0 + index as f32 * 20.0;
        object.position[2] = 10_000.0;
        grown_layout.objects.push(object);
    }
    let distant_source_index = grown_layout.objects.iter().position(|object|
        object.id == "u4-distant-sector-0").unwrap();
    let mut source_bodies = RigidBodySet::new();
    let mut source_colliders = ColliderSet::new();
    let grown_handles = grown_layout.spawn(&mut source_bodies,
        &mut source_colliders, [0.0; 3], InteractionGroups::all());
    assert_eq!(grown_handles.len(), indexed_handles.len() + 32,
        "the authored source grows independently of active residency");
    let grown_index = AuthoredCollisionIndex::capture(&grown_layout,
        &grown_handles, &source_bodies, &source_colliders).unwrap();
    let mut grown_snapshot = resumed;
    assert_ne!(grown_snapshot.collision_index_digest, grown_index.release_digest());
    grown_snapshot.collision_index_digest = grown_index.release_digest();
    assert!(grown_snapshot.readers.iter().all(|reader| reader.object_ids.iter()
        .all(|id| !id.starts_with("u4-distant-sector-"))));

    let connected_actors = world.physics.vehicles.len();
    let active_counts = (bodies.len(), colliders.len());
    pending.prepare_versioned(grown_snapshot.clone(), &grown_index,
        &grown_layout, &residency, &mut bodies, &mut colliders, &mut islands,
        &mut joints, &mut multibody).unwrap();
    let grown = pending.commit_versioned(&grown_snapshot, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert!(grown.added.is_empty() && grown.removed.is_empty());
    assert_eq!((grown.final_bodies, grown.final_colliders), active_counts);
    assert_eq!(world.physics.vehicles.len(), connected_actors);
    assert_eq!((connected_actors, active_counts), (2, (6, 6)),
        "distant authored growth cannot expand the connected recovery working set");
    assert_eq!((residency.handle(1), residency.handle(4), residency.handle(6)),
        (Some(west_support), Some(east_support), Some(bridge_support)));

    // The expanded source revision must remain bounded while the helper is
    // disconnected but still authoritative through its recovery lease.
    let returned_helper = world.physics.vehicles["helper-return"].body;
    world.detach("helper-return");
    assert_eq!(world.physics.vehicles["helper-return"].body, returned_helper);
    let mut grown_detached = world.regional_versioned_collision_snapshot_from_readiness(
        "u4-active-recovery-pair-v1".into(), "u4-collision-v1".into(),
        "u4-navigation-v1".into()).unwrap();
    assert_eq!(grown_detached.readers.iter().map(|reader| reader.id.as_str())
        .collect::<Vec<_>>(), vec!["helper-return", "target"]);
    grown_detached.collision_index_digest = grown_index.release_digest();

    // Exercise a late source load while the disconnected helper remains an
    // authoritative recovery reader. The distant body is prewarmed but must
    // not become resident before a matching receipt commits.
    let mut delayed_distant = grown_detached.clone();
    let helper_lease = delayed_distant.readers.iter_mut().find(|reader|
        reader.id == "helper-return").unwrap();
    helper_lease.object_ids.push("u4-distant-sector-0".into());
    pending.prepare_versioned(delayed_distant.clone(), &grown_index,
        &grown_layout, &residency, &mut bodies, &mut colliders, &mut islands,
        &mut joints, &mut multibody).unwrap();
    assert_eq!((bodies.len(), colliders.len()), (7, 7),
        "the delayed distant source is only a prewarmed addition");
    assert_eq!((residency.references(1), residency.references(4),
        residency.references(6)), (1, 1, 2));
    assert_eq!((residency.handle(1), residency.handle(4), residency.handle(6)),
        (Some(west_support), Some(east_support), Some(bridge_support)));
    assert_eq!(world.roadside("target", "status").unwrap()["phase"], "attaching",
        "the connected target retains its authoritative recovery line while the helper is detached");

    // A later receipt fails source resolution. Preparing it must first roll
    // back the distant prewarm and leave the lease-held recovery union intact.
    let mut failed_distant = delayed_distant.clone();
    let failed_helper = failed_distant.readers.iter_mut().find(|reader|
        reader.id == "helper-return").unwrap();
    failed_helper.seq += 1;
    failed_helper.object_ids.push("u4-missing-distant-source".into());
    let error = pending.prepare_versioned(failed_distant, &grown_index,
        &grown_layout, &residency, &mut bodies, &mut colliders, &mut islands,
        &mut joints, &mut multibody).unwrap_err().to_string();
    assert!(error.contains("Unknown authored collision object ID"),
        "unexpected failed-load receipt: {error}");
    assert!(!pending.is_pending());
    assert_eq!((bodies.len(), colliders.len()), (6, 6),
        "failed source resolution rolls back only the distant prewarm");
    assert_eq!((residency.references(1), residency.references(4),
        residency.references(6)), (1, 1, 2));
    assert_eq!((residency.handle(1), residency.handle(4), residency.handle(6)),
        (Some(west_support), Some(east_support), Some(bridge_support)));
    assert_eq!(world.physics.vehicles["helper-return"].body, returned_helper);
    assert_eq!(world.roadside("target", "status").unwrap()["phase"], "attaching",
        "failed source resolution cannot release the lease-held recovery line");

    // Repeat the late-load hold through native allocation. Both authoritative
    // recovery bodies remain moving while a stale commit receipt aborts the
    // seventh prewarmed body before it can enter the committed working set.
    let target_body = world.physics.vehicles["target"].body;
    world.physics.bodies[target_body].set_linvel(vector![18.0, 0.0, 0.0], true);
    world.physics.bodies[returned_helper].set_linvel(vector![-14.0, 0.0, 0.0], true);
    pending.prepare_versioned(delayed_distant.clone(), &grown_index,
        &grown_layout, &residency, &mut bodies, &mut colliders, &mut islands,
        &mut joints, &mut multibody).unwrap();
    assert_eq!((bodies.len(), colliders.len()), (7, 7));
    let mut stale_commit = delayed_distant.clone();
    stale_commit.readers.iter_mut().find(|reader|
        reader.id == "helper-return").unwrap().seq += 1;
    let error = pending.commit_versioned(&stale_commit, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap_err().to_string();
    assert!(error.contains("stale source or connection receipt"),
        "unexpected post-allocation failure: {error}");
    assert!(!pending.is_pending());
    assert_eq!((bodies.len(), colliders.len()), (6, 6),
        "a stale commit rolls back the allocated addition before admission");
    assert_eq!((residency.references(1), residency.references(4),
        residency.references(6)), (1, 1, 2));
    assert_eq!((residency.handle(1), residency.handle(4), residency.handle(6)),
        (Some(west_support), Some(east_support), Some(bridge_support)));
    assert!(world.physics.bodies[target_body].linvel().x > 17.0);
    assert!(world.physics.bodies[returned_helper].linvel().x < -13.0);
    assert_eq!(world.roadside("target", "status").unwrap()["phase"], "attaching",
        "post-allocation rollback cannot release the moving recovery pair");

    // Retry the exact delayed source receipt after rollback. The addition is
    // now committed while both recovery bodies and their existing pavement
    // handles remain authoritative and continue moving.
    pending.prepare_versioned(delayed_distant.clone(), &grown_index,
        &grown_layout, &residency, &mut bodies, &mut colliders, &mut islands,
        &mut joints, &mut multibody).unwrap();
    let retried_distant = pending.commit_versioned(&delayed_distant,
        &mut residency, &mut bodies, &mut colliders, &mut islands,
        &mut joints, &mut multibody, &mut queries).unwrap();
    assert_eq!(retried_distant.added, vec![distant_source_index]);
    assert!(retried_distant.removed.is_empty());
    assert_eq!((retried_distant.final_bodies,
        retried_distant.final_colliders), (7, 7));
    let distant_support = residency.handle(distant_source_index)
        .expect("the clean retry admits the delayed source body");
    assert_eq!(residency.references(distant_source_index), 1);
    assert_eq!((residency.handle(1), residency.handle(4), residency.handle(6)),
        (Some(west_support), Some(east_support), Some(bridge_support)));
    assert!(world.physics.bodies[target_body].linvel().x > 17.0);
    assert!(world.physics.bodies[returned_helper].linvel().x < -13.0);
    assert_eq!(world.roadside("target", "status").unwrap()["phase"], "attaching");

    // A clean lease receipt retries after the failed load. Keep it pending
    // until the replacement socket invalidates the predecessor epoch below.
    pending.prepare_versioned(grown_detached.clone(), &grown_index,
        &grown_layout, &residency, &mut bodies, &mut colliders, &mut islands,
        &mut joints, &mut multibody).unwrap();

    let (second_return, _second_return_rx) = socket();
    world.join("helper-again", second_return.tx.clone(), second_return.frame.clone(),
        second_return.input.clone(), Some(Team::Blue), 10);
    assert!(world.resume("helper-return", "helper-again", &second_return));
    world.spawn("helper-again", "sierra").unwrap();
    assert_eq!(world.physics.vehicles["helper-again"].body, returned_helper);
    let mut grown_resumed = world.regional_versioned_collision_snapshot_from_readiness(
        "u4-active-recovery-pair-v1".into(), "u4-collision-v1".into(),
        "u4-navigation-v1".into()).unwrap();
    grown_resumed.collision_index_digest = grown_index.release_digest();
    assert!(pending.abort_if_versioned_stale(&grown_resumed, &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap());
    pending.prepare_versioned(grown_resumed.clone(), &grown_index,
        &grown_layout, &residency, &mut bodies, &mut colliders, &mut islands,
        &mut joints, &mut multibody).unwrap();
    let regrown = pending.commit_versioned(&grown_resumed, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert!(regrown.added.is_empty());
    assert_eq!(regrown.removed, vec![distant_source_index]);
    assert_eq!((regrown.final_bodies, regrown.final_colliders), (6, 6));
    assert_eq!(residency.handle(distant_source_index), None);
    assert!(bodies.get(distant_support).is_none());
    assert_eq!((residency.references(1), residency.references(4),
        residency.references(6)), (1, 1, 2));
    assert_eq!((residency.handle(1), residency.handle(4), residency.handle(6)),
        (Some(west_support), Some(east_support), Some(bridge_support)));
    assert_eq!(world.roadside("helper-again", "status").unwrap()["phase"], "helping");

    // The resumed helper can lose its final socket again without surrendering
    // collision ownership. Only final leave expires that lease. The connected
    // target must keep its west road and the bridge shared by both readers.
    let helper_again_reader = grown_resumed.readers.iter().find(|reader|
        reader.id == "helper-again").unwrap();
    let target_reader = grown_resumed.readers.iter().find(|reader|
        reader.id == "target").unwrap();
    let target_ids: std::collections::HashSet<_> = target_reader.object_ids.iter()
        .map(String::as_str).collect();
    let mut target_indices: Vec<_> = target_reader.object_ids.iter().map(|id|
        grown_layout.objects.iter().position(|object| object.id == *id).unwrap())
        .collect();
    target_indices.sort_unstable();
    assert_eq!(target_indices, vec![0, 1, 6, 7],
        "the west reader retains land, road, shared bridge and protected plot");
    let mut helper_only_indices: Vec<_> = helper_again_reader.object_ids.iter()
        .filter(|id| !target_ids.contains(id.as_str()))
        .map(|id| grown_layout.objects.iter().position(|object|
            object.id == *id).unwrap()).collect();
    helper_only_indices.sort_unstable();
    assert_eq!(helper_only_indices, vec![3, 4],
        "the helper exclusively owns east land and its local road support");

    world.detach("helper-again");
    let mut final_lease = world.regional_versioned_collision_snapshot_from_readiness(
        "u4-active-recovery-pair-v1".into(), "u4-collision-v1".into(),
        "u4-navigation-v1".into()).unwrap();
    final_lease.collision_index_digest = grown_index.release_digest();
    assert_eq!(final_lease.readers.iter().map(|reader| reader.id.as_str())
        .collect::<Vec<_>>(), vec!["helper-again", "target"]);
    pending.prepare_versioned(final_lease.clone(), &grown_index,
        &grown_layout, &residency, &mut bodies, &mut colliders, &mut islands,
        &mut joints, &mut multibody).unwrap();
    let lease_held = pending.commit_versioned(&final_lease, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert!(lease_held.added.is_empty() && lease_held.removed.is_empty());
    assert_eq!((residency.references(1), residency.references(4),
        residency.references(6)), (1, 1, 1),
        "the helper lease keeps its local road while the bridge follows the connected target");
    assert_eq!((residency.handle(1), residency.handle(4), residency.handle(6)),
        (Some(west_support), Some(east_support), Some(bridge_support)),
        "dropping one shared reader cannot reallocate the retained bridge");

    world.leave("helper-again");
    let mut target_only = world.regional_versioned_collision_snapshot_from_readiness(
        "u4-active-recovery-pair-v1".into(), "u4-collision-v1".into(),
        "u4-navigation-v1".into()).unwrap();
    target_only.collision_index_digest = grown_index.release_digest();
    assert_eq!(target_only.readers.iter().map(|reader| reader.id.as_str())
        .collect::<Vec<_>>(), vec!["target"]);
    pending.prepare_versioned(target_only.clone(), &grown_index,
        &grown_layout, &residency, &mut bodies, &mut colliders, &mut islands,
        &mut joints, &mut multibody).unwrap();
    let lease_expired = pending.commit_versioned(&target_only, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!(lease_expired.removed, helper_only_indices);
    assert_eq!((lease_expired.final_bodies, lease_expired.final_colliders),
        (target_indices.len(), target_indices.len()),
        "final expiry retains the complete four-object west reader union");
    assert_eq!((residency.handle(1), residency.handle(4), residency.handle(6)),
        (Some(west_support), None, Some(bridge_support)));
    assert_eq!((residency.references(1), residency.references(6)), (1, 1));
    assert!(target_indices.iter().all(|&index| residency.handle(index).is_some()),
        "every target-owned source keeps its original native handle");
    assert!(helper_only_indices.iter().all(|&index| residency.handle(index).is_none()),
        "every helper-only source releases after the final lease expires");
    assert!(bodies.get(east_support).is_none(),
        "the expired helper lease releases its exclusive road allocation");
    assert!(world.physics.bodies[target_body].linvel().x > 17.0,
        "final helper leave cannot stop the connected recovery target");

    // A later east-sector reader returns after the old helper's authoritative
    // lease has fully expired. Only the released east objects are allocated
    // again; west support and the cross-sector bridge keep their native handles.
    let (fresh_helper, mut fresh_helper_rx) = socket();
    world.join("helper-fresh", fresh_helper.tx.clone(), fresh_helper.frame.clone(),
        fresh_helper.input.clone(), Some(Team::Blue), 10);
    world.spawn("helper-fresh", "sierra").unwrap();
    place(&mut world, "helper-fresh", 12.0, 2.0, -90.0);
    assert_eq!(ready(&mut world, "helper-fresh", &mut fresh_helper_rx, 1,
        &["u4-east"])["ok"], true);
    let mut returned_after_expiry = world
        .regional_versioned_collision_snapshot_from_readiness(
            "u4-active-recovery-pair-v1".into(), "u4-collision-v1".into(),
            "u4-navigation-v1".into()).unwrap();
    returned_after_expiry.collision_index_digest = grown_index.release_digest();
    assert_eq!(returned_after_expiry.readers.iter().map(|reader|
        reader.id.as_str()).collect::<Vec<_>>(), vec!["helper-fresh", "target"]);
    pending.prepare_versioned(returned_after_expiry.clone(), &grown_index,
        &grown_layout, &residency, &mut bodies, &mut colliders, &mut islands,
        &mut joints, &mut multibody).unwrap();
    let reloaded = pending.commit_versioned(&returned_after_expiry,
        &mut residency, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!(reloaded.added, helper_only_indices,
        "return after final expiry reloads only the released east-sector sources");
    assert!(reloaded.removed.is_empty());
    assert_eq!((reloaded.final_bodies, reloaded.final_colliders), (6, 6));
    let reloaded_east = residency.handle(4).expect("east road reloads on return");
    assert_ne!(reloaded_east, east_support,
        "a fully released road receives a fresh native handle when it returns");
    assert_eq!((residency.handle(1), residency.handle(6)),
        (Some(west_support), Some(bridge_support)),
        "the returning reader must not reallocate retained shared support");
    assert_eq!((residency.references(1), residency.references(4),
        residency.references(6)), (1, 1, 2));
    assert!(target_indices.iter().all(|&index|
        residency.handle(index).is_some()),
        "return preserves every object in the connected target's reader union");
    assert!(world.physics.bodies[target_body].linvel().x > 17.0,
        "reloading the released east sector cannot stop the connected target");

    // Transfer the shared boundary support to the returned east reader when
    // the original west reader leaves. The east road was reallocated above,
    // but the bridge and every object shared by both readers must stay live.
    let fresh_reader = returned_after_expiry.readers.iter().find(|reader|
        reader.id == "helper-fresh").unwrap();
    let fresh_ids: std::collections::HashSet<_> = fresh_reader.object_ids.iter()
        .map(String::as_str).collect();
    let mut fresh_indices: Vec<_> = fresh_reader.object_ids.iter().map(|id|
        grown_layout.objects.iter().position(|object| object.id == *id).unwrap())
        .collect();
    fresh_indices.sort_unstable();
    assert_eq!(fresh_indices, vec![3, 4, 6],
        "the east reader retains east land, road and the shared bridge");
    let mut target_only_after_return: Vec<_> = target_reader.object_ids.iter()
        .filter(|id| !fresh_ids.contains(id.as_str()))
        .map(|id| grown_layout.objects.iter().position(|object|
            object.id == *id).unwrap()).collect();
    target_only_after_return.sort_unstable();
    assert_eq!(target_only_after_return, vec![0, 1, 7],
        "the west reader exclusively owns west land, road and protected plot");

    let fresh_body = world.physics.vehicles["helper-fresh"].body;
    world.physics.bodies[fresh_body].set_linvel(vector![-15.0, 0.0, 0.0], true);
    world.leave("target");
    let mut fresh_only = world.regional_versioned_collision_snapshot_from_readiness(
        "u4-active-recovery-pair-v1".into(), "u4-collision-v1".into(),
        "u4-navigation-v1".into()).unwrap();
    fresh_only.collision_index_digest = grown_index.release_digest();
    assert_eq!(fresh_only.readers.iter().map(|reader| reader.id.as_str())
        .collect::<Vec<_>>(), vec!["helper-fresh"]);
    pending.prepare_versioned(fresh_only.clone(), &grown_index, &grown_layout,
        &residency, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let transferred = pending.commit_versioned(&fresh_only, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody,
        &mut queries).unwrap();
    assert_eq!(transferred.removed, target_only_after_return);
    assert!(transferred.added.is_empty());
    assert_eq!((transferred.final_bodies, transferred.final_colliders),
        (fresh_indices.len(), fresh_indices.len()));
    assert_eq!((residency.handle(1), residency.handle(4), residency.handle(6)),
        (None, Some(reloaded_east), Some(bridge_support)),
        "west release cannot reallocate the returned east road or shared bridge");
    assert_eq!((residency.references(4), residency.references(6)), (1, 1));
    assert!(fresh_indices.iter().all(|&index| residency.handle(index).is_some()),
        "the remaining east reader retains its complete collision union");
    assert!(bodies.get(west_support).is_none(),
        "the departed west reader releases its exclusive road allocation");
    assert!(world.physics.bodies[fresh_body].linvel().x < -14.0,
        "ownership transfer cannot stop the remaining east actor");

    // Complete the round trip with a new west reader after the original west
    // actor has fully left. Only the released west objects may allocate again;
    // the east road and shared bridge remain owned by the moving east reader.
    let (returning_target, mut returning_target_rx) = socket();
    join(&mut world, "target-return", &returning_target, Team::Red);
    place(&mut world, "target-return", -6.0, -2.0, 90.0);
    assert_eq!(ready(&mut world, "target-return", &mut returning_target_rx, 1,
        &["u4-west"])["ok"], true);
    let returning_target_body = world.physics.vehicles["target-return"].body;
    world.physics.bodies[returning_target_body]
        .set_linvel(vector![16.0, 0.0, 0.0], true);
    let mut west_returned = world
        .regional_versioned_collision_snapshot_from_readiness(
            "u4-active-recovery-pair-v1".into(), "u4-collision-v1".into(),
            "u4-navigation-v1".into()).unwrap();
    west_returned.collision_index_digest = grown_index.release_digest();
    assert_eq!(west_returned.readers.iter().map(|reader| reader.id.as_str())
        .collect::<Vec<_>>(), vec!["helper-fresh", "target-return"]);
    pending.prepare_versioned(west_returned.clone(), &grown_index, &grown_layout,
        &residency, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let west_reloaded = pending.commit_versioned(&west_returned,
        &mut residency, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!(west_reloaded.added, target_only_after_return,
        "the west return allocates only the sources released by final leave");
    assert!(west_reloaded.removed.is_empty());
    assert_eq!((west_reloaded.final_bodies, west_reloaded.final_colliders),
        (6, 6));
    let reloaded_west = residency.handle(1).expect("west road reloads on return");
    assert_ne!(reloaded_west, west_support,
        "a fully released west road receives a fresh native handle");
    assert_eq!((residency.handle(4), residency.handle(6)),
        (Some(reloaded_east), Some(bridge_support)),
        "west return cannot reallocate east road or shared bridge support");
    assert_eq!((residency.references(1), residency.references(4),
        residency.references(6)), (1, 1, 2));
    assert!(fresh_indices.iter().all(|&index| residency.handle(index).is_some()));
    assert!(world.physics.bodies[fresh_body].linvel().x < -14.0);
    assert!(world.physics.bodies[returning_target_body].linvel().x > 15.0,
        "both authoritative actors remain moving after the west return");

    // Complete the reciprocal ownership cycle. The east reader now leaves
    // after the west reader has returned, so only east-exclusive sources may
    // release. The west road uses its freshly allocated handle while the
    // shared bridge keeps the identity it held for the entire round trip.
    world.leave("helper-fresh");
    let mut west_only_again = world
        .regional_versioned_collision_snapshot_from_readiness(
            "u4-active-recovery-pair-v1".into(), "u4-collision-v1".into(),
            "u4-navigation-v1".into()).unwrap();
    west_only_again.collision_index_digest = grown_index.release_digest();
    assert_eq!(west_only_again.readers.iter().map(|reader| reader.id.as_str())
        .collect::<Vec<_>>(), vec!["target-return"]);
    pending.prepare_versioned(west_only_again.clone(), &grown_index,
        &grown_layout, &residency, &mut bodies, &mut colliders, &mut islands,
        &mut joints, &mut multibody).unwrap();
    let reciprocal = pending.commit_versioned(&west_only_again,
        &mut residency, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!(reciprocal.removed, helper_only_indices,
        "reciprocal transfer releases only the departed east reader's sources");
    assert!(reciprocal.added.is_empty());
    assert_eq!((reciprocal.final_bodies, reciprocal.final_colliders),
        (target_indices.len(), target_indices.len()));
    assert_eq!((residency.handle(1), residency.handle(4), residency.handle(6)),
        (Some(reloaded_west), None, Some(bridge_support)),
        "reciprocal transfer retains the returned west road and original bridge");
    assert_eq!((residency.references(1), residency.references(6)), (1, 1));
    assert!(target_indices.iter().all(|&index| residency.handle(index).is_some()),
        "the remaining west reader retains its complete collision union");
    assert!(bodies.get(reloaded_east).is_none(),
        "the departed east reader releases its reloaded road allocation");
    assert!(world.physics.bodies[returning_target_body].linvel().x > 15.0,
        "reciprocal transfer cannot stop the remaining west actor");
}

#[test]
fn regional_readiness_moving_vehicle_reconnect_holds_native_support_until_final_leave() {
    let mut world = world();
    let (driver, mut driver_rx) = socket();
    let (peer, mut peer_rx) = socket();
    join(&mut world, "driver", &driver, Team::Red);
    join(&mut world, "peer", &peer, Team::Blue);
    place(&mut world, "driver", -3.2, -2.0, 90.0);
    place(&mut world, "peer", 8.0, 2.0, -90.0);
    assert_eq!(ready(&mut world, "driver", &mut driver_rx, 1, &["u4-west"])["ok"], true);
    assert_eq!(ready(&mut world, "peer", &mut peer_rx, 1, &["u4-east"])["ok"], true);
    let actor = world.physics.vehicles["driver"].body;
    world.physics.bodies[actor].set_linvel(vector![72.0, 0.0, 0.0], true);

    let mut residency = AuthoredObjectResidency::default();
    let mut pending = RegionalCollisionPending::default();
    let mut bodies = RigidBodySet::new();
    let mut colliders = ColliderSet::new();
    let mut islands = IslandManager::new();
    let mut joints = ImpulseJointSet::new();
    let mut multibody = MultibodyJointSet::new();
    let mut queries = QueryPipeline::new();

    pending.prepare(&world, &residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap();
    let admitted = pending.commit(&world, &mut residency, &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody,
        &mut queries).unwrap();
    assert_eq!((admitted.final_bodies, admitted.final_colliders), (6, 6));
    let east_support = residency.handle(4).expect("east road is prewarmed by the moving actor");
    let shared_bridge = residency.handle(6).expect("shared bridge is admitted");
    assert_eq!(residency.references(6), 2);

    world.detach("driver");
    assert_eq!(world.physics.vehicles["driver"].body, actor);
    assert!(world.physics.bodies[actor].linvel().x > 70.0,
        "detaching the socket must not replace or stop the authoritative moving body");
    let detached = world.regional_collision_lifecycle_readers().unwrap();
    let detached_driver = detached.iter().find(|reader| reader.id == "driver").unwrap();
    assert!(detached_driver.sector_ids.is_empty()
        && detached_driver.actor_sweep.is_some(),
        "the disconnected lease is retained from native actor bounds, not presentation sectors");
    pending.prepare(&world, &residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap();
    assert_eq!((bodies.len(), colliders.len()), (6, 6),
        "a pending disconnect transition cannot remove committed support");

    let (replacement, _replacement_rx) = socket();
    world.join("driver-return", replacement.tx.clone(), replacement.frame.clone(),
        replacement.input.clone(), Some(Team::Red), 10);
    assert!(world.resume("driver", "driver-return", &replacement));
    world.spawn("driver-return", "brz").unwrap();
    assert_eq!(world.physics.vehicles["driver-return"].body, actor,
        "resume preserves the authoritative moving rigid body handle");
    assert!(world.physics.bodies[actor].linvel().x > 70.0,
        "resume preserves the server-owned motion used for projected coverage");
    assert!(pending.abort_if_stale(&world, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap(),
        "the replacement connection invalidates the detached epoch receipt");
    assert_eq!((bodies.len(), colliders.len()), (6, 6),
        "aborting a pending removal leaves the admitted collision union intact");
    assert_eq!((residency.handle(4), residency.handle(6)),
        (Some(east_support), Some(shared_bridge)));

    pending.prepare(&world, &residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap();
    let resumed = pending.commit(&world, &mut residency, &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody,
        &mut queries).unwrap();
    assert_eq!((resumed.removed, resumed.final_bodies, resumed.final_colliders),
        (vec![], 6, 6),
        "reconnect cannot evict the protected plot while the moving actor's projected bounds still intersect it");
    assert_eq!((residency.handle(4), residency.handle(6)),
        (Some(east_support), Some(shared_bridge)),
        "reconnect retains stable east-road and shared-bridge native handles");

    world.detach("driver-return");
    pending.prepare(&world, &residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap();
    let leased = pending.commit(&world, &mut residency, &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody,
        &mut queries).unwrap();
    assert_eq!((leased.added, leased.removed, leased.final_bodies,
        leased.final_colliders), (vec![], vec![7], 5, 5),
        "detach drops the presentation-only protected plot while retaining moving actor support");
    assert_eq!(residency.handle(4), Some(east_support),
        "a transient final-socket loss retains the leased moving actor's projected support");

    world.leave("driver-return");
    pending.prepare(&world, &residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap();
    let final_driver_leave = pending.commit(&world, &mut residency, &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody,
        &mut queries).unwrap();
    assert_eq!((final_driver_leave.removed, final_driver_leave.final_bodies,
        final_driver_leave.final_colliders), (vec![0, 1], 3, 3));
    assert_eq!((residency.handle(4), residency.handle(6), residency.references(6)),
        (Some(east_support), Some(shared_bridge), 1),
        "the peer keeps east support and the shared bridge after the moving actor finally leaves");

    world.leave("peer");
    pending.prepare(&world, &residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap();
    let empty = pending.commit(&world, &mut residency, &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody,
        &mut queries).unwrap();
    assert_eq!((empty.removed, empty.final_bodies, empty.final_colliders),
        (vec![3, 4, 6], 0, 0));
    assert!(residency.handle(4).is_none() && residency.handle(6).is_none(),
        "native support is released only after the final authoritative reader leaves");
}

#[test]
fn regional_readiness_prewarms_and_commits_an_opt_in_native_union() {
    let mut world = world();
    let (driver, mut driver_rx) = socket();
    let (peer, mut peer_rx) = socket();
    join(&mut world, "driver", &driver, Team::Red);
    join(&mut world, "peer", &peer, Team::Blue);
    place(&mut world, "driver", -8.0, -2.0, 90.0);
    place(&mut world, "peer", 8.0, 2.0, -90.0);
    assert_eq!(ready(&mut world, "driver", &mut driver_rx, 1, &["u4-west"])["ok"], true);
    assert_eq!(ready(&mut world, "peer", &mut peer_rx, 1, &["u4-east"])["ok"], true);

    let installed_counts = (world.physics.bodies.len(), world.physics.colliders.len());
    let mut residency = AuthoredObjectResidency::default();
    let mut bodies = RigidBodySet::new();
    let mut colliders = ColliderSet::new();
    let mut islands = IslandManager::new();
    let mut joints = ImpulseJointSet::new();
    let mut multibody = MultibodyJointSet::new();
    let mut queries = QueryPipeline::new();

    let delayed = world.prepare_regional_collision_lifecycle(&residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap();
    assert_eq!((bodies.len(), colliders.len()), (6, 6),
        "two separated readers prewarm one deduplicated native union");
    assert_eq!(installed_counts, (world.physics.bodies.len(), world.physics.colliders.len()),
        "opt-in prewarm cannot mutate the complete installed collision world");
    delayed.abort(&mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody);
    assert_eq!((bodies.len(), colliders.len()), (0, 0),
        "a late or failed delivery can abort without admitting partial support");

    let stale = world.prepare_regional_collision_lifecycle(&residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap();
    assert_eq!(ready(&mut world, "driver", &mut driver_rx, 2, &["u4-west"])["ok"], true,
        "a newer accepted receipt supersedes the pending native preparation");
    let error = world.commit_regional_collision_lifecycle(&mut residency, stale,
        &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody,
        &mut queries).unwrap_err().to_string();
    assert!(error.contains("stale readiness receipt"), "unexpected error: {error}");
    assert_eq!((bodies.len(), colliders.len()), (0, 0),
        "a superseded receipt rolls back every prewarmed body before admission");

    let prepared = world.prepare_regional_collision_lifecycle(&residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap();
    let rejected = ready(&mut world, "driver", &mut driver_rx, 3, &["u4-east"]);
    assert_eq!(rejected["ok"], false);
    assert_eq!(rejected["accepted_seq"], 2,
        "a rejected presentation receipt does not supersede the native preparation");
    let joined = world.commit_regional_collision_lifecycle(&mut residency, prepared,
        &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody,
        &mut queries).unwrap();
    assert_eq!((joined.added.len(), joined.removed.len(), joined.retained.len(),
        joined.final_bodies, joined.final_colliders), (6, 0, 0, 6, 6));
    assert_eq!(residency.references(6), 2,
        "the shared upper bridge remains one body with two authoritative readers");
    let ray = Ray::new(point![-48.0, 20.0, 0.0], -Vector::y());
    let (support, _) = queries.cast_ray(&bodies, &colliders, &ray, 40.0, true,
        QueryFilter::only_fixed()).expect("committed west road is queryable");
    let support_body = colliders[support].parent().expect("road collider has a body");
    assert_eq!(bodies[support_body].user_data, 2,
        "query synchronization exposes the original west-road source identity");

    world.leave("peer");
    let prepared = world.prepare_regional_collision_lifecycle(&residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap();
    assert_eq!((bodies.len(), colliders.len()), (6, 6),
        "old east support stays admitted until the reduced union commits");
    let separated = world.commit_regional_collision_lifecycle(&mut residency, prepared,
        &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody,
        &mut queries).unwrap();
    assert_eq!((separated.added, separated.removed, separated.retained,
        separated.final_bodies, separated.final_colliders),
        (vec![], vec![3, 4], vec![0, 1, 6, 7], 4, 4));
    assert_eq!(residency.references(6), 1,
        "one remaining reader retains shared bridge support");

    let (peer, mut peer_rx) = socket();
    join(&mut world, "peer", &peer, Team::Blue);
    place(&mut world, "peer", 8.0, 2.0, -90.0);
    assert_eq!(ready(&mut world, "peer", &mut peer_rx, 1, &["u4-east"])["ok"], true);
    let prepared = world.prepare_regional_collision_lifecycle(&residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap();
    assert_eq!((bodies.len(), colliders.len()), (6, 6),
        "return prewarms east support before any west or bridge eviction");
    let returned = world.commit_regional_collision_lifecycle(&mut residency, prepared,
        &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody,
        &mut queries).unwrap();
    assert_eq!((returned.added, returned.removed, returned.retained,
        returned.final_bodies, returned.final_colliders),
        (vec![3, 4], vec![], vec![0, 1, 6, 7], 6, 6));
    assert_eq!(residency.references(6), 2);
    assert_eq!(installed_counts, (world.physics.bodies.len(), world.physics.colliders.len()),
        "the complete installed collision world remains the production authority");
}

#[test]
fn regional_lost_receipt_reconnect_preserves_two_socket_native_handles() {
    let mut world = world();
    let (driver, mut driver_rx) = socket();
    let (peer, mut peer_rx) = socket();
    join(&mut world, "driver", &driver, Team::Red);
    join(&mut world, "peer", &peer, Team::Blue);
    place(&mut world, "driver", -8.0, -2.0, 90.0);
    place(&mut world, "peer", -8.0, 2.0, 90.0);
    assert_eq!(ready(&mut world, "driver", &mut driver_rx, 1,
        &["u4-west"])["ok"], true);
    assert_eq!(ready(&mut world, "peer", &mut peer_rx, 1,
        &["u4-west"])["ok"], true);

    let installed_counts = (world.physics.bodies.len(), world.physics.colliders.len());
    let mut residency = AuthoredObjectResidency::default();
    let mut bodies = RigidBodySet::new();
    let mut colliders = ColliderSet::new();
    let mut islands = IslandManager::new();
    let mut joints = ImpulseJointSet::new();
    let mut multibody = MultibodyJointSet::new();
    let mut queries = QueryPipeline::new();

    let prepared = world.prepare_regional_collision_lifecycle(&residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let admitted = world.commit_regional_collision_lifecycle(&mut residency,
        prepared, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((admitted.added, admitted.final_bodies,
        admitted.final_colliders), (vec![0, 1, 6, 7], 4, 4));
    let west_support = residency.handle(1).expect("west road is admitted");
    let bridge_support = residency.handle(6).expect("shared bridge is admitted");
    assert_eq!((residency.references(1), residency.references(6)), (2, 2),
        "two native sockets independently own west road and bridge support");

    // The server accepts the driver's east publication and sends its receipt,
    // but the client socket loses that receipt before applying it. The peer's
    // accepted west lease must retain the old road while east is prewarmed.
    place(&mut world, "driver", 8.0, -2.0, -90.0);
    while driver_rx.try_recv().is_ok() {}
    let lost_request = request(&world, "driver", 2, &["u4-east"]);
    world.regional_ready("driver", &lost_request, true);
    let lost_receipt: Value = serde_json::from_str(
        &driver_rx.try_recv().expect("the server emits the lost receipt")).unwrap();
    assert_eq!((lost_receipt["type"].as_str(), lost_receipt["ok"].as_bool(),
        lost_receipt["accepted_seq"].as_u64()),
        (Some("regional_receipt"), Some(true), Some(2)));
    assert!(driver_rx.try_recv().is_err());
    drop(lost_receipt);

    let prepared = world.prepare_regional_collision_lifecycle(&residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let transferred = world.commit_regional_collision_lifecycle(&mut residency,
        prepared, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((transferred.added, transferred.removed, transferred.retained,
        transferred.final_bodies, transferred.final_colliders),
        (vec![3, 4], vec![], vec![0, 1, 6, 7], 6, 6));
    let east_support = residency.handle(4).expect("east road is admitted");
    assert_eq!((residency.handle(1), residency.handle(6)),
        (Some(west_support), Some(bridge_support)));
    assert_eq!((residency.references(1), residency.references(4),
        residency.references(6)), (1, 1, 2),
        "the peer retains west while the unacknowledged client state owns east");

    // Replace only the lost driver's transport. Resume keeps its vehicle and
    // authoritative east lease; the new epoch republishes readiness before a
    // native lifecycle commit, so no admitted support is reallocated.
    let driver_body = world.physics.vehicles["driver"].body;
    world.detach("driver");
    let (replacement, mut replacement_rx) = socket();
    world.join("driver-return", replacement.tx.clone(), replacement.frame.clone(),
        replacement.input.clone(), Some(Team::Red), 10);
    assert!(world.resume("driver", "driver-return", &replacement));
    world.spawn("driver-return", "brz").unwrap();
    assert_eq!(world.physics.vehicles["driver-return"].body, driver_body);
    assert_eq!(ready(&mut world, "driver-return", &mut replacement_rx, 1,
        &["u4-east"])["ok"], true);

    let prepared = world.prepare_regional_collision_lifecycle(&residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let reconnected = world.commit_regional_collision_lifecycle(&mut residency,
        prepared, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert!(reconnected.added.is_empty() && reconnected.removed.is_empty());
    assert_eq!((reconnected.final_bodies, reconnected.final_colliders), (6, 6));
    assert_eq!((residency.handle(1), residency.handle(4), residency.handle(6)),
        (Some(west_support), Some(east_support), Some(bridge_support)),
        "transport replacement cannot reallocate retained native support");
    assert_eq!((residency.references(1), residency.references(4),
        residency.references(6)), (1, 1, 2));

    world.leave("driver-return");
    let prepared = world.prepare_regional_collision_lifecycle(&residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let peer_only = world.commit_regional_collision_lifecycle(&mut residency,
        prepared, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((peer_only.removed, peer_only.retained, peer_only.final_bodies,
        peer_only.final_colliders),
        (vec![3, 4], vec![0, 1, 6, 7], 4, 4));
    assert_eq!((residency.handle(1), residency.handle(6),
        residency.references(1), residency.references(6)),
        (Some(west_support), Some(bridge_support), 1, 1));

    world.leave("peer");
    let prepared = world.prepare_regional_collision_lifecycle(&residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let empty = world.commit_regional_collision_lifecycle(&mut residency,
        prepared, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((empty.removed, empty.final_bodies, empty.final_colliders),
        (vec![0, 1, 6, 7], 0, 0));
    assert_eq!(installed_counts,
        (world.physics.bodies.len(), world.physics.colliders.len()),
        "the opt-in two-socket lifecycle never mutates installed collision");
}

#[test]
fn regional_late_replacement_receipt_preserves_peer_native_handles() {
    let mut world = world();
    let (driver, mut driver_rx) = socket();
    let (peer, mut peer_rx) = socket();
    join(&mut world, "driver", &driver, Team::Red);
    join(&mut world, "peer", &peer, Team::Blue);
    place(&mut world, "driver", -8.0, -2.0, 90.0);
    place(&mut world, "peer", -8.0, 2.0, 90.0);
    assert_eq!(ready(&mut world, "driver", &mut driver_rx, 1,
        &["u4-west"])["ok"], true);
    assert_eq!(ready(&mut world, "peer", &mut peer_rx, 1,
        &["u4-west"])["ok"], true);

    let installed_counts = (world.physics.bodies.len(), world.physics.colliders.len());
    let mut residency = AuthoredObjectResidency::default();
    let mut pending = RegionalCollisionPending::default();
    let mut bodies = RigidBodySet::new();
    let mut colliders = ColliderSet::new();
    let mut islands = IslandManager::new();
    let mut joints = ImpulseJointSet::new();
    let mut multibody = MultibodyJointSet::new();
    let mut queries = QueryPipeline::new();

    pending.prepare(&world, &residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap();
    let admitted = pending.commit(&world, &mut residency, &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody,
        &mut queries).unwrap();
    assert_eq!((admitted.added, admitted.final_bodies, admitted.final_colliders),
        (vec![0, 1, 6, 7], 4, 4));
    let west_support = residency.handle(1).expect("west road is admitted");
    let bridge_support = residency.handle(6).expect("shared bridge is admitted");
    assert_eq!((residency.references(1), residency.references(6)), (2, 2));

    // The moving driver reaches east before its replacement connection can
    // publish the new sector receipt. The actor sweep prewarms east while the
    // peer's accepted west receipt pins the original road and bridge handles.
    place(&mut world, "driver", 8.0, -2.0, -90.0);
    let driver_body = world.physics.vehicles["driver"].body;
    world.detach("driver");
    let (replacement, mut replacement_rx) = socket();
    world.join("driver-return", replacement.tx.clone(), replacement.frame.clone(),
        replacement.input.clone(), Some(Team::Red), 10);
    assert!(world.resume("driver", "driver-return", &replacement));
    world.spawn("driver-return", "brz").unwrap();
    assert_eq!(world.physics.vehicles["driver-return"].body, driver_body);

    pending.prepare(&world, &residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap();
    assert!(pending.is_pending());
    assert_eq!((bodies.len(), colliders.len()), (6, 6),
        "late replacement receipt prewarms east without evicting accepted west");
    assert_eq!((residency.handle(1), residency.handle(6)),
        (Some(west_support), Some(bridge_support)));
    assert_eq!((residency.references(1), residency.references(6)), (2, 2),
        "uncommitted preparation cannot change accepted reader ownership");

    // The delayed receipt changes the readiness scope. Abort only the
    // uncommitted east allocation, preserving every authoritative west handle.
    assert_eq!(ready(&mut world, "driver-return", &mut replacement_rx, 1,
        &["u4-east"])["ok"], true);
    assert!(pending.abort_if_stale(&world, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap());
    assert_eq!((bodies.len(), colliders.len()), (4, 4));
    assert_eq!((residency.handle(1), residency.handle(6)),
        (Some(west_support), Some(bridge_support)));
    assert_eq!((residency.references(1), residency.references(6)), (2, 2));

    pending.prepare(&world, &residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap();
    let published = pending.commit(&world, &mut residency, &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody,
        &mut queries).unwrap();
    assert_eq!((published.added, published.removed, published.retained,
        published.final_bodies, published.final_colliders),
        (vec![3, 4], vec![], vec![0, 1, 6, 7], 6, 6));
    let east_support = residency.handle(4).expect("east road is admitted");
    assert_eq!((residency.handle(1), residency.handle(6)),
        (Some(west_support), Some(bridge_support)));
    assert_eq!((residency.references(1), residency.references(4),
        residency.references(6)), (1, 1, 2),
        "exact publication transfers only the returning driver's lease");

    world.leave("driver-return");
    pending.prepare(&world, &residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap();
    let peer_only = pending.commit(&world, &mut residency, &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody,
        &mut queries).unwrap();
    assert_eq!((peer_only.removed, peer_only.final_bodies,
        peer_only.final_colliders), (vec![3, 4], 4, 4));
    assert_eq!((residency.handle(1), residency.handle(6),
        residency.references(1), residency.references(6)),
        (Some(west_support), Some(bridge_support), 1, 1));
    assert!(residency.handle(4).is_none());

    world.leave("peer");
    pending.prepare(&world, &residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap();
    let empty = pending.commit(&world, &mut residency, &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody,
        &mut queries).unwrap();
    assert_eq!((empty.removed, empty.final_bodies, empty.final_colliders),
        (vec![0, 1, 6, 7], 0, 0));
    assert_eq!(installed_counts,
        (world.physics.bodies.len(), world.physics.colliders.len()),
        "the opt-in late-load lifecycle never mutates installed collision");
}

#[test]
fn regional_versioned_snapshot_inherits_the_readiness_release_before_prewarm() {
    let runtime = world();
    let scope = runtime.regional.scope.as_ref().unwrap();
    let layout = runtime.physics.active_map_definition().unwrap()
        .authored_layout.as_ref().unwrap();
    let indexed_handles: Vec<_> = runtime.physics.bodies.iter()
        .filter_map(|(handle, body)| (body.is_fixed() && body.user_data > 0
            && body.user_data <= layout.objects.len() as u128).then_some(handle))
        .collect();
    let index = AuthoredCollisionIndex::capture(layout, &indexed_handles,
        &runtime.physics.bodies, &runtime.physics.colliders).unwrap();
    let readers = vec![
        VersionedCollisionReader {
            id: "west-driver".into(), epoch: "west-1".into(), seq: 1,
            object_ids: ["u4-road-west", "u4-bridge-deck"]
                .map(String::from).to_vec(),
        },
        VersionedCollisionReader {
            id: "east-driver".into(), epoch: "east-1".into(), seq: 1,
            object_ids: ["u4-road-east", "u4-bridge-deck"]
                .map(String::from).to_vec(),
        },
    ];
    let snapshot = runtime.regional_versioned_collision_snapshot(
        "u4-readiness-release-v1".into(),
        "u4-collision-v1".into(),
        "u4-navigation-v1".into(),
        readers,
    ).unwrap();
    assert_eq!(snapshot.world_revision, scope.revision);
    assert_eq!(snapshot.collision_index_digest, index.release_digest());
    assert_eq!(scope.collision_index_digest, snapshot.collision_index_digest.iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<Vec<_>>().join(""));

    let mut residency = AuthoredObjectResidency::default();
    let mut pending = RegionalCollisionPending::default();
    let mut bodies = RigidBodySet::new();
    let mut colliders = ColliderSet::new();
    let mut islands = IslandManager::new();
    let mut joints = ImpulseJointSet::new();
    let mut multibody = MultibodyJointSet::new();
    let mut queries = QueryPipeline::new();
    pending.prepare_versioned(snapshot.clone(), &index, layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    assert_eq!((bodies.len(), colliders.len()), (3, 3));
    let committed = pending.commit_versioned(&snapshot, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((committed.final_bodies, committed.final_colliders), (3, 3));
    assert_eq!(residency.references(6), 2,
        "both readiness-bound readers retain one shared bridge body");

    let mut stale = world();
    stale.regional.scope.as_mut().unwrap().collision_index_digest = "0".repeat(64);
    let untouched_bodies = RigidBodySet::new();
    let untouched_colliders = ColliderSet::new();
    let error = stale.regional_versioned_collision_snapshot(
        "u4-stale-release".into(),
        "u4-collision-v1".into(),
        "u4-navigation-v1".into(),
        Vec::new(),
    ).unwrap_err().to_string();
    assert!(error.contains("readiness scope does not match active collision index"),
        "{error}");
    assert_eq!((untouched_bodies.len(), untouched_colliders.len()), (0, 0),
        "a stale wire scope fails before any native allocation");
}

#[test]
fn regional_readiness_bound_replacement_rolls_back_before_reallocating() {
    let mut runtime = world();
    let layout = runtime.physics.active_map_definition().unwrap()
        .authored_layout.as_ref().unwrap().clone();
    let indexed_handles: Vec<_> = runtime.physics.bodies.iter()
        .filter_map(|(handle, body)| (body.is_fixed() && body.user_data > 0
            && body.user_data <= layout.objects.len() as u128).then_some(handle))
        .collect();
    let index = AuthoredCollisionIndex::capture(&layout, &indexed_handles,
        &runtime.physics.bodies, &runtime.physics.colliders).unwrap();
    let reader = |id: &str, epoch: &str, object_ids: &[&str]| VersionedCollisionReader {
        id: id.into(), epoch: epoch.into(), seq: 1,
        object_ids: object_ids.iter().map(|id| (*id).into()).collect(),
    };
    let initial = vec![
        reader("west-driver", "west-1", &["u4-road-west", "u4-bridge-deck"]),
        reader("east-driver", "east-1", &["u4-road-east", "u4-bridge-deck"]),
    ];
    let replacement = vec![
        reader("east-driver", "east-2", &["u4-road-east", "u4-bridge-deck"]),
    ];

    let mut residency = AuthoredObjectResidency::default();
    let mut pending = RegionalCollisionPending::default();
    let mut bodies = RigidBodySet::new();
    let mut colliders = ColliderSet::new();
    let mut islands = IslandManager::new();
    let mut joints = ImpulseJointSet::new();
    let mut multibody = MultibodyJointSet::new();
    let mut queries = QueryPipeline::new();
    let initial_snapshot = pending.prepare_versioned_from_readiness(&runtime,
        "u4-late-release-v1".into(), "u4-collision-v1".into(),
        "u4-navigation-v1".into(), initial, &index, &layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    assert_eq!((bodies.len(), colliders.len()), (3, 3));
    assert_eq!(initial_snapshot.collision_index_digest, index.release_digest());
    let late_handles: Vec<_> = bodies.iter().map(|(handle, _)| handle).collect();
    bodies.propagate_modified_body_positions_to_colliders(&mut colliders);
    queries.update(&colliders);
    let east_ray = Ray::new(point![72.0, 20.0, 0.0], -Vector::y());
    let east_support = |queries: &QueryPipeline, bodies: &RigidBodySet,
                        colliders: &ColliderSet| {
        let (hit, distance) = queries.cast_ray(bodies, colliders, &east_ray,
            40.0, true, QueryFilter::only_fixed())
            .expect("readiness replacement needs east-road support");
        let support = colliders[hit].parent().unwrap();
        assert_eq!(bodies[support].user_data, 5,
            "east support keeps original source index 4 attribution");
        (support, 20.0 - distance)
    };
    let (late_east_support, east_y) = east_support(&queries, &bodies, &colliders);
    let actor = bodies.insert(RigidBodyBuilder::dynamic()
        .translation(vector![east_ray.origin.x, east_y + 0.28, east_ray.origin.z])
        .linvel(vector![1.0, 0.0, 0.0]).ccd_enabled(true)
        .user_data(u128::MAX).build());
    let actor_collider = colliders.insert_with_parent(ColliderBuilder::ball(0.25)
        .friction(0.0).restitution(0.0).build(), actor, &mut bodies);
    let actor_start = *bodies[actor].translation();

    let accepted_digest = runtime.regional.scope.as_ref().unwrap()
        .collision_index_digest.clone();
    runtime.regional.scope.as_mut().unwrap().collision_index_digest = "0".repeat(64);
    let error = pending.prepare_versioned_from_readiness(&runtime,
        "u4-stale-replacement".into(), "u4-collision-v1".into(),
        "u4-navigation-v1".into(), replacement.clone(), &index, &layout,
        &residency, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap_err().to_string();
    assert!(error.contains("readiness scope does not match active collision index"),
        "{error}");
    assert!(pending.is_pending());
    assert_eq!((bodies.len(), colliders.len()), (4, 4),
        "a rejected wire replacement keeps the unresolved prewarm intact");
    assert!(late_handles.iter().all(|handle| bodies.get(*handle).is_some()));
    assert_eq!(bodies[actor].user_data, u128::MAX);
    assert_eq!(east_support(&queries, &bodies, &colliders).0, late_east_support,
        "a stale epoch preserves the exact supporting road handle");

    runtime.regional.scope.as_mut().unwrap().collision_index_digest = accepted_digest;
    let replacement_snapshot = pending.prepare_versioned_from_readiness(&runtime,
        "u4-late-release-v1".into(), "u4-collision-v1".into(),
        "u4-navigation-v1".into(), replacement, &index, &layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    assert_eq!((bodies.len(), colliders.len()), (3, 3));
    assert!(late_handles.iter().all(|handle| bodies.get(*handle).is_none()),
        "the accepted epoch replacement invalidates every old prewarm handle");
    let mut sources: Vec<_> = bodies.iter().filter_map(|(_, body)|
        body.is_fixed().then_some(body.user_data)).collect();
    sources.sort_unstable();
    assert_eq!(sources, [5, 7], "replacement allocates east road 4 and bridge 6 only");
    bodies.propagate_modified_body_positions_to_colliders(&mut colliders);
    queries.update(&colliders);
    let (replacement_east_support, replacement_east_y) =
        east_support(&queries, &bodies, &colliders);
    assert_ne!(replacement_east_support, late_east_support,
        "accepted replacement uses its newly admitted east-road handle");
    assert!((replacement_east_y - east_y).abs() < 0.0001);
    assert_eq!(bodies[actor].user_data, u128::MAX,
        "readiness replacement preserves the authoritative actor handle");

    let committed = pending.commit_versioned(&replacement_snapshot, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((committed.added, committed.final_bodies, committed.final_colliders),
        (vec![4, 6], 3, 3),
        "the committed road union remains counted with the authoritative actor");
    assert_eq!(residency.references(6), 1);
    assert!(!pending.is_pending());

    let mut pipeline = PhysicsPipeline::new();
    let mut broad_phase = DefaultBroadPhase::new();
    let mut narrow_phase = NarrowPhase::new();
    let mut ccd = CCDSolver::new();
    let parameters = IntegrationParameters { dt: SIMULATION_DT,
        ..IntegrationParameters::default() };
    for _ in 0..60 {
        pipeline.step(&vector![0.0, -9.81, 0.0], &parameters, &mut islands,
            &mut broad_phase, &mut narrow_phase, &mut bodies, &mut colliders,
            &mut joints, &mut multibody, &mut ccd, Some(&mut queries), &mut (), &());
        let position = *bodies[actor].translation();
        let ray = Ray::new(point![position.x, position.y + 1.0, position.z], -Vector::y());
        let (hit, distance) = queries.cast_ray(&bodies, &colliders, &ray, 4.0,
            true, QueryFilter::only_fixed()).expect("resumed actor lost east-road support");
        assert_eq!(colliders[hit].parent(), Some(replacement_east_support));
        assert!((0.9..1.35).contains(&distance),
            "resumed actor left the retained pavement envelope: {distance}");
    }
    assert!(bodies[actor].translation().x - actor_start.x > 0.5,
        "authoritative actor did not resume forward motion");
    assert_eq!(colliders[actor_collider].parent(), Some(actor));

    // A second reader arrives before the moving actor disconnects. Both
    // readers share east-road support, but only the driver needs the bridge.
    macro_rules! commit_readers {
        ($readers:expr) => {{
            let snapshot = pending.prepare_versioned_from_readiness(&runtime,
                "u4-late-release-v1".into(), "u4-collision-v1".into(),
                "u4-navigation-v1".into(), $readers, &index, &layout, &residency,
                &mut bodies, &mut colliders, &mut islands, &mut joints,
                &mut multibody).unwrap();
            pending.commit_versioned(&snapshot, &mut residency, &mut bodies,
                &mut colliders, &mut islands, &mut joints, &mut multibody,
                &mut queries).unwrap()
        }};
    }
    let peer = reader("east-peer", "peer-1", &["u4-road-east"]);
    let driver = |epoch| reader("east-driver", epoch, &["u4-road-east", "u4-bridge-deck"]);
    let paired = commit_readers!(vec![driver("east-2"), peer.clone()]);
    assert!(paired.added.is_empty() && paired.removed.is_empty());
    assert_eq!(residency.references(4), 2);
    let saved_pose = *bodies[actor].position();
    let saved_velocity = *bodies[actor].linvel();
    let saved_spin = *bodies[actor].angvel();
    // Compare the reconnect with 60 uninterrupted ticks from the same state.
    for _ in 0..60 {
        pipeline.step(&vector![0.0, -9.81, 0.0], &parameters, &mut islands,
            &mut broad_phase, &mut narrow_phase, &mut bodies, &mut colliders,
            &mut joints, &mut multibody, &mut ccd, Some(&mut queries), &mut (), &());
    }
    let uninterrupted = *bodies[actor].translation();
    bodies.remove(actor, &mut islands, &mut colliders, &mut joints, &mut multibody, true);
    let peer_only = commit_readers!(vec![peer.clone()]);
    assert_eq!((peer_only.removed, peer_only.final_bodies, peer_only.final_colliders),
        (vec![6], 1, 1));
    assert_eq!(residency.references(4), 1);
    assert_eq!(east_support(&queries, &bodies, &colliders).0, replacement_east_support);

    // A failed return cannot evict the peer's only pavement or allocate the
    // driver's bridge from a different collision release. Movement remains
    // held outside this isolated native world until the matching scope arrives.
    let accepted_digest = runtime.regional.scope.as_ref().unwrap()
        .collision_index_digest.clone();
    runtime.regional.scope.as_mut().unwrap().collision_index_digest = "f".repeat(64);
    let failed_return = pending.prepare_versioned_from_readiness(&runtime,
        "u4-late-release-v1".into(), "u4-collision-v1".into(),
        "u4-navigation-v1".into(), vec![driver("east-3"), peer.clone()],
        &index, &layout, &residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap_err().to_string();
    assert!(failed_return.contains("readiness scope does not match active collision index"),
        "{failed_return}");
    assert!(!pending.is_pending());
    assert_eq!((bodies.len(), colliders.len()), (1, 1));
    assert_eq!(residency.references(4), 1);
    assert_eq!(east_support(&queries, &bodies, &colliders).0, replacement_east_support,
        "a failed return keeps the peer's exact supporting road handle");

    runtime.regional.scope.as_mut().unwrap().collision_index_digest = accepted_digest;
    let returned = commit_readers!(vec![driver("east-3"), peer]);
    assert_eq!((returned.added, returned.retained), (vec![6], vec![4]));
    assert_eq!(residency.references(4), 2);
    let restored = bodies.insert(RigidBodyBuilder::dynamic().position(saved_pose)
        .linvel(saved_velocity).angvel(saved_spin).ccd_enabled(true).user_data(u128::MAX).build());
    colliders.insert_with_parent(ColliderBuilder::ball(0.25).friction(0.0).build(),
        restored, &mut bodies);
    for _ in 0..60 {
        pipeline.step(&vector![0.0, -9.81, 0.0], &parameters, &mut islands,
            &mut broad_phase, &mut narrow_phase, &mut bodies, &mut colliders,
            &mut joints, &mut multibody, &mut ccd, Some(&mut queries), &mut (), &());
        let position = bodies[restored].translation();
        let ray = Ray::new(point![position.x, position.y + 1.0, position.z], -Vector::y());
        let (hit, distance) = queries.cast_ray(&bodies, &colliders, &ray, 4.0,
            true, QueryFilter::only_fixed()).expect("reconnected actor lost support");
        assert_eq!(colliders[hit].parent(), Some(replacement_east_support));
        assert!((0.9..1.35).contains(&distance));
    }
    let resumed = *bodies[restored].translation();
    assert!(uninterrupted.x > saved_pose.translation.vector.x && resumed.x > saved_pose.translation.vector.x);
    assert!((resumed - uninterrupted).norm() < 0.01,
        "reconnected and uninterrupted trajectories diverged: {resumed:?} vs {uninterrupted:?}");
}

#[test]
fn regional_readiness_reports_allocation_backed_u4_union() {
    use std::io::Write;
    let mut world = world();
    let (driver, mut driver_rx) = socket();
    let (peer, mut peer_rx) = socket();
    join(&mut world, "driver", &driver, Team::Red);
    join(&mut world, "peer", &peer, Team::Blue);
    place(&mut world, "driver", -8.0, -2.0, 90.0);
    place(&mut world, "peer", 8.0, 2.0, -90.0);
    assert_eq!(ready(&mut world, "driver", &mut driver_rx, 1, &["u4-west"])["ok"], true);
    assert_eq!(ready(&mut world, "peer", &mut peer_rx, 1, &["u4-east"])["ok"], true);
    world.regional.connect("driver");

    start_allocation_receipt();
    let mut residency = AuthoredObjectResidency::default();
    let mut pending = RegionalCollisionPending::default();
    let mut bodies = RigidBodySet::new();
    let mut colliders = ColliderSet::new();
    let mut islands = IslandManager::new();
    let mut joints = ImpulseJointSet::new();
    let mut multibody = MultibodyJointSet::new();
    let mut queries = QueryPipeline::new();
    pending.prepare(&world, &residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap();
    let committed = pending.commit(&world, &mut residency, &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody,
        &mut queries).unwrap();
    assert_eq!((committed.final_bodies, committed.final_colliders), (5, 5));
    drop(committed);
    let receipt = finish_allocation_receipt();

    let mut source_indices: Vec<_> = bodies.iter()
        .map(|(_, body)| body.user_data as usize - 1).collect();
    source_indices.sort_unstable();
    assert_eq!(source_indices, vec![0, 1, 3, 4, 6]);
    assert_eq!(residency.references(6), 1);
    assert_eq!((bodies.len(), colliders.len()), (5, 5));
    assert!(receipt.allocated_bytes >= receipt.deallocated_bytes,
        "measurement scope released memory allocated before tracking");
    assert!(receipt.live_bytes > 3_048,
        "allocation-backed receipt must extend the verified inline storage floor");
    assert!(receipt.peak_live_bytes >= receipt.live_bytes);
    writeln!(std::io::stderr().lock(), "IW1_U4_ALLOCATIONS {}", serde_json::json!({
        "measurement": "thread-local requested system allocation bytes",
        "allocatedBytes": receipt.allocated_bytes,
        "deallocatedBytes": receipt.deallocated_bytes,
        "liveBytes": receipt.live_bytes,
        "peakLiveBytes": receipt.peak_live_bytes,
        "allocationCalls": receipt.allocation_calls,
        "liveBodies": bodies.len(), "liveColliders": colliders.len(),
        "sourceIndices": source_indices, "bridgeReaders": residency.references(6),
        "includes": ["native set arenas", "shared collision shapes", "query pipeline",
            "residency references"],
        "excludes": ["inline Rust values", "allocator metadata and size-class slack",
            "process and thread baseline", "GPU and client memory"]
    })).unwrap();
}

#[test]
fn regional_readiness_pending_holder_aborts_reconnect_and_replacement() {
    use std::{io::Write, time::Instant};
    let mut world = world();
    let (driver, mut driver_rx) = socket();
    let (peer, mut peer_rx) = socket();
    join(&mut world, "driver", &driver, Team::Red);
    join(&mut world, "peer", &peer, Team::Blue);
    place(&mut world, "driver", -8.0, -2.0, 90.0);
    place(&mut world, "peer", 8.0, 2.0, -90.0);
    assert_eq!(ready(&mut world, "driver", &mut driver_rx, 1, &["u4-west"])["ok"], true);
    assert_eq!(ready(&mut world, "peer", &mut peer_rx, 1, &["u4-east"])["ok"], true);

    let mut residency = AuthoredObjectResidency::default();
    let mut pending = RegionalCollisionPending::default();
    let mut bodies = RigidBodySet::new();
    let mut colliders = ColliderSet::new();
    let mut islands = IslandManager::new();
    let mut joints = ImpulseJointSet::new();
    let mut multibody = MultibodyJointSet::new();
    let mut queries = QueryPipeline::new();

    let start = Instant::now();
    pending.prepare(&world, &residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap();
    let prepare = (start.elapsed().as_nanos(), bodies.len(), colliders.len());
    assert!(pending.is_pending());
    assert_eq!((bodies.len(), colliders.len()), (6, 6),
        "late delivery keeps exactly one complete prepared union");

    let rejected = ready(&mut world, "driver", &mut driver_rx, 2, &["u4-east"]);
    assert_eq!(rejected["ok"], false);
    assert!(!pending.abort_if_stale(&world, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap(),
        "a rejected presentation update cannot cancel valid native preparation");
    assert_eq!((bodies.len(), colliders.len()), (6, 6));

    // `join`, `detach`, and resume all issue a fresh readiness epoch. Model
    // that connection replacement directly without changing the leased body.
    world.regional.connect("driver");
    let start = Instant::now();
    assert!(pending.abort_if_stale(&world, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap(),
        "connection replacement invalidates the old epoch-bound preparation");
    let abort = (start.elapsed().as_nanos(), bodies.len(), colliders.len());
    assert!(!pending.is_pending());
    assert_eq!((bodies.len(), colliders.len()), (0, 0),
        "reconnect rollback removes every uncommitted native allocation");

    let replacement_readers = world.regional_collision_lifecycle_readers().unwrap();
    let replacement_driver = replacement_readers.iter()
        .find(|reader| reader.id == "driver").unwrap();
    assert!(replacement_driver.sector_ids.is_empty()
        && replacement_driver.actor_sweep.is_some(),
        "a replacement connection clears the old sector receipt but retains actor support");
    pending.prepare(&world, &residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap();
    let mut prepared_indices: Vec<_> = bodies.iter()
        .map(|(_, body)| body.user_data as usize - 1).collect();
    prepared_indices.sort_unstable();
    assert_eq!(prepared_indices, vec![0, 1, 3, 4, 6],
        "actor sweeps retain both roads and the shared bridge without the stale protected parcel");
    assert_eq!((bodies.len(), colliders.len()), (5, 5));
    pending.prepare(&world, &residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody).unwrap();
    assert_eq!((bodies.len(), colliders.len()), (5, 5),
        "refresh aborts the prior preparation before allocating its replacement");

    let start = Instant::now();
    let committed = pending.commit(&world, &mut residency, &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody,
        &mut queries).unwrap();
    let commit = (start.elapsed().as_nanos(), bodies.len(), colliders.len());
    assert!(!pending.is_pending());
    assert_eq!((committed.added.len(), committed.removed.len(),
        committed.final_bodies, committed.final_colliders), (5, 0, 5, 5));
    assert_eq!(residency.references(6), 1,
        "the east reader retains the shared bridge after the west sector receipt is cleared");
    let mut pipeline = PhysicsPipeline::new();
    let mut broad_phase = DefaultBroadPhase::new();
    let mut narrow_phase = NarrowPhase::new();
    let mut ccd = CCDSolver::new();
    let gravity = vector![0.0, -9.81, 0.0];
    let parameters = IntegrationParameters {
        dt: SIMULATION_DT,
        ..IntegrationParameters::default()
    };
    let mut tick = || {
        let started = Instant::now();
        pipeline.step(&gravity, &parameters, &mut islands, &mut broad_phase,
            &mut narrow_phase, &mut bodies, &mut colliders, &mut joints,
            &mut multibody, &mut ccd, Some(&mut queries), &mut (), &());
        started.elapsed().as_nanos()
    };
    for _ in 0..8 { tick(); }
    let samples: Vec<_> = (0..64).map(|_| tick()).collect();
    let tick_total: u128 = samples.iter().sum();
    let tick_min = *samples.iter().min().unwrap();
    let tick_max = *samples.iter().max().unwrap();
    drop(tick);
    assert!(tick_total < std::time::Duration::from_secs(5).as_nanos(),
        "steady U4 native steps exceeded the fixture safety ceiling");
    assert_eq!((bodies.len(), colliders.len()), (5, 5),
        "steady native steps preserve the committed residency union");
    // This deterministic floor counts the native set shells and every live
    // body's/collider's inline Rust value. It intentionally excludes arena
    // spare capacity, shared shapes and other transitive heap allocations.
    let inline_body_bytes: usize = bodies.iter()
        .map(|(_, body)| std::mem::size_of_val(body)).sum();
    let inline_collider_bytes: usize = colliders.iter()
        .map(|(_, collider)| std::mem::size_of_val(collider)).sum();
    let set_shell_bytes = std::mem::size_of_val(&bodies)
        + std::mem::size_of_val(&colliders);
    assert!(inline_body_bytes > 0 && inline_collider_bytes > 0
        && set_shell_bytes > 0, "native storage floor must account for each live set");
    // Write one receipt to the runner log even with libtest output capture enabled.
    let phase = |(ns, bodies, colliders): (u128, usize, usize)| serde_json::json!({
        "elapsedNs": u64::try_from(ns).unwrap(), "liveBodies": bodies, "liveColliders": colliders
    });
    writeln!(std::io::stderr().lock(), "IW1_U4_RECONNECT {}", serde_json::json!({
        "prepare": phase(prepare), "abort": phase(abort), "commit": phase(commit),
        "bridgeSourceIndex": 6, "committedBridgeReaders": residency.references(6),
        "steadyTick": {
            "warmupSteps": 8, "sampleSteps": samples.len(),
            "totalNs": u64::try_from(tick_total).unwrap(),
            "meanNs": u64::try_from(tick_total / samples.len() as u128).unwrap(),
            "minNs": u64::try_from(tick_min).unwrap(),
            "maxNs": u64::try_from(tick_max).unwrap(),
            "liveBodies": bodies.len(), "liveColliders": colliders.len()
        },
        "inlineStorageFloor": {
            "setShellBytes": set_shell_bytes,
            "liveBodyBytes": inline_body_bytes,
            "liveColliderBytes": inline_collider_bytes,
            "totalBytes": set_shell_bytes + inline_body_bytes + inline_collider_bytes,
            "excludes": ["arena spare capacity", "shared shapes", "transitive heap allocations"]
        }
    })).unwrap();
}

#[test]
fn regional_south_bay_versioned_holder_keeps_support_across_stale_epochs() {
    use crate::world::block_colliders::BlockColliderFile;

    const COLLISION: &[u8] = include_bytes!(
        "../../assets/blocks/binational_practice_colliders.json");
    let file: BlockColliderFile = serde_json::from_slice(COLLISION).unwrap();
    let layout = file.authored_layout.as_ref().unwrap();
    let release_ids = [
        "bi-i5-0-1",
        "bi-i5-1-0",
        "bi-sr905-west-0",
        "bi-sr905-0",
        "bi-i5-905-ramp-0",
    ];
    let release_indices = [192, 193, 208, 209, 214];
    assert_eq!(release_ids.map(|id| layout.objects.iter()
        .position(|object| object.id == id).unwrap()), release_indices);

    let mut indexed_bodies = RigidBodySet::new();
    let mut indexed_colliders = ColliderSet::new();
    let indexed_handles = layout.spawn_selected(&release_indices,
        &mut indexed_bodies, &mut indexed_colliders, [0.0; 3],
        InteractionGroups::all()).unwrap();
    let index = AuthoredCollisionIndex::capture(layout, &indexed_handles,
        &indexed_bodies, &indexed_colliders).unwrap();

    let snapshot = |west_epoch: Option<&str>, east_epoch: Option<&str>| {
        let mut readers = Vec::new();
        if let Some(epoch) = west_epoch {
            readers.push(VersionedCollisionReader {
                id: "south-bay-west-driver".into(), epoch: epoch.into(), seq: 1,
                object_ids: [release_ids[0], release_ids[1], release_ids[4]]
                    .map(String::from).to_vec(),
            });
        }
        if let Some(epoch) = east_epoch {
            readers.push(VersionedCollisionReader {
                id: "south-bay-east-driver".into(), epoch: epoch.into(), seq: 1,
                object_ids: [release_ids[2], release_ids[3], release_ids[4]]
                    .map(String::from).to_vec(),
            });
        }
        VersionedCollisionSnapshot {
            release_id: "south-bay-i5-sr905-control-v1".into(),
            world_revision: "f786ff72879b2acc134aae3755ae703cfd0e4f34".into(),
            collision_revision:
                "afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9".into(),
            navigation_revision:
                "361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f".into(),
            collision_index_digest: index.release_digest(),
            readers,
        }
    };

    let (mut bodies, mut colliders, mut islands, mut joints, mut multibody) =
        (RigidBodySet::new(), ColliderSet::new(), IslandManager::new(),
            ImpulseJointSet::new(), MultibodyJointSet::new());
    let mut queries = QueryPipeline::new();
    let mut residency = AuthoredObjectResidency::default();
    let mut pending = RegionalCollisionPending::default();

    let joined = snapshot(Some("west-connection-1"), Some("east-connection-1"));
    pending.prepare_versioned(joined.clone(), &index, layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    assert_eq!((bodies.len(), colliders.len()), (5, 5));
    let admitted = pending.commit_versioned(&joined, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((admitted.added, admitted.final_bodies, admitted.final_colliders),
        (release_indices.to_vec(), 5, 5));
    assert_eq!(residency.references(214), 2);
    assert!(release_indices.iter().all(|index| {
        let handle = residency.handle(*index).unwrap();
        bodies[handle].user_data == (*index + 1) as u128
            && !bodies[handle].colliders().is_empty()
    }), "the admitted release keeps all five stable native identities");

    let east_old = snapshot(None, Some("east-connection-1"));
    pending.prepare_versioned(east_old, &index, layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    assert_eq!((bodies.len(), colliders.len(), residency.references(214)), (5, 5, 2),
        "pending removal leaves the complete admitted road support authoritative");
    let east_reconnected = snapshot(None, Some("east-connection-2"));
    assert!(pending.abort_if_versioned_stale(&east_reconnected, &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap());
    assert_eq!((bodies.len(), colliders.len(), residency.references(214)), (5, 5, 2),
        "a replaced connection epoch cannot evict already admitted support");

    pending.prepare_versioned(east_reconnected.clone(), &index, layout,
        &residency, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let east_only = pending.commit_versioned(&east_reconnected, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((east_only.removed, east_only.retained, east_only.final_bodies,
        east_only.final_colliders), (vec![192, 193], vec![208, 209, 214], 3, 3));
    assert_eq!(residency.references(214), 1,
        "the remaining connection retains the shared ramp body");

    let returned = snapshot(Some("west-connection-2"), Some("east-connection-2"));
    // A stale index still recognizes both IDs after two solid roads exchange
    // slots. Reject the layout before prewarming the returning driver's roads.
    let shared_ramp = residency.handle(214).unwrap();
    let mut reordered = layout.clone();
    reordered.objects.swap(192, 193);
    let error = pending.prepare_versioned(returned.clone(), &index, &reordered, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody)
        .unwrap_err().to_string();
    assert!(error.contains("layout slot 192 for bi-i5-0-1"), "{error}");
    assert!(!pending.is_pending());
    assert_eq!((bodies.len(), colliders.len()), (3, 3));
    assert_eq!((residency.handle(214), residency.references(214)), (Some(shared_ramp), 1));
    assert!(residency.handle(192).is_none() && residency.handle(193).is_none());

    // Reject a release-level receipt mismatch before looking up any requested
    // object. The deliberately unknown ID would produce a different error if
    // object resolution ran first, and no returning-road body may be allocated.
    let mut wrong_index_receipt = returned.clone();
    wrong_index_receipt.collision_index_digest[0] ^= 0xff;
    wrong_index_receipt.readers[0].object_ids[0] = "unknown-road-object".into();
    let error = pending.prepare_versioned(wrong_index_receipt, &index, layout,
        &residency, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap_err().to_string();
    assert!(error.contains("does not match captured collision index"), "{error}");
    assert!(!error.contains("Unknown authored collision object ID"), "{error}");
    assert!(!pending.is_pending());
    assert_eq!((bodies.len(), colliders.len()), (3, 3));
    assert_eq!((residency.handle(214), residency.references(214)),
        (Some(shared_ramp), 1));
    assert!(residency.handle(192).is_none() && residency.handle(193).is_none());

    // Stable IDs and slots alone cannot authorize a stale native index when
    // collision geometry has changed under the same source identity.
    let mut changed_geometry = layout.clone();
    changed_geometry.objects[192].position[1] += 0.125;
    let error = pending.prepare_versioned(returned.clone(), &index, &changed_geometry,
        &residency, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap_err().to_string();
    assert!(error.contains(
        "collision geometry no longer matches layout slot 192 for bi-i5-0-1"), "{error}");
    assert!(!pending.is_pending());
    assert_eq!((bodies.len(), colliders.len()), (3, 3));
    assert_eq!((residency.handle(214), residency.references(214)), (Some(shared_ramp), 1));
    assert!(residency.handle(192).is_none() && residency.handle(193).is_none());

    pending.prepare_versioned(returned.clone(), &index, layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let mut wrong_revision = returned.clone();
    wrong_revision.navigation_revision = "stale-navigation-revision".into();
    let error = pending.commit_versioned(&wrong_revision, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap_err().to_string();
    assert!(error.contains("stale source or connection receipt"));
    assert_eq!((bodies.len(), colliders.len(), residency.references(214)), (3, 3, 1),
        "a mismatched source receipt rolls back only uncommitted additions");

    pending.prepare_versioned(returned.clone(), &index, layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let returned_delta = pending.commit_versioned(&returned, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((returned_delta.added, returned_delta.retained,
        returned_delta.final_bodies, returned_delta.final_colliders),
        (vec![192, 193], vec![208, 209, 214], 5, 5));
    assert_eq!(residency.references(214), 2);

    // Validation's stationary witness lies over both the receiver and the ramp.
    // Model an independent actor lease using the support actually hit by Rapier.
    let contact = |queries: &QueryPipeline, bodies: &RigidBodySet, colliders: &ColliderSet| {
        let ray = Ray::new(point![1059.0963, 20.0, 2089.3572], -Vector::y());
        let (hit, distance) = queries.cast_ray(bodies, colliders, &ray, 40.0, true,
            QueryFilter::only_fixed()).expect("actor witness needs support");
        let body = colliders[hit].parent().unwrap();
        (body, bodies[body].user_data, 20.0 - distance)
    };
    let (receiver, source, height) = contact(&queries, &bodies, &colliders);
    assert_eq!(source, 209); // user_data is the original source index plus one
    assert!((height - 4.772671).abs() < 0.001);
    let west_only = snapshot(Some("west-connection-2"), None);
    let mut occupied = west_only.clone();
    occupied.readers.push(VersionedCollisionReader {
        id: "stationary-actor".into(), epoch: "actor-1".into(), seq: 1,
        object_ids: vec![layout.objects[source as usize - 1].id.clone()],
    });
    for state in [&occupied, &west_only] {
        pending.prepare_versioned(state.clone(), &index, layout, &residency,
            &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap();
        assert_eq!(contact(&queries, &bodies, &colliders).0, receiver,
            "preparing a release must preserve the current supporting body");
        let delta = pending.commit_versioned(state, &mut residency, &mut bodies,
            &mut colliders, &mut islands, &mut joints, &mut multibody, &mut queries).unwrap();
        let (body, attribution, y) = contact(&queries, &bodies, &colliders);
        if state == &occupied {
            assert_eq!(delta.removed, vec![209]);
            assert_eq!((body, attribution, y), (receiver, source, height));
            assert_eq!(residency.references(208), 1);
        } else {
            assert_eq!(delta.removed, vec![208]);
            assert_eq!(attribution, 215);
            assert!((height - y - 0.119171).abs() < 0.001);
            assert_eq!((delta.final_bodies, delta.final_colliders), (3, 3));
        }
    }

    // Scripted travel crosses the receiver's east end. Resolve collision from
    // the occupied/projected volume, without assigning the actor any sector.
    let actor_box = |x: f32, z: f32| AuthoredInterestBounds::new(
        [x - 1.0, 3.0, z - 1.0], [x + 1.0, 9.0, z + 1.0]).unwrap();
    let start = actor_box(1100.0, 2062.0);
    let end = actor_box(1124.0, 2053.0);
    let swept = AuthoredInterestBounds::swept(start, end, [0.0; 3]).unwrap();
    let actor_snapshot = |bounds, epoch: &str, seq| {
        let mut state = snapshot(None, None);
        let selected = index.readers([("moving-actor".to_owned(), bounds)]).unwrap();
        let (id, indices) = selected.into_iter().next().unwrap();
        state.readers.push(VersionedCollisionReader {
            id, epoch: epoch.into(), seq,
            object_ids: indices.into_iter().map(|i| layout.objects[i].id.clone()).collect(),
        });
        state
    };
    let moving = actor_snapshot(swept, "travel-1", 1);
    let arrived = actor_snapshot(end, "travel-1", 2);
    assert_eq!(arrived.readers[0].object_ids, vec![release_ids[3].to_owned()]);
    let mut full_queries = QueryPipeline::new();
    full_queries.update(&indexed_colliders);
    let sample = |q: &QueryPipeline, b: &RigidBodySet, c: &ColliderSet, t: f32| {
        let ray = Ray::new(point![1100.0 + 24.0*t, 20.0, 2062.0 - 9.0*t], -Vector::y());
        let (hit, distance) = q.cast_ray(b, c, &ray, 40.0, true, QueryFilter::only_fixed())
            .expect("sampled travel must retain road support");
        (b[c[hit].parent().unwrap()].user_data, distance)
    };
    pending.prepare_versioned(moving.clone(), &index, layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap();
    pending.commit_versioned(&moving, &mut residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody, &mut queries).unwrap();
    let destination = residency.handle(209).unwrap();
    assert!(residency.handle(208).is_some());
    for station in 0..=24 {
        let t = station as f32 / 24.0;
        let (expected, d) = sample(&full_queries, &indexed_bodies, &indexed_colliders, t);
        let (actual, distance) = sample(&queries, &bodies, &colliders, t);
        assert_eq!(actual, expected, "support source at station {station}");
        assert!((distance - d).abs() < 0.001, "support height at station {station}");
    }
    pending.prepare_versioned(arrived.clone(), &index, layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap();
    assert!(residency.handle(208).is_some(), "departure is pending until commit");
    let delta = pending.commit_versioned(&arrived, &mut residency, &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody, &mut queries).unwrap();
    assert_eq!((delta.final_bodies, delta.final_colliders), (1, 1));
    assert_eq!(residency.handle(209), Some(destination));
    assert_eq!(sample(&queries, &bodies, &colliders, 1.0).0, 210);

    // A projected handoff can be interrupted after additions are prewarmed but
    // before they become authoritative. Rolling that preparation back must not
    // disturb the occupied destination support or its stable native identity.
    let projected = actor_snapshot(swept, "travel-2", 1);
    let interrupted = actor_snapshot(end, "travel-2", 2);
    let occupied_support = sample(&queries, &bodies, &colliders, 1.0);
    pending.prepare_versioned(projected, &index, layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap();
    assert_eq!((bodies.len(), colliders.len()), (3, 3),
        "the projected retry prewarms the exact swept support");
    assert_eq!(residency.handle(209), Some(destination));
    assert_eq!(sample(&queries, &bodies, &colliders, 1.0), occupied_support,
        "prewarming cannot replace the occupied support before commit");
    assert!(pending.abort_if_versioned_stale(&interrupted, &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap());
    assert!(!pending.is_pending());
    assert_eq!((bodies.len(), colliders.len()), (1, 1),
        "interruption rolls back only the uncommitted swept additions");
    assert_eq!(residency.handle(209), Some(destination));
    assert_eq!(sample(&queries, &bodies, &colliders, 1.0), occupied_support,
        "the occupied destination remains queryable after rollback");

    // A new connection epoch can retry the same projection and reach the same
    // arrival without reallocating the support that survived interruption.
    let retried = actor_snapshot(swept, "travel-3", 1);
    pending.prepare_versioned(retried.clone(), &index, layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap();
    let retried_delta = pending.commit_versioned(&retried, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((retried_delta.added, retried_delta.retained,
        retried_delta.final_bodies, retried_delta.final_colliders),
        (vec![208, 214], vec![209], 3, 3));
    assert_eq!(residency.handle(209), Some(destination));
    for station in 0..=24 {
        let t = station as f32 / 24.0;
        let expected = sample(&full_queries, &indexed_bodies, &indexed_colliders, t);
        let actual = sample(&queries, &bodies, &colliders, t);
        assert_eq!(actual.0, expected.0, "retried support source at station {station}");
        assert!((actual.1 - expected.1).abs() < 0.001,
            "retried support height at station {station}");
    }
    let retried_arrived = actor_snapshot(end, "travel-3", 2);
    pending.prepare_versioned(retried_arrived.clone(), &index, layout,
        &residency, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let retried_arrival = pending.commit_versioned(&retried_arrived,
        &mut residency, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((retried_arrival.retained, retried_arrival.final_bodies,
        retried_arrival.final_colliders), (vec![209], 1, 1));
    assert_eq!(residency.handle(209), Some(destination));
    assert_eq!(sample(&queries, &bodies, &colliders, 1.0), occupied_support);

    // A late projected load remains only a prewarm: the committed arrival and
    // its queryable support stay authoritative until a matching receipt can
    // commit. If source resolution then fails, every uncommitted addition is
    // removed while the occupied support and its native handle survive.
    let delayed = actor_snapshot(swept, "travel-4", 1);
    pending.prepare_versioned(delayed.clone(), &index, layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    assert!(pending.is_pending());
    assert_eq!((bodies.len(), colliders.len()), (3, 3));
    assert_eq!(residency.handle(209), Some(destination));
    assert_eq!(sample(&queries, &bodies, &colliders, 1.0), occupied_support,
        "a late projected load cannot replace occupied support");

    let mut failed = delayed;
    failed.readers[0].seq = 2;
    failed.readers[0].object_ids.push("missing-road-release-object".into());
    let error = pending.prepare_versioned(failed, &index, layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap_err().to_string();
    assert!(error.contains("Unknown authored collision object ID"),
        "unexpected failed-load receipt: {error}");
    assert!(!pending.is_pending());
    assert_eq!((bodies.len(), colliders.len()), (1, 1),
        "failed source resolution rolls back the delayed prewarm");
    assert_eq!(residency.handle(209), Some(destination));
    assert_eq!(sample(&queries, &bodies, &colliders, 1.0), occupied_support,
        "failed source resolution cannot evict occupied support");

    // A fresh receipt retries the identical sweep after the failure and still
    // preserves the destination body through its final arrival commit.
    let after_failure = actor_snapshot(swept, "travel-5", 1);
    pending.prepare_versioned(after_failure.clone(), &index, layout,
        &residency, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let after_failure_delta = pending.commit_versioned(&after_failure,
        &mut residency, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((after_failure_delta.added, after_failure_delta.retained,
        after_failure_delta.final_bodies, after_failure_delta.final_colliders),
        (vec![208, 214], vec![209], 3, 3));
    assert_eq!(residency.handle(209), Some(destination));
    for station in 0..=24 {
        let t = station as f32 / 24.0;
        let expected = sample(&full_queries, &indexed_bodies, &indexed_colliders, t);
        let actual = sample(&queries, &bodies, &colliders, t);
        assert_eq!(actual.0, expected.0,
            "post-failure support source at station {station}");
        assert!((actual.1 - expected.1).abs() < 0.001,
            "post-failure support height at station {station}");
    }
    let after_failure_arrived = actor_snapshot(end, "travel-5", 2);
    pending.prepare_versioned(after_failure_arrived.clone(), &index, layout,
        &residency, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let final_arrival = pending.commit_versioned(&after_failure_arrived,
        &mut residency, &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((final_arrival.retained, final_arrival.final_bodies,
        final_arrival.final_colliders), (vec![209], 1, 1));
    assert_eq!(residency.handle(209), Some(destination));
    assert_eq!(sample(&queries, &bodies, &colliders, 1.0), occupied_support);
}

#[test]
fn regional_south_bay_shared_ramp_handle_crosses_reader_load_unload_boundary() {
    use crate::world::block_colliders::BlockColliderFile;

    const COLLISION: &[u8] = include_bytes!(
        "../../assets/blocks/binational_practice_colliders.json");
    let file: BlockColliderFile = serde_json::from_slice(COLLISION).unwrap();
    let layout = file.authored_layout.as_ref().unwrap();
    let release_ids = [
        "bi-i5-0-1",
        "bi-i5-1-0",
        "bi-sr905-west-0",
        "bi-sr905-0",
        "bi-i5-905-ramp-0",
    ];
    let release_indices = [192, 193, 208, 209, 214];
    assert_eq!(release_ids.map(|id| layout.objects.iter()
        .position(|object| object.id == id).unwrap()), release_indices);

    let mut indexed_bodies = RigidBodySet::new();
    let mut indexed_colliders = ColliderSet::new();
    let indexed_handles = layout.spawn_selected(&release_indices,
        &mut indexed_bodies, &mut indexed_colliders, [0.0; 3],
        InteractionGroups::all()).unwrap();
    let index = AuthoredCollisionIndex::capture(layout, &indexed_handles,
        &indexed_bodies, &indexed_colliders).unwrap();

    let snapshot = |west: Option<(&str, u64)>, east: Option<(&str, u64)>| {
        let mut readers = Vec::new();
        if let Some((epoch, seq)) = west {
            readers.push(VersionedCollisionReader {
                id: "south-bay-west-driver".into(), epoch: epoch.into(), seq,
                object_ids: [release_ids[0], release_ids[1], release_ids[4]]
                    .map(String::from).to_vec(),
            });
        }
        if let Some((epoch, seq)) = east {
            readers.push(VersionedCollisionReader {
                id: "south-bay-east-driver".into(), epoch: epoch.into(), seq,
                object_ids: [release_ids[2], release_ids[3], release_ids[4]]
                    .map(String::from).to_vec(),
            });
        }
        VersionedCollisionSnapshot {
            release_id: "south-bay-i5-sr905-control-v1".into(),
            world_revision: "f786ff72879b2acc134aae3755ae703cfd0e4f34".into(),
            collision_revision:
                "afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9".into(),
            navigation_revision:
                "361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f".into(),
            collision_index_digest: index.release_digest(),
            readers,
        }
    };

    let (mut bodies, mut colliders, mut islands, mut joints, mut multibody) =
        (RigidBodySet::new(), ColliderSet::new(), IslandManager::new(),
            ImpulseJointSet::new(), MultibodyJointSet::new());
    let mut queries = QueryPipeline::new();
    let mut residency = AuthoredObjectResidency::default();
    let mut pending = RegionalCollisionPending::default();
    macro_rules! apply {
        ($state:expr) => {{
            let state = $state;
            pending.prepare_versioned(state.clone(), &index, layout, &residency,
                &mut bodies, &mut colliders, &mut islands, &mut joints,
                &mut multibody).unwrap();
            pending.commit_versioned(&state, &mut residency, &mut bodies,
                &mut colliders, &mut islands, &mut joints, &mut multibody,
                &mut queries).unwrap()
        }};
    }

    let joined = apply!(snapshot(Some(("west-1", 1)), Some(("east-1", 1))));
    assert_eq!((joined.added, joined.final_bodies, joined.final_colliders),
        (release_indices.to_vec(), 5, 5));
    let shared_ramp = residency.handle(214).unwrap();
    assert_eq!(residency.references(214), 2);

    let east_only = apply!(snapshot(None, Some(("east-1", 2))));
    assert_eq!((east_only.removed, east_only.retained, east_only.final_bodies),
        (vec![192, 193], vec![208, 209, 214], 3));
    assert_eq!((residency.handle(214), residency.references(214)),
        (Some(shared_ramp), 1), "east reader keeps the original shared ramp body");

    let east_reconnected = apply!(snapshot(None, Some(("east-2", 1))));
    assert_eq!((east_reconnected.added, east_reconnected.removed,
        east_reconnected.retained), (vec![], vec![], vec![208, 209, 214]));
    assert_eq!(residency.handle(214), Some(shared_ramp),
        "connection replacement cannot reallocate shared support");

    let rejoined = apply!(snapshot(Some(("west-2", 1)), Some(("east-2", 2))));
    assert_eq!((rejoined.added, rejoined.retained, rejoined.peak_bodies,
        rejoined.final_bodies), (vec![192, 193], vec![208, 209, 214], 5, 5));
    assert_eq!((residency.handle(214), residency.references(214)),
        (Some(shared_ramp), 2), "rejoin borrows the existing shared ramp body");

    let west_only = apply!(snapshot(Some(("west-2", 2)), None));
    assert_eq!((west_only.removed, west_only.retained, west_only.final_bodies),
        (vec![208, 209], vec![192, 193, 214], 3));
    assert_eq!((residency.handle(214), residency.references(214)),
        (Some(shared_ramp), 1), "west reader keeps the shared ramp after east unload");

    let empty = apply!(snapshot(None, None));
    assert_eq!((empty.removed, empty.final_bodies, empty.final_colliders),
        (vec![192, 193, 214], 0, 0));
    assert!(residency.handle(214).is_none(),
        "the shared ramp releases only after its final reader leaves");

    let returned = apply!(snapshot(None, Some(("east-3", 1))));
    assert_eq!((returned.added, returned.final_bodies, returned.final_colliders),
        (vec![208, 209, 214], 3, 3));
    let restored_ramp = residency.handle(214).unwrap();
    assert_eq!(bodies[restored_ramp].user_data, 215,
        "reload restores the original source-index attribution");
    assert_eq!(residency.references(214), 1);
}

#[test]
fn regional_candidate_landing_retains_support_when_ramp_reader_leaves() {
    use crate::world::{authored_layout::LayoutObject, block_colliders::BlockColliderFile};
    use serde::Deserialize;

    #[derive(Deserialize)]
    struct Road { source: usize, object: LayoutObject }
    #[derive(Deserialize)]
    struct Entry { lane: usize, start: [f32; 2], end: [f32; 2] }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Fixture {
        road_revision: String, collision_sha256: String, navigation_sha256: String,
        world_id: String, roads: Vec<Road>, entries: Vec<Entry>,
    }
    let fixture: Fixture = serde_json::from_str(include_str!("south_bay_landing_fixture.json")).unwrap();
    assert_eq!(fixture.road_revision, "426743255bf5d92aee11a289e466a6f7de2d6c39");
    assert_eq!(fixture.collision_sha256, "c43e89455b69690a299e218f76616e6a66553babd6a2bb89e1ccb5ff9052814c");
    assert_eq!(fixture.navigation_sha256, "b618a42c1f3d8bfde092cbb523826377ad1aa0f0de4410962f7c87b801bd1530");
    let file: BlockColliderFile = serde_json::from_slice(include_bytes!(
        "../../assets/blocks/binational_practice_colliders.json")).unwrap();
    let mut layout = file.authored_layout.unwrap();
    assert_eq!(layout.map_id, fixture.world_id);
    let sources: Vec<_> = fixture.roads.iter().map(|road| road.source).collect();
    assert_eq!(sources, [192, 193, 208, 209, 214]);
    // Retain the original slot numbers. Only these five candidate records spawn.
    for road in fixture.roads {
        assert_eq!(layout.objects[road.source].id, road.object.id);
        layout.objects[road.source] = road.object;
    }
    assert_eq!(layout.objects[192].id, "bi-i5-0-1");
    assert_eq!(fixture.entries.iter().map(|entry| entry.lane).collect::<Vec<_>>(), [3600, 3601, 3602]);

    let mut bodies = RigidBodySet::new();
    let mut colliders = ColliderSet::new();
    let mut islands = IslandManager::new();
    let mut joints = ImpulseJointSet::new();
    let mut multibody = MultibodyJointSet::new();
    let mut queries = QueryPipeline::new();
    let mut residency = AuthoredObjectResidency::default();
    let freeway = ("landing-reader".to_owned(), vec![192]);
    let ramp = ("ramp-reader".to_owned(), sources.clone());
    let joined = residency.reconcile(&layout, [freeway.clone(), ramp], &mut bodies,
        &mut colliders, &mut islands, &mut joints, &mut multibody, [0.0; 3],
        InteractionGroups::all()).unwrap();
    assert_eq!((joined.final_bodies, joined.final_colliders, residency.references(192)), (5, 5, 2));
    let freeway_handle = residency.handle(192).unwrap();
    let release_handles: Vec<_> = sources.iter()
        .map(|source| residency.handle(*source).unwrap()).collect();
    let index = AuthoredCollisionIndex::capture(&layout, &release_handles,
        &bodies, &colliders).unwrap();
    queries.update(&colliders);
    let sample = |queries: &QueryPipeline, bodies: &RigidBodySet, colliders: &ColliderSet,
                  source_handle: Option<RigidBodyHandle>| {
        let mut hits = Vec::new();
        let on_source = |_: ColliderHandle, collider: &Collider|
            source_handle.is_none() || collider.parent() == source_handle;
        for entry in &fixture.entries {
            // Interior stations avoid an ambiguous outer triangle edge.
            for fraction in [0.25, 0.5, 0.75] {
                let [x, z] = std::array::from_fn(|i|
                    entry.start[i] + (entry.end[i] - entry.start[i]) * fraction);
                let ray = Ray::new(point![x, 20.0, z], -Vector::y());
                let (collider, distance) = queries.cast_ray(bodies, colliders, &ray,
                    40.0, true, QueryFilter::only_fixed().predicate(&on_source)).expect("landing support");
                hits.push((bodies[colliders[collider].parent().unwrap()].user_data, 20.0 - distance));
            }
        }
        hits
    };
    let before = sample(&queries, &bodies, &colliders, None);

    // Bind the retained landing reader to an actual server-owned moving body.
    // The sphere is deliberately simple: this gate exercises native collision
    // lifetime while an entity moves, independently of vehicle tuning.
    let entry = &fixture.entries[0];
    let [start_x, start_z] = std::array::from_fn(|i|
        entry.start[i] + (entry.end[i] - entry.start[i]) * 0.5);
    let dx = entry.end[0] - entry.start[0];
    let dz = entry.end[1] - entry.start[1];
    let length = dx.hypot(dz);
    let road_y = before[1].1;
    let actor = bodies.insert(RigidBodyBuilder::dynamic()
        .translation(vector![start_x, road_y + 0.28, start_z])
        .linvel(vector![dx / length, 0.0, dz / length])
        .ccd_enabled(true).user_data(u128::MAX).build());
    let actor_collider = colliders.insert_with_parent(ColliderBuilder::ball(0.25)
        .friction(0.0).restitution(0.0).build(), actor, &mut bodies);
    let actor_start = *bodies[actor].translation();

    let held = residency.reconcile(&layout, [freeway.clone()], &mut bodies, &mut colliders,
        &mut islands, &mut joints, &mut multibody, [0.0; 3], InteractionGroups::all()).unwrap();
    assert_eq!((held.final_bodies, held.final_colliders, residency.references(192)), (2, 2, 1));
    assert_eq!(residency.handle(192), Some(freeway_handle));
    assert_eq!(bodies[actor].user_data, u128::MAX,
        "reader release must preserve the authoritative moving body handle");
    queries.update(&colliders);
    for (&(_, original_y), (source, held_y)) in before.iter().zip(sample(&queries, &bodies, &colliders, None)) {
        assert_eq!(source, 193, "freeway body carries its original source index plus one");
        assert!((held_y - original_y).abs() < 0.001, "landing moved from {original_y} to {held_y}");
    }

    let mut pipeline = PhysicsPipeline::new();
    let mut broad_phase = DefaultBroadPhase::new();
    let mut narrow_phase = NarrowPhase::new();
    let mut ccd = CCDSolver::new();
    let parameters = IntegrationParameters { dt: SIMULATION_DT,
        ..IntegrationParameters::default() };
    let gravity = vector![0.0, -9.81, 0.0];
    let mut support_sources = Vec::new();
    for _ in 0..60 {
        pipeline.step(&gravity, &parameters, &mut islands, &mut broad_phase,
            &mut narrow_phase, &mut bodies, &mut colliders, &mut joints,
            &mut multibody, &mut ccd, Some(&mut queries), &mut (), &());
        let position = *bodies[actor].translation();
        let ray = Ray::new(point![position.x, position.y + 1.0, position.z], -Vector::y());
        let (hit, distance) = queries.cast_ray(&bodies, &colliders, &ray,
            4.0, true, QueryFilter::only_fixed()).expect("moving actor lost landing support");
        let support = colliders[hit].parent().unwrap();
        support_sources.push(bodies[support].user_data);
        assert!(distance > 0.9 && distance < 1.35,
            "moving actor left the retained pavement envelope: {distance}");
    }
    let actor_end = *bodies[actor].translation();
    let progress = (actor_end.x - actor_start.x) * dx / length
        + (actor_end.z - actor_start.z) * dz / length;
    assert!(progress > 0.5, "authoritative actor did not progress across the landing: {progress}");
    assert!(support_sources.iter().all(|source| *source == 193),
        "moving actor must retain the original freeway source attribution");

    // Derive the reconnect reader from the authoritative body's current
    // native collider and projected motion. The small vertical uncertainty
    // reaches the supporting pavement without admitting a camera distance or
    // naming the freeway object in the lifecycle input.
    let reader_sources = |name: &str, body: &RigidBody, collider: &Collider| {
        let aabb = collider.compute_aabb();
        let occupied = AuthoredInterestBounds::new(
            [aabb.mins.x, aabb.mins.y, aabb.mins.z],
            [aabb.maxs.x, aabb.maxs.y, aabb.maxs.z],
        ).unwrap();
        let projection = *body.linvel() * (parameters.dt * 60.0);
        let projected = AuthoredInterestBounds::new(
            std::array::from_fn(|axis| occupied.min[axis] + projection[axis]),
            std::array::from_fn(|axis| occupied.max[axis] + projection[axis]),
        ).unwrap();
        let swept = AuthoredInterestBounds::swept(occupied, projected, [0.05; 3]).unwrap();
        let [reader]: [_; 1] = index.readers([(name.to_owned(), swept)])
            .unwrap().try_into().unwrap();
        reader
    };
    let (derived_reader, derived_sources) = reader_sources("landing-reader",
        &bodies[actor], &colliders[actor_collider]);
    assert_eq!(derived_reader, "landing-reader");
    // The index is a conservative whole-body AABB query. A landing ray can
    // hit the freeway while the swept reader also needs adjacent road bodies.
    assert_eq!(derived_sources, [192, 193, 208, 214]);
    let derived_object_ids: Vec<_> = derived_sources.into_iter()
        .map(|source| layout.objects[source].id.clone()).collect();
    assert_eq!(derived_object_ids, ["bi-i5-0-1", "bi-i5-1-0", "bi-sr905-west-0", "bi-i5-905-ramp-0"]);

    let snapshot = |epoch: Option<(&str, u64)>| VersionedCollisionSnapshot {
        release_id: "south-bay-i5-sr905-candidate-landing-v1".into(),
        world_revision: fixture.road_revision.clone(),
        collision_revision: fixture.collision_sha256.clone(),
        navigation_revision: fixture.navigation_sha256.clone(),
        collision_index_digest: index.release_digest(),
        readers: epoch.into_iter().map(|(epoch, seq)| VersionedCollisionReader {
            id: "landing-reader".into(), epoch: epoch.into(), seq,
            object_ids: derived_object_ids.clone(),
        }).collect(),
    };
    let mut pending = RegionalCollisionPending::default();
    let stale = snapshot(Some(("landing-1", 2)));
    pending.prepare_versioned(stale, &index, &layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    assert_eq!((bodies.len(), colliders.len(), residency.handle(192)),
        (5, 5, Some(freeway_handle)), "prewarm preserves the occupied freeway handle");
    let reconnected = snapshot(Some(("landing-2", 1)));
    let error = pending.commit_versioned(&reconnected, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap_err().to_string();
    assert!(error.contains("stale source or connection receipt"));
    assert_eq!((bodies.len(), colliders.len()), (2, 2),
        "aborting a stale preparation releases the three pending road bodies");
    assert_eq!((residency.handle(192), bodies[actor].user_data),
        (Some(freeway_handle), u128::MAX),
        "connection replacement must preserve support and the moving actor");

    pending.prepare_versioned(reconnected.clone(), &index, &layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let resumed = pending.commit_versioned(&reconnected, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((resumed.added, resumed.removed, resumed.retained,
        resumed.final_bodies, resumed.final_colliders),
        (vec![193, 208, 214], vec![], vec![192], 5, 5));
    assert_eq!(residency.handle(192), Some(freeway_handle),
        "reconnect borrows the original native freeway handle");
    // A second actor occupies the midpoint between the second pair of authored
    // SR-905 west edges. Resolve floor height from the resident native world.
    let west_ray = Ray::new(point![1005.35, 20.0, 2100.11], -Vector::y());
    let (floor, distance) = queries.cast_ray(&bodies, &colliders, &west_ray, 40.0,
        true, QueryFilter::only_fixed()).expect("west peer spawn support");
    let west_surface = colliders[floor].parent().unwrap();
    assert_eq!(Some(west_surface), residency.handle(208));
    let peer = bodies.insert(RigidBodyBuilder::dynamic()
        .translation(vector![west_ray.origin.x, 20.0 - distance + 0.27, west_ray.origin.z])
        .linvel(vector![1.0, 0.0, 0.0]).ccd_enabled(true).build());
    let peer_collider = colliders.insert_with_parent(ColliderBuilder::ball(0.25)
        .friction(0.0).build(), peer, &mut bodies);
    let peer_start = *bodies[peer].translation();
    let (peer_id, peer_sources) = reader_sources("west-reader", &bodies[peer], &colliders[peer_collider]);
    assert_eq!(peer_sources, [208], "separated actor needs only the west road");
    let west_reader = VersionedCollisionReader {
        id: peer_id, epoch: "west-1".into(), seq: 1,
        object_ids: peer_sources.iter().map(|&i| layout.objects[i].id.clone()).collect(),
    };
    macro_rules! transition {
        ($state:expr) => {{
            let state = $state;
            pending.prepare_versioned(state.clone(), &index, &layout, &residency,
                &mut bodies, &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap();
            pending.commit_versioned(&state, &mut residency, &mut bodies, &mut colliders,
                &mut islands, &mut joints, &mut multibody, &mut queries).unwrap()
        }};
    }
    let mut pair = snapshot(Some(("landing-2", 2)));
    pair.readers.push(west_reader.clone());
    let paired = transition!(pair);
    assert!(paired.added.is_empty() && paired.removed.is_empty());
    assert_eq!((residency.references(208), residency.handle(208)), (2, Some(west_surface)));

    // Final leave of the landing actor. The peer keeps driving on its original
    // handle while the three roads outside its swept bounds are released.
    let landing_pose = *bodies[actor].position();
    let landing_velocity = *bodies[actor].linvel();
    bodies.remove(actor, &mut islands, &mut colliders, &mut joints, &mut multibody, true);
    let mut peer_only = snapshot(None);
    peer_only.readers.push(west_reader.clone());
    let left = transition!(peer_only);
    assert_eq!((left.removed, left.retained, left.final_bodies, left.final_colliders),
        (vec![192, 193, 214], vec![208], 2, 2));
    for _ in 0..60 {
        pipeline.step(&gravity, &parameters, &mut islands, &mut broad_phase, &mut narrow_phase,
            &mut bodies, &mut colliders, &mut joints, &mut multibody, &mut ccd,
            Some(&mut queries), &mut (), &());
        let pos = *bodies[peer].translation();
        let ray = Ray::new(point![pos.x, pos.y + 1.0, pos.z], -Vector::y());
        let (hit, distance) = queries.cast_ray(&bodies, &colliders, &ray, 4.0,
            true, QueryFilter::only_fixed()).expect("peer lost west road support");
        assert_eq!(colliders[hit].parent(), Some(west_surface));
        assert!((0.9..1.35).contains(&distance), "peer left support envelope: {distance}");
    }
    assert!(bodies[peer].translation().x - peer_start.x > 0.5);
    let (_, after_motion) = reader_sources("west-reader", &bodies[peer], &colliders[peer_collider]);
    assert_eq!(after_motion, peer_sources);
    let mut rejoin = snapshot(Some(("landing-3", 1)));
    rejoin.readers.push(VersionedCollisionReader { seq: 2, ..west_reader });
    let joined = transition!(rejoin);
    assert_eq!((joined.added, joined.retained), (vec![192, 193, 214], vec![208]));
    assert_eq!((residency.references(208), residency.handle(208)), (2, Some(west_surface)));
    // Prewarm from the saved landing sweep before restoring the actor.
    let restored = bodies.insert(RigidBodyBuilder::dynamic().position(landing_pose)
        .linvel(landing_velocity).ccd_enabled(true).user_data(u128::MAX).build());
    let restored_collider = colliders.insert_with_parent(ColliderBuilder::ball(0.25)
        .friction(0.0).build(), restored, &mut bodies);
    let (_, restored_sources) = reader_sources("landing-reader", &bodies[restored], &colliders[restored_collider]);
    assert_eq!(restored_sources, [192, 193, 208, 214]);
    bodies.remove(peer, &mut islands, &mut colliders, &mut joints, &mut multibody, true);
    let landing_only = transition!(snapshot(Some(("landing-3", 2))));
    assert!(landing_only.added.is_empty() && landing_only.removed.is_empty());
    assert_eq!((residency.references(208), residency.handle(208)), (1, Some(west_surface)));
    bodies.remove(restored, &mut islands, &mut colliders, &mut joints, &mut multibody, true);

    let empty_state = snapshot(None);
    pending.prepare_versioned(empty_state.clone(), &index, &layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let empty = pending.commit_versioned(&empty_state, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((empty.final_bodies, empty.final_colliders), (0, 0));
    let returned_state = snapshot(Some(("landing-4", 1)));
    pending.prepare_versioned(returned_state.clone(), &index, &layout, &residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody).unwrap();
    let returned = pending.commit_versioned(&returned_state, &mut residency,
        &mut bodies, &mut colliders, &mut islands, &mut joints,
        &mut multibody, &mut queries).unwrap();
    assert_eq!((returned.added, returned.final_bodies, returned.final_colliders),
        (vec![192, 193, 208, 214], 4, 4));
    let restored_freeway = residency.handle(192).unwrap();
    queries.update(&colliders);
    for source_handle in [None, Some(restored_freeway)] {
        for (&(_, original_y), (source, y)) in before.iter().zip(sample(&queries, &bodies, &colliders, source_handle)) {
            assert!((y - original_y).abs() < 0.001, "return changed landing height");
            if source_handle.is_some() {
                assert_eq!(source, 193, "original freeway supports every landing ray after reload");
            }
        }
    }
}
