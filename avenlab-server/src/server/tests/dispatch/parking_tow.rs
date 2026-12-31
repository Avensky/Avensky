//! A stationary obstruction becomes a city call. The owner's BRZ and its Sierra
//! carrier then travel from South Avenue through the actual gate under normal input.
use super::*;
use super::flatbed_trip::packet;
use crate::{physics::SIMULATION_HZ, tow_yard::{BAYS,COUNTER}};

#[tokio::test]
async fn parking_tow_drives_the_actual_abandoned_car_to_the_yard_and_returns_it_to_its_owner() {
    let mut s = server(2,8);
    s.accounts = Some(AccountAccess::default());
    let (driver, _, _) = test_socket(&s).await;
    s.handle(&driver,json!({"action":"account_register","name":"Harbor Unit","login":"municipal_driver",
        "password":crate::social::model::id()})).await.unwrap();
    let (owner, identity, _) = client(&s,"Parked driver").await;
    let (other, _, _) = client(&s,"Passing driver").await;
    for (id,model) in [(&driver,"sierra"),(&owner,"brz"),(&other,"brz")] {s.spawn(id,"harbor_loop",model).await.unwrap();}
    let world = s.connections.lock().await[&driver].world_id.unwrap();
    let status = cmd(world,"status","");
    let runtime = s.runtime(&driver).await.unwrap();
    let yaw = std::f32::consts::PI;
    park(&s,&other,[-430.,0.,-270.],yaw).await;
    park(&s,&driver,[-308.,0.,-269.],yaw).await;
    park(&s,&owner,[-302.,0.,-265.],yaw).await;
    let (truck,car) = {
        let mut room=runtime.lock().await;
        room.enable_hub();
        // A seated driver stopped in a through lane never becomes a city ticket.
        room.game.tick = 0;
        room.service_yard();
        room.game.tick = 120*SIMULATION_HZ as u64;
        room.service_yard();
        assert!(room.yard_view(&owner)["abandon_in"].is_null());
        room.place_test_walker(&owner,[-321.,0.,-270.],true);
        room.service_yard();
        assert_eq!(room.yard_view(&owner)["abandon_in"],30);
        let car=room.physics.vehicles[&owner].body;
        room.physics.bodies[car].set_linvel(Vector::z(),true);
        room.game.tick+=1;
        room.service_yard();
        assert!(room.yard_view(&owner)["abandon_in"].is_null(),"moving resets the full grace period");
        room.physics.bodies[car].set_linvel(Vector::zeros(),true);
        room.game.tick+=SIMULATION_HZ as u64-1;
        room.service_yard();
        room.game.tick+=30*SIMULATION_HZ as u64;
        room.service_yard();
        (room.physics.vehicles[&driver].body,car)
    };
    let call = s.handle(&driver,status.clone()).await.unwrap()["parking_tow"]["calls"][0].clone();
    assert_eq!(call["reason"],"traffic");
    assert_eq!(call["vehicle"],"brz");
    let old = call["id"].as_str().unwrap();
    assert!(s.handle(&other,cmd(world,"parking_tow_claim",old)).await.is_err());
    {
        let mut r=runtime.lock().await;
        // The real owner walking back before hookup retracts an outstanding ticket.
        r.place_test_walker(&owner,[-301.,0.,-267.],true);
        r.game.tick+=1;
        r.service_yard();
    }
    assert!(s.handle(&driver,cmd(world,"parking_tow_claim",old)).await.is_err());
    {
        let mut r=runtime.lock().await;
        r.place_test_walker(&owner,[-321.,0.,-270.],true);
        r.game.tick+=SIMULATION_HZ as u64-1;
        r.service_yard();
        r.game.tick+=30*SIMULATION_HZ as u64;
        r.service_yard();
    }
    let board = s.handle(&driver,status.clone()).await.unwrap();
    let id = board["parking_tow"]["calls"][0]["id"].as_str().unwrap();
    assert_ne!(id,old);
    let board=s.handle(&driver,cmd(world,"parking_tow_claim",id)).await.unwrap();
    assert_eq!(board["parking_tow"]["active"]["role"],"driver");
    assert_eq!(s.handle(&owner,status.clone()).await.unwrap()["parking_tow"]["active"]["role"],"owner");
    assert!(s.handle(&driver,cmd(world,"parking_tow_deliver",id)).await.is_err());
    assert!(s.handle(&other,cmd(world,"parking_tow_release",id)).await.is_err());
    let input=s.connections.lock().await[&driver].input_tx.clone();
    let mut arrived=false;
    let start_z=runtime.lock().await.physics.bodies[car].translation().z;
    for tick in 0..1800 {
        let mut r=runtime.lock().await;
        assert_eq!(r.physics.friend_cargo(truck),Some(car));
        let p=*r.physics.bodies[car].translation();
        let speed=-r.physics.bodies[truck].linvel().z;
        let brake=p.z <= -304.;
        let throttle=if brake {0.} else {((3.5-speed)*0.55).clamp(0.,0.8)};
        input.send_replace(Some(packet(tick,throttle,if brake {1.} else {0.},0.)));
        r.tick(0.);
        if brake && speed.abs()<0.09 && r.physics.trailer_body(truck).unwrap().linvel().norm()<0.15 {
            arrived=true;
            println!("City tow: {} ticks, {:.2} m south with same car through yard gate; intake x={:.2}, z={:.2}",tick,start_z-p.z,p.x,p.z);
            break;
        }
    }
    assert!(arrived,"municipal rig never reached the yard under player inputs");
    let board=s.handle(&driver,cmd(world,"parking_tow_deliver",id)).await.unwrap();
    assert!(board["parking_tow"]["active"].is_null());
    assert!(s.handle(&driver,cmd(world,"parking_tow_deliver",id)).await.is_err());
    assert!(s.handle(&driver,cmd(world,"yard_reclaim","")).await.is_err());
    let held=s.handle(&owner,status.clone()).await.unwrap();
    let bay=held["yard"]["bay"].as_u64().unwrap() as usize-1;
    {
        let mut r=runtime.lock().await;
        assert_eq!(r.physics.vehicles[&owner].body,car);
        assert!(r.physics.friend_cargo(truck).is_none());
        let p=r.physics.bodies[car].translation();
        assert!((p.x-BAYS[bay][0]).hypot(p.z-BAYS[bay][2])<0.05);
        r.place_test_walker(&owner,COUNTER,true);
    }
    assert_eq!(s.handle(&owner,cmd(world,"yard_reclaim","")).await.unwrap()["yard"]["held"],false);
    assert_eq!(s.data.lock().await.profiles[identity["profile_id"].as_str().unwrap()].progression.cash,0);
    cleanup(s).await;
}

#[tokio::test]
async fn parking_tow_lists_a_blocked_traffic_lane_ahead_of_a_closer_hydrant() {
    let mut s = server(2,8);
    s.accounts = Some(AccountAccess::default());
    let (driver, _, _) = test_socket(&s).await;
    s.handle(&driver, json!({"action":"account_register","login":"city_dispatch_order","name":"City Dispatch",
        "password":crate::social::model::id()})).await.unwrap();
    s.spawn(&driver,"harbor_loop","sierra").await.unwrap();
    let world = s.connections.lock().await[&driver].world_id.unwrap();
    let (lane_owner, _, _) = client(&s,"Lane driver").await;
    let (hydrant_owner, _, _) = client(&s,"Hydrant driver").await;
    let yaw = std::f32::consts::FRAC_PI_2;
    for id in [&lane_owner,&hydrant_owner] { s.spawn(id,"harbor_loop","brz").await.unwrap(); }
    park(&s,&driver,[-359.,0.,-270.],yaw).await;
    park(&s,&lane_owner,[-408.,0.,-270.],yaw).await;
    park(&s,&hydrant_owner,[-352.,0.,-279.3],yaw).await;
    let runtime = s.runtime(&driver).await.unwrap();
    {
        let mut r = runtime.lock().await;
        r.enable_hub();
        r.place_test_walker(&lane_owner,[-406.,0.,-253.],true);
        r.place_test_walker(&hydrant_owner,[-367.,0.,-277.],true);
        r.game.tick = 0;
        r.service_yard();
        r.game.tick = 29*SIMULATION_HZ as u64;
        r.service_yard();
    }
    let status=cmd(world,"status","");
    let board = s.handle(&driver,status.clone()).await.unwrap();
    assert!(board["parking_tow"]["calls"].as_array().unwrap().is_empty());
    {
        let mut r=runtime.lock().await;
        r.game.tick+=SIMULATION_HZ as u64;
        r.service_yard();
    }
    let board=s.handle(&driver,status).await.unwrap();
    let calls=board["parking_tow"]["calls"].as_array().unwrap();
    assert_eq!(calls.len(),2,"{calls:?}");
    assert_eq!(calls[0]["reason"],"traffic");
    assert_eq!(calls[1]["reason"],"hydrant");
    assert!(calls[0]["distance_m"].as_f64().unwrap()>calls[1]["distance_m"].as_f64().unwrap());
    assert!(s.handle(&driver,cmd(world,"parking_tow_claim",calls[0]["id"].as_str().unwrap())).await.is_err(),
        "listing order cannot waive physical pickup reach");
    cleanup(s).await;
}

#[tokio::test]
async fn parking_tow_full_yard_keeps_moving_cargo_through_carrier_loss_and_owner_reconnect() {
    use crate::server::yard::OVERFLOW;

    let mut s = server(2,8);
    s.accounts = Some(AccountAccess::default());
    let (driver, _, _) = test_socket(&s).await;
    let driver_identity = s.handle(&driver,json!({"action":"account_register","name":"City recovery",
        "login":"full_yard_driver","password":crate::social::model::id()})).await.unwrap();
    let (owner, identity, _) = client(&s,"Stored owner").await;
    let (watcher, _, _) = client(&s,"Watching city recovery").await;
    for (player,model) in [(&driver,"sierra"),(&owner,"brz"),(&watcher,"mini")] {
        s.spawn(player,"harbor_loop",model).await.unwrap();
    }
    let world = s.connections.lock().await[&owner].world_id.unwrap();
    let runtime = s.runtime(&owner).await.unwrap();
    let status = cmd(world,"status","");
    let yaw = std::f32::consts::PI;
    park(&s,&watcher,[-430.,0.,-270.],yaw).await;
    park(&s,&driver,[-308.,0.,-269.],yaw).await;
    park(&s,&owner,[-302.,0.,-265.],yaw).await;

    let (truck,car,mut blocks) = {
        let mut r = runtime.lock().await;
        r.enable_hub();
        r.place_test_walker(&owner,[-321.,0.,-270.],true);
        r.game.tick = 0;
        r.service_yard();
        r.game.tick = 30*SIMULATION_HZ as u64;
        r.service_yard();
        let blocks: Vec<_> = BAYS.into_iter().chain([OVERFLOW]).map(|[x,y,z]|
            r.physics.colliders.insert(ColliderBuilder::cuboid(1.3,1.2,2.7)
                .translation(vector![x,y+1.3,z]).build())).collect();
        (r.physics.vehicles[&driver].body,r.physics.vehicles[&owner].body,blocks)
    };
    let board = s.handle(&driver,status.clone()).await.unwrap();
    let ticket = board["parking_tow"]["calls"][0]["id"].as_str().unwrap();
    s.handle(&driver,cmd(world,"parking_tow_claim",ticket)).await.unwrap();
    let (deck,locks) = {
        let mut r = runtime.lock().await;
        let deck = r.physics.trailers[&truck].body;
        let locks = r.physics.bodies[car].locked_axes();
        for body in [truck,deck,car] { r.physics.bodies[body].set_linvel(-Vector::z()*7.,true); }
        r.physics.vehicles.get_mut(&owner).unwrap().powertrain.fuel_liters = 9.;
        r.physics.vehicle_health.get_mut(&owner).unwrap().hp = 55.;
        (deck,locks)
    };
    s.disconnect(&driver).await;
    // Expire the real practice lease while the abandoned rig has momentum.
    assert!(runtime.lock().await.physics.bodies[car].linvel().norm() > 5.);
    s.alpha.lock().await.reservations.get_mut(driver_identity["profile_id"].as_str().unwrap()).unwrap().expires = 0;
    s.maintain_alpha().await;
    let frozen = {
        let mut r = runtime.lock().await;
        assert!(!r.physics.bodies.contains(truck) && !r.physics.bodies.contains(deck));
        let b = &r.physics.bodies[car];
        assert_eq!(b.linvel(),&Vector::zeros());
        assert!(!b.is_enabled(), "no invisible collision obstacle in traffic");
        let pose = *b.position();
        for _ in 0..125 { r.tick(0.); }
        assert_eq!(*r.physics.bodies[car].position(),pose);
        assert!(r.physics.recover_vehicle_for_player(&owner).is_err());
        pose.translation.vector
    };
    let waiting = s.handle(&owner,status.clone()).await.unwrap()["parking_tow"]["active"].clone();
    assert_eq!(waiting["id"],ticket);
    assert_eq!(waiting["stage"],"awaiting_bay");
    assert_eq!(waiting["overflow"],false);
    assert_eq!(waiting["can_reclaim"],false);
    for (field,v) in [("x",frozen.x),("y",frozen.y),("z",frozen.z)] {
        assert!((waiting[field].as_f64().unwrap()-v as f64).abs() < 0.01);
    }
    assert!(s.handle(&watcher,status.clone()).await.unwrap()["parking_tow"]["active"].is_null());
    assert!(s.handle(&watcher,cmd(world,"yard_reclaim","")).await.is_err());
    s.disconnect(&owner).await;
    let (owner, _, _) = test_socket(&s).await;
    s.handle(&owner,json!({"action":"identify","token":identity["token"]})).await.unwrap();
    assert_eq!(s.handle(&owner,status.clone()).await.unwrap()["parking_tow"]["active"]["id"],ticket);
    {
        let mut r = runtime.lock().await;
        assert_eq!(r.physics.vehicles[&owner].body,car);
        // Only the marked overflow clears first. The city must continue trying the real bays.
        let w = &mut r.physics;
        w.colliders.remove(blocks.pop().unwrap(),&mut w.island_manager,&mut w.bodies,true);
        for _ in 0..61 { r.tick(0.); }
        assert!(r.physics.bodies[car].is_enabled());
        let at = *r.physics.bodies[car].translation();
        assert!((at.x-OVERFLOW[0]).hypot(at.z-OVERFLOW[2]) < 0.05);
        r.place_test_walker(&owner,COUNTER,true);
    }
    let overflow = s.handle(&owner,status.clone()).await.unwrap()["parking_tow"]["active"].clone();
    assert_eq!(overflow["overflow"],true);
    assert_eq!(overflow["can_reclaim"],true);
    {
        let mut r = runtime.lock().await;
        let w = &mut r.physics;
        w.colliders.remove(blocks.remove(1),&mut w.island_manager,&mut w.bodies,true);
        for _ in 0..61 { r.tick(0.); }
        assert_eq!(r.physics.vehicles[&owner].body,car);
        assert_eq!(r.physics.vehicles[&owner].powertrain.fuel_liters,9.);
        assert_eq!(r.physics.vehicle_health[&owner].hp,55.);
    }
    let held = s.handle(&owner,status.clone()).await.unwrap();
    assert_eq!(held["yard"]["bay"],2);
    assert!(held["parking_tow"]["active"].is_null());
    assert_eq!(s.handle(&owner,cmd(world,"yard_reclaim","")).await.unwrap()["yard"]["held"],false);
    let r = runtime.lock().await;
    assert_eq!(r.physics.bodies[car].locked_axes(),locks);
    assert!(r.physics.bodies[car].is_enabled());
    assert!(!r.physics.vehicles[&owner].yard_custody);
    drop(r);
    cleanup(s).await;
}
