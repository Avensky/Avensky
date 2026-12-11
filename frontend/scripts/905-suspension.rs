include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/main.rs"));

#[cfg(test)]
mod junction {
    use crate::{physics::PhysicsWorld, world::block_colliders::BlockColliderFile};
    use rapier3d::prelude::*;
    use serde::Deserialize;
    use serde_json::json;

    #[derive(Deserialize)]
    struct Trial {
        map: BlockColliderFile,
        paths: Vec<(String, Vec<[f32; 4]>)>,
    }

    mod approach { include!("905-moving.rs"); }

    #[test]
    fn moving() { run_moving(false); }

    #[test]
    fn moving_west() { run_moving(true); }

    #[test]
    fn authored_west() {
        let input = std::fs::read(std::env::var("JUNCTION_INPUT").unwrap()).unwrap();
        let trial: Trial = serde_json::from_slice(&input).unwrap();
        let mut rows = Vec::new();
        for (car, path) in &trial.paths {
            let mut world = PhysicsWorld::from_editor_document(trial.map.clone()).unwrap();
            let (row, _) = approach::drive(&mut world, car, path, true, None);
            rows.push(row);
        }
        println!("JUNCTION {}", json!(rows));
    }

    fn run_moving(westbound: bool) {
        let input = std::fs::read(std::env::var("JUNCTION_INPUT").unwrap()).unwrap();
        let trials: Vec<Trial> = serde_json::from_slice(&input).unwrap();
        let mut reports = Vec::new();
        let mut controls: Vec<Vec<approach::Controls>> = Vec::new();
        for (i,trial) in trials.into_iter().enumerate() {
            let mut world = PhysicsWorld::from_editor_document(trial.map).unwrap();
            if i % 2 == 0 { controls.clear(); }
            let mut rows = Vec::new();
            for (k,(car,path)) in trial.paths[if westbound {2..6} else {0..2}].iter().enumerate() {
                let (row,cmd) = approach::drive(&mut world,car,path,westbound,
                    (i % 2 == 1).then(|| controls[k].as_slice()));
                if i % 2 == 0 { controls.push(cmd); } else { assert_eq!(controls[k],cmd); }
                rows.push(row);
            }
            reports.push(rows);
        }
        println!("JUNCTION {}",json!(reports));
    }

    #[test]
    fn suspension() {
        let input = std::fs::read(std::env::var("JUNCTION_INPUT").unwrap()).unwrap();
        let trials: Vec<Trial> = serde_json::from_slice(&input).unwrap();
        let mut reports = Vec::new();
        for trial in trials {
            let mut world = PhysicsWorld::from_editor_document(trial.map).unwrap();
            let mut results = Vec::new();
            for id in ["brz", "sierra"] {
                let handle = world.spawn_vehicle_for_player(id.into(), [0.; 3], id, "red").unwrap();
                world.query_pipeline.update(&world.colliders);
                let config = world.vehicles[id].config;
                let (front, rear) = if id == "brz" { (1.38, -1.22) } else { (2.0058, -1.703) };
                assert!((config.front_axle_z - front).abs() < 1e-4);
                assert!((config.rear_axle_z - rear).abs() < 1e-4);
                for (car, poses) in &trial.paths {
                    if car != id { continue; }
                    let mut counts = [0usize; 5];
                    let mut first = None;
                    for (i, &[x,y,z,yaw]) in poses.iter().enumerate() {
                        let height = config.nominal_chassis_y(y);
                        world.bodies[handle].set_position(
                            Isometry::new(vector![x,height,z],Vector::y()*yaw),true);
                        world.refresh_vehicle_wheel_snapshots();
                        let wheels = &world.wheels[&handle];
                        assert_eq!(wheels.len(),4);
                        let n = wheels.iter().filter(|w| w.grounded).count();
                        counts[n] += 1;
                        if n < 4 && first.is_none() {
                            let missing: Vec<_> = wheels.iter().filter(|w| !w.grounded)
                                .map(|w| &w.debug_id).collect();
                            first = Some(json!({"index":i,"pose":poses[i],"missing":missing}));
                        }
                    }
                    results.push(json!({"car":id,"counts":counts,"first":first}));
                }
                world.despawn_vehicle_for_player(id);
            }
            reports.push(results);
        }
        println!("JUNCTION {}",json!(reports));
    }
}
