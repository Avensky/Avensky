include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/main.rs"));

#[cfg(test)]
mod return_native {
    use crate::{physics::{vehicle_collision_groups, PhysicsWorld}, world::block_colliders::BlockColliderFile};
    use crate::suspension_contact::build_suspension_contact_with_collider;
    use rapier3d::prelude::*;
    use serde::Deserialize;
    use serde_json::json;

    #[derive(Deserialize)]
    #[serde(rename_all="camelCase")]
    struct Pose { row_index: usize, position: [f32;3], yaw: f32 }

    #[derive(Deserialize)]
    #[serde(rename_all="camelCase")]
    struct Variant { name: String, geometry_sha256: String, indices: Vec<[u32;3]> }

    #[derive(Deserialize)]
    #[serde(rename_all="camelCase")]
    struct Trial {
        schema: String,
        source_revision: String,
        fixture_id: String,
        connection_id: String,
        collider_id: String,
        collider_revision_sha256: String,
        paired_release_sha256: String,
        source_collision_sha256: String,
        navigation_sha256: String,
        vertices_f32: Vec<f32>,
        variants: Vec<Variant>,
        poses: Vec<Pose>,
        map: BlockColliderFile,
        input_sha256: String,
    }

    fn raw(handle: ColliderHandle) -> [u32;2] {
        let (index,generation)=handle.into_raw_parts();
        [index,generation]
    }

    #[test]
    fn matched_windings() {
        let input=std::fs::read(std::env::var("I5_RETURN_NATIVE_INPUT").unwrap()).unwrap();
        let trial: Trial=serde_json::from_slice(&input).unwrap();
        assert_eq!(trial.schema,"avensky-i5-return-native-v1");
        assert_eq!(trial.variants.len(),2);
        assert!(trial.poses.len()>=12);
        assert_eq!(trial.vertices_f32.len()%3,0);
        let vertices:Vec<Point<f32>>=trial.vertices_f32.chunks_exact(3)
            .map(|p|point![p[0],p[1],p[2]]).collect();
        let mut reports=Vec::new();

        for variant in &trial.variants {
            let mut world=PhysicsWorld::from_editor_document(trial.map.clone()).unwrap();
            let body=world.bodies.insert(RigidBodyBuilder::fixed().user_data(u128::MAX).build());
            let shape=SharedShape::trimesh_with_flags(vertices.clone(),variant.indices.clone(),
                TriMeshFlags::FIX_INTERNAL_EDGES);
            let vehicle_groups=vehicle_collision_groups(false);
            let candidate_groups=InteractionGroups::new(vehicle_groups.filter,vehicle_groups.memberships);
            let candidate=world.colliders.insert_with_parent(ColliderBuilder::new(shape)
                .user_data(u128::MAX).collision_groups(candidate_groups)
                .friction(1.2).restitution(0.0).build(),body,&mut world.bodies);
            world.query_pipeline.update(&world.colliders);
            let vehicle=world.spawn_vehicle_for_player("native-return-brz".into(),[0.;3],"brz","red").unwrap();
            let config=world.vehicles["native-return-brz"].config;
            let mut samples=Vec::new();

            for pose in &trial.poses {
                let position=Isometry::new(vector![pose.position[0],config.nominal_chassis_y(pose.position[1]),pose.position[2]],
                    Vector::y()*pose.yaw);
                world.bodies[vehicle].set_position(position,true);
                world.bodies[vehicle].set_linvel(Vector::zeros(),true);
                world.bodies[vehicle].set_angvel(Vector::zeros(),true);
                world.bodies.propagate_modified_body_positions_to_colliders(&mut world.colliders);
                world.query_pipeline.update(&world.colliders);
                // The return value only schedules optional diagnostic logging.
                // Contact is checked on the refreshed wheels below.
                world.refresh_vehicle_wheel_snapshots();
                let wheels=&world.wheels[&vehicle];
                assert_eq!(wheels.len(),4);
                let chassis = &world.bodies[vehicle];
                let steering = &world.vehicles["native-return-brz"].steering;
                let reference_load = chassis.mass() * 9.81 / wheels.len() as f32;
                let wheel_rows:Vec<_>=wheels.iter().map(|wheel| {
                    // These interior poses require direct support on the return mesh.
                    let (handle, contact) = build_suspension_contact_with_collider(
                        wheel, steering, chassis, &world.query_pipeline, &world.bodies,
                        &world.colliders, vehicle, reference_load, vehicle_groups,
                    ).unwrap_or_else(|| panic!("no suspension support for {} at row {}", wheel.debug_id, pose.row_index));
                    assert_eq!(handle,candidate,"wheel {} left candidate at row {}",wheel.debug_id,pose.row_index);
                    assert!(wheel.grounded);
                    assert_eq!(wheel.compression, contact.compression);
                    assert_eq!(wheel.compression_ratio, contact.compression_ratio);
                    let normal = contact.ground_normal;
                    json!({"id":wheel.debug_id,"collider":raw(handle),"normal":[normal.x,normal.y,normal.z],
                        "compressionM":contact.compression,"compressionRatio":contact.compression_ratio})
                }).collect();
                let [hx,hy,hz]=config.chassis_half_extents;
                let bottom=config.chassis_com_offset[1]-hy;
                let mut clearance=f32::MAX;
                let mut chassis_colliders=Vec::new();
                for x in [-hx,hx] { for z in [-hz,hz] {
                    let origin=position*point![x,bottom,z];
                    let (handle,toi)=world.query_pipeline.cast_ray(&world.bodies,&world.colliders,
                        &Ray::new(origin,-Vector::y()),1.0,true,QueryFilter::only_fixed()
                            .groups(vehicle_collision_groups(false)).exclude_rigid_body(vehicle)).unwrap();
                    assert_eq!(handle,candidate,"chassis corner left candidate at row {}",pose.row_index);
                    clearance=clearance.min(toi);
                    chassis_colliders.push(raw(handle));
                }}
                samples.push(json!({"rowIndex":pose.row_index,"wheelContacts":wheel_rows,
                    "chassisColliderIds":chassis_colliders,"minimumChassisClearanceM":clearance}));
            }
            reports.push(json!({"variant":variant.name,"geometrySha256":variant.geometry_sha256,
                "candidateCollider":raw(candidate),"samples":samples}));
        }
        println!("I5_RETURN_NATIVE {}",json!({"schema":trial.schema,"sourceRevision":trial.source_revision,
            "codeRevision":env!("I5_RETURN_CODE_REVISION"),
            "fixtureId":trial.fixture_id,"connectionId":trial.connection_id,"colliderId":trial.collider_id,
            "colliderRevisionSha256":trial.collider_revision_sha256,"pairedReleaseSha256":trial.paired_release_sha256,
            "sourceCollisionSha256":trial.source_collision_sha256,"navigationSha256":trial.navigation_sha256,
            "inputSha256":trial.input_sha256,"wheelContactSource":"server-suspension","reports":reports}));
    }
}
