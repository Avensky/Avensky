// Compiled only by the standalone runner alongside the actual server modules.
include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/main.rs"));

#[cfg(test)]
mod gardens_braking {
    use crate::physics::{PhysicsWorld, SIMULATION_DT};
    use crate::world::block_colliders::BlockColliderFile;
    use rapier3d::prelude::*;
    use serde_json::{json, Value};

    fn run(vehicle: &str, clock: f64, lane: [f32; 4]) -> Value {
        let [x, y, z, yaw] = lane;
        let file: BlockColliderFile = serde_json::from_str(include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/src/assets/blocks/american_three_cities_colliders.json"
        ))).unwrap();
        let mut world = PhysicsWorld::from_editor_document(file).unwrap();
        let car = world.spawn_vehicle_for_player("probe".into(), [0.; 3], vehicle, "red").unwrap();
        let driver = world.vehicles.get_mut("probe").unwrap();
        driver.powertrain.engine_requested = true;
        let height = driver.config.nominal_chassis_y(y);
        let heading = Rotation::from_axis_angle(&Vector::y_axis(), yaw);
        let forward = heading * Vector::z();
        let side = heading * Vector::x();
        world.bodies[car].set_position(Isometry::from_parts(vector![x,height,z].into(), heading), true);
        world.query_pipeline.update(&world.colliders);
        for _ in 0..120 {
            world.step(SIMULATION_DT);
        }
        let start = *world.bodies[car].translation();
        assert!((start - vector![x,height,z]).norm() < 0.5, "unexpected settled pose {start:?}");
        world.simulation_time_s = clock;
        world.bodies[car].set_linvel(forward * 10., true);
        world.vehicles.get_mut("probe").unwrap().brake = 1.;
        let mut min_load = f32::INFINITY;
        let mut max_offset = 0_f32;
        let mut wet = [1_f32, 0_f32];
        let mut first_loss = None;
        for tick in 1..=360 {
            let pos = *world.bodies[car].translation();
            let moisture = crate::weather::road_wetness(world.simulation_time_s, pos.x, pos.z);
            assert!(moisture.is_finite());
            wet = [wet[0].min(moisture), wet[1].max(moisture)];
            assert!(world.query_pipeline.cast_ray(
                &world.bodies, &world.colliders,
                &Ray::new(Point::from(pos), Vector::y()), 120., false,
                QueryFilter::only_fixed().exclude_sensors(),
            ).is_none(), "sheltered braking sample at {pos:?}");
            world.step(SIMULATION_DT);
            let body = &world.bodies[car];
            let delta = body.translation() - start;
            max_offset = max_offset.max(side.dot(&delta).abs());
            let wheels = &world.wheels[&car];
            assert_eq!(wheels.len(), 4);
            for wheel in wheels {
                assert!(wheel.normal_force.is_finite());
                min_load = min_load.min(wheel.normal_force);
                if !wheel.grounded || wheel.normal_force < 100. {
                    first_loss.get_or_insert_with(|| json!({
                        "tick":tick,"wheel":wheel.debug_id,"loadN":wheel.normal_force,
                        "grounded":wheel.grounded,"position":[pos.x,pos.y,pos.z]
                    }));
                }
            }
            let speed = body.linvel().norm();
            if speed < 0.5 {
                return json!({"vehicle":vehicle,"clockS":clock,"ticks":tick,
                    "start":[start.x,start.y,start.z],"wetness":wet,"stopM":forward.dot(&delta),
                    "endSpeedMps":speed,"maxLateralM":max_offset,"minLoadN":min_load,
                    "firstLoss":first_loss});
            }
        }
        panic!("{vehicle} at {clock} did not stop in six seconds");
    }

    #[test]
    fn matched_stops() {
        let lane = serde_json::from_str(&std::env::var("GARDENS_LANE").unwrap()).unwrap();
        let mut runs = Vec::new();
        for vehicle in ["brz", "sierra"] {
            for clock in [40., 120.] {
                runs.push(run(vehicle, clock, lane));
            }
        }
        println!("STOPS {}", json!(runs));
    }
}
