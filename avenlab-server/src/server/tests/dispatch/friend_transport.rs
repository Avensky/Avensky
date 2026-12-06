//! The server positions the two unhitched vehicles on South Avenue once.
//! After consent, ordinary controller packets drive and stop the joined rig.
use super::*;
use super::flatbed_trip::packet;

type Frames = watch::Receiver<Option<Arc<crate::state::PhysicsFrame>>>;

async fn account(s: &Server, login: &str, car: &str) -> (String, Value, Frames) {
    let (player, _, _) = test_socket(s).await;
    let (tx, rx) = watch::channel(None);
    s.connections.lock().await.get_mut(&player).unwrap().frame = tx.into();
    let identity = s.handle(&player, json!({"action":"account_register","login":login,
        "name":login,"password":"independent towing test account"})).await.unwrap();
    s.spawn(&player, "harbor_loop", car).await.unwrap();
    (player, identity, rx)
}

async fn restored(s: &Server, token: &Value) -> (String, Frames) {
    let (player, _, _) = test_socket(s).await;
    let (tx, rx) = watch::channel(None);
    s.connections.lock().await.get_mut(&player).unwrap().frame = tx.into();
    s.handle(&player, json!({"action":"identify","token":token})).await.unwrap();
    (player, rx)
}

async fn offer(s: &Server, world: usize, driver: &str, owner: &str) -> String {
    let board = s.handle(driver, cmd(world, "transport_offer", owner)).await.unwrap();
    assert_eq!(board["transport"]["active"]["role"], "driver");
    assert_eq!(board["transport"]["active"]["stage"], "offered");
    board["transport"]["active"]["id"].as_str().unwrap().into()
}

fn check_frame(frame: &Frames, truck: &str, car: &str, loaded: bool) -> u64 {
    let frames = frame.borrow();
    let frame = frames.as_ref().unwrap();
    let message: Value = serde_json::from_str(&frame.snapshot).unwrap();
    let entities = message["data"]["entities"].as_array().unwrap();
    assert_eq!(entities.iter().filter(|e| e["id"] == car).count(), 1);
    let driver = entities.iter().find(|e| e["id"] == truck).unwrap();
    assert_eq!(driver["trailer"].is_array(), loaded);
    assert_eq!(driver["trailer_owner"].as_str(), loaded.then_some(car));
    frame.tick
}

#[tokio::test]
async fn consent_haul_retains_car_and_career_through_both_reconnects_and_unload() {
    let mut s = server(2, 8);
    s.accounts = Some(AccountAccess::default());
    let (driver, a, _) = account(&s, "flatbed_driver", "sierra").await;
    let (owner, b, _) = account(&s, "roadcar_owner", "brz").await;
    let (stranger, _, observer_frames) = account(&s, "stranger", "mini").await;
    let world = s.connections.lock().await[&driver].world_id.unwrap();
    let status = cmd(world, "status", "");
    let runtime = s.runtime(&driver).await.unwrap();
    let yaw = std::f32::consts::FRAC_PI_2;
    park(&s, &stranger, [-217.,0.,-265.], yaw).await;
    park(&s, &driver, [-280.,0.,-270.], yaw).await;
    park(&s, &owner, [-287.,0.,-265.], yaw).await;
    let (truck, car) = {
        let mut room = runtime.lock().await;
        let live = &mut room.physics;
        // Distinct saved condition makes a clone or a repaired replacement visible.
        live.vehicle_health.get_mut(&owner).unwrap().hp = 70.;
        live.vehicles.get_mut(&owner).unwrap().powertrain.fuel_liters = 8.;
        (live.vehicles[&driver].body, live.vehicles[&owner].body)
    };
    let named = s.handle(&driver, status.clone()).await.unwrap();
    assert!(named["transport"]["candidates"].as_array().unwrap().iter().any(|v| v["id"] == owner && v["vehicle"] == "brz"));
    assert!(s.handle(&driver,cmd(world,"transport_offer",&driver)).await.is_err());
    assert!(s.handle(&driver,cmd(world,"transport_offer",&stranger)).await.is_err());
    let declined = offer(&s,world,&driver,&owner).await;
    assert!(runtime.lock().await.physics.trailers.is_empty(), "an offer never loads the car");
    assert!(s.handle(&driver,cmd(world,"transport_accept",&declined)).await.is_err());
    let mut forgery = cmd(world,"transport_accept",&declined);
    forgery["player"] = json!(owner);
    forgery["profile_id"] = b["profile_id"].clone();
    assert!(s.handle(&stranger, forgery).await.is_err());
    let hidden = s.handle(&stranger,status.clone()).await.unwrap();
    assert!(hidden["transport"]["active"].is_null());
    assert!(!hidden.to_string().contains(&declined));
    s.handle(&owner, cmd(world,"transport_decline",&declined)).await.unwrap();
    let canceled = offer(&s,world,&driver,&owner).await;
    s.handle(&driver, cmd(world,"transport_cancel",&canceled)).await.unwrap();
    let expired = offer(&s,world,&driver,&owner).await;
    runtime.lock().await.game.tick += 60 * crate::physics::SIMULATION_HZ as u64;
    assert!(s.handle(&owner,cmd(world,"transport_accept",&expired)).await.is_err());

    // A replacement socket must see a new offer even if the same person returns.
    let interrupted = offer(&s,world,&driver,&owner).await;
    s.disconnect(&owner).await;
    let (owner, _) = restored(&s,&b["token"]).await;
    assert!(s.handle(&owner,cmd(world,"transport_accept",&interrupted)).await.is_err());
    let ticket = offer(&s,world,&driver,&owner).await;
    assert_eq!(offer(&s,world,&driver,&owner).await, ticket);
    {
        // The ticket authorizes this career even if a profile record is replaced.
        let profile = b["profile_id"].as_str().unwrap();
        s.data.lock().await.profiles.get_mut(profile).unwrap().active_character = Some("different-career".into());
        assert!(s.handle(&owner, cmd(world,"transport_accept",&ticket)).await.is_err());
        s.data.lock().await.profiles.get_mut(profile).unwrap().active_character = None;
    }
    for old in [&declined,&canceled,&interrupted] {
        assert!(s.handle(&owner,cmd(world,"transport_accept",old)).await.is_err());
    }
    assert_eq!(s.handle(&owner,status.clone()).await.unwrap()["transport"]["active"]["role"],"owner");
    {
        let mut room = runtime.lock().await;
        room.physics.bodies[car].set_linvel(Vector::x(), true);
    }
    assert!(s.handle(&owner,cmd(world,"transport_accept",&ticket)).await.is_err());
    runtime.lock().await.physics.bodies[car].set_linvel(Vector::zeros(), true);
    assert_eq!(s.handle(&owner,cmd(world,"transport_accept",&ticket)).await.unwrap()["transport"]["active"]["stage"],"loaded");
    let loaded_deck = runtime.lock().await.physics.trailers[&truck].body;
    let repeated = s.handle(&owner,cmd(world,"transport_accept",&ticket)).await.unwrap();
    assert_eq!(repeated["transport"]["active"]["id"],ticket);
    assert_eq!(runtime.lock().await.physics.trailers[&truck].body, loaded_deck);
    assert!(s.handle(&driver,cmd(world,"freight_accept","flatbed")).await.is_err());
    assert!(s.handle(&stranger,cmd(world,"transport_release",&ticket)).await.is_err());

    let deck = runtime.lock().await.physics.trailers[&truck].body;
    // Both TCP-equivalent connections close. A third client keeps the same world ticking.
    s.disconnect(&owner).await;
    s.disconnect(&driver).await;
    for _ in 0..30 { runtime.lock().await.tick(0.); }
    let (owner, owner_frames) = restored(&s,&b["token"]).await;
    let (driver, driver_frames) = restored(&s,&a["token"]).await;
    for (player, role) in [(&driver,"driver"),(&owner,"owner")] {
        let active = s.handle(player,status.clone()).await.unwrap()["transport"]["active"].clone();
        assert_eq!(active["id"],ticket);
        assert_eq!(active["role"],role);
        assert_eq!(active["stage"],"loaded");
    }
    let driver_input = s.connections.lock().await[&driver].input_tx.clone();
    let owner_input = s.connections.lock().await[&owner].input_tx.clone();
    let start = *runtime.lock().await.physics.bodies[car].translation();
    let mut moving = false;
    let mut stopped = false;
    for tick in 0..1050 {
        let mut room = runtime.lock().await;
        assert_eq!(room.physics.vehicles[&driver].body,truck);
        assert_eq!(room.physics.vehicles[&owner].body,car);
        assert_eq!(room.physics.trailers[&truck].body,deck);
        let displacement = room.physics.bodies[car].translation().x - start.x;
        let v = room.physics.bodies[truck].linvel().x;
        let braking = displacement >= 25.;
        let throttle = if braking {0.} else {((4.-v)*0.45).clamp(0.,0.8)};
        driver_input.send_replace(Some(packet(tick,throttle,if braking {1.} else {0.},0.)));
        owner_input.send_replace(Some(packet(tick,1.,0.,1.)));
        room.tick(0.);
        assert_eq!(room.physics.vehicles[&owner].throttle,0.);
        assert_eq!(room.physics.vehicles[&owner].steer,0.);
        if !moving && v > 1.5 {
            moving = true;
            drop(room);
            assert!(s.handle(&owner,cmd(world,"transport_release",&ticket)).await.is_err());
        } else if braking && v.abs() < 0.1 {
            stopped = true;
            break;
        }
    }
    assert!(moving && stopped, "the normal controls must pull the cargo at least 25 m and stop");
    for tick in 1050..1170 {
        driver_input.send_replace(Some(packet(tick,0.,1.,0.)));
        runtime.lock().await.tick(0.);
    }
    let delivered = check_frame(&driver_frames,&driver,&owner,true);
    assert_eq!(check_frame(&owner_frames,&driver,&owner,true),delivered);
    assert_eq!(check_frame(&observer_frames,&driver,&owner,true),delivered);
    let mut fraudulent_payment = cmd(world,"freight_deliver",&ticket);
    fraudulent_payment["avb"] = json!(215);
    assert!(s.handle(&driver,fraudulent_payment).await.is_err());

    // A packet sitting in the cargo owner's input channel at unload cannot replay.
    owner_input.send_replace(Some(packet(1200,1.,0.,1.)));
    let released = s.handle(&owner,cmd(world,"transport_release",&ticket)).await.unwrap();
    assert!(released["transport"]["active"].is_null());
    assert!(s.handle(&driver,cmd(world,"transport_release",&ticket)).await.is_err());
    let mut room = runtime.lock().await;
    room.tick(0.);
    assert_eq!(room.physics.vehicles[&owner].body,car);
    assert_eq!(room.physics.vehicles[&owner].throttle,0.);
    assert!(!room.physics.bodies.contains(deck));
    assert!(room.physics.friend_carrier(car).is_none());
    assert!((room.physics.vehicles[&owner].powertrain.fuel_liters - 8.).abs() < 0.05);
    assert!(room.physics.vehicle_health[&owner].hp <= 70. && room.physics.vehicle_health[&owner].hp > 0.);
    assert!(check_frame(&driver_frames,&driver,&owner,false) > delivered);
    assert!(check_frame(&owner_frames,&driver,&owner,false) > delivered);
    let unloaded = *room.physics.bodies[car].translation();
    for tick in 1201..1380 {
        owner_input.send_replace(Some(packet(tick,0.65,0.,0.)));
        room.tick(0.);
    }
    let motion = room.physics.bodies[car].translation() - unloaded;
    assert!(motion.norm() > 1., "owner regains control: {motion:?}");
    println!("Transported original BRZ {:.2} m, then its owner drove {:.2} m after unloading.", unloaded.x-start.x, motion.norm());
    drop(room);
    let saved = database::load_or_import(&s.path.with_extension("sqlite3"),&s.path).unwrap();
    for identity in [a,b] {
        let progress = &saved.profiles[identity["profile_id"].as_str().unwrap()].progression;
        assert_eq!(progress.cash,0);
        assert!(progress.freight_receipt.is_none());
    }
    cleanup(s).await;
}

#[tokio::test]
async fn transport_lease_expiration_removes_equipment_and_preserves_connected_party() {
    for expires_driver in [true,false] {
        let mut s=server(2,6);
        s.accounts = Some(AccountAccess::default());
        let (driver,a,_) = client(&s,"Expired operator").await;
        let (owner,b,_) = client(&s,"Remaining car").await;
        let (guest,_,_) = client(&s,"Unverified driver").await;
        for (p,v) in [(&driver,"sierra"),(&owner,"brz"),(&guest,"brz")] {
            s.spawn(p,"harbor_loop",v).await.unwrap();
        }
        let world = s.connections.lock().await[&driver].world_id.unwrap();
        for (player,offset) in [(&driver,0.),(&owner,-5.),(&guest,5.)] {
            park(&s,player,[-280.+offset,0.,-270.+offset],std::f32::consts::FRAC_PI_2).await;
        }
        assert!(s.handle(&driver,cmd(world,"transport_offer",&owner)).await.is_err());
        {
            let mut clients=s.connections.lock().await;
            for id in [&driver,&owner] {
                clients.get_mut(id).unwrap().staging_session=Some("verified staging session".into());
            }
        }
        assert!(s.handle(&driver,cmd(world,"transport_offer",&guest)).await.is_err());
        let ticket=offer(&s,world,&driver,&owner).await;
        s.handle(&owner,cmd(world,"transport_accept",&ticket)).await.unwrap();
        let runtime=s.runtime(&owner).await.unwrap();
        let (lost,identity,survivor) = if expires_driver {(&driver,&a,&owner)} else {(&owner,&b,&driver)};
        let (kept,removed,deck) = {
            let room=runtime.lock().await;
            (room.physics.vehicles[survivor].body, room.physics.vehicles[lost].body,room.physics.trailers[&room.physics.vehicles[&driver].body].body)
        };
        s.disconnect(lost).await;
        s.alpha.lock().await.reservations.get_mut(identity["profile_id"].as_str().unwrap()).unwrap().expires = 0;
        s.maintain_alpha().await;
        let room=runtime.lock().await;
        assert!(room.physics.trailers.is_empty());
        assert!(!room.physics.bodies.contains(removed) && !room.physics.bodies.contains(deck));
        assert_eq!(room.physics.vehicles[survivor].body,kept);
        assert!(room.physics.bodies.contains(kept));
        drop(room);
        assert!(s.handle(survivor,cmd(world,"status","")).await.unwrap()["transport"]["active"].is_null());
        assert!(s.handle(survivor,cmd(world,"transport_release",&ticket)).await.is_err());
        cleanup(s).await;
    }
}
