//! A separate authored block for the installed Harbor Loop. Assemble before
//! validation and hashing so walking, driving, map snapshots and saves all
//! refer to the same surfaces. A custom map named "harbor_loop" gets no yard.
use crate::world::{
    authored_layout::{
        LayoutGroup, LayoutGroupKind, LayoutObject, LayoutPart, LayoutScopeBounds, PartShape,
    },
    block_colliders::BlockColliderFile,
};
use serde::Deserialize;

pub(crate) const BAYS: [[f32; 3]; 3] = [[-328., 0., -316.], [-320., 0., -316.], [-312., 0., -316.]];
pub(crate) const PICKUP: [f32; 3] = [-292., 0., -316.];
pub(crate) const OVERFLOW: [f32; 3] = [-393., 0.12, -299.];
pub(crate) const COUNTER: [f32; 3] = [-292., 0., -293.];

const YARD: &str = include_str!("assets/harbor-tow-yard.json");

#[derive(Deserialize)]
struct Structure(String, String, [f32; 3], [f32; 3], String);

#[derive(Deserialize)]
struct Survey {
    structures: Vec<Structure>,
    #[cfg(test)]
    bays: [[f32; 3]; 3],
    #[cfg(test)]
    load: [f32; 3],
    #[cfg(test)]
    counter: [f32; 3],
}

pub(crate) fn install(map: &mut BlockColliderFile) -> anyhow::Result<()> {
    let layout = map
        .authored_layout
        .as_mut()
        .ok_or_else(|| anyhow::anyhow!("Missing Harbor Loop layout"))?;
    let mut ids = Vec::new();
    let yard = serde_json::from_str::<Survey>(YARD)?;
    // The receiver has a separate apron across town. Its north edge meets
    // South Avenue on the same seam as the tow yard entrance.
    let pump = Structure(
        "pump-delivery-apron".into(),
        "Pump delivery apron".into(),
        [108., -0.25, -289.6961524],
        [20., 0.25, 16.6076952],
        "#586265".into(),
    );
    for Structure(key, name, position, size, color) in yard.structures.into_iter().chain([pump]) {
        let id = if key == "pump-delivery-apron" {
            key.clone()
        } else {
            let id = format!("tow-yard-{key}");
            ids.push(id.clone());
            id
        };
        let paved = matches!(key.as_str(), "apron" | "access" | "pump-delivery-apron");
        layout.objects.push(LayoutObject {
            finishes: None, trolley: None,
            id,
            name,
            position,
            size,
            color,
            yaw: 0.,
            solid: true,
            locked: false,
            piece: if paved {
                "harbor-forecourt"
            } else {
                "harbor-workshop-shell"
            }
            .into(),
            parts: vec![LayoutPart {
                shape: PartShape::Box,
                position: [0., 0.5, 0.],
                size: [1.; 3],
                color: None,
                rise: None,
                solid: true,
            }],
            road: None,
            model: None,
            terrain: None,
            vehicle: None,
            destruction: None,
        });
    }
    let signs: Vec<LayoutObject> = serde_json::from_str(include_str!("assets/harbor-parking-signs.json"))?;
    layout.objects.extend(signs);
    layout.groups.get_or_insert_default().push(LayoutGroup {
        id: "tow-yard-block".into(),
        name: "Harbor tow yard".into(),
        kind: LayoutGroupKind::Block,
        parent_id: Some("harbor-district".into()),
        object_ids: ids,
        bounds: Some(LayoutScopeBounds {
            min: [-336., -0.25, -330.],
            max: [-280., 8., -281.],
        }),
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::PhysicsWorld;
    use rapier3d::prelude::*;

    #[test]
    fn yard_has_a_level_driveway_three_clear_bays_and_an_accessible_counter() {
        let survey: Survey = serde_json::from_str(YARD).unwrap();
        assert_eq!(
            (survey.bays, survey.load, survey.counter),
            (BAYS, PICKUP, COUNTER)
        );
        let mut w = PhysicsWorld::new();
        w.select_map("harbor_loop").unwrap();
        w.query_pipeline.update(&w.colliders);
        let layout = w.map_snapshot().unwrap().authored_layout.unwrap();
        assert_eq!(
            layout
                .objects
                .iter()
                .filter(|o| o.id.starts_with("tow-yard-"))
                .count(),
            survey.structures.len()
        );
        let clear = |x: f32, z: f32| {
            let pose = Isometry::translation(x, 1.9, z);
            w.query_pipeline
                .intersection_with_shape(
                    &w.bodies,
                    &w.colliders,
                    &pose,
                    &Cuboid::new(vector![1.6, 1.8, 3.6]),
                    QueryFilter::only_fixed(),
                )
                .is_none()
        };
        let check_floor = |x, z| {
            let (floor, d) = w
                .query_pipeline
                .cast_ray(
                    &w.bodies,
                    &w.colliders,
                    &Ray::new(point![x, 1., z], -Vector::y()),
                    1.1,
                    true,
                    QueryFilter::only_fixed(),
                )
                .unwrap();
            assert_eq!(
                w.colliders[floor].user_data,
                crate::weather::pavement::PAVEMENT_TAG
            );
            assert!((1. - d).abs() < 0.002, "discontinuity at {x}, {z}");
        };
        // Probe each side of both joins a centimetre from their edges. Sample
        // the otherwise uniform slabs once a metre along each vehicle path.
        // The fixed gate posts and overhead sign must clear the whole truck.
        for x in [-313., -308., -303.] {
            for z in (0..=32)
                .map(|i| -270. - i as f32)
                .chain([-281.3823, -281.4023, -281.99, -282.01])
            {
                check_floor(x, z);
                assert!(clear(x, z), "blocked driveway at {x}, {z}");
            }
        }
        for [x, _, z] in BAYS.into_iter().chain([PICKUP]) {
            for i in 0..=16 {
                assert!(clear(x, z + i as f32));
                check_floor(x, z + i as f32);
            }
        }
        for x in -328..=-292 {
            assert!(clear(x as f32, -302.));
        }
        let apron = layout
            .objects
            .iter()
            .find(|o| o.id == "pump-delivery-apron")
            .unwrap();
        let yard = layout
            .groups
            .as_ref()
            .unwrap()
            .iter()
            .find(|g| g.id == "tow-yard-block")
            .unwrap();
        assert!(!yard.object_ids.contains(&apron.id));
        for x in [98.1, 104., 108., 112., 117.9] {
            for z in (0..=22)
                .map(|i| -297.9 + i as f32)
                .chain([-281.3823, -281.4023])
            {
                check_floor(x, z);
                if (104.0..=112.0).contains(&x) && z >= -292. {
                    assert!(clear(x, z), "blocked receiver at {x}, {z}");
                }
            }
        }
        check_floor(COUNTER[0], COUNTER[2]);
        // The office is a walk-up counter. A truck-sized probe would
        // intersect the awning even though the walking capsule fits below it.
        for i in 0..=9 {
            let stance = Isometry::translation(COUNTER[0], 0.835, COUNTER[2] - i as f32);
            assert!(
                w.query_pipeline
                    .intersection_with_shape(
                        &w.bodies,
                        &w.colliders,
                        &stance,
                        &Capsule::new_y(0.52, 0.29),
                        QueryFilter::only_fixed()
                    )
                    .is_none()
            );
        }
        assert!(!clear(-316.25, -283.));
        assert!(!clear(-292., -287.));
        assert!(!clear(-328., -329.));
    }
}
