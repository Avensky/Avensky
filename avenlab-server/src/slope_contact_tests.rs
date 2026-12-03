//! Full vehicle regressions for the elevated-road support/steering failure.
use crate::{physics::{PhysicsWorld, SIMULATION_DT}, suspension_contact::cast_wheel_ground};
use crate::world::block_colliders::BlockColliderFile;
use rapier3d::{math::Rotation, prelude::*};
use std::sync::Arc;

const RADIUS: f32 = 200.0;
const GRADE: f32 = 0.08;

fn center(angle: f32) -> Vector<Real> {
    vector![RADIUS * (1.0-angle.cos()), 20.0 + GRADE * RADIUS * angle, RADIUS * angle.sin()]
}

fn bend_world() -> PhysicsWorld {
    let sections: Vec<_> = (0..=240).map(|index| {
        let angle = index as f32 / 240.0 * std::f32::consts::FRAC_PI_2;
        let middle = center(angle);
        let side = vector![angle.cos(), 0.0, -angle.sin()] * 9.0;
        [middle-side, middle+side].map(|point| [point.x/500.0, point.y/100.0, point.z/500.0])
    }).collect();
    let map: BlockColliderFile = serde_json::from_value(serde_json::json!({
        "schema_version":2,"map_id":"slope_contact_regression",
        "coordinate_system":{"units":"meters","up_axis":"y","forward_axis":"-z"},
        "cell":[1000.0,1000.0],"surface":{"road_y":20.0},
        "layout":{"kind":"fixed_grid","origin":[0,0],"size":[1,1]},
        "team_spawns":{"red":[{"chunk":[0,0],"local":[4.0,40.0],"surface_y":23.2,"yaw":0.2}],"blue":[]},
        "roads":[],"buildings":[],"visuals":[],
        "authored_layout":{"format":"avenlab-world-layout","version":1,"map_id":"slope_contact_regression",
            "title":"Rising curve regression","base":"replace","ground":false,"repeat":false,
            "objects":[{"id":"continuous-bend","name":"Continuous rising bend","piece":"continuous-road",
                "position":[0,0,0],"size":[500,100,500],"yaw":0,"color":"#414b54","locked":false,"solid":true,"parts":[],
                "roadSurface":{"version":1,"sections":sections,"thickness":0.004}}]}
    })).unwrap();
    let mut world=PhysicsWorld::new();
    world.install_map(Arc::new(map));
    world
}

#[test]
fn elevated_curved_road_keeps_tire_support_and_steers_at_speed() {
    for target_speed in [12.0_f32, 25.0, 35.0] {
        let mut world=bend_world();
        let handle=world.spawn_vehicle_for_player("curve-driver".into(),[0.0;3],"brz","red").unwrap();
        let config=world.vehicles["curve-driver"].config;
        let angle=0.2;
        let rotation=Rotation::from_euler_angles(0.0,angle,0.0)
            * Rotation::from_euler_angles(-GRADE.atan(),0.0,0.0);
        let normal=rotation*Vector::y();
        world.bodies[handle].set_position(Isometry::from_parts(
            (center(angle)+normal*config.nominal_chassis_y(0.0)).into(),rotation),true);
        world.bodies[handle].set_linvel(rotation*Vector::z()*target_speed,true);
        let mut unsupported=0;
        let mut lowest_clearance=0.0_f32;
        let mut lowest_load_fraction=1.0_f32;
        for _ in 0..240 {
            let body=&world.bodies[handle];
            let position=*body.translation();
            let current_angle=position.z.atan2(RADIUS-position.x);
            let lookahead=(target_speed*0.65).max(10.0);
            let local=body.rotation().inverse()*(center(current_angle+lookahead/RADIUS)-position);
            let curvature=2.0*local.x/(local.x*local.x+local.z*local.z).max(1.0);
            let speed=body.linvel().dot(&(body.rotation()*Vector::z()));
            let driver=world.vehicles.get_mut("curve-driver").unwrap();
            driver.steer=(-(curvature*config.wheelbase()).atan()/config.max_steer_angle).clamp(-1.0,1.0);
            driver.throttle=(0.3+(target_speed-speed)*0.3).clamp(0.0,1.0);
            driver.brake=0.0;
            world.step(SIMULATION_DT);
            let wheels=&world.wheels[&handle];
            if wheels.iter().any(|wheel|!wheel.grounded) {unsupported+=1;}
            let load=wheels.iter().map(|wheel|wheel.normal_force).sum::<f32>();
            lowest_load_fraction=lowest_load_fraction.min(load/(config.mass*9.81));
            for wheel in wheels {
                if let Some(hit)=cast_wheel_ground(wheel,&world.bodies[handle],&world.query_pipeline,
                    &world.bodies,&world.colliders,handle,crate::physics::vehicle_collision_groups(false)) {
                    let clearance=(Point::from(wheel.world_center)-hit.hit_point).dot(&hit.ground_normal)-wheel.radius;
                    lowest_clearance=lowest_clearance.min(clearance);
                }
            }
        }
        let body=&world.bodies[handle];
        let end_angle=body.translation().z.atan2(RADIUS-body.translation().x);
        let radial=((body.translation().x-RADIUS).powi(2)+body.translation().z.powi(2)).sqrt();
        println!("RISING BEND target={target_speed} m/s: angle={end_angle:.3}, radial={radial:.3}, unsupported={unsupported}, clearance={lowest_clearance:.4}m, support={lowest_load_fraction:.3} weight");
        assert!(end_angle>angle+target_speed*2.8/RADIUS,"vehicle must progress uphill through the bend");
        assert!((radial-RADIUS).abs()<3.0,"steering must track the curved lane");
        assert!(unsupported<5,"contact lost on {unsupported} frames at {target_speed} m/s");
        assert!(lowest_clearance> -0.025,"wheel penetrated the asphalt by {}m",-lowest_clearance);
        assert!(lowest_load_fraction>0.45,"steady climbing must not erase suspension support");
    }
}
