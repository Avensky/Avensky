//! Compare vehicles on identical level pavement at the Barrio field coordinates.
//! Actual parking-lot support and trials are exercised in server/tests/storms.
use crate::physics::{PhysicsWorld, SIMULATION_DT};
use rapier3d::prelude::*;

fn pad() -> PhysicsWorld {
    let [x, y, z] = super::episode::ANCHOR;
    let mut world = PhysicsWorld::from_editor_document(serde_json::from_value(serde_json::json!({
        "schema_version":2,"map_id":"barrio_weather_audit",
        "coordinate_system":{"units":"meters","up_axis":"y","forward_axis":"-z"},
        "cell":[640.,640.],"surface":{"road_y":y},
        "layout":{"kind":"fixed_grid","origin":[0,0],"size":[1,1]},
        "team_spawns":{"red":[{"chunk":[0,0],"local":[x,z],"yaw":0.}],"blue":[]},
        "visuals":[{"id":"roads","asset":"unused.glb","position":[0.,0.,0.],"rotation":[0.,0.,0.,1.],"scale":[1.,1.,1.]}],
        "roads":[{"id":"road","kind":"road","visual":"Roads","pos":[0.,0.,y-0.05],"rot":[0.,0.,0.,1.],
            "half_extents":[320.,320.,0.05],"collider":"box","destructible":false,"state":"intact"}],"buildings":[]
    })).unwrap()).unwrap();
    for (_, c) in world.colliders.iter_mut() { c.user_data = super::pavement::PAVEMENT_TAG; }
    world
}

#[test]
fn barrio_hurricane_vehicle_matrix() {
    use std::fmt::Write;
    let mut report = String::new();
    let [x, y, z] = super::episode::ANCHOR;
    for id in ["frs", "landcruiser", "sierra"] {
        for mph in [0, 25, 45] {
            for (label, at) in [("dry",45.), ("first",641.), ("eye",656.), ("second",671.), ("covered",641.)] {
                let mut w = pad();
                let h = w.spawn_vehicle_for_player("driver".into(), [0.;3], id, "red").unwrap();
                let heading = Rotation::from_axis_angle(&Vector::y_axis(), std::f32::consts::FRAC_PI_2);
                w.bodies[h].set_position(Isometry::from_parts(vector![x, y + 0.9, z].into(), heading), true);
                if id == "sierra" {
                    let empty = w.bodies[h].mass();
                    w.set_delivery_pallet("driver", true);
                    assert!((w.bodies[h].mass() - empty - crate::harbor_delivery::PALLET_KG).abs() < 0.1);
                }
                if label == "covered" {
                    w.colliders.insert(ColliderBuilder::cuboid(150.,0.2,30.).translation(vector![x+55.,y+8.,z]).build());
                }
                w.vehicles.get_mut("driver").unwrap().powertrain.engine_requested = true;
                w.simulation_time_s = at - 2.;
                for _ in 0..120 { w.step(SIMULATION_DT); }
                w.simulation_time_s = at;
                let start = *w.bodies[h].translation();
                w.bodies[h].set_linvel(Vector::x() * (mph as f32 * 0.44704), true);
                for _ in 0..60 { w.step(SIMULATION_DT); }
                let from = *w.bodies[h].translation();
                let forward = w.bodies[h].rotation() * Vector::z();
                let heading = forward.x.atan2(forward.z).to_degrees();
                let lateral = from.z - start.z;
                let loads: Vec<_> = w.wheels[&h].iter().map(|q| q.normal_force).collect();
                assert_eq!(loads.len(), 4);
                assert!(loads.iter().all(|n| n.is_finite() && *n >= 0.) && loads.iter().sum::<f32>() > 1000.,
                    "{id} {mph} {label} invalid tire support {loads:?} at {from:?}");
                assert!(heading.is_finite() && lateral.abs() < 2., "{id} {mph} {label} drift {lateral}");
                match (mph, label) {
                    (0, _) | (_, "covered" | "dry" | "eye") => assert!(lateral.abs() < 0.005),
                    (_, "first") => assert!(lateral > 0.01, "{id} {mph} first wall {lateral}"),
                    (_, "second") => assert!(lateral < -0.01, "{id} {mph} second wall {lateral}"),
                    _ => unreachable!(),
                }
                w.vehicles.get_mut("driver").unwrap().brake = 1.;
                let moving = |w: &PhysicsWorld| { let v = w.bodies[h].linvel(); v.x.hypot(v.z) > 0.5 };
                for _ in 0..600 { if !moving(&w) { break; } w.step(SIMULATION_DT); }
                let d = w.bodies[h].translation() - from;
                let braking = d.x.hypot(d.z);
                writeln!(report, "BARRIO {id} {mph}mph {label} heading_deg={heading:.3} lateral_m={lateral:.4} wheel_N={loads:.1?} braking_m={braking:.3}").unwrap();
                assert!(!moving(&w) && braking.is_finite() && (mph == 0 || braking > 1.),
                    "{id} {mph} {label} braking {braking}, remaining velocity {:?}", w.bodies[h].linvel());
            }
        }
    }
    // Keep the complete comparison available from a headless test run.
    if std::env::var_os("CI").is_some() {
        std::io::Write::write_all(&mut std::io::stdout().lock(), report.as_bytes()).unwrap();
    } else { print!("{report}"); }
}
