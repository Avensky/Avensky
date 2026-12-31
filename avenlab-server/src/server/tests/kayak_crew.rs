use super::*;
use rapier3d::prelude::{Vector, Point};

const TANDEM: &str = "stage-marina-tandem-wood-kayak";
const SOLO: &str = "stage-marina-solo-wood-kayak";

fn at_bow(room: &mut crate::world_sessions::WorldRuntime, helm: &str, guest: &str, grounded: bool) {
    if room.hub.is_none() { room.enable_hub(); }
    let handle = room.physics.vehicles[helm].body;
    let pan = crate::vehicle_setup::staging_paddle_bow_offset(TANDEM).unwrap();
    let hull = &mut room.physics.bodies[handle];
    hull.set_linvel(Vector::zeros(), true);
    hull.set_angvel(Vector::zeros(), true);
    let alongside = *hull.position() * Point::new(pan[0] + 1.4, pan[1], pan[2]);
    room.place_test_walker(guest, [alongside.x, alongside.y, alongside.z], grounded);
}

#[tokio::test]
async fn staging_two_real_marina_players_control_distinct_kayak_seats_and_release_them() {
    let mut s = alpha_server();
    s.marina_collection_enabled = true;
    s.private_staging = true;
    s.ensure_staging_marina().await.unwrap();
    let world = s.data.lock().await.worlds.values().find(|w| w.is_staging_marina()).unwrap().id;
    let (helm, _, _) = client(&s, "Rear paddler").await;
    let (guest, _, _) = client(&s, "Bow paddler").await;
    let (outside, _, _) = client(&s, "Another paddler").await;
    let join = json!({"action":"world_join","world_id":world});
    for player in [&helm, &guest] { s.handle(player, join.clone()).await.unwrap(); }
    let select = |craft: &str| json!({"action":"staging_fleet_select","world_id":world,"vehicle":craft});
    s.handle(&helm, select(TANDEM)).await.unwrap();
    s.handle(&guest, select(SOLO)).await.unwrap();
    let board = |pilot: &str| json!({"action":"staging_kayak_board","world_id":world,"helm":pilot});
    let leave = json!({"action":"staging_kayak_leave","world_id":world});
    assert!(s.handle(&helm, board(&helm)).await.is_err());
    assert!(s.handle(&outside, board(&helm)).await.is_err());
    assert!(s.handle(&guest, board(&helm)).await.is_err(), "opposite berths are too far apart");
    let mut wrong = board(&helm);
    wrong["world_id"] = json!(world + 1);
    assert!(s.handle(&guest, wrong).await.is_err());
    let room = s.runtime(&helm).await.unwrap();
    let connections = s.connections.lock().await;
    let pilot_client = connections[&helm].clone();
    let guest_client = connections[&guest].clone();
    drop(connections);
    let guest_input = guest_client.input_tx.clone();
    let (compact_sender, compact_frames) = watch::channel(None);
    let compact_sender = crate::snapshot_wire::SnapshotSender::from(compact_sender);
    compact_sender.format.store(crate::snapshot_wire::VERSION, std::sync::atomic::Ordering::Relaxed);
    let (legacy_sender, legacy_frames) = watch::channel(None);
    {
        let mut sim = room.lock().await;
        sim.game.register_client(helm.clone(), pilot_client.tx, compact_sender, pilot_client.input);
        sim.game.register_client(guest.clone(), guest_client.tx, legacy_sender, guest_client.input);
        at_bow(&mut sim, &helm, &guest, false);
    }
    assert!(s.handle(&guest, board(&helm)).await.is_err(), "airborne walker cannot board");
    {
        let mut sim = room.lock().await;
        at_bow(&mut sim, &helm, &guest, true);
        let handle = sim.physics.vehicles[&helm].body;
        sim.physics.bodies[handle].set_linvel(Vector::x() * 2.0, true);
    }
    assert!(s.handle(&guest, board(&helm)).await.is_err(), "moving boats cannot be boarded");
    {
        let mut sim = room.lock().await;
        at_bow(&mut sim, &helm, &guest, true);
    }
    assert!(s.handle(&helm, board(&guest)).await.is_err(), "a solo craft has no free bow seat");
    let mut fake = board(&helm);
    fake["guest"] = json!(outside);
    s.handle(&guest, fake).await.unwrap();
    s.handle(&guest, board(&helm)).await.unwrap(); // A retry retains the original seat.
    s.handle(&outside, join).await.unwrap();
    room.lock().await.spawn(&outside, "brz").unwrap();
    assert!(s.handle(&outside, board(&helm)).await.unwrap_err().contains("bow seat is occupied"));
    assert!(s.handle(&helm, leave.clone()).await.is_err(), "only the seated guest can press Return");
    {
        let mut sim = room.lock().await;
        assert_eq!(sim.game.kayak_bows.get(&helm), Some(&guest));
        assert!(!sim.hub_walking(&guest));
        assert_eq!(sim.physics.vehicles[&helm].small_craft.front.as_ref().unwrap().input, 0.0);
        let paddle = |seq: u32| {
            guest_input.send_replace(Some(serde_json::from_value(json!({"type":"input","seq":seq,"dt":0.016,
                "throttle":0.85,"steer":-0.35,"brake":0,"handbrake":0,"vehicleMask":0,"playerMask":0})).unwrap()));
        };
        paddle(1);
        let body = sim.physics.vehicles[&helm].body;
        let launch = *sim.physics.bodies[body].position();
        for _ in 0..2 { sim.tick(0.0); }
        let compact_frame = compact_frames.borrow().clone().unwrap();
        let compact: Value = serde_json::from_str(&compact_frame.keyframe.as_ref().unwrap().packet).unwrap();
        let rows = compact["data"][3].as_array().unwrap();
        let bow = &compact["data"][6]["paddle_crews"][0];
        assert_eq!(rows[bow[0].as_u64().unwrap() as usize][0], helm);
        assert_eq!(bow[1], guest);
        let legacy: Value = serde_json::from_str(&legacy_frames.borrow().as_ref().unwrap().snapshot).unwrap();
        let pilot = legacy["data"]["entities"].as_array().unwrap().iter().find(|row| row["id"] == helm).unwrap();
        assert_eq!(pilot["paddle_crew"][0], guest);
        // A held control arrives every 100 ms. Follow a complete port/starboard cycle
        // on the live swell instead of requiring blade contact on one particular tick.
        let mut wet_sides = [false; 2];
        for tick in 2_u32..182 {
            if tick % 6 == 0 { paddle(1 + tick / 6); }
            sim.tick(0.0);
            let hull = &sim.physics.vehicles[&helm];
            let front = hull.small_craft.front.as_ref().unwrap();
            assert_eq!((front.input, front.steer), (0.85, -0.35));
            let [phase, effort, _] = front.stroke();
            if phase > 0.0 && effort > 0.05 { wet_sides[usize::from(phase >= 0.5)] = true; }
            assert_eq!(hull.small_craft.stroke(hull.steer)[1], 0.0, "stern operator supplied no stroke");
        }
        assert_eq!(wet_sides, [true, true], "the guest must advance both halves of their stroke in the water");
        let displacement = sim.physics.bodies[body].translation() - launch.translation.vector;
        let forward = launch.rotation * Vector::z();
        assert!(displacement.dot(&forward) > 0.1, "bow strokes alone must drive the hull ahead: {displacement:?}");
        assert_eq!(sim.physics.vehicles[&guest].throttle, 0.0);
        assert!(sim.hub_interact(&guest, world, None).is_err());
        for _ in 0..20 { sim.tick(0.0); }
        let front = sim.physics.vehicles[&helm].small_craft.front.as_ref().unwrap();
        assert_eq!((front.input, front.steer), (0.0, 0.0), "stale held controls expire");
    }
    s.handle(&guest, leave.clone()).await.unwrap();
    {
        let mut sim = room.lock().await;
        assert!(sim.game.kayak_bows.is_empty() && sim.physics.vehicles[&helm].small_craft.front.is_none());
        assert!(sim.game.entities[&guest].last_packet.is_none());
        at_bow(&mut sim, &helm, &guest, true);
    }
    s.handle(&guest, board(&helm)).await.unwrap();
    s.handle(&helm, select(SOLO)).await.unwrap();
    assert!(room.lock().await.game.kayak_bows.is_empty(), "changing the helm's craft releases the guest");
    s.handle(&helm, select(TANDEM)).await.unwrap();
    {
        let mut sim = room.lock().await;
        at_bow(&mut sim, &helm, &guest, true);
    }
    s.handle(&guest, board(&helm)).await.unwrap();
    {
        let mut sim = room.lock().await;
        sim.physics.vehicle_health.get_mut(&guest).unwrap().defeated = true;
        sim.service_kayak_bows();
        assert!(sim.game.kayak_bows.is_empty(), "a defeated guest vacates the seat");
        sim.physics.vehicle_health.get_mut(&guest).unwrap().defeated = false;
        at_bow(&mut sim, &helm, &guest, true);
    }
    s.handle(&guest, board(&helm)).await.unwrap();
    s.disconnect(&helm).await;
    {
        let mut sim = room.lock().await;
        assert!(sim.game.kayak_bows.is_empty(), "disconnecting the pilot releases both seats");
        let send = |seq: u32, throttle: f32| {
            guest_input.send_replace(Some(serde_json::from_value(json!({"type":"input","seq":seq,"dt":0.016,
                "throttle":throttle,"steer":0,"brake":0,"handbrake":0,"vehicleMask":0,"playerMask":0})).unwrap()));
        };
        send(32, 1.0);
        sim.tick(0.0);
        assert_eq!(sim.physics.vehicles[&guest].throttle, 0.0, "a still-held stroke cannot drive the parked craft");
        assert!(sim.game.entities[&guest].awaiting_control_release);
        send(33, 0.0);
        sim.tick(0.0);
        assert!(!sim.game.entities[&guest].awaiting_control_release);
        send(34, 0.8);
        sim.tick(0.0);
        assert_eq!(sim.physics.vehicles[&guest].throttle, 0.8, "fresh engagement controls the personal craft");
    }
    cleanup(s).await;
}
