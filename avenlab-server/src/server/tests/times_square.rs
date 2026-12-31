use super::*;
use crate::physics::{PhysicsWorld, SIMULATION_DT};
use crate::weather::pavement::PAVEMENT_TAG;
use crate::world::block_colliders::BlockColliderFile;
use rapier3d::prelude::*;

#[tokio::test]
async fn times_square_staging_lists_creates_and_admits_the_installed_district() {
    let mut s = alpha_server();
    let (player, _, view) = client(&s, "City driver").await;
    let create =
        json!({"action":"world_create","name":"City drive","map":"times_square","listed":true});
    let sandbox = json!({"action":"mode_join","mode":"sandbox","map":"times_square","hero":""});
    let directory = || serde_json::from_str::<Value>(view.borrow().as_deref().unwrap()).unwrap();
    let listed = |view: &Value| {
        view["data"]["maps"]
            .as_array()
            .unwrap()
            .iter()
            .any(|id| id == "times_square")
    };
    assert!(!listed(&directory()));
    assert!(s.handle(&player, create.clone()).await.is_err());
    assert!(s.handle(&player, sandbox.clone()).await.is_err());

    s.private_staging = true;
    s.publish().await;
    assert!(listed(&directory()));
    let id = s.handle(&player, create).await.unwrap()["world_id"]
        .as_u64()
        .unwrap();
    let joined = s.handle(&player, sandbox).await.unwrap();
    assert_eq!(joined["map"], "times_square");
    s.handle(&player, json!({"action":"mode_cancel"}))
        .await
        .unwrap();
    let join = json!({"action":"world_join","world_id":id});
    assert_eq!(
        s.handle(&player, join.clone()).await.unwrap()["map"],
        "times_square"
    );
    s.private_staging = false;
    s.publish().await;
    assert!(!listed(&directory()));
    assert!(
        directory()["data"]["worlds"]
            .as_array()
            .unwrap()
            .iter()
            .all(|world| world["id"] != id)
    );
    assert!(s.handle(&player, join).await.is_err());
    assert!(
        !available_quickplay_maps()
            .iter()
            .any(|id| id == "times_square")
    );
    cleanup(s).await;
}

fn ray(
    world: &PhysicsWorld,
    point: Point<f32>,
    direction: Vector<f32>,
    distance: f32,
) -> (ColliderHandle, RayIntersection) {
    world
        .query_pipeline
        .cast_ray_and_get_normal(
            &world.bodies,
            &world.colliders,
            &Ray::new(point, direction),
            distance,
            false,
            QueryFilter::only_fixed(),
        )
        .unwrap_or_else(|| {
            panic!("No surface within {distance} m of {point:?} along {direction:?}")
        })
}

fn drive_from_spawn(world: &mut PhysicsWorld, team: &str, street_y: f32) {
    let body = world
        .spawn_vehicle_for_player(team.into(), [0.; 3], "brz", team)
        .unwrap();
    let start = *world.bodies[body].translation();
    let forward = world.bodies[body].rotation() * Vector::z();
    for _ in 0..75 {
        world.step(SIMULATION_DT);
    }
    assert!(
        world.wheels[&body].iter().all(|wheel| wheel.grounded),
        "{team} settled at {start:?}"
    );
    let vehicle = world.vehicles.get_mut(team).unwrap();
    vehicle.powertrain.engine_requested = true;
    vehicle.throttle = 0.55;
    let mut lost_contact = 0;
    for _ in 0..720 {
        world.step(SIMULATION_DT);
        let position = *world.bodies[body].translation();
        lost_contact += usize::from(world.wheels[&body].iter().any(|wheel| !wheel.grounded));
        let (floor, hit) = ray(world, Point::from(position), -Vector::y(), 2.);
        assert_eq!(
            world.colliders[floor].user_data, PAVEMENT_TAG,
            "{team} pavement at {position:?}"
        );
        assert!((position.y - hit.time_of_impact - street_y).abs() < 0.02);
        if (position - start).dot(&forward) >= 40. {
            assert!(
                lost_contact <= 3,
                "{team} lost wheel support on {lost_contact} frames"
            );
            assert!(!world.is_defeated(team));
            world.recover_vehicle_for_player(team).unwrap();
            assert!((world.bodies[body].translation() - start).norm() < 0.001);
            return;
        }
    }
    panic!("{team} did not drive forty metres from {start:?}");
}

#[test]
fn times_square_both_teams_drive_the_installed_asphalt() {
    let mut world = PhysicsWorld::new();
    world.select_map("times_square").unwrap();
    for team in ["red", "blue"] {
        drive_from_spawn(&mut world, team, 0.);
    }
}

#[test]
fn times_square_perimeter_stops_a_vehicle_before_each_open_street_ends() {
    let mut world = PhysicsWorld::new();
    world.select_map("times_square").unwrap();
    world.query_pipeline.update(&world.colliders);
    let layout = world
        .active_map_definition()
        .unwrap()
        .authored_layout
        .as_ref()
        .unwrap();
    let exit = |at: Point<f32>, direction: Vector<f32>, side: &str| {
        // Both tire tracks and the middle of the driver line reach the
        // barricade while there is still measured asphalt under the vehicle.
        for offset in [-0.8, 0., 0.8] {
            let bumper = at + Vector::y().cross(&direction) * offset;
            let (road, _) = ray(&world, bumper, -Vector::y(), 1.);
            assert_eq!(
                world.colliders[road].user_data, PAVEMENT_TAG,
                "{side} at {bumper:?}"
            );
            let (wall, hit) = ray(&world, bumper, direction, 12.);
            let owner = world.colliders[wall].parent().unwrap();
            let index = world.bodies[owner].user_data as usize - 1;
            assert!(
                layout.objects[index]
                    .id
                    .starts_with(&format!("times-square-end-{side}-"))
            );
            assert!(hit.normal.dot(&direction) < -0.95);
        }
    };
    for x in [-148., -85., 85., 148.] {
        exit(point![x, 0.65, -230.], -Vector::z(), "north");
    }
    for x in [-85., 0., 85.] {
        exit(point![x, 0.65, 230.], Vector::z(), "south");
    }
    for z in [-225., -145., -48., 48., 143.] {
        exit(point![-151., 0.65, z], -Vector::x(), "west");
        exit(point![151., 0.65, z], Vector::x(), "east");
    }
}

// Move the actual authored pieces and their starts exactly as the editor
// exports them. A separate terrain mesh below the road detects false support
// from the ground/grid instead of a tire hit on the rendered pavement.
fn fit_city(map: &mut BlockColliderFile, pose: Isometry<f32>, scale: Vector<f32>) {
    let place = |p: [f32; 3]| -> [f32; 3] {
        (pose * Point::from(Vector::from(p).component_mul(&scale))).into()
    };
    let forward = pose.rotation * Vector::z();
    let yaw = forward.x.atan2(forward.z);
    let layout = map.authored_layout.as_mut().unwrap();
    layout.ground = false;
    for object in &mut layout.objects {
        object.position = place(object.position);
        // The east and west end barriers have their length along world Z.
        let local_scale = if (object.yaw.abs() % 180. - 90.).abs() < 0.01 {
            vector![scale.z, scale.y, scale.x]
        } else {
            scale
        };
        object.size = Vector::from(object.size).component_mul(&local_scale).into();
        object.yaw += yaw.to_degrees();
    }
    for start in layout.spawns.iter_mut().flatten() {
        start.position = place(start.position);
        start.yaw += yaw.to_degrees();
    }
    for start in map
        .team_spawns
        .red
        .iter_mut()
        .chain(&mut map.team_spawns.blue)
    {
        assert_eq!(start.chunk, [0, 0]);
        let [x, y, z] = place([start.local[0], start.surface_y.unwrap(), start.local[1]]);
        start.local = [x, z];
        start.surface_y = Some(y);
        start.yaw += yaw;
    }
    layout.objects.push(serde_json::from_value(json!({
        "id":"graded-soil","name":"Graded soil","piece":"terrain-grid","solid":true,"locked":false,
        "position":place([0.,-4.,0.]),"size":[510.,2.,510.],"yaw":yaw.to_degrees(),
        "color":"#90705a","parts":[],"terrain":{"surface":"dirt","columns":2,
        "points":[[-0.5,0.,-0.5],[0.5,0.,-0.5],[-0.5,1.,0.5],[0.5,1.,0.5]]}
    })).unwrap());
}

#[test]
fn times_square_raised_and_lowered_placements_keep_road_and_facade_contact() {
    let mut installed = PhysicsWorld::new();
    installed.select_map("times_square").unwrap();
    installed.query_pipeline.update(&installed.colliders);
    let map = installed.active_map_definition().unwrap().clone();
    let approach = point![-85., 1.2, 0.];
    let (_, facade) = ray(&installed, approach, Vector::x(), 75.);
    assert!((approach.x + facade.time_of_impact - (-37.5164)).abs() < 0.05);
    assert!(facade.normal.y.abs() < 0.1);
    for (y, wall_x) in [(30., -41.7151), (79., -16.2663)] {
        let (_, hit) = ray(&installed, point![-85., y, 0.], Vector::x(), 75.);
        assert!(
            (-85. + hit.time_of_impact - wall_x).abs() < 0.05,
            "facade at {y} m"
        );
    }
    let (_, sidewalk) = ray(&installed, point![-60., 2., 0.], -Vector::y(), 3.);
    assert!((2. - sidewalk.time_of_impact - 0.321125).abs() < 0.005);
    for (elevation, degrees, team) in [(12., 37.0_f32, "red"), (-8., -71., "blue")] {
        let pose = Isometry::new(
            vector![17., elevation, -13.],
            Vector::y() * degrees.to_radians(),
        );
        let scale = vector![0.8, 1.5, 0.9];
        let mut fitted = map.clone();
        fit_city(&mut fitted, pose, scale);
        let mut world = PhysicsWorld::from_editor_document(fitted).unwrap();
        world.query_pipeline.update(&world.colliders);
        let mut soil_heights = Vec::new();
        for z in [-180., 180.] {
            let beneath = pose * point![0., -0.5, z];
            let (soil, hit) = ray(&world, beneath, -Vector::y(), 8.);
            assert_eq!(
                world.colliders[soil].user_data,
                crate::loose_surface::Surface::Dirt as u128
            );
            soil_heights.push(beneath.y - hit.time_of_impact);
        }
        assert!(soil_heights[1] - soil_heights[0] > 1.);
        for x in [-85., 85.] {
            for z in (-210..=210).step_by(5) {
                let at = pose * Point::from(vector![x, 3., z as f32].component_mul(&scale));
                let (floor, hit) = ray(&world, at, -Vector::y(), 6.);
                assert_eq!(
                    world.colliders[floor].user_data, PAVEMENT_TAG,
                    "street at {at:?}"
                );
                assert!(
                    (at.y - hit.time_of_impact - elevation).abs() < 0.02 && hit.normal.y > 0.995
                );
            }
        }
        let at = pose * Point::from(approach.coords.component_mul(&scale));
        let (wall, hit) = ray(&world, at, pose.rotation * Vector::x(), 75.);
        assert!((hit.time_of_impact - facade.time_of_impact * scale.x).abs() < 0.03);
        assert!(hit.normal.y.abs() < 0.1);
        drive_from_spawn(&mut world, team, elevation);

        // Strike the measured facade with the same dynamic car. It should
        // make a Rapier contact on that collider and stay on the street side.
        let body = world.vehicles[team].body;
        let toward = pose.rotation * Vector::x();
        let contact = at + toward * hit.time_of_impact;
        let mut bumper_start = contact - toward * 5.;
        let (_, support) = ray(&world, bumper_start + Vector::y() * 2., -Vector::y(), 6.);
        bumper_start.y = world.vehicles[team]
            .config
            .spawn_height(bumper_start.y + 2. - support.time_of_impact);
        let facing = pose.rotation
            * Rotation::from_axis_angle(&Vector::y_axis(), std::f32::consts::FRAC_PI_2);
        world.bodies[body].set_position(
            Isometry::from_parts(bumper_start.coords.into(), facing),
            true,
        );
        world.bodies[body].set_linvel(toward * 6., true);
        world.bodies[body].set_angvel(Vector::zeros(), true);
        world.vehicles.get_mut(team).unwrap().throttle = 0.;
        let chassis = world.bodies[body].colliders()[0];
        let mut touched = false;
        for _ in 0..90 {
            world.step(SIMULATION_DT);
            touched |= world
                .narrow_phase
                .contact_pair(chassis, wall)
                .is_some_and(|p| p.has_any_active_contact);
            assert!((Point::from(*world.bodies[body].translation()) - contact).dot(&toward) < 0.);
        }
        assert!(
            touched,
            "No chassis contact with the fitted city wall at {contact:?}"
        );
    }
}
