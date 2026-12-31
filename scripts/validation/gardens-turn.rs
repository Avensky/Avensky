// Test-only entry point. The temporary Cargo manifest resolves the unmodified
// server sources and their assets through its src link.
include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/main.rs"));

#[cfg(test)]
mod gardens_turn {
    use crate::physics::{PhysicsWorld,SIMULATION_DT};
    use std::io::{BufRead,Write};
    use crate::world::block_colliders::BlockColliderFile;
    use rapier3d::prelude::*;
    use serde_json::{json, Value};

    // A deeper, fixed-only centre ray identifies geometry below a missed
    // wheel. It cannot establish suspension contact or pickup tread support.
    fn surface_below(world: &PhysicsWorld, origin: Point<f32>, road_y: f32) -> Value {
        let ray = Ray::new(origin, -Vector::y());
        let filter = QueryFilter::only_fixed().exclude_sensors()
            .groups(crate::physics::vehicle_collision_groups(false));
        let Some((handle, depth)) = world.query_pipeline.cast_ray(
            &world.bodies, &world.colliders, &ray, 64., true, filter,
        ) else { return Value::Null };
        let collider = &world.colliders[handle];
        let object = collider.parent().and_then(|body| {
            let index = usize::try_from(world.bodies[body].user_data).ok()?.checked_sub(1)?;
            let layout = world.active_map_definition()?.authored_layout.as_ref()?;
            layout.objects.get(index).map(|o| &o.id)
        });
        json!({
            "object": object,
            "pavement": collider.user_data == crate::weather::pavement::PAVEMENT_TAG,
            "dropFromGpsM": road_y - (origin.y - depth),
        })
    }


    #[test]
    fn drive() {
        let [x,y,z,yaw]: [f32;4]=serde_json::from_str(&std::env::var("GARDENS_POSE").unwrap()).unwrap();
        let mut file: BlockColliderFile=serde_json::from_str(include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),"/src/assets/blocks/american_three_cities_colliders.json"))).unwrap();
        if std::env::var("GARDENS_CLOSED").unwrap()=="1" {
            let removed="inner-viaduct-ring-1";
            let layout=file.authored_layout.as_mut().unwrap();
            assert_eq!(layout.objects.iter().filter(|o|o.id==removed && o.solid).count(),1);
            layout.objects.retain(|o|o.id!=removed);
            for g in layout.groups.iter_mut().flatten() {g.object_ids.retain(|id|id!=removed);}
        }
        let mut world=PhysicsWorld::from_editor_document(file).unwrap();
        let body=world.spawn_vehicle_for_player("probe".into(),[0.;3],"brz","red").unwrap();
        let driver=world.vehicles.get_mut("probe").unwrap();
        driver.powertrain.engine_requested=true;
        let height=driver.config.nominal_chassis_y(y);
        world.bodies[body].set_position(Isometry::new(vector![x,height,z],Vector::y()*yaw),true);
        world.query_pipeline.update(&world.colliders);
        for _ in 0..120 {world.step(SIMULATION_DT);}
        world.simulation_time_s=40.;
        let input=std::io::stdin();
        let mut lines=input.lock().lines();
        for tick in 0..=900 {
            let car=&world.bodies[body];
            let forward=car.rotation()*Vector::z();
            let p=car.translation();
            let wheels=&world.wheels[&body];
            assert_eq!(wheels.len(),4);
            let loss=wheels.iter().filter(|w|!w.grounded).map(|w| {
                let origin=car.position()*w.offset;
                json!({"wheel":w.debug_id,"below":surface_below(&world,origin,y)})
            }).collect::<Vec<_>>();
            let pose=json!({"x":p.x,"y":p.y,"z":p.z,"yaw":forward.x.atan2(forward.z),
                "speed":car.linvel().norm(),"tick":tick,"loss":loss});
            println!("POSE {}",pose);
            std::io::stdout().flush().unwrap();
            let line=lines.next().expect("pilot disconnected").unwrap();
            if line=="stop" {return;}
            let [steer,throttle,brake]:[f32;3]=serde_json::from_str(&line).unwrap();
            assert!(steer.abs()<=1. && (0. ..=1.).contains(&throttle) && (0. ..=1.).contains(&brake));
            let driver=world.vehicles.get_mut("probe").unwrap();
            driver.steer=steer; driver.throttle=throttle; driver.brake=brake;
            world.step(SIMULATION_DT);
        }
        panic!("pilot exceeded tick limit");
    }
}
