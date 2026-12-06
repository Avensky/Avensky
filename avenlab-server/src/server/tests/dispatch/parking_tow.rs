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
        "password":"test municipal towing credentials"})).await.unwrap();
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
        room.place_test_walker(&owner,[-396.,0.12,-297.],true);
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
        r.place_test_walker(&owner,[-396.,0.12,-297.],true);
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
