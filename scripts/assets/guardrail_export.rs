// Compile only as a test in a disposable Cargo project. Run the real server
// expansion without starting the server or registering a new shipping target.
include!("../../avenlab-server/src/main.rs");

#[test]
fn export_guardrail_masks() {
    use rapier3d::prelude::*;
    use world::authored_layout::{AuthoredLayout, PartShape};

    let input = std::fs::read("layouts.json").unwrap();
    let mut layouts: Vec<AuthoredLayout> = serde_json::from_slice(&input).unwrap();
    let mut rows = Vec::new();
    for layout in &mut layouts {
        world::rails::expand(layout);
        // Install just the expanded metal objects in an isolated physics set.
        // Resolve each collider via its parent index, never insertion order.
        layout.objects.retain(|o| world::rails::metal(&o.piece));
        let mut bodies = RigidBodySet::new();
        let mut colliders = ColliderSet::new();
        layout.spawn(&mut bodies, &mut colliders, [0.; 3], InteractionGroups::all());
        let mut hulls = vec![Vec::new(); layout.objects.len()];
        for (_, collider) in colliders.iter() {
            let body = &bodies[collider.parent().unwrap()];
            let index = usize::try_from(body.user_data).unwrap().checked_sub(1).unwrap();
            let shape = collider.shape();
            let mut vertices = Vec::new();
            if let Some(cube) = shape.as_cuboid() {
                let h = cube.half_extents;
                for x in [-h.x, h.x] {
                    for y in [-h.y, h.y] {
                        for z in [-h.z, h.z] {
                            vertices.push(point![x, y, z]);
                        }
                    }
                }
            } else {
                let hull = shape.as_convex_polyhedron().expect("unexpected rail collider");
                vertices.extend_from_slice(hull.points());
            }
            let corners: Vec<_> = vertices.into_iter().map(|p| {
                let v = collider.position() * p;
                [v.x, v.y, v.z]
            }).collect();
            hulls[index].push(corners);
        }
        let masks: Vec<_> = layout.objects.iter().map(|item| {
            let boxes = item.parts.iter()
                .filter(|p| p.solid && matches!(p.shape, PartShape::Box)).count();
            (&item.id, &item.piece, item.solid, boxes)
        }).collect();
        rows.push((masks, hulls));
    }
    std::fs::write("masks.json", serde_json::to_vec(&rows).unwrap()).unwrap();
}
