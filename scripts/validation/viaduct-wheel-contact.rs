// Test-only entry point. The temporary Cargo manifest resolves the unmodified
// server sources and their assets through its src link.
include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/main.rs"));

#[cfg(test)]
mod viaduct_validation {
    use crate::physics::PhysicsWorld;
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
    fn gardens_contact() {
        let paths: Vec<Vec<[f32; 4]>> = serde_json::from_slice(
            &std::fs::read(std::env::var("AVENSKY_CONTACT_POSES").unwrap()).unwrap(),
        ).unwrap();
        assert_eq!(paths.len(), 4);
        let mut reports = Vec::new();
        let mut controls = Vec::new();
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
            let mut cursor = 0;
            for (turn, poses) in paths.iter().enumerate() {
                assert!(!poses.is_empty());
                let mut counts = [0usize; 5];
                let mut first = None;
                let mut first_zero = None;
                let mut misses = [0usize; 4];
                let mut first_by_wheel = [const { None }; 4];
                for (index, &[x,y,z,yaw]) in poses.iter().enumerate() {
                    let height = world.vehicles["probe"].config.nominal_chassis_y(y);
                    world.bodies[body].set_position(Isometry::new(vector![x,height,z], Vector::y()*yaw), true);
                    world.refresh_vehicle_wheel_snapshots();
                    let wheels = &world.wheels[&body];
                    assert_eq!(wheels.len(), 4);
                    let count = wheels.iter().filter(|w| w.grounded).count();
                    counts[count] += 1;
                    for (slot, wheel) in wheels.iter().enumerate() {
                        let origin = world.bodies[body].position() * wheel.offset;
                        let key = (turn, index, wheel.debug_id.clone());
                        if !closed {
                            controls.push((key.clone(), wheel.grounded, surface_below(&world, origin, y)));
                        }
                        let (control_key, grounded, intact) = &controls[cursor];
                        assert_eq!(control_key, &key);
                        cursor += 1;
                        if !wheel.grounded {
                            misses[slot] += 1;
                            first_by_wheel[slot].get_or_insert_with(|| json!({
                                "index": index, "pose": [x,y,z,yaw], "wheelXZ": [origin.x,origin.z],
                                "intactGrounded": grounded, "intactRay": intact,
                                "ray": surface_below(&world, origin, y),
                            }));
                        }
                    }
                    if count == 0 && first_zero.is_none() {
                        first_zero = Some(json!({"index":index,"pose":[x,y,z,yaw]}));
                    }
                    if count < 4 && first.is_none() {
                        let lost: Vec<_> = wheels.iter().filter(|w| !w.grounded).map(|w| &w.debug_id).collect();
                        first = Some(json!({"index":index,"pose":[x,y,z,yaw],"grounded":count,"lost":lost}));
                    }
                }
                let by_wheel: Vec<_> = world.wheels[&body].iter().enumerate().map(|(i,w)| {
                    json!({"wheel": w.debug_id, "misses": misses[i], "first": first_by_wheel[i]})
                }).collect();
                reports.push(json!({"closed":closed,"turn":turn,"contacts":counts,"byWheel":by_wheel,"firstLoss":first,
                    "firstZero":first_zero,"axleZAndTracksM":dimensions}));
            }
            assert_eq!(cursor, controls.len());
        }
        println!("GARDENS {}", json!(reports));
    }
}
