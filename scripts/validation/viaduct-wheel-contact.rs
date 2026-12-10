// Test-only entry point. The temporary Cargo manifest resolves the unmodified
// server sources and their assets through its src link.
include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/main.rs"));

#[cfg(test)]
mod viaduct_validation {
    use crate::physics::PhysicsWorld;
    use crate::world::block_colliders::BlockColliderFile;
    use rapier3d::prelude::*;
    use serde_json::json;

    #[test]
    fn gardens_contact() {
        let paths: Vec<Vec<[f32; 4]>> = serde_json::from_slice(
            &std::fs::read(std::env::var("AVENSKY_CONTACT_POSES").unwrap()).unwrap(),
        ).unwrap();
        assert_eq!(paths.len(), 4);
        let mut reports = Vec::new();
        for closed in [false, true] {
            let mut file: BlockColliderFile = serde_json::from_str(include_str!(concat!(
                env!("CARGO_MANIFEST_DIR"), "/src/assets/blocks/american_three_cities_colliders.json"
            ))).unwrap();
            let layout = file.authored_layout.as_mut().unwrap();
            let removed = std::env::var("AVENSKY_CONTACT_REMOVED").unwrap();
            assert!(matches!(removed.as_str(), "inner-viaduct-ring-0" | "inner-viaduct-ring-1"));
            assert_eq!(layout.objects.iter().filter(|o| o.id == removed && o.solid).count(), 1);
            if closed {
                layout.objects.retain(|o| o.id != removed);
                for group in layout.groups.iter_mut().flatten() {
                    group.object_ids.retain(|id| id != &removed);
                }
            }
            let mut world = PhysicsWorld::from_editor_document(file).unwrap();
            let vehicle = std::env::var("AVENSKY_CONTACT_CAR").unwrap();
            let body = world.spawn_vehicle_for_player("probe".into(), [0.; 3], &vehicle, "red").unwrap();
            let config = world.vehicles["probe"].config;
            let dimensions = [config.front_axle_z, config.rear_axle_z,
                config.front_track_width, config.rear_track_width];
            // Only the probe moves and the suspension queries exclude its own
            // chassis. Build the fixed collision index once per comparison.
            world.query_pipeline.update(&world.colliders);
            for (turn, poses) in paths.iter().enumerate() {
                assert!(!poses.is_empty());
                let mut counts = [0usize; 5];
                let mut first = None;
                let mut first_zero = None;
                for (index, &[x,y,z,yaw]) in poses.iter().enumerate() {
                    let height = world.vehicles["probe"].config.nominal_chassis_y(y);
                    world.bodies[body].set_position(Isometry::new(vector![x,height,z], Vector::y()*yaw), true);
                    world.refresh_vehicle_wheel_snapshots();
                    let wheels = &world.wheels[&body];
                    assert_eq!(wheels.len(), 4);
                    let count = wheels.iter().filter(|w| w.grounded).count();
                    counts[count] += 1;
                    if count == 0 && first_zero.is_none() {
                        first_zero = Some(json!({"index":index,"pose":[x,y,z,yaw]}));
                    }
                    if count < 4 && first.is_none() {
                        let lost: Vec<_> = wheels.iter().filter(|w| !w.grounded).map(|w| &w.debug_id).collect();
                        first = Some(json!({"index":index,"pose":[x,y,z,yaw],"grounded":count,"lost":lost}));
                    }
                }
                reports.push(json!({"closed":closed,"turn":turn,"contacts":counts,"firstLoss":first,
                    "firstZero":first_zero,"axleZAndTracksM":dimensions}));
            }
        }
        println!("GARDENS {}", json!(reports));
    }
}
