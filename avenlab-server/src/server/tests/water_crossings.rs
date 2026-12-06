//! Test the editor export against the actual collision world and vessel berths.
use crate::physics::PhysicsWorld;
use rapier3d::prelude::*;

#[test]
#[ignore = "cross-stack fixture requires Node 24 and installed frontend dependencies"]
fn water_crossings_keep_the_channel_navigable_and_both_approaches_dry() {
    let mut fixture = super::parking::frontend_fixture(
        r#"
        import {waterCrossings, crossingDefault} from './src/worldBuilder/generation/waterCrossings.ts';
        import {excavationRun} from './src/worldBuilder/generation/excavationProfile.ts';
        import {lakeMap} from './src/worldBuilder/generation/lakeAster.ts';
        import {mapExport} from './src/worldBuilder/document/mapDocument.ts';
        const map = JSON.parse(mapExport(lakeMap(waterCrossings({...crossingDefault,depth:72,grade:10}))));
        const samples = map.authored_layout.objects.filter(o=>o.piece==="excavated-road").flatMap(o=>{
          const {a,b}=excavationRun(o);
          return [.01,.5,.99].map(t=>a.map((v,i)=>v+t*(b[i]-v)));
        });
        process.stdout.write(JSON.stringify({map,samples}));
    "#,
    );
    let mut world = PhysicsWorld::from_editor_document(serde_json::from_value(fixture["map"].take()).unwrap()).unwrap();
    let samples: Vec<[f32; 3]> = serde_json::from_value(fixture["samples"].take()).unwrap();
    world.query_pipeline.update(&world.colliders);
    let coast = world.coast.as_ref().unwrap();
    assert!(samples.iter().any(|p| p[1] < -90.));
    assert!(samples.iter().any(|p| p[1] > 39.));
    for [x, y, z] in samples {
        for lane in [-2.25, 2.25] {
            let at = vector![x, y + 1., z + lane];
            let ray = Ray::new(at.into(), -Vector::y());
            let distance = world.query_pipeline.cast_ray(
                &world.bodies, &world.colliders, &ray, 2., true, QueryFilter::default(),
            ).map(|(_, distance)| distance);
            assert!(distance.is_some_and(|d| (d - 1.).abs() < 0.015), "support at {at:?}: {distance:?}");
            assert_eq!(coast.hazard(&at, y), None, "dry road at {at:?}");
        }
    }
    // Walk from Marina Drive down the graded gangway to the east finger.
    for (x, y) in [(-282., 0.), (-251., -0.12 - 6.72 / 88.), (-208., -3.48),
                   (-165., -6.84 + 6.72 / 88.), (-161., -6.84), (-147., -6.84)] {
        let ray = Ray::new(point![x, y + 1., 644.], -Vector::y());
        let support = world.query_pipeline.cast_ray(
            &world.bodies, &world.colliders, &ray, 2., true, QueryFilter::default(),
        ).map(|(_, d)| d);
        assert!(support.is_some_and(|d| (d - 1.).abs() < 0.015), "marina at {x}: {support:?}");
    }
    assert_eq!(coast.hazard(&vector![0., -9., 420.], -10.), Some("water"));
    assert_eq!(coast.water_surface_at(0., 420.), Some(-8.));
    for x in [-18., 0., 18.] {
        let ray = Ray::new(point![x, -8., -420.], Vector::y());
        assert!(world.colliders.iter().all(|(_, c)| c.shape().cast_ray(c.position(), &ray, 44.99, true).is_none()));
    }
    let ship = world.spawn_vehicle_for_player("one".into(), [0.; 3], "brz", "red").unwrap();
    world.change_vehicle_for_player("one", crate::naval::RESCUE_SHIP_ID).unwrap();
    assert_eq!(world.bodies[ship].translation().z, -620.);
    world.spawn_vehicle_for_player("two".into(), [0.; 3], crate::naval::BATTLESHIP_ID, "blue").unwrap();
    world.move_drawbridges(1);
    assert_eq!(world.bridge_motion.as_ref().unwrap().target_angle, 0.);
    world.bodies[ship].set_translation(vector![0., -6., -130.], true);
    world.bodies[ship].set_linvel(vector![0., 0., 12.], true);
    world.move_drawbridges(2);
    assert_eq!(world.bridge_motion.as_ref().unwrap().target_angle, crate::harbor::RAMP_ANGLE);
}
