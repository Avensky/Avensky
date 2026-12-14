use super::*;
use crate::{physics::{PhysicsWorld, SIMULATION_DT}, vehicle_setup::config_for_vehicle};

fn yard() -> PhysicsWorld {
    let mut physics = PhysicsWorld::new();
    physics.select_map(HARBOR_GATE).unwrap();
    physics.query_pipeline.update(&physics.colliders);
    physics
}

#[test]
fn tech_yard_assigns_ten_actual_supported_pads_across_teams_then_waits_without_overlap() {
    let mut physics = yard();
    let map = physics.active_map_definition().unwrap().clone();
    let pads = map.team_spawns.red;
    assert_eq!(pads.len(), 10);
    for (index, pad) in pads.iter().enumerate() {
        let model = if index%2==0 { "sierra" } else { "brz" };
        let id = format!("arrival-{index}");
        let handle = physics.spawn_vehicle_for_player(id.clone(), [0.0;3], model,
            if index%2==0 {"red"} else {"blue"}).unwrap();
        let p = physics.bodies[handle].translation();
        let [x,z] = pad.world_xz(map.cell);
        assert!((p.x-x).abs()<0.01 && (p.z-z).abs()<0.01, "assigned pad {index} differs: {p:?}");
        if index<3 { assert!((p.z+270.0).abs()<0.01, "arrival remains outside after the garage exit"); }
        // No physics tick between joins: admission itself must see new bodies.
        for (other, v) in &physics.vehicles {
            if other==&id {continue;}
            let a = &physics.colliders[physics.bodies[handle].colliders()[0]];
            let b = &physics.colliders[physics.bodies[v.body].colliders()[0]];
            assert!(!rapier3d::parry::query::intersection_test(a.position(),a.shape(),b.position(),b.shape()).unwrap());
        }
    }
    let before = physics.bodies.len();
    assert!(physics.spawn_vehicle_for_player("eleventh".into(), [0.0;3], "sierra", "blue").unwrap_err().contains("occupied"));
    assert_eq!(physics.bodies.len(), before);
    assert!(!physics.vehicles.contains_key("eleventh"));
    physics.despawn_vehicle_for_player("arrival-1");
    let recovered = physics.spawn_vehicle_for_player("retry".into(), [0.0;3], "sierra", "red").unwrap();
    assert!((physics.bodies[recovered].translation().x-pads[1].world_xz(map.cell)[0]).abs()<0.01);
    for _ in 0..120 { physics.step(SIMULATION_DT); }
    for (id, vehicle) in &physics.vehicles {
        assert!(physics.wheels[&vehicle.body].iter().all(|wheel|wheel.grounded), "arrival {id} is supported after settling");
        assert!(physics.bodies[vehicle.body].translation().y>0.08);
    }
}

#[test]
fn tech_yard_rejects_obstructed_and_unsupported_arrivals_before_body_creation() {
    let mut physics = yard();
    let map = physics.active_map_definition().unwrap().clone();
    for pad in &map.team_spawns.red {
        let [x,z] = pad.world_xz(map.cell);
        physics.colliders.insert(ColliderBuilder::cuboid(2.0,1.5,3.8).translation(vector![x,1.5,z]).build());
    }
    let before = physics.bodies.len();
    assert!(physics.spawn_vehicle_for_player("blocked".into(), [0.0;3], "brz", "red").is_err());
    assert_eq!(physics.bodies.len(), before);
    let mut elevated = map;
    for pad in elevated.team_spawns.red.iter_mut().chain(elevated.team_spawns.blue.iter_mut()) { pad.surface_y=Some(20.0); }
    let mut unsupported = PhysicsWorld::from_editor_document(elevated).unwrap();
    assert!(unsupported.spawn_vehicle_for_player("floating".into(), [0.0;3], "sierra", "blue").is_err());
    assert!(unsupported.vehicles.is_empty());
}

#[tokio::test]
async fn native_brz_and_wide_sierra_can_get_out_and_back_in_at_public_arrivals() {
    let (s, world, a, _, b, _) = fixture_with_cars("sierra", "brz").await;
    let runtime = s.runtime(&a).await.unwrap();
    let mut room = runtime.lock().await;
    for _ in 0..120 { room.physics.step(SIMULATION_DT); }
    for player in [&a,&b] {
        assert!(room.hub_interact(player,world,None).unwrap());
        let feet = room.hub_feet(player).unwrap();
        assert!((feet[1]-0.105).abs()<0.08, "driver exits onto the public floor: {feet:?}");
        for _ in 0..360 { room.tick(0.0); }
        room.hub_interact(player,world,Some(player)).unwrap();
        for _ in 0..360 { room.tick(0.0); }
        assert!(!room.hub_walking(player));
    }
    drop(room);
    cleanup(s).await;
}

#[test]
fn installed_garage_openings_allow_native_angled_cars_and_still_block_walls() {
    let physics = yard();
    let layout = physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
    let bays: Vec<_> = (1..=3).map(|n|layout.objects.iter().find(|object|object.id==format!("tech-yard-bay-{n}")).unwrap()).collect();
    for model in ["brz","sierra"] {
        let config = config_for_vehicle(model).unwrap();
        for (index, bay) in bays.iter().enumerate() {
            let angles: &[f32] = if index==1 {&[-30.0,-25.0,-15.0,0.0,15.0,25.0,30.0]} else {&[-15.0,0.0,15.0]};
            for degrees in angles {
                let yaw = degrees.to_radians();
                for step in 0..=80 {
                    let z = -281.25 + step as f32*0.1;
                    let x = bay.position[0]+(z+277.25)*yaw.tan();
                    let pose = Isometry::new(vector![x,config.spawn_height(bay.position[1]),z], vector![0.0,yaw,0.0]);
                    assert!(physics.road_spawn_clear(config,pose,bay.position[1]), "{model}, bay {}, angle {degrees}, z={z}, x={x}",index+1);
                }
            }
        }
        let obstruction = Isometry::new(vector![bays[1].position[0]+1.85,config.spawn_height(0.08),-277.25],Vector::zeros());
        assert!(!physics.road_spawn_clear(config,obstruction,0.08), "{model} must not clip the door jamb");
    }
    let uri = crate::uri::Definition::resolve(&physics).unwrap();
    for feet in [uri.npc, [uri.npc[0]+2.0,uri.npc[1],uri.npc[2]]] {
        let capsule = Capsule::new_y(0.52,0.29);
        assert!(physics.query_pipeline.intersection_with_shape(&physics.bodies,&physics.colliders,
            &Isometry::translation(feet[0],feet[1]+0.83,feet[2]),&capsule,QueryFilter::default()).is_none());
    }
}

#[test]
fn walking_advertisement_contains_only_installed_four_wheel_road_cars() {
    for model in crate::hub::WALKING_VEHICLES {
        let config = config_for_vehicle(model).unwrap();
        assert_eq!(config.wheels,4);
        assert!(!config.tracked);
    }
    for unsupported in ["tank","frigate","corvette","invented"] { assert!(!crate::hub::supports_vehicle(unsupported)); }
}
