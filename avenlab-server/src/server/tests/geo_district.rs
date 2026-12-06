//! Compare generated driving heights with the colliders rebuilt from a real editor export.
use super::parking::frontend_fixture;
use crate::physics::PhysicsWorld;
use rapier3d::prelude::*;

#[test]
#[ignore = "cross-stack fixture requires Node 24 and installed frontend dependencies"]
fn geo_district_supports_both_directions_and_team_starts_across_grades() {
    let mut fixtures = frontend_fixture(
        r#"
        import {geographicDistrict, geoDefault} from './src/worldBuilder/generation/geoDistrict.ts';
        import {excavationRun} from './src/worldBuilder/generation/excavationProfile.ts';
        import {buildDrivingMap,laneTurn} from './src/navigation/lanes/drivingLanes.ts';
        import {lakeMap} from './src/worldBuilder/generation/lakeAster.ts';
        import {mapExport} from './src/worldBuilder/document/mapDocument.ts';
        const fixtures = [false,true].flatMap(waterfront=>["Hills","Valley"].map(relief=>{
          const {layout}=geographicDistrict({...geoDefault,relief,waterfront});
          const map=JSON.parse(mapExport(lakeMap(layout)));
          const {objects,spawns}=map.authored_layout;
          const {lanes,junctions}=buildDrivingMap(objects);
          const samples=junctions.map(({x,y,z})=>[x,y,z]);
          for(const lane of lanes){
            const {start,end,length}=lane;
            const n=Math.ceil(length/4);
            for(let i=0;i<=n;i++){
              const [x,y,z]=["x","y","z"].map(k=>start[k]+(end[k]-start[k])*i/n);
              // Probe both tire tracks as well as the center of the driving line.
              for(const side of [-.78,0,.78])
                samples.push([x+side*(end.z-start.z)/length,y,z-side*(end.x-start.x)/length]);
            }
            for(const next of lane.next)
              for(const {x,y,z} of laneTurn(lane,lanes[next]))samples.push([x,y,z]);
          }
          // Driving lanes end before turns. Check the actual slab joins as well.
          const roads=objects.filter(o=>o.piece==="excavated-road");
          for(const road of roads){
            const {a,b}=excavationRun(road);
            const run=Math.hypot(b[0]-a[0],b[2]-a[2]);
            if(Math.abs(b[1]-a[1])>run*.0451)throw Error("Excessive grade on "+road.id);
            samples.push(a,b);
          }
          const starts=["red","blue"].map(team=>spawns.find(s=>s.team===team).position);
          return {area:waterfront?"Waterfront":"Depot",relief,map,samples,starts,lanes:lanes.length,roads:roads.length};
        }));
        process.stdout.write(JSON.stringify(fixtures));
    "#,
    );
    for fixture in fixtures.as_array_mut().unwrap() {
        let roads = fixture["roads"].as_u64().unwrap();
        assert!(roads > 0 && fixture["lanes"].as_u64().unwrap() >= roads * 2);
        let mut world = PhysicsWorld::from_editor_document(
            serde_json::from_value(fixture["map"].take()).unwrap(),
        )
        .unwrap();
        let samples: Vec<[f32; 3]> = serde_json::from_value(fixture["samples"].take()).unwrap();
        let starts: [[f32; 3]; 2] = serde_json::from_value(fixture["starts"].take()).unwrap();
        let relief = fixture["relief"].as_str().unwrap();
        let district = fixture["area"].as_str().unwrap();
        let sign = if relief == "Hills" { 1. } else { -1. };
        assert!(samples.iter().any(|p| sign * p[1] > 1.), "{relief}");
        world.query_pipeline.update(&world.colliders);
        for [x, y, z] in samples.into_iter().chain(starts) {
            let ray = Ray::new(point![x, y + 1., z], -Vector::y());
            let support = world
                .query_pipeline
                .cast_ray(
                    &world.bodies,
                    &world.colliders,
                    &ray,
                    2.,
                    true,
                    QueryFilter::only_fixed(),
                )
                .map(|(_, d)| y + 1. - d);
            // Adjacent graded slabs overlap by less than a metre at each end.
            // Allow that lip, but never accept the buried terrain as pavement.
            assert!(
                support.is_some_and(|h| (h - y).abs() < 0.08),
                "{district} {relief} support at [{x}, {y}, {z}]: {support:?}"
            );
        }
        for (team, [x, y, z]) in ["red", "blue"].into_iter().zip(starts) {
            let car = world
                .spawn_vehicle_for_player(team.into(), [0.; 3], "brz", team)
                .unwrap();
            let expected = vector![x, world.vehicles[team].config.spawn_height(y), z];
            assert!(
                (world.bodies[car].translation() - expected).norm() < 0.01,
                "{district} {relief} {team} spawn"
            );
        }
    }
}
